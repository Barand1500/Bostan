import { memo, useState } from 'react';
import { computePricing, fmtNum, timeAgo } from './pricing';
import { unitKeyOf } from './cart';
import QtyControl from './QtyControl';
import ClampText from '../../components/ClampText';

// Büyük tam sayı + küçük kuruş + sembol
function Price({ n, sym, className }) {
  const s = fmtNum(n);
  const i = s.lastIndexOf(',');
  return (
    <span className={className}>
      {i >= 0 ? s.slice(0, i) : s}<small>{i >= 0 ? s.slice(i) : ''} {sym}</small>
    </span>
  );
}

// Görsel varsa görseli, yoksa null döner (kart o zaman ürün adını karonun içine yazar)
function ProductImage({ p, siteSettings, onMissing }) {
  const [broken, setBroken] = useState(false);
  const fallbackUrl = siteSettings?.varsayilan_gorsel_tipi === 'ozel' ? siteSettings?.varsayilan_gorsel_url : '';
  const src = (!broken && p.image) || fallbackUrl;
  if (src) return <img src={src} alt="" loading="lazy" onError={() => { setBroken(true); if (!fallbackUrl) onMissing?.(); }} />;
  return null;
}

const kdvText = (oran, dahil, finalPrice, sembol) => {
  const rate = parseFloat(oran);
  const labelRate = rate % 1 === 0 ? parseInt(oran, 10) : rate;
  const base = `%${labelRate} KDV ${dahil ? 'dahil' : 'hariç'}`;
  if (!isNaN(rate) && rate > 0 && finalPrice > 0) {
    const other = dahil ? finalPrice / (1 + rate / 100) : finalPrice * (1 + rate / 100);
    return `${base} · ${dahil ? 'Hariç' : 'Dahil'} ${fmtNum(other)} ${sembol || '₺'}`;
  }
  return base;
};

function ProductCard({ p, view, index, ozelList, isCustomList = false, defaultList = null, discount, categories, markalar, order, siteSettings, gorunum, cartQ, onQty, quietDeal }) {
  const [unitIdx, setUnitIdx] = useState(0);
  const list = Array.isArray(ozelList) && ozelList.length > 0 ? ozelList : null;
  const ozelFiyat = list ? (list[unitIdx] || list[0]) : null;
  // Tek satır varsa seçici ÇIKMAZ; 2+ satır varsa müşteriye birim seçici gösterilir
  const multi = list && list.length > 1;
  const pr = computePricing({ p, ozelFiyat, isCustomList, defaultList: defaultList || p.fiyatlar, discount, categories, markalar, order });
  const barkod = ozelFiyat?.barkod || p.barkod;
  const gramaj = ozelFiyat?.adet_gr != null ? parseFloat(ozelFiyat.adet_gr) : p.adetGr;
  const updated = timeAgo(p.lastPriceChange);
  const tl = pr.isTRY ? null : Math.round(pr.finalPrice * pr.kur * 100) / 100;
  const [imgGone, setImgGone] = useState(false);
  const hasFallback = siteSettings?.varsayilan_gorsel_tipi === 'ozel' && !!siteSettings?.varsayilan_gorsel_url;
  const hasImg = (!!p.image && !imgGone) || hasFallback;

  const meta = [];
  if (gorunum.stok_kodu && p.stokKodu) meta.push(p.stokKodu);
  if (gorunum.barkod && barkod) meta.push(barkod);
  if (gorunum.koli_ici_adet && pr.carpan > 1) meta.push(`×${parseFloat(pr.carpan)}`);
  if (gorunum.adet_gr && gramaj > 0) meta.push(`${gramaj} gr`);
  if (gorunum.stok_miktari && p.stokMiktari > 0) meta.push(`Stok ${p.stokMiktari}`);
  const metaText = meta.join(' · ');
  const kdv = gorunum.kdv && pr.kdvOrani != null && pr.kdvDahil != null ? kdvText(pr.kdvOrani, pr.kdvDahil, pr.finalPrice, pr.sembol) : null;

  const unitCounts = multi ? list.reduce((m, f) => {
    const k = String(f.birim_adi || p.unit || '').trim().toLocaleLowerCase('tr-TR');
    m[k] = (m[k] || 0) + 1;
    return m;
  }, {}) : null;

  const units = multi ? (
    <div className="cp-units" role="group" aria-label="Birim seç">
      {list.map((f, i) => {
        const lbl = f.birim_adi || p.unit;
        const dup = unitCounts[String(lbl || '').trim().toLocaleLowerCase('tr-TR')] > 1;
        const cp = parseFloat(f.carpan) > 0 ? parseFloat(f.carpan) : 1;
        return (
          <button key={f.id || i} type="button" className={i === unitIdx ? 'is-on' : ''} onClick={() => setUnitIdx(i)}>
            {dup ? `${lbl} (×${cp})` : lbl}
          </button>
        );
      })}
    </div>
  ) : null;

  const carpanInfo = pr.carpan > 1 ? `×${parseFloat(pr.carpan)} · ${fmtNum(pr.finalUnitPrice)} ${pr.sembol}/birim` : '';
  const loud = pr.hasDeal && !quietDeal; // hesabın geneline indirim varsa rozet ve renk yok, yalnızca üstü çizili fiyat
  const dealLabel = loud ? (pr.badgeLabel ? `−${pr.badgeLabel.replace(/^%/, '%')}` : 'Size özel') : '';
  // Birim fiyatın yanında: "24,50 ₺ / kg"
  const unitName = (multi ? (ozelFiyat?.birim_adi || pr.unit) : pr.unit) || 'Kg';
  const per = <span className="cp-per">/ {unitName.toLocaleLowerCase('tr-TR')}</span>;
  // Sepet: seçili birimin miktarı
  const unitKey = unitKeyOf(ozelFiyat);
  const qty = cartQ?.[unitKey] || 0;
  const setQ = (n, el) => onQty(p.id, unitKey, n, el);
  const inCartAny = cartQ && Object.keys(cartQ).length > 0;

  /* ---------- Liste satırı ---------- */
  if (view === 'list') {
    return (
      <div id={`cp-p-${p.id}`} className={`cp-row${pr.hasDeal ? ' has-deal' : ''}${inCartAny ? ' in-cart' : ''}`} style={{ '--i': Math.min(index, 14) }}>
        <div className={`cp-row-img${hasImg ? '' : ' is-type'}`}>
          {hasImg ? <ProductImage p={p} siteSettings={siteSettings} onMissing={() => setImgGone(true)} /> : <span aria-hidden="true">{p.name.charAt(0).toLocaleUpperCase('tr-TR')}</span>}
        </div>
        <div className="cp-row-main">
          <div className="cp-row-name">{p.name}</div>
          {gorunum.aciklama && p.aciklama && <ClampText className="cp-desc" text={p.aciklama} lines={1} />}
          {(metaText || kdv) && <p className="cp-sub">{[metaText, kdv].filter(Boolean).join(' · ')}</p>}
          {units}
        </div>
        <div className="cp-row-price">
          <span className="cp-price-line">
            {pr.showCrossed && <Price className="cp-crossed" n={pr.crossed} sym={pr.sembol} />}
            <Price key={pr.finalPrice} className={`cp-final${loud ? ' is-deal' : ''}`} n={pr.finalPrice} sym={pr.sembol} />
            {per}
          </span>
          {(carpanInfo || dealLabel || tl != null) && (
            <span className="cp-tl">{[carpanInfo, dealLabel, tl != null ? `≈ ${fmtNum(tl)} ₺` : ''].filter(Boolean).join(' · ')}</span>
          )}
        </div>
        <div className="cp-row-cart"><QtyControl qty={qty} unit={unitName} onChange={setQ} compact /></div>
        {gorunum.son_guncelleme && <div className="cp-row-date">{updated || '—'}</div>}
      </div>
    );
  }

  /* ---------- Vitrin karosu ----------
     Kutu yok: görsel tam kare bir karoda durur, bilgiler doğrudan sayfanın üstünde.
     Görseli olmayan üründe boş kare yerine kompakt bir "etiket": ad üstte, fiyat altta, hepsi karonun içinde. */
  const priceLine = (
    <div className="cp-price-line">
      <Price key={pr.finalPrice} className={`cp-final${loud ? ' is-deal' : ''}`} n={pr.finalPrice} sym={pr.sembol} />
      {per}
      {pr.showCrossed && <Price className="cp-crossed" n={pr.crossed} sym={pr.sembol} />}
    </div>
  );
  const fine = [carpanInfo, tl != null ? `≈ ${fmtNum(tl)} ₺` : '', kdv, gorunum.son_guncelleme && updated ? updated : ''].filter(Boolean).join(' · ');
  const cartBtn = <div className="cp-tile-cart"><QtyControl qty={qty} unit={unitName} onChange={setQ} /></div>;

  return (
    <article id={`cp-p-${p.id}`} className={`cp-card${hasImg ? '' : ' is-type'}${loud ? ' has-deal' : ''}${inCartAny ? ' in-cart' : ''}`} style={{ '--i': Math.min(index, 14) }}>
      {hasImg ? (
        <div className="cp-tile">
          <ProductImage p={p} siteSettings={siteSettings} onMissing={() => setImgGone(true)} />
          {dealLabel && <span className="cp-tile-deal">{dealLabel}</span>}
          {cartBtn}
        </div>
      ) : (
        <div className="cp-tile">
          <h3 className="cp-tile-name">{p.name}</h3>
          <div className="cp-tile-price">
            {dealLabel && <span className="cp-tile-deal">{dealLabel}</span>}
            {priceLine}
            {carpanInfo && <p className="cp-mult">{carpanInfo}</p>}
          </div>
          {cartBtn}
        </div>
      )}
      <div className="cp-info">
        {units}
        {hasImg && <h3 className="cp-name">{p.name}</h3>}
        {gorunum.aciklama && p.aciklama && <ClampText className="cp-desc" text={p.aciklama} lines={1} />}
        {metaText && <p className="cp-sub">{metaText}</p>}
        {hasImg && priceLine}
        {fine && <p className="cp-fine" title={fine}>{fine}</p>}
      </div>
    </article>
  );
}

export default memo(ProductCard);
