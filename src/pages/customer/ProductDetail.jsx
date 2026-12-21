import { useRef, useState } from 'react';
import { fmtNum } from './pricing';
import { defaultVisual, describeProduct, splitName } from './facts';
import { Price, ProductImage } from './ProductCard';
import QtyControl from './QtyControl';
import Kunye from './Kunye';
import { Ico } from './icons';

/*
 * Ürün künyesi (telefon): alttan açılan sayfanın içeriği.
 * Üstte büyük ürün görseli durur; parmakla tutup oynatınca eğilir (ızgarada eğim yok, kaydırmayla çakışmasın diye).
 * Altında fiyat, miktar ve yöneticinin açtığı her alan adıyla birlikte.
 */
export default function ProductDetail({ p, unitIdx = 0, ozelList, isCustomList, defaultList, discount, categories, markalar, order, siteSettings, gorunum, cartQ, onQty, quietDeal, onZoom }) {
  const d = describeProduct({ p, ozelList, unitIdx, isCustomList, defaultList, discount, categories, markalar, order, gorunum, quietDeal });
  const { pr, barkod, tl, carpanInfo, loud, dealLabel, unitName, unitKey, facts, kdv } = d;
  const { base, size } = splitName(p.name);
  const [imgGone, setImgGone] = useState(false);
  const dv = defaultVisual(siteSettings);
  const hasImg = !imgGone && (!!p.image || !!dv.url);
  const Glyph = dv.kind === 'elma' ? Ico.apple : Ico.box;
  const qty = cartQ?.[unitKey] || 0;
  const stage = useRef(null);

  // Parmakla tut, oynat: yalnızca bu tek karoya değişken yazılır; bırakınca CSS geçişiyle yerine döner
  const tilt = (e) => {
    const el = stage.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const tx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - .5) * 2));
    const ty = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - .5) * 2));
    el.style.setProperty('--tx', tx.toFixed(3));
    el.style.setProperty('--ty', ty.toFixed(3));
  };
  const hold = (e) => {
    if (!e.isPrimary || e.button !== 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    e.currentTarget.classList.add('is-held');
    tilt(e);
  };
  const drop = (e) => {
    const el = e.currentTarget;
    el.classList.remove('is-held');
    el.style.setProperty('--tx', '0');
    el.style.setProperty('--ty', '0');
  };

  const fine = [carpanInfo, tl != null ? `≈ ${fmtNum(tl)} ₺` : '', kdv ? kdv.short : ''].filter(Boolean).join(' · ');

  return (
    <div className="cp-dt">
      <div
        ref={stage}
        className={`cp-dt-stage${hasImg ? '' : ' is-type'}`}
        onPointerDown={hold}
        onPointerMove={(e) => { if (e.isPrimary && e.currentTarget.classList.contains('is-held')) tilt(e); }}
        onLostPointerCapture={drop}
      >
        {hasImg ? <ProductImage p={p} fallbackUrl={dv.url} onMissing={() => setImgGone(true)} /> : <Glyph size={132} stroke={0.9} />}
      </div>
      <h3 className="cp-dt-name">{base}{size && <span className="cp-size">{size}</span>}</h3>
      <div className="cp-dt-buy">
        <div>
          <div className="cp-price-line">
            {pr.showCrossed && <Price className="cp-crossed" n={pr.crossed} sym={pr.sembol} />}
            {dealLabel && <span className="cp-price-badge">{dealLabel}</span>}
            <Price key={pr.finalPrice} className={`cp-final${loud ? ' is-deal' : ''}`} n={pr.finalPrice} sym={pr.sembol} />
            <span className="cp-per">/ {unitName.toLocaleLowerCase('tr-TR')}</span>
          </div>
          {fine && <p className="cp-fine">{fine}</p>}
        </div>
        <QtyControl qty={qty} unit={unitName} onChange={(n, el) => onQty(p.id, unitKey, n, el)} />
      </div>
      <Kunye facts={facts} kdv={kdv} aciklama={gorunum.aciklama ? p.aciklama : ''} barkod={gorunum.barkod ? barkod : ''} onZoom={(code) => onZoom(code, p.name)} />
    </div>
  );
}
