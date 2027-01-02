import { useEffect, useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import CategoryPicker from './CategoryPicker';
import Switch from './Switch';
import { OptionList, PopCell, SelectDropdown } from './cells';
import { I } from './icons';
import { COLS, calcStockPackCheck, fmtMoney, getPackInfo, isDahil, leafCategories, numOrNull, resolveStockQty, sanitizeDecimal, sanitizeIskonto, validImg } from './helpers';

const getTabOrder = (r) => [
  '[data-edit="name"]', '[data-edit="price"]', '[data-t="cur"]', '[data-t="kdv"]', '[data-t="kdvd"]',
  '[data-t="birim"]', '[data-t="koli"]', `[data-cell="${r}:${COLS.cats}"]`, `[data-cell="${r}:${COLS.marka}"]`,
  '[data-t="isk"]', '[data-t="isktip"]', '[data-t="gr"]',
  '.pr-switch', '[data-t="miktar"]', '[data-t="kod"]', '[data-t="barkod"]', '[data-t="acik"]',
  '[data-t="savebtn"]', '[data-t="cancelbtn"]',
];

function initialEdit(p, units, kdvOranlari) {
  const hasKdv = p.kdvOrani !== null && p.kdvOrani !== undefined;
  const kdvItem = hasKdv ? kdvOranlari.find((k) => parseFloat(k.oran) === parseFloat(p.kdvOrani)) : null;
  return {
    name: p.name || '',
    price: p.price != null ? String(p.price) : '',
    birim_id: p.birimId ?? units.find((u) => u.name === p.unit)?.id ?? units[0]?.id ?? null,
    carpan: String(parseFloat(p.carpan) > 0 ? parseFloat(p.carpan) : 1),
    categoryIds: [...(p.categoryIds || [])],
    image: p.image || '',
    imageFile: null,
    inStock: !!p.inStock,
    para_birimi_id: p.para_birimi_id || 1,
    marka_id: p.markaId || null,
    kdv: hasKdv ? String(parseFloat(kdvItem ? kdvItem.oran : p.kdvOrani)) : '',
    kdv_dahil: hasKdv ? (isDahil(p.kdvDahil) ? 1 : 0) : 1,
    stok_kodu: p.stokKodu || '',
    barkod: p.barkod || '',
    adet_gr: p.adetGr != null ? String(p.adetGr) : '',
    stok_miktari: p.stokMiktari != null ? String(p.stokMiktari) : '',
    aciklama: p.aciklama || '',
    iskonto_tipi: p.iskontoTipi || 'oran',
    iskonto_orani: p.iskontoOrani != null ? String(p.iskontoOrani) : '',
    stok_modu: 'adet',
  };
}

// Masaüstü satır içi ürün düzenleme satırı (AddRow ile birebir aynı 8 sütunlu ikili düzen)
export default function EditRow({ p, r, paraBirimleri, catIndex, onSave, onCancel, notify }) {
  const { units, markalar, kdvOranlari, addMarka } = useData();
  const [d, setD] = useState(() => initialEdit(p, units, kdvOranlari));
  const [imgChanged, setImgChanged] = useState(false);
  const [bad, setBad] = useState({});
  const [saving, setSaving] = useState(false);
  const [descOpen, setDescOpen] = useState(false);
  const nameRef = useRef(null);
  const descRef = useRef(null);
  const fileRef = useRef(null);
  const blobRef = useRef(null);

  const revokeBlob = () => {
    if (blobRef.current) {
      URL.revokeObjectURL(blobRef.current);
      blobRef.current = null;
    }
  };

  useEffect(() => {
    nameRef.current?.focus();
    nameRef.current?.select();
    return () => revokeBlob();
  }, []);
  useEffect(() => { if (descOpen) descRef.current?.focus(); }, [descOpen]);

  const set = (k, v) => {
    setD((prev) => ({ ...prev, [k]: v }));
    setBad((b) => (b[k] ? { ...b, [k]: false } : b));
  };

  const kdvOptions = (() => {
    const list = kdvOranlari.map((k) => String(parseFloat(k.oran)));
    if (d.kdv !== '' && !list.includes(d.kdv)) list.push(d.kdv);
    return list;
  })();

  const birimId = d.birim_id ?? units[0]?.id ?? '';
  const selectedUnitName = units.find((u) => u.id === birimId)?.name;
  const pack = getPackInfo(d.carpan, selectedUnitName, p.fiyatlar);
  const hasPack = pack.carpan > 1;
  const stokModu = hasPack ? d.stok_modu : 'adet';
  const effectiveQty = resolveStockQty(d.stok_miktari, stokModu, pack.carpan);
  const packCheck = hasPack ? calcStockPackCheck(effectiveQty, pack.carpan, pack.unit) : null;

  const toggleStokModu = () => {
    const next = stokModu === 'koli' ? 'adet' : 'koli';
    const cur = parseFloat(String(d.stok_miktari).replace(',', '.'));
    let nextVal = d.stok_miktari;
    if (Number.isFinite(cur) && hasPack) {
      const converted = next === 'koli' ? cur / pack.carpan : cur * pack.carpan;
      nextVal = String(Math.round(converted * 10000) / 10000);
    }
    setD((prev) => ({ ...prev, stok_modu: next, stok_miktari: nextVal }));
  };

  const save = async () => {
    if (saving) return;
    const price = parseFloat(String(d.price).replace(',', '.'));
    const miss = { name: !d.name.trim(), price: d.price === '' || isNaN(price) };
    if (miss.name || miss.price) {
      setBad(miss);
      notify?.(miss.name ? 'Ürün adı boş bırakılamaz.' : 'Lütfen geçerli bir fiyat girin.', 'err');
      (miss.name ? nameRef.current : document.querySelector('[data-edit="price"]'))?.focus();
      return;
    }
    setSaving(true);
    const pb = paraBirimleri.find((x) => x.id === (d.para_birimi_id || 1));
    const kdvItem = d.kdv !== '' ? kdvOranlari.find((k) => parseFloat(k.oran) === parseFloat(d.kdv)) : null;
    const kdvOran = d.kdv === '' ? null : (kdvItem ? kdvItem.oran : parseFloat(d.kdv));
    const iskStr = d.iskonto_orani.trim();
    const carpanVal = numOrNull(d.carpan);
    try {
      const res = await onSave(p, {
        name: d.name.trim(),
        price,
        birim_id: birimId,
        unit: units.find((u) => u.id === birimId)?.name,
        categoryIds: d.categoryIds,
        inStock: (effectiveQty === null && p.stokMiktari != null) ? true : d.inStock,
        para_birimi_id: d.para_birimi_id || 1,
        pbSembol: pb?.sembol || '₺',
        pbKisaAd: pb?.kisa_ad || 'TRY',
        marka_id: d.marka_id || null,
        kdv_orani: kdvOran,
        kdv_dahil: d.kdv === '' ? null : (d.kdv_dahil ? 1 : 0),
        stok_kodu: d.stok_kodu.trim() || null,
        barkod: d.barkod.trim() || null,
        carpan: carpanVal > 0 ? carpanVal : 1,
        adet_gr: numOrNull(d.adet_gr),
        stok_miktari: effectiveQty,
        aciklama: d.aciklama.trim() || null,
        iskonto_orani: iskStr || null,
        iskonto_tipi: iskStr ? d.iskonto_tipi : null,
        ...(imgChanged ? { image: d.image, ...(d.imageFile ? { imageFile: d.imageFile } : {}) } : {}),
      });
      if (res?.status === 409) {
        notify?.('Bu stok kodu zaten başka bir üründe kullanılıyor.', 'err');
        setSaving(false);
        return;
      }
      if (res && res.ok === false) {
        notify?.('Değişiklikler kaydedilemedi.', 'err');
        setSaving(false);
        return;
      }
      if (packCheck && !packCheck.exact) notify?.(`Kaydedildi. ${packCheck.warning}`, 'warn');
      else notify?.('Değişiklikler kaydedildi.');
      onCancel();
    } catch {
      notify?.('Kaydedilemedi. Lütfen tekrar deneyin.', 'err');
      setSaving(false);
    }
  };

  const onKeyDown = (e) => {
    if (!e.currentTarget.contains(e.target)) return;
    if (e.key === 'Enter' && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) { e.preventDefault(); save(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); }
    else if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      const list = getTabOrder(r).map((q) => e.currentTarget.querySelector(q)).filter(Boolean);
      const i = list.indexOf(e.target);
      const nx = i < 0 ? null : list[i + (e.shiftKey ? -1 : 1)];
      if (nx) { e.preventDefault(); nx.focus(); }
    }
  };

  const onName = (e) => {
    const el = e.target;
    const s = el.selectionStart;
    const n = el.selectionEnd;
    set('name', el.value.toLocaleUpperCase('tr-TR'));
    requestAnimationFrame(() => { if (document.activeElement === el) el.setSelectionRange(s, n); });
  };

  const pickImage = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    revokeBlob();
    const url = URL.createObjectURL(file);
    blobRef.current = url;
    setD((prev) => ({ ...prev, imageFile: file, image: url }));
    setImgChanged(true);
    e.target.value = '';
  };

  const clearImage = () => {
    revokeBlob();
    setD((prev) => ({ ...prev, image: '', imageFile: null }));
    setImgChanged(true);
  };

  const selectedCats = leafCategories(d.categoryIds || [], catIndex.byId);
  const catLabel = selectedCats.length === 0
    ? 'Kategori Seç'
    : selectedCats.length === 1
      ? selectedCats[0].name
      : `${selectedCats[0].name} +${selectedCats.length - 1}`;
  const selectedMarka = d.marka_id ? markalar.find((m) => m.id === d.marka_id) : null;
  const hasImg = validImg(d.image);

  return (
    <tr className="pr-addrow pr-editrow" onKeyDown={onKeyDown} aria-label="Ürün düzenleme satırı">
      <td className="pr-td-chk" />
      <td className="pr-td-img">
        <input ref={fileRef} type="file" hidden accept="image/*" onChange={pickImage} />
        <div className="pr-imgcell">
          <button
            type="button"
            className={`pr-addimg${hasImg ? ' has-img' : ''}`}
            onClick={() => fileRef.current?.click()}
            title={hasImg ? 'Görseli Değiştir' : 'Görsel Ekle'}
            aria-label={hasImg ? 'Görseli Değiştir' : 'Görsel Ekle'}
          >
            {hasImg ? <img src={d.image} alt="" /> : <I.camera size={20} stroke={1.6} />}
          </button>
          {hasImg && (
            <button type="button" className="pr-imgbtn is-x" title="Görseli Kaldır" aria-label="Görseli Kaldır" onClick={clearImage}>
              <I.x size={11} stroke={3} />
            </button>
          )}
        </div>
      </td>

      <td className="pr-td-main">
        <div className={`pr-fl${bad.name ? ' is-bad' : ''}`}>
          <span className="pr-fl-lbl">Ürün Adı</span>
          <input ref={nameRef} data-edit="name" className={`pr-in is-name${bad.name ? ' is-bad' : ''}`} value={d.name} onChange={onName} placeholder="Ürün Adı…" aria-label="Ürün Adı" autoComplete="off" />
        </div>
        <div className="pr-add-sub">
          <div className="pr-fl"><span className="pr-fl-lbl">Stok Kodu</span><input data-t="kod" className="pr-in is-mini" value={d.stok_kodu} onChange={(e) => set('stok_kodu', e.target.value)} placeholder="Stok Kodu" aria-label="Stok Kodu" /></div>
          <div className="pr-fl"><span className="pr-fl-lbl">Barkod</span><input data-t="barkod" className="pr-in is-mini" value={d.barkod} onChange={(e) => set('barkod', e.target.value)} placeholder="Barkod" aria-label="Barkod" /></div>
        </div>
      </td>

      <td className="pr-td-stack is-num">
        <div className={`pr-fl${bad.price ? ' is-bad' : ''}`}>
          <span className="pr-fl-lbl">Fiyat</span>
          <div className={`pr-igroup${bad.price ? ' is-bad' : ''}`}>
            <input data-edit="price" className="is-num" inputMode="decimal" value={d.price} onChange={(e) => set('price', sanitizeDecimal(e.target.value))} placeholder="0,00" aria-label="Birim Fiyatı" />
            {paraBirimleri.length > 1 ? (
              <SelectDropdown
                data-t="cur"
                className="is-grp"
                minWidth={115}
                value={d.para_birimi_id}
                onChange={(v) => set('para_birimi_id', parseInt(v, 10))}
                options={paraBirimleri.map((pb) => ({ value: pb.id, label: `${pb.sembol} ${pb.kisa_ad}` }))}
                ariaLabel="Para Birimi"
              />
            ) : (
              <span className="pr-igrp-suf">{paraBirimleri[0]?.sembol || '₺'}</span>
            )}
          </div>
        </div>
        <div className="pr-fl">
          <span className="pr-fl-lbl">KDV</span>
          <div className="pr-igroup is-sm">
            <SelectDropdown
              data-t="kdv"
              className="is-grp is-grow"
              minWidth={110}
              value={d.kdv}
              onChange={(v) => set('kdv', v)}
              options={[{ value: '', label: 'Yok' }, ...kdvOptions.map((k) => ({ value: k, label: `%${k}` }))]}
              placeholder="Yok"
              ariaLabel="KDV Oranı"
            />
            <div className={`pr-igrp-seg${d.kdv === '' ? ' is-disabled' : ''}`} role="group" aria-label="KDV Durumu">
              <button type="button" data-t="kdvd" disabled={d.kdv === ''} title="KDV Dahil" className={d.kdv !== '' && d.kdv_dahil ? 'is-on' : ''} onClick={() => set('kdv_dahil', 1)}>D</button>
              <button type="button" disabled={d.kdv === ''} title="KDV Hariç" className={d.kdv !== '' && !d.kdv_dahil ? 'is-on' : ''} onClick={() => set('kdv_dahil', 0)}>H</button>
            </div>
          </div>
        </div>
        {(() => {
          const pr = parseFloat(d.price);
          const cp = parseFloat(d.carpan);
          const pb = paraBirimleri.find((x) => x.id === (d.para_birimi_id || 1));
          if (Number.isFinite(pr) && pr > 0 && Number.isFinite(cp) && cp > 1) {
            return <div className="pr-price-sub"><span className="is-net">×{cp} = {fmtMoney(pr * cp, pb?.sembol)}</span></div>;
          }
          return null;
        })()}
      </td>

      <td className="pr-td-stack">
        <div className="pr-fl">
          <span className="pr-fl-lbl">Birim</span>
          <SelectDropdown
            data-t="birim"
            className="is-cell"
            minWidth={150}
            value={birimId}
            onChange={(v) => set('birim_id', parseInt(v, 10))}
            options={units.map((u) => ({ value: u.id, label: u.name }))}
            ariaLabel="Birim"
          />
        </div>
        <div className="pr-fl">
          <span className="pr-fl-lbl">Çarpan</span>
          <input data-t="koli" className="pr-in is-mini is-num" type="number" min="0.0001" step="any" value={d.carpan} onChange={(e) => set('carpan', e.target.value)} placeholder="1" aria-label="Çarpan" />
        </div>
      </td>

      <td className="pr-td-stack">
        <div className="pr-fl">
          <span className="pr-fl-lbl">Kategoriler</span>
          <PopCell r={r} c={COLS.cats} title="Kategoriler" width={340} asButton className="pr-addcat" display={<span><span>{catLabel}</span><I.chevDown size={14} /></span>}>
            {() => (
              <div className="pr-catpanel is-add"><CategoryPicker value={d.categoryIds} onChange={(v) => set('categoryIds', v)} catIndex={catIndex} startOpen /></div>
            )}
          </PopCell>
        </div>
        <div className="pr-fl">
          <span className="pr-fl-lbl">Marka</span>
          <PopCell r={r} c={COLS.marka} title="Marka" width={240} asButton className="pr-addcat is-sm" display={<span><span>{selectedMarka ? selectedMarka.ad : 'Marka Yok'}</span><I.chevDown size={14} /></span>}>
            {({ close }) => (
              <OptionList
                searchable
                searchPlaceholder="Marka ara veya yeni yaz…"
                options={[{ value: '', label: 'Marka Yok' }, ...markalar.map((m) => ({ value: m.id, label: m.ad }))]}
                value={d.marka_id || ''}
                onPick={(v) => { set('marka_id', v === '' ? null : v); close(); }}
                onCreate={async (name) => {
                  const res = await addMarka(name);
                  if (res?.ok) { set('marka_id', res.id); close(); } else notify?.('Marka eklenemedi.', 'err');
                }}
              />
            )}
          </PopCell>
        </div>
      </td>

      <td className="pr-td-stack is-num">
        <div className="pr-fl">
          <span className="pr-fl-lbl">İskonto</span>
          <div className="pr-igroup">
            <input data-t="isk" className="is-num" value={d.iskonto_orani} onChange={(e) => set('iskonto_orani', sanitizeIskonto(e.target.value))} placeholder="0" aria-label="İskonto Değeri" />
            <div className="pr-igrp-seg" role="group" aria-label="İskonto Türü">
              <button type="button" data-t="isktip" className={(d.iskonto_tipi || 'oran') === 'oran' ? 'is-on' : ''} onClick={() => set('iskonto_tipi', 'oran')}>%</button>
              <button type="button" className={d.iskonto_tipi === 'tutar' ? 'is-on' : ''} onClick={() => set('iskonto_tipi', 'tutar')}>{paraBirimleri.find((x) => x.id === (d.para_birimi_id || 1))?.sembol || '₺'}</button>
            </div>
          </div>
        </div>
        <div className="pr-fl">
          <span className="pr-fl-lbl">Gramaj (gr)</span>
          <input data-t="gr" className="pr-in is-mini is-num" type="number" min="0" step="0.01" value={d.adet_gr} onChange={(e) => { const v = e.target.value; set('adet_gr', v !== '' && parseFloat(v) < 0 ? '0' : v); }} placeholder="0" aria-label="Gramaj" />
        </div>
      </td>

      <td className="pr-td-stock is-num">
        <div className="pr-stock-sw">
          <Switch on={d.inStock} onChange={(v) => set('inStock', v)} label="Stok Durumu" />
        </div>
        <div className="pr-fl">
          <span className="pr-fl-lbl">Miktar</span>
          {hasPack ? (
            <div className="pr-igroup is-sm">
              <input data-t="miktar" className="is-num" type="number" step="any" value={d.stok_miktari} onChange={(e) => set('stok_miktari', e.target.value)} placeholder="0" aria-label="Stok Miktarı" />
              <button type="button" className={`pr-igrp-tog${stokModu === 'koli' ? ' is-on' : ''}`} onClick={toggleStokModu} title="Adet / Koli girişi arasında geç">
                {stokModu === 'koli' ? pack.unit : 'Adet'}
              </button>
            </div>
          ) : (
            <input data-t="miktar" className="pr-in is-mini" type="number" step="0.01" value={d.stok_miktari} onChange={(e) => set('stok_miktari', e.target.value)} placeholder="0" aria-label="Stok Miktarı" />
          )}
        </div>
        {packCheck && (
          <div className={`pr-qty-hint${packCheck.exact ? '' : ' is-warn'}`} title={packCheck.warning || packCheck.summary}>
            {!packCheck.exact && <I.alert size={11} />}
            <span>{stokModu === 'koli' && packCheck.exact ? `= ${effectiveQty.toLocaleString('tr-TR')} Adet` : packCheck.summary}</span>
          </div>
        )}
      </td>

      <td className="pr-td-act">
        <div className="pr-edit-acts">
          <button type="button" data-t="savebtn" className="pr-editbtn is-save" onClick={save} disabled={saving} title="Kaydet (Enter)" aria-label="Kaydet">
            {saving ? <i className="pr-spin" /> : <I.check size={18} stroke={2.6} />}
          </button>
          <button type="button" data-t="cancelbtn" className="pr-editbtn is-cancel" onClick={onCancel} disabled={saving} title="Vazgeç (Esc)" aria-label="Vazgeç">
            <I.x size={17} stroke={2.4} />
          </button>
        </div>
        <div className="pr-act-desc">
          {descOpen && (
            <div className="pr-desc-fly">
              <div className="pr-fl">
                <span className="pr-fl-lbl">Açıklama</span>
                <input
                  ref={descRef}
                  data-t="acik"
                  className="pr-in is-mini"
                  value={d.aciklama}
                  onChange={(e) => set('aciklama', e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setDescOpen(false); } }}
                  placeholder="Kısa ürün açıklaması…"
                  aria-label="Açıklama"
                />
              </div>
            </div>
          )}
          <button
            type="button"
            className={`pr-descbtn${descOpen ? ' is-open' : ''}${d.aciklama.trim() ? ' has-val' : ''}`}
            onClick={() => setDescOpen((o) => !o)}
            aria-expanded={descOpen}
            title={descOpen ? 'Açıklamayı Kapat' : (d.aciklama.trim() ? `Açıklama: ${d.aciklama}` : 'Açıklama Ekle')}
            aria-label="Açıklama"
          >
            <I.alert size={16} />
          </button>
        </div>
      </td>
    </tr>
  );
}
