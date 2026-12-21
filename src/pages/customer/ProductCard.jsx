import { memo, useState } from 'react';
import { computePricing, fmtNum, swatch, timeAgo } from './pricing';
import { unitKeyOf } from './cart';
import QtyControl from './QtyControl';
import ClampText from '../../components/ClampText';

const DAY = 86400000;
const isRecent = (d, days) => d && Date.now() - new Date(d).getTime() < days * DAY;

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

function ProductImage({ p, siteSettings }) {
  const [broken, setBroken] = useState(false);
  const fallbackUrl = siteSettings?.varsayilan_gorsel_tipi === 'ozel' ? siteSettings?.varsayilan_gorsel_url : '';
  const src = (!broken && p.image) || fallbackUrl;
  if (src) return <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} />;
  return (
    <span className="cp-ph" style={{ '--sw': swatch(p.name) }} aria-hidden="true">
      {p.name.charAt(0).toLocaleUpperCase('tr-TR')}
    </span>
  );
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

function ProductCard({ p, view, index, ozelList, discount, categories, markalar, order, siteSettings, gorunum, cartQ, onQty }) {
  const [unitIdx, setUnitIdx] = useState(0);
  const list = Array.isArray(ozelList) && ozelList.length > 0 ? ozelList : null;
  const ozelFiyat = list ? (list[unitIdx] || list[0]) : null;
  const multi = list && list.length > 1;
  const pr = computePricing({ p, ozelFiyat, discount, categories, markalar, order });
  const barkod = ozelFiyat?.barkod || p.barkod;
  const isNew = isRecent(p.createdAt, 3);
  const priceFresh = !isNew && isRecent(p.lastPriceChange, 1);
  const updated = timeAgo(p.lastPriceChange);
  const tl = pr.isTRY ? null : Math.round(pr.finalPrice * pr.kur * 100) / 100;

  const meta = [];
  if (gorunum.stok_kodu && p.stokKodu) meta.push(<span key="k" className="cp-meta cp-mono">{p.stokKodu}</span>);
  if (gorunum.barkod && barkod) meta.push(<span key="b" className="cp-meta cp-mono">{barkod}</span>);
  if (gorunum.koli_ici_adet && p.koliIciAdet > 0) meta.push(<span key="c" className="cp-meta">Koli {p.koliIciAdet}</span>);
  if (gorunum.adet_gr && p.adetGr > 0) meta.push(<span key="g" className="cp-meta">{p.adetGr} gr</span>);
  if (gorunum.stok_miktari && p.stokMiktari > 0) meta.push(<span key="s" className="cp-meta cp-meta-ok">Stok {p.stokMiktari}</span>);
  const kdv = gorunum.kdv && pr.kdvOrani != null && pr.kdvDahil != null ? kdvText(pr.kdvOrani, pr.kdvDahil, pr.finalPrice, pr.sembol) : null;

  const units = multi ? (
    <div className="cp-units" role="group" aria-label="Birim seç">
      {list.map((f, i) => (
        <button key={f.id || i} type="button" className={i === unitIdx ? 'is-on' : ''} onClick={() => setUnitIdx(i)}>{f.birim_adi || p.unit}</button>
      ))}
    </div>
  ) : null;

  const deal = pr.hasDeal && (
    <span className="cp-deal">sana özel{pr.badgeLabel && <b> {pr.badgeLabel}</b>}</span>
  );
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
        <div className="cp-row-img"><ProductImage p={p} siteSettings={siteSettings} /></div>
        <div className="cp-row-main">
          <div className="cp-row-name">
            {p.name}
            {isNew && <span className="cp-flag cp-flag-new">yeni</span>}
            {priceFresh && <span className="cp-flag">fiyat güncellendi</span>}
          </div>
          {gorunum.aciklama && p.aciklama && <ClampText className="cp-desc" text={p.aciklama} lines={2} />}
          {(meta.length > 0 || kdv) && <div className="cp-metas">{meta}{kdv && <span className="cp-meta">{kdv}</span>}</div>}
          {units}
        </div>
        <div className="cp-row-price">
          {pr.showCrossed && <Price className="cp-crossed" n={pr.crossed} sym={pr.sembol} />}
          <span className="cp-price-line">
            <Price key={pr.finalPrice} className={`cp-final${pr.hasDeal ? ' is-deal' : ''}`} n={pr.finalPrice} sym={pr.sembol} />
            {per}
          </span>
          {tl != null && <span className="cp-tl">≈ {fmtNum(tl)} ₺</span>}
          {deal}
        </div>
        <div className="cp-row-cart"><QtyControl qty={qty} unit={unitName} onChange={setQ} compact /></div>
        {gorunum.son_guncelleme && <div className="cp-row-date">{updated || '—'}</div>}
      </div>
    );
  }

  /* ---------- Kart ---------- */
  return (
    <article id={`cp-p-${p.id}`} className={`cp-card${pr.hasDeal ? ' has-deal' : ''}${inCartAny ? ' in-cart' : ''}`} style={{ '--i': Math.min(index, 14) }}>
      <div className="cp-card-img">
        <ProductImage p={p} siteSettings={siteSettings} />
        {isNew && <span className="cp-stamp-new">YENİ</span>}
        {pr.hasDeal && (
          <span className="cp-sticker" aria-label={`Size özel ${pr.badgeLabel || 'fiyat'}`}>
            {pr.badgeLabel ? <><b>{pr.badgeLabel}</b><small>indirim</small></> : <><b>özel</b><small>fiyat</small></>}
          </span>
        )}
        {priceFresh && <span className="cp-fresh"><i /> fiyat güncellendi</span>}
      </div>
      <div className="cp-card-body">
        {units}
        <h3 className="cp-name">{p.name}</h3>
        {gorunum.aciklama && p.aciklama && <ClampText className="cp-desc" text={p.aciklama} lines={2} />}
        {meta.length > 0 && <div className="cp-metas">{meta}</div>}
        <div className="cp-price">
          {pr.hasDeal && (
            <div className="cp-deal-row">
              <span className="cp-deal">sana özel</span>
              {pr.showCrossed && <Price className="cp-crossed" n={pr.crossed} sym={pr.sembol} />}
            </div>
          )}
          <div className="cp-price-line">
            <Price key={pr.finalPrice} className={`cp-final${pr.hasDeal ? ' is-deal' : ''}`} n={pr.finalPrice} sym={pr.sembol} />
            {per}
          </div>
          {tl != null && <span className="cp-tl">≈ {fmtNum(tl)} ₺</span>}
          {(kdv || (gorunum.son_guncelleme && updated)) && (
            <div className="cp-card-foot">
              {kdv && <span>{kdv}</span>}
              {gorunum.son_guncelleme && updated && <span title={new Date(p.lastPriceChange).toLocaleString('tr-TR')}>{updated}</span>}
            </div>
          )}
          <div className="cp-card-cart"><QtyControl qty={qty} unit={unitName} onChange={setQ} /></div>
        </div>
      </div>
    </article>
  );
}

export default memo(ProductCard);
