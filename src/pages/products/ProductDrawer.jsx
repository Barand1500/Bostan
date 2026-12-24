import { useEffect, useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import Layer from './Layer';
import Switch from './Switch';
import CategoryPicker from './CategoryPicker';
import { PopCell, SelectDropdown } from './cells';
import PriceRowEditor from './PriceRowEditor';
import { I } from './icons';
import { calcStockPackCheck, getPackInfo, isDahil, leafCategories, numOrNull, resolveStockQty, sanitizeDecimal, sanitizeIskonto, validImg } from './helpers';

function initialDraft(p, units, kdvOranlari) {
  if (!p) {
    return {
      name: '', price: '', birim_id: units[0]?.id ?? null, carpan: '1', categoryIds: [], image: '', imageFile: null, inStock: true,
      para_birimi_id: 1, marka_id: null, kdv: '', kdv_dahil: 1, stok_kodu: '', barkod: '', adet_gr: '',
      stok_miktari: '', aciklama: '', iskonto_tipi: 'oran', iskonto_orani: '', stok_modu: 'adet',
    };
  }
  const hasKdv = p.kdvOrani !== null && p.kdvOrani !== undefined;
  const kdvItem = hasKdv ? kdvOranlari.find((k) => parseFloat(k.oran) === parseFloat(p.kdvOrani)) : null;
  return {
    name: p.name || '',
    price: String(p.price ?? ''),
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
    adet_gr: p.adetGr ?? '',
    stok_miktari: p.stokMiktari ?? '',
    aciklama: p.aciklama || '',
    iskonto_tipi: p.iskontoTipi || 'oran',
    iskonto_orani: p.iskontoOrani != null ? String(p.iskontoOrani) : '',
    stok_modu: 'adet',
  };
}

export default function ProductDrawer({ product, defaultListId, paraBirimleri, catIndex, onClose, onDelete, onPriceRowsChanged, onAskDelete, notify, onSaved }) {
  const { units, markalar, kdvOranlari, addProduct, addMarka, updateProduct, refetchProducts } = useData();
  const isNew = !product;
  const [d, setD] = useState(() => initialDraft(product, units, kdvOranlari));
  const [imgChanged, setImgChanged] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const fileRef = useRef(null);
  const priceRowRef = useRef(null);
  const outerDirtyRef = useRef(false);
  const syncAfterPriceRowRef = useRef(false);

  useEffect(() => {
    if (isNew || !product || !syncAfterPriceRowRef.current) return;
    syncAfterPriceRowRef.current = false;
    const fresh = initialDraft(product, units, kdvOranlari);
    setD((prev) => ({
      ...prev,
      price: fresh.price,
      birim_id: fresh.birim_id,
      carpan: fresh.carpan,
      para_birimi_id: fresh.para_birimi_id,
      kdv: fresh.kdv,
      kdv_dahil: fresh.kdv_dahil,
      barkod: fresh.barkod,
      adet_gr: fresh.adet_gr,
      iskonto_orani: fresh.iskonto_orani,
      iskonto_tipi: fresh.iskonto_tipi,
    }));
  }, [isNew, product, units, kdvOranlari]);

  const set = (k, v) => { outerDirtyRef.current = true; setD((p) => ({ ...p, [k]: v })); setError(''); };

  const selectedUnitName = units.find((u) => u.id === d.birim_id)?.name;
  const selectedCats = leafCategories(d.categoryIds || [], catIndex.byId);
  const catLabel = selectedCats.length === 0
    ? 'Kategori Seç'
    : selectedCats.length === 1
      ? selectedCats[0].name
      : `${selectedCats[0].name} +${selectedCats.length - 1}`;
  const activePb = paraBirimleri.find((x) => x.id === (d.para_birimi_id || 1));
  const activePbSembol = activePb?.sembol || '₺';
  const pack = getPackInfo(d.carpan, selectedUnitName, product?.fiyatlar);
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
    outerDirtyRef.current = true;
    setD((prev) => ({ ...prev, stok_modu: next, stok_miktari: nextVal }));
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
    outerDirtyRef.current = true;
    setD((p) => ({ ...p, imageFile: file, image: URL.createObjectURL(file) }));
    setImgChanged(true);
    e.target.value = '';
  };

  const clearImage = () => { outerDirtyRef.current = true; setD((p) => ({ ...p, image: '', imageFile: null })); setImgChanged(true); };

  const kdvOptions = (() => {
    const list = kdvOranlari.map((k) => String(parseFloat(k.oran)));
    if (d.kdv !== '' && !list.includes(d.kdv)) list.push(d.kdv);
    return list;
  })();

  const save = async (e) => {
    e?.preventDefault();
    if (saving) return;
    const variantOpen = !isNew && !!priceRowRef.current?.isOpen();

    if (variantOpen && !outerDirtyRef.current) {
      setSaving(true);
      setError('');
      const vRes = await priceRowRef.current.save({ skipNotify: true });
      if (!vRes?.ok) {
        setError(vRes?.error || 'Fiyat satırı kaydedilemedi.');
        setSaving(false);
        return;
      }
      notify?.('Fiyat kaydedildi.');
      onClose();
      return;
    }

    const price = parseFloat(d.price);
    if (!d.name.trim()) { setError('Ürün adı boş bırakılamaz.'); return; }
    if (d.price === '' || isNaN(price)) { setError('Lütfen geçerli bir fiyat girin.'); return; }
    setSaving(true);
    try {
      let variantRes = null;
      if (variantOpen) {
        variantRes = await priceRowRef.current.save({ skipNotify: true, skipRefresh: true });
        if (!variantRes?.ok) {
          setError(variantRes?.error || 'Fiyat satırı kaydedilemedi.');
          setSaving(false);
          return;
        }
      }
      const pb = paraBirimleri.find((x) => x.id === (d.para_birimi_id || 1));
      const kdvItem = d.kdv !== '' ? kdvOranlari.find((k) => parseFloat(k.oran) === parseFloat(d.kdv)) : null;
      const kdvOran = d.kdv === '' ? null : (kdvItem ? kdvItem.oran : parseFloat(d.kdv));
      const iskStr = d.iskonto_orani.trim();
      const common = {
        name: d.name.trim(),
        price,
        birim_id: d.birim_id || units[0]?.id || 1,
        unit: units.find((u) => u.id === d.birim_id)?.name,
        categoryIds: d.categoryIds,
        inStock: d.inStock,
        para_birimi_id: d.para_birimi_id || 1,
        pbSembol: pb?.sembol || '₺',
        pbKisaAd: pb?.kisa_ad || 'TRY',
        marka_id: d.marka_id || null,
        kdv_orani: kdvOran,
        kdv_dahil: d.kdv === '' ? null : (d.kdv_dahil ? 1 : 0),
        stok_kodu: d.stok_kodu.trim() || null,
        barkod: d.barkod.trim() || null,
        carpan: numOrNull(d.carpan) > 0 ? numOrNull(d.carpan) : 1,
        adet_gr: numOrNull(d.adet_gr),
        stok_miktari: effectiveQty,
        aciklama: d.aciklama.trim() || null,
      };
      let saveIskOrani = iskStr || null;
      let saveIskTipi = iskStr ? d.iskonto_tipi : null;
      if (variantRes?.editedPrimary && variantRes.savedBody) {
        const vb = variantRes.savedBody;
        const vPb = paraBirimleri.find((x) => x.id === (vb.para_birimi_id || 1));
        const vKdv = vb.kdv_oran_id ? kdvOranlari.find((k) => Number(k.id) === Number(vb.kdv_oran_id)) : null;
        common.price = vb.fiyat;
        common.birim_id = vb.birim_id;
        common.unit = units.find((u) => u.id === vb.birim_id)?.name;
        common.para_birimi_id = vb.para_birimi_id || 1;
        common.pbSembol = vPb?.sembol || '₺';
        common.pbKisaAd = vPb?.kisa_ad || 'TRY';
        common.kdv_orani = vKdv ? vKdv.oran : null;
        common.kdv_dahil = vKdv ? (vb.kdv_dahil != null ? Number(vb.kdv_dahil) : 1) : null;
        common.barkod = vb.barkod;
        common.carpan = vb.carpan;
        common.adet_gr = vb.adet_gr;
        saveIskOrani = vb.iskonto_orani;
        saveIskTipi = vb.iskonto_tipi;
      }
      if (isNew) {
        const res = await addProduct({
          ...common,
          image: d.image,
          imageFile: d.imageFile,
          pbKur: parseFloat(pb?.kur) || 1,
          iskonto_orani: iskStr ? (iskStr.includes('+') ? iskStr : parseFloat(iskStr)) : null,
          iskonto_tipi: iskStr ? d.iskonto_tipi : null,
        });
        if (res?.ok === false) {
          setError(res.status === 409 ? 'Bu stok kodu zaten kullanılıyor.' : (res.error || 'Ürün eklenemedi.'));
          setSaving(false);
          return;
        }
        await refetchProducts();
      } else {
        const res = await updateProduct(product.id, {
          ...common,
          iskonto_orani: saveIskOrani,
          iskonto_tipi: saveIskTipi,
          ...(imgChanged ? { image: d.image, ...(d.imageFile ? { imageFile: d.imageFile } : {}) } : {}),
        });
        if (res?.status === 409) { setError('Bu stok kodu zaten başka bir üründe kullanılıyor.'); setSaving(false); return; }
        if (res?.ok === false) { setError(res.error || 'Kaydedilemedi. Lütfen tekrar deneyin.'); setSaving(false); return; }
        if (variantOpen) await refetchProducts();
      }
      if (packCheck && !packCheck.exact) notify?.(packCheck.warning, 'warn');
      else onSaved?.(isNew);
      onClose();
    } catch {
      setError('Kaydedilemedi. Lütfen tekrar deneyin.');
      setSaving(false);
    }
  };

  return (
    <Layer variant="drawer" onClose={onClose}>
      <form className="pr-drawer" onSubmit={save} role="dialog" aria-modal="true" aria-label={isNew ? 'Yeni Ürün' : 'Ürünü Düzenle'}>
        <div className="adm-grip" />
        <div className="pr-drawer-head">
          <div>
            <h2>{isNew ? 'Yeni Ürün' : 'Ürünü Düzenle'}</h2>
            <p>{isNew ? 'Gerekli bilgileri girin, gerisi isteğe bağlı' : (product.stokKodu ? `Stok Kodu: ${product.stokKodu}` : 'Bilgileri güncelleyin')}</p>
          </div>
          <button type="button" className="adm-x" onClick={onClose} aria-label="Kapat"><I.x size={18} /></button>
        </div>

        <div className="pr-drawer-body">
          <div className="pr-top2">
            <div className="pr-photo">
              <button type="button" className={`pr-photo-tile${validImg(d.image) ? ' has-img' : ''}`} onClick={() => fileRef.current?.click()} aria-label="Görsel Seç">
                {validImg(d.image) ? <img src={d.image} alt="" /> : <><I.camera size={26} stroke={1.6} /><span>Görsel</span></>}
              </button>
              <input ref={fileRef} type="file" hidden accept="image/*" onChange={pickImage} />
              {validImg(d.image) && (
                <div className="pr-photo-act">
                  <button type="button" onClick={() => fileRef.current?.click()}>Değiştir</button>
                  <button type="button" className="is-danger" onClick={clearImage}>Kaldır</button>
                </div>
              )}
            </div>
            <div className="pr-top2-fields">
              <label className="pr-field">
                <span>Ürün Adı</span>
                <input autoFocus={isNew} value={d.name} onChange={onName} placeholder="Örn. DOMATES" />
              </label>
              <div className="pr-grid-2 is-tight">
                <label className="pr-field">
                  <span>Stok Kodu</span>
                  <input value={d.stok_kodu} onChange={(e) => set('stok_kodu', e.target.value)} placeholder="Stok Kodu" />
                </label>
                <label className="pr-field">
                  <span>Barkod</span>
                  <input value={d.barkod} onChange={(e) => set('barkod', e.target.value)} placeholder="Barkod" />
                </label>
              </div>
            </div>
          </div>

          <div className="pr-grid-2 is-keep">
            <div className="pr-field">
              <span>Fiyat</span>
              <div className="pr-igroup is-lg">
                <input className="is-num" inputMode="decimal" value={d.price} onChange={(e) => set('price', sanitizeDecimal(e.target.value))} placeholder="0,00" aria-label="Birim Fiyatı" />
                {paraBirimleri.length > 1 ? (
                  <SelectDropdown
                    className="is-grp"
                    value={d.para_birimi_id}
                    onChange={(v) => set('para_birimi_id', parseInt(v, 10))}
                    options={paraBirimleri.map((pb) => ({ value: pb.id, label: `${pb.sembol} ${pb.kisa_ad}` }))}
                    minWidth={120}
                    ariaLabel="Para Birimi"
                  />
                ) : (
                  <span className="pr-igrp-suf">{activePbSembol}</span>
                )}
              </div>
            </div>
            <div className="pr-field">
              <span>KDV</span>
              <div className="pr-igroup is-lg">
                <SelectDropdown
                  className="is-grp is-grow"
                  value={d.kdv}
                  onChange={(v) => set('kdv', v)}
                  options={[{ value: '', label: 'Yok' }, ...kdvOptions.map((k) => ({ value: k, label: `%${k}` }))]}
                  placeholder="Yok"
                  minWidth={110}
                  ariaLabel="KDV Oranı"
                />
                <div className={`pr-igrp-seg${d.kdv === '' ? ' is-disabled' : ''}`} role="group" aria-label="KDV Durumu">
                  <button type="button" disabled={d.kdv === ''} title="Dahil" aria-label="KDV Dahil" className={d.kdv !== '' && d.kdv_dahil ? 'is-on' : ''} onClick={() => set('kdv_dahil', 1)}>D</button>
                  <button type="button" disabled={d.kdv === ''} title="Hariç" aria-label="KDV Hariç" className={d.kdv !== '' && !d.kdv_dahil ? 'is-on' : ''} onClick={() => set('kdv_dahil', 0)}>H</button>
                </div>
              </div>
            </div>
          </div>

          <div className="pr-grid-2 is-keep">
            <div className="pr-field">
              <span>Birim</span>
              <SelectDropdown
                value={d.birim_id ?? ''}
                onChange={(v) => set('birim_id', parseInt(v, 10))}
                options={units.map((u) => ({ value: u.id, label: u.name }))}
                minWidth={140}
                ariaLabel="Birim"
              />
            </div>
            <label className="pr-field">
              <span>Çarpan</span>
              <input className="is-num" type="number" min="0.0001" step="any" value={d.carpan} onChange={(e) => set('carpan', e.target.value)} placeholder="1" />
            </label>
          </div>

          <div className="pr-grid-2 is-keep">
            <div className="pr-field">
              <span>Kategoriler</span>
              <PopCell
                r={-1}
                c={-1}
                title="Kategoriler"
                width={320}
                maxHeight={380}
                asButton
                className={`pr-addcat pr-drawercat${selectedCats.length === 0 ? ' is-empty' : ''}`}
                display={<span><span>{catLabel}</span><I.chevDown size={15} className="pr-caret" /></span>}
              >
                {({ close }) => (
                  <div className="pr-catpanel is-add">
                    <CategoryPicker value={d.categoryIds} onChange={(v) => set('categoryIds', v)} catIndex={catIndex} startOpen />
                    <div className="pr-pop-foot">
                      <span>{d.categoryIds.length} seçili</span>
                      <button type="button" className="adm-btn pr-btn-sm" onClick={() => close()}>Tamam</button>
                    </div>
                  </div>
                )}
              </PopCell>
            </div>

            <div className="pr-field">
              <span>Marka</span>
              <SelectDropdown
                value={d.marka_id || ''}
                options={[{ value: '', label: 'Marka Yok' }, ...markalar.map((m) => ({ value: m.id, label: m.ad }))]}
                onChange={(v) => set('marka_id', v === '' ? null : v)}
                placeholder="Marka Yok"
                searchable
                searchPlaceholder="Marka ara veya yeni yaz…"
                ariaLabel="Marka"
                onCreate={async (name) => { const r = await addMarka(name); return r?.ok ? r.id : null; }}
              />
            </div>
          </div>

          <div className="pr-grid-2 is-keep">
            <div className="pr-field">
              <span>İskonto</span>
              <div className="pr-igroup is-lg">
                <input className="is-num" value={d.iskonto_orani} onChange={(e) => set('iskonto_orani', sanitizeIskonto(e.target.value))} placeholder="0" aria-label="İskonto Değeri" />
                <div className="pr-igrp-seg" role="group" aria-label="İskonto Türü">
                  <button type="button" className={d.iskonto_tipi === 'oran' ? 'is-on' : ''} onClick={() => set('iskonto_tipi', 'oran')}>%</button>
                  <button type="button" className={d.iskonto_tipi === 'tutar' ? 'is-on' : ''} onClick={() => set('iskonto_tipi', 'tutar')}>{activePbSembol}</button>
                </div>
              </div>
            </div>
            <label className="pr-field">
              <span>Gramaj (gr)</span>
              <input className="is-num" type="number" min="0" step="0.01" value={d.adet_gr} onChange={(e) => set('adet_gr', e.target.value)} placeholder="0" />
            </label>
          </div>

          <div className="pr-stock-row">
            <div className="pr-grid-2 is-keep">
              <div className="pr-field">
                <span>Stok Durumu</span>
                <div className="pr-stockbox">
                  <Switch on={d.inStock} onChange={(v) => set('inStock', v)} label="Stok Durumu" onText="Var" offText="Yok" />
                </div>
              </div>
              <div className="pr-field">
                <span>Miktar</span>
                {hasPack ? (
                  <div className="pr-igroup is-lg">
                    <input className="is-num" type="number" step="any" value={d.stok_miktari} onChange={(e) => set('stok_miktari', e.target.value)} placeholder="0" aria-label="Stok Miktarı" />
                    <button type="button" className={`pr-igrp-tog${stokModu === 'koli' ? ' is-on' : ''}`} onClick={toggleStokModu} title="Adet / Koli girişi arasında geç">
                      {stokModu === 'koli' ? pack.unit : 'Adet'}
                    </button>
                  </div>
                ) : (
                  <input className="is-num" type="number" step="any" value={d.stok_miktari} onChange={(e) => set('stok_miktari', e.target.value)} placeholder="0" />
                )}
              </div>
            </div>
            {packCheck && (
              <div className={`pr-qty-hint${packCheck.exact ? '' : ' is-warn'}`} style={{ justifyContent: 'flex-start', marginTop: 6 }}>
                {!packCheck.exact && <I.alert size={12} />}
                <span>
                  {stokModu === 'koli'
                    ? `= ${effectiveQty.toLocaleString('tr-TR')} Adet${packCheck.exact ? '' : ` · ${packCheck.summary}`}`
                    : packCheck.warning || packCheck.summary}
                </span>
              </div>
            )}
          </div>

          <label className="pr-field">
            <span>Açıklama</span>
            <textarea rows={2} value={d.aciklama} onChange={(e) => set('aciklama', e.target.value)} placeholder="Müşterilerin göreceği kısa not" />
          </label>

          {!isNew && (
            <PriceRowEditor
              urunId={product.id}
              listId={defaultListId || 'varsayilan'}
              rows={product.fiyatlar || []}
              product={product}
              paraBirimleri={paraBirimleri}
              onChanged={async () => {
                syncAfterPriceRowRef.current = true;
                await (onPriceRowsChanged || refetchProducts)();
              }}
              onAskDelete={onAskDelete}
              notify={notify}
              protectLastRow
              hideActions
              editorRef={priceRowRef}
              title="Birim ve Fiyat Satırları"
            />
          )}
        </div>

        <div className="pr-drawer-foot">
          {error && <div className="adm-note is-err" role="alert"><I.alert size={18} />{error}</div>}
          <div className="pr-foot-row">
            {!isNew && (
              <button type="button" className="pr-trash" onClick={() => onDelete(product)} title="Ürünü sil" aria-label="Ürünü sil"><I.trash size={20} /></button>
            )}
            <button type="button" className="adm-btn is-ghost" onClick={onClose}>Vazgeç</button>
            <button type="submit" className="adm-btn" disabled={saving}>{saving ? 'Kaydediliyor…' : isNew ? 'Ürünü Ekle' : 'Kaydet'}</button>
          </div>
        </div>
      </form>
    </Layer>
  );
}
