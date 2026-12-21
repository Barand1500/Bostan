import { useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import Layer from './Layer';
import Switch from './Switch';
import CategoryPicker from './CategoryPicker';
import { SelectDropdown } from './cells';
import PriceRowEditor from './PriceRowEditor';
import { I } from './icons';
import { fmtDateTime, fmtMoney, isDahil, numOrNull, sanitizeDecimal, sanitizeIskonto, validImg } from './helpers';

function initialDraft(p, units, kdvOranlari) {
  if (!p) {
    return {
      name: '', price: '', birim_id: units[0]?.id ?? null, carpan: '1', categoryIds: [], image: '', imageFile: null, inStock: true,
      para_birimi_id: 1, marka_id: null, kdv: '', kdv_dahil: 1, stok_kodu: '', barkod: '', adet_gr: '',
      stok_miktari: '', aciklama: '', iskonto_tipi: 'oran', iskonto_orani: '',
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
  };
}

export default function ProductDrawer({ product, defaultListId, paraBirimleri, catIndex, onClose, onDelete, onPriceRowsChanged, onAskDelete, notify, onSaved }) {
  const { units, markalar, kdvOranlari, addProduct, addMarka, updateProduct, refetchProducts } = useData();
  const isNew = !product;
  const [d, setD] = useState(() => initialDraft(product, units, kdvOranlari));
  const [imgChanged, setImgChanged] = useState(false);
  const [more, setMore] = useState(() => !isNew && !!(product.stokKodu || product.barkod || (product.carpan && product.carpan !== 1) || product.adetGr != null || product.kdvOrani != null || product.iskontoOrani != null));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const fileRef = useRef(null);

  const set = (k, v) => { setD((p) => ({ ...p, [k]: v })); setError(''); };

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
    setD((p) => ({ ...p, imageFile: file, image: URL.createObjectURL(file) }));
    setImgChanged(true);
    e.target.value = '';
  };

  const clearImage = () => { setD((p) => ({ ...p, image: '', imageFile: null })); setImgChanged(true); };

  const kdvOptions = (() => {
    const list = kdvOranlari.map((k) => String(parseFloat(k.oran)));
    if (d.kdv !== '' && !list.includes(d.kdv)) list.push(d.kdv);
    return list;
  })();

  const save = async (e) => {
    e?.preventDefault();
    if (saving) return;
    const price = parseFloat(d.price);
    if (!d.name.trim()) { setError('Ürün adı boş bırakılamaz.'); return; }
    if (d.price === '' || isNaN(price)) { setError('Lütfen geçerli bir fiyat girin.'); return; }
    setSaving(true);
    try {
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
        stok_miktari: numOrNull(d.stok_miktari),
        aciklama: d.aciklama.trim() || null,
      };
      if (isNew) {
        await addProduct({
          ...common,
          image: d.image,
          imageFile: d.imageFile,
          pbKur: parseFloat(pb?.kur) || 1,
          iskonto_orani: iskStr ? (iskStr.includes('+') ? iskStr : parseFloat(iskStr)) : null,
          iskonto_tipi: iskStr ? d.iskonto_tipi : null,
        });
        await refetchProducts();
      } else {
        const res = await updateProduct(product.id, {
          ...common,
          iskonto_orani: iskStr || null,
          iskonto_tipi: iskStr ? d.iskonto_tipi : null,
          ...(imgChanged ? { image: d.image, ...(d.imageFile ? { imageFile: d.imageFile } : {}) } : {}),
        });
        if (res?.status === 409) { setError('Bu stok kodu zaten başka bir üründe kullanılıyor.'); setSaving(false); return; }
      }
      onSaved?.(isNew);
      onClose();
    } catch {
      setError('Kaydedilemedi. Lütfen tekrar deneyin.');
      setSaving(false);
    }
  };

  const created = !isNew ? fmtDateTime(product.createdAt) : null;

  return (
    <Layer variant="drawer" onClose={onClose}>
      <form className="pr-drawer" onSubmit={save} role="dialog" aria-modal="true" aria-label={isNew ? 'Yeni ürün' : 'Ürünü düzenle'}>
        <div className="adm-grip" />
        <div className="pr-drawer-head">
          <div>
            <h2>{isNew ? 'Yeni ürün' : 'Ürünü düzenle'}</h2>
            <p>{isNew ? 'Gerekli bilgileri girin, gerisi isteğe bağlı' : (product.stokKodu ? `Stok kodu ${product.stokKodu}` : 'Bilgileri güncelleyin')}</p>
          </div>
          <button type="button" className="adm-x" onClick={onClose} aria-label="Kapat"><I.x size={18} /></button>
        </div>

        <div className="pr-drawer-body">
          <div className="pr-top2">
            <div className="pr-photo">
              <button type="button" className={`pr-photo-tile${validImg(d.image) ? ' has-img' : ''}`} onClick={() => fileRef.current?.click()} aria-label="Görsel seç">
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
                <span>Ürün adı</span>
                <input autoFocus={isNew} value={d.name} onChange={onName} placeholder="Örn. DOMATES" />
              </label>
              <div className="pr-price-row">
                <label className="pr-field">
                  <span>Birim Fiyatı</span>
                  <input inputMode="decimal" value={d.price} onChange={(e) => set('price', sanitizeDecimal(e.target.value))} placeholder="0,00" />
                  {(() => {
                    const pr = parseFloat(d.price);
                    const cp = parseFloat(d.carpan);
                    const pb = paraBirimleri.find((x) => x.id === (d.para_birimi_id || 1));
                    if (Number.isFinite(pr) && pr > 0 && Number.isFinite(cp) && cp > 1) {
                      return <small className="pr-field-hint">Çarpanlı (×{cp}): <b>{fmtMoney(pr * cp, pb?.sembol)}</b></small>;
                    }
                    return null;
                  })()}
                </label>
                {paraBirimleri.length > 1 && (
                  <div className="pr-field is-short">
                    <span>Para birimi</span>
                    <SelectDropdown
                      value={d.para_birimi_id}
                      onChange={(v) => set('para_birimi_id', parseInt(v, 10))}
                      options={paraBirimleri.map((pb) => ({ value: pb.id, label: `${pb.sembol} ${pb.kisa_ad}` }))}
                      minWidth={140}
                      ariaLabel="Para birimi"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="pr-grid-2">
            <div className="pr-field">
              <span>Birim</span>
              <SelectDropdown
                value={d.birim_id ?? ''}
                onChange={(v) => set('birim_id', parseInt(v, 10))}
                options={units.map((u) => ({ value: u.id, label: u.name }))}
                minWidth={160}
                ariaLabel="Birim"
              />
            </div>
            <div className="pr-field">
              <span>Stok durumu</span>
              <div className="pr-stockbox">
                <Switch on={d.inStock} onChange={(v) => set('inStock', v)} label="Stok durumu" onText="Stokta var" offText="Stokta yok" />
              </div>
            </div>
          </div>

          <div className="pr-field">
            <span>Kategoriler</span>
            <CategoryPicker value={d.categoryIds} onChange={(v) => set('categoryIds', v)} catIndex={catIndex} />
          </div>

          <div className="pr-grid-2">
            <div className="pr-field">
              <span>Marka</span>
              <SelectDropdown
                value={d.marka_id || ''}
                options={[{ value: '', label: 'Marka yok' }, ...markalar.map((m) => ({ value: m.id, label: m.ad }))]}
                onChange={(v) => set('marka_id', v === '' ? null : v)}
                placeholder="Marka yok"
                searchable
                searchPlaceholder="Marka ara veya yeni yaz…"
                ariaLabel="Marka"
                onCreate={async (name) => { const r = await addMarka(name); return r?.ok ? r.id : null; }}
              />
            </div>
            <label className="pr-field">
              <span>Stok miktarı <i>isteğe bağlı</i></span>
              <input type="number" step="0.01" value={d.stok_miktari} onChange={(e) => set('stok_miktari', e.target.value)} placeholder="0" />
            </label>
          </div>

          <label className="pr-field">
            <span>Açıklama <i>isteğe bağlı</i></span>
            <textarea rows={2} value={d.aciklama} onChange={(e) => set('aciklama', e.target.value)} placeholder="Müşterilerin göreceği kısa not" />
          </label>

          <button type="button" className={`pr-more${more ? ' is-open' : ''}`} onClick={() => setMore((m) => !m)} aria-expanded={more}>
            <span><b>Daha fazla alan</b><small>Stok kodu, barkod, ambalaj, KDV, iskonto</small></span>
            <I.chevDown size={18} />
          </button>

          {more && (
            <div className="pr-more-body">
              <div className="pr-grid-2">
                <label className="pr-field"><span>Stok kodu</span><input value={d.stok_kodu} onChange={(e) => set('stok_kodu', e.target.value)} placeholder="BK-100" /></label>
                <label className="pr-field"><span>Barkod</span><input value={d.barkod} onChange={(e) => set('barkod', e.target.value)} placeholder="869…" /></label>
              </div>
              <div className="pr-grid-2">
                <label className="pr-field"><span>Çarpan</span><input type="number" min="0.0001" step="any" value={d.carpan} onChange={(e) => set('carpan', e.target.value)} placeholder="1" /></label>
                <label className="pr-field"><span>Gramaj (gr)</span><input type="number" min="0" step="0.01" value={d.adet_gr} onChange={(e) => set('adet_gr', e.target.value)} placeholder="250" /></label>
              </div>
              <div className="pr-grid-2">
                <div className="pr-field">
                  <span>KDV oranı</span>
                  <SelectDropdown
                    value={d.kdv}
                    onChange={(v) => set('kdv', v)}
                    options={[{ value: '', label: 'KDV yok' }, ...kdvOptions.map((k) => ({ value: k, label: `%${k}` }))]}
                    placeholder="KDV yok"
                    minWidth={140}
                    ariaLabel="KDV oranı"
                  />
                </div>
                <div className="pr-field">
                  <span>KDV durumu</span>
                  <div className={`pr-seg is-fill${d.kdv === '' ? ' is-disabled' : ''}`} role="group" aria-label="KDV durumu">
                    <button type="button" disabled={d.kdv === ''} className={d.kdv !== '' && d.kdv_dahil ? 'is-on' : ''} onClick={() => set('kdv_dahil', 1)}>Dahil</button>
                    <button type="button" disabled={d.kdv === ''} className={d.kdv !== '' && !d.kdv_dahil ? 'is-on' : ''} onClick={() => set('kdv_dahil', 0)}>Hariç</button>
                  </div>
                </div>
              </div>
              <div className="pr-field">
                <span>İskonto <i>"20+10" gibi bileşik de yazılabilir</i></span>
                <div className="pr-isk">
                  <div className="pr-seg" role="group" aria-label="İskonto türü">
                    <button type="button" className={d.iskonto_tipi === 'oran' ? 'is-on' : ''} onClick={() => set('iskonto_tipi', 'oran')}>% Oran</button>
                    <button type="button" className={d.iskonto_tipi === 'tutar' ? 'is-on' : ''} onClick={() => set('iskonto_tipi', 'tutar')}>Tutar</button>
                  </div>
                  <input value={d.iskonto_orani} onChange={(e) => set('iskonto_orani', sanitizeIskonto(e.target.value))} placeholder={d.iskonto_tipi === 'oran' ? 'Örn. 10' : 'Örn. 5'} aria-label="İskonto değeri" />
                </div>
              </div>
            </div>
          )}

          {!isNew && (
            <PriceRowEditor
              urunId={product.id}
              listId={defaultListId || 'varsayilan'}
              rows={product.fiyatlar || []}
              paraBirimleri={paraBirimleri}
              onChanged={onPriceRowsChanged || refetchProducts}
              onAskDelete={onAskDelete}
              notify={notify}
              protectLastRow
              title="Varsayılan birim / fiyat satırları"
            />
          )}

          {!isNew && (
            <dl className="pr-dates">
              <div><dt>Eklenme</dt><dd>{created || '—'}</dd></div>
              <div><dt>Bilgi güncelleme</dt><dd>{fmtDateTime(product.lastInfoChange) || 'Değişmedi'}</dd></div>
              <div><dt>Fiyat güncelleme</dt><dd>{fmtDateTime(product.lastPriceChange) || 'Değişmedi'}</dd></div>
            </dl>
          )}
        </div>

        <div className="pr-drawer-foot">
          {error && <div className="adm-note is-err" role="alert"><I.alert size={18} />{error}</div>}
          <div className="pr-foot-row">
            {!isNew && (
              <button type="button" className="pr-trash" onClick={() => onDelete(product)} title="Ürünü sil" aria-label="Ürünü sil"><I.trash size={20} /></button>
            )}
            <button type="button" className="adm-btn is-ghost" onClick={onClose}>Vazgeç</button>
            <button type="submit" className="adm-btn" disabled={saving}>{saving ? 'Kaydediliyor…' : isNew ? 'Ürünü ekle' : 'Kaydet'}</button>
          </div>
        </div>
      </form>
    </Layer>
  );
}
