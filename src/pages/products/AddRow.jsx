import { useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import CategoryPicker from './CategoryPicker';
import Switch from './Switch';
import { PopCell } from './cells';
import { I } from './icons';
import { COLS, numOrNull, sanitizeDecimal, sanitizeIskonto, validImg } from './helpers';

// Tab sırası: ad → fiyat → ... → stok miktarı → (isteğe bağlı kodlar) → ekle düğmesi
const TAB_ORDER = ['[data-add="name"]', '[data-add="price"]', '[data-t="cur"]', '[data-t="kdv"]', '[data-t="kdvd"]', '[data-t="birim"]', '[data-t="koli"]', '[data-t="gr"]', '[data-cell="-1:10"]', '[data-t="marka"]', '[data-t="isktip"]', '[data-t="isk"]', '.pr-switch', '[data-t="miktar"]', '[data-t="kod"]', '[data-t="barkod"]', '[data-t="acik"]', '[data-t="addbtn"]'];

const blank = (units) => ({
  name: '', price: '', birim_id: units[0]?.id ?? null, categoryIds: [], image: '', imageFile: null, inStock: true, para_birimi_id: 1,
  marka_id: null, kdv: '', kdv_dahil: 1, stok_kodu: '', barkod: '', koli_ici_adet: '', adet_gr: '', stok_miktari: '', aciklama: '',
  iskonto_tipi: 'oran', iskonto_orani: '',
});

// Tablonun en üstündeki sürekli görünen "Excel gibi" ekleme satırı
export default function AddRow({ paraBirimleri, catIndex, onAdded, notify }) {
  const { units, markalar, kdvOranlari, products, addProduct, refetchProducts } = useData();
  const [d, setD] = useState(() => blank(units));
  const [bad, setBad] = useState({});
  const [saving, setSaving] = useState(false);
  const nameRef = useRef(null);
  const fileRef = useRef(null);

  const set = (k, v) => { setD((p) => ({ ...p, [k]: v })); setBad((b) => (b[k] ? { ...b, [k]: false } : b)); };
  const birimId = d.birim_id ?? units[0]?.id ?? '';

  const reset = () => { setD(blank(units)); setBad({}); requestAnimationFrame(() => nameRef.current?.focus()); };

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
      await addProduct({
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
        koli_ici_adet: numOrNull(d.koli_ici_adet),
        adet_gr: numOrNull(d.adet_gr),
        stok_miktari: numOrNull(d.stok_miktari),
        aciklama: d.aciklama.trim() || null,
        iskonto_orani: isk ? (isk.includes('+') ? isk : parseFloat(isk)) : null,
        iskonto_tipi: isk ? d.iskonto_tipi : null,
      });
      await refetchProducts();
      onAdded(prevMax);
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
    setD((p) => ({ ...p, imageFile: file, image: URL.createObjectURL(file) }));
    e.target.value = '';
  };

  const catCount = d.categoryIds.length;

  return (
    <tr className="pr-addrow" onKeyDown={onKeyDown} aria-label="Yeni ürün ekleme satırı">
      <td className="pr-td-img">
        <input ref={fileRef} type="file" hidden accept="image/*" onChange={pickImage} />
        <div className="pr-imgcell">
          <button type="button" className={`pr-addimg${validImg(d.image) ? ' has-img' : ''}`} onClick={() => (validImg(d.image) ? setD((p) => ({ ...p, image: '', imageFile: null })) : fileRef.current?.click())} title={validImg(d.image) ? 'Görseli kaldır' : 'Görsel ekle'} aria-label="Görsel">
            {validImg(d.image) ? <img src={d.image} alt="" /> : <I.camera size={20} stroke={1.6} />}
          </button>
        </div>
      </td>

      <td className="pr-td-main">
        <input ref={nameRef} data-add="name" className={`pr-in is-name${bad.name ? ' is-bad' : ''}`} value={d.name} onChange={onName} placeholder="Yeni ürün adı…" aria-label="Yeni ürün adı" autoComplete="off" />
        <div className="pr-add-sub">
          <input data-t="kod" className="pr-in is-mini" value={d.stok_kodu} onChange={(e) => set('stok_kodu', e.target.value)} placeholder="Stok kodu" aria-label="Stok kodu" />
          <input data-t="barkod" className="pr-in is-mini" value={d.barkod} onChange={(e) => set('barkod', e.target.value)} placeholder="Barkod" aria-label="Barkod" />
          <input data-t="acik" className="pr-in is-mini" value={d.aciklama} onChange={(e) => set('aciklama', e.target.value)} placeholder="Açıklama" aria-label="Açıklama" />
        </div>
      </td>

      <td>
        <div className="pr-add-price">
          <input data-add="price" className={`pr-in${bad.price ? ' is-bad' : ''}`} inputMode="decimal" value={d.price} onChange={(e) => set('price', sanitizeDecimal(e.target.value))} placeholder="0,00" aria-label="Fiyat" />
          {paraBirimleri.length > 1 && (
            <select data-t="cur" className="pr-in is-sel" value={d.para_birimi_id} onChange={(e) => set('para_birimi_id', parseInt(e.target.value))} aria-label="Para birimi">
              {paraBirimleri.map((pb) => <option key={pb.id} value={pb.id}>{pb.sembol} {pb.kisa_ad}</option>)}
            </select>
          )}
        </div>
      </td>

      <td>
        <select data-t="kdv" className="pr-in is-sel" value={d.kdv} onChange={(e) => set('kdv', e.target.value)} aria-label="KDV oranı">
          <option value="">KDV yok</option>
          {kdvOranlari.map((k) => <option key={k.id} value={String(parseFloat(k.oran))}>%{parseFloat(k.oran)}</option>)}
        </select>
        {d.kdv !== '' && (
          <button type="button" data-t="kdvd" className="pr-minitog" onClick={() => set('kdv_dahil', d.kdv_dahil ? 0 : 1)} aria-label="KDV dahil mi hariç mi">{d.kdv_dahil ? 'Dahil' : 'Hariç'}</button>
        )}
      </td>

      <td>
        <select data-t="birim" className="pr-in is-sel" value={birimId} onChange={(e) => set('birim_id', parseInt(e.target.value))} aria-label="Birim">
          {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </td>

      <td className="pr-td-pack">
        <input data-t="koli" className="pr-in is-mini" type="number" min="0" step="1" value={d.koli_ici_adet} onChange={(e) => set('koli_ici_adet', e.target.value)} placeholder="Koli içi" aria-label="Koli içi adet" />
        <input data-t="gr" className="pr-in is-mini" type="number" min="0" step="0.01" value={d.adet_gr} onChange={(e) => set('adet_gr', e.target.value)} placeholder="Adet gr" aria-label="Adet gramajı" />
      </td>

      <td>
        <PopCell r={-1} c={COLS.cats} title="Kategoriler" width={340} asButton className="pr-addcat" display={<span>{catCount ? `${catCount} kategori` : 'Kategori seç'}<I.chevDown size={14} /></span>}>
          {() => (
            <div className="pr-catpanel is-add"><CategoryPicker value={d.categoryIds} onChange={(v) => set('categoryIds', v)} catIndex={catIndex} startOpen /></div>
          )}
        </PopCell>
      </td>

      <td>
        <select data-t="marka" className="pr-in is-sel" value={d.marka_id || ''} onChange={(e) => set('marka_id', e.target.value ? parseInt(e.target.value) : null)} aria-label="Marka">
          <option value="">Marka yok</option>
          {markalar.map((m) => <option key={m.id} value={m.id}>{m.ad}</option>)}
        </select>
      </td>

      <td>
        <div className="pr-add-isk">
          <select data-t="isktip" className="pr-in is-sel is-tiny" value={d.iskonto_tipi} onChange={(e) => set('iskonto_tipi', e.target.value)} aria-label="İskonto türü">
            <option value="oran">%</option>
            <option value="tutar">₺</option>
          </select>
          <input data-t="isk" className="pr-in is-mini" value={d.iskonto_orani} onChange={(e) => set('iskonto_orani', sanitizeIskonto(e.target.value))} placeholder="İskonto" aria-label="İskonto değeri" />
        </div>
      </td>

      <td className="pr-td-stock">
        <Switch on={d.inStock} onChange={(v) => set('inStock', v)} label="Stok durumu" />
        <input data-t="miktar" className="pr-in is-mini" type="number" step="0.01" value={d.stok_miktari} onChange={(e) => set('stok_miktari', e.target.value)} placeholder="Miktar" aria-label="Stok miktarı" />
      </td>

      <td className="pr-td-act">
        <button type="button" data-t="addbtn" className="pr-addbtn" onClick={add} disabled={saving} title="Ürünü ekle (Enter)" aria-label="Ürünü ekle">
          {saving ? <i className="pr-spin" /> : <I.plus size={22} stroke={2.4} />}
        </button>
        <kbd className="pr-enterhint" aria-hidden="true">Enter ↵</kbd>
      </td>
    </tr>
  );
}
