import { useEffect, useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import CategoryPicker from './CategoryPicker';
import Switch from './Switch';
import { OptionList, PopCell, SelectDropdown } from './cells';
import { I } from './icons';
import { COLS, calcStockPackCheck, fmtMoney, getPackInfo, leafCategories, numOrNull, resolveStockQty, sanitizeDecimal, sanitizeIskonto, validImg } from './helpers';

// Tab sırası: ad → fiyat/kdv → birim/çarpan → kategori/marka → iskonto/gramaj → stok → kodlar → ekle düğmesi
const TAB_ORDER = ['[data-add="name"]', '[data-add="price"]', '[data-t="cur"]', '[data-t="kdv"]', '[data-t="kdvd"]', '[data-t="birim"]', '[data-t="koli"]', '[data-cell="-1:10"]', '[data-cell="-1:11"]', '[data-t="isk"]', '[data-t="isktip"]', '[data-t="gr"]', '.pr-switch', '[data-t="miktar"]', '[data-t="kod"]', '[data-t="barkod"]', '[data-t="acik"]', '[data-t="addbtn"]'];

const blank = (units) => ({
  name: '', price: '', birim_id: units[0]?.id ?? null, categoryIds: [], image: '', imageFile: null, inStock: true, para_birimi_id: 1,
  marka_id: null, kdv: '', kdv_dahil: 1, stok_kodu: '', barkod: '', carpan: '1', adet_gr: '', stok_miktari: '', aciklama: '',
  iskonto_tipi: 'oran', iskonto_orani: '', stok_modu: 'adet',
});

// Tablonun en üstündeki sürekli görünen "Excel gibi" ekleme satırı
export default function AddRow({ paraBirimleri, catIndex, onAdded, notify }) {
  const { units, markalar, kdvOranlari, products, addProduct, addMarka, refetchProducts } = useData();
  const [d, setD] = useState(() => blank(units));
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

  useEffect(() => () => revokeBlob(), []);
  useEffect(() => { if (descOpen) descRef.current?.focus(); }, [descOpen]);

  const set = (k, v) => { setD((p) => ({ ...p, [k]: v })); setBad((b) => (b[k] ? { ...b, [k]: false } : b)); };
  const birimId = d.birim_id ?? units[0]?.id ?? '';
  const selectedUnitName = units.find((u) => u.id === birimId)?.name;
  const pack = getPackInfo(d.carpan, selectedUnitName);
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

  const reset = () => { revokeBlob(); setD(blank(units)); setBad({}); setDescOpen(false); requestAnimationFrame(() => nameRef.current?.focus()); };

  const add = async () => {
    if (saving) return;
    const price = parseFloat(d.price);
    const miss = { name: !d.name.trim(), price: d.price === '' || isNaN(price) };
    if (miss.name || miss.price) {
      setBad(miss);
      notify(miss.name ? 'Ürün adını yazın.' : 'Fiyatı yazın.', 'err');
      (miss.name ? nameRef.current : document.querySelector('[data-add="price"]'))?.focus();
      return;
    }
    setSaving(true);
    const prevMax = products.reduce((m, p) => Math.max(m, p.id), 0);
    const pb = paraBirimleri.find((x) => x.id === (d.para_birimi_id || 1));
    const kdvItem = d.kdv !== '' ? kdvOranlari.find((k) => parseFloat(k.oran) === parseFloat(d.kdv)) : null;
    const isk = d.iskonto_orani.trim();
    try {
      const res = await addProduct({
        name: d.name.trim(),
        price,
        birim_id: birimId || units[0]?.id || 1,
        unit: units.find((u) => u.id === birimId)?.name,
        categoryIds: d.categoryIds,
        image: d.image,
        imageFile: d.imageFile,
        inStock: d.inStock,
        para_birimi_id: d.para_birimi_id || 1,
        pbSembol: pb?.sembol || '₺',
        pbKisaAd: pb?.kisa_ad || 'TRY',
        pbKur: parseFloat(pb?.kur) || 1,
        marka_id: d.marka_id || null,
        kdv_orani: d.kdv === '' ? null : (kdvItem ? kdvItem.oran : parseFloat(d.kdv)),
        kdv_dahil: d.kdv === '' ? null : (d.kdv_dahil ? 1 : 0),
        stok_kodu: d.stok_kodu.trim() || null,
        barkod: d.barkod.trim() || null,
        carpan: numOrNull(d.carpan) > 0 ? numOrNull(d.carpan) : 1,
        adet_gr: numOrNull(d.adet_gr),
        stok_miktari: effectiveQty,
        aciklama: d.aciklama.trim() || null,
        iskonto_orani: isk ? (isk.includes('+') ? isk : parseFloat(isk)) : null,
        iskonto_tipi: isk ? d.iskonto_tipi : null,
      });
      if (res?.ok === false) {
        notify(res.status === 409 ? 'Bu stok kodu zaten kullanılıyor.' : (res.error || 'Ürün eklenemedi.'), 'err');
        setSaving(false);
        return;
      }
      await refetchProducts();
      onAdded(prevMax, packCheck && !packCheck.exact ? packCheck.warning : null);
      reset();
    } catch {
      notify('Ürün eklenemedi.', 'err');
    }
    setSaving(false);
  };

  const onKeyDown = (e) => {
    if (!e.currentTarget.contains(e.target)) return;
    if (e.key === 'Enter' && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) { e.preventDefault(); add(); }
    else if (e.key === 'Escape') { e.preventDefault(); reset(); }
    else if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      const list = TAB_ORDER.map((q) => e.currentTarget.querySelector(q)).filter(Boolean);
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
    setD((p) => ({ ...p, imageFile: file, image: url }));
    e.target.value = '';
  };

  const clearImage = () => {
    revokeBlob();
    setD((p) => ({ ...p, image: '', imageFile: null }));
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
    <tr className="pr-addrow" onKeyDown={onKeyDown} aria-label="Yeni ürün ekleme satırı">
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
          <input ref={nameRef} data-add="name" className={`pr-in is-name${bad.name ? ' is-bad' : ''}`} value={d.name} onChange={onName} placeholder="Yeni Ürün Adı…" aria-label="Yeni Ürün Adı" autoComplete="off" />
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
            <input data-add="price" className="is-num" inputMode="decimal" value={d.price} onChange={(e) => set('price', sanitizeDecimal(e.target.value))} placeholder="0,00" aria-label="Birim Fiyatı" />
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
              options={[{ value: '', label: 'Yok' }, ...kdvOranlari.map((k) => ({ value: String(parseFloat(k.oran)), label: `%${parseFloat(k.oran)}` }))]}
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
          <PopCell r={-1} c={COLS.cats} title="Kategoriler" width={340} asButton className="pr-addcat" display={<span><span>{catLabel}</span><I.chevDown size={14} /></span>}>
            {() => (
              <div className="pr-catpanel is-add"><CategoryPicker value={d.categoryIds} onChange={(v) => set('categoryIds', v)} catIndex={catIndex} startOpen /></div>
            )}
          </PopCell>
        </div>
        <div className="pr-fl">
          <span className="pr-fl-lbl">Marka</span>
          <PopCell r={-1} c={COLS.marka} title="Marka" width={240} asButton className="pr-addcat is-sm" display={<span><span>{selectedMarka ? selectedMarka.ad : 'Marka Yok'}</span><I.chevDown size={14} /></span>}>
            {({ close }) => (
              <OptionList
                searchable
                searchPlaceholder="Marka ara veya yeni yaz…"
                options={[{ value: '', label: 'Marka Yok' }, ...markalar.map((m) => ({ value: m.id, label: m.ad }))]}
                value={d.marka_id || ''}
                onPick={(v) => { set('marka_id', v === '' ? null : v); close(); }}
                onCreate={async (name) => {
                  const r = await addMarka(name);
                  if (r?.ok) { set('marka_id', r.id); close(); } else notify('Marka eklenemedi.', 'err');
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
        <button type="button" data-t="addbtn" className="pr-addbtn" onClick={add} disabled={saving} title="Ürünü ekle (Enter)" aria-label="Ürünü ekle">
          {saving ? <i className="pr-spin" /> : <I.plus size={22} stroke={2.4} />}
        </button>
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
