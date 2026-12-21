import { memo, useLayoutEffect, useRef, useState } from 'react';
import { fmtNum } from './pricing';
import { LIST_SLOTS, defaultVisual, describeProduct, splitName } from './facts';
import QtyControl from './QtyControl';
import Kunye, { CardBarcode } from './Kunye';
import { Ico } from './icons';
import ClampText from '../../components/ClampText';

// Büyük tam sayı + küçük kuruş + sembol
export function Price({ n, sym, className }) {
  const s = fmtNum(n);
  const i = s.lastIndexOf(',');
  return (
    <span className={className}>
      {i >= 0 ? s.slice(0, i) : s}<small>{i >= 0 ? s.slice(i) : ''} {sym}</small>
    </span>
  );
}

// Görsel varsa görseli, yoksa null döner (kart o zaman ürün adını karonun içine yazar)
// Sıra: ürünün kendi görseli → yöneticinin yüklediği varsayılan görsel → hiçbiri (onMissing: karo çizim işaretine döner)
export function ProductImage({ p, fallbackUrl, onMissing }) {
  const [stage, setStage] = useState(0);
  const own = stage === 0 && !!p.image;
  const src = own ? p.image : (stage < 2 && fallbackUrl) || '';
  if (!src) return null;
  const onError = () => {
    const next = own && fallbackUrl ? 1 : 2;
    setStage(next);
    if (next === 2) onMissing?.();
  };
  return <img key={own ? 'own' : 'def'} src={src} alt="" loading="lazy" decoding="async" draggable="false" onError={onError} />;
}

// Ad + (ayrılabiliyorsa) boyut: "ABALI AYCICEK YAGI" / "5 LT PET (4)"
function Name({ name, as: Tag = 'h3', className }) {
  const { base, size } = splitName(name);
  // "AYCA&OZISIK&ERSOZ" gibi bitişik adlar dar karoda kelime ortasından değil, & ve / sonrasından kırılsın
  return <Tag className={className} title={name}><span className="cp-nm">{base.replace(/([&/])(?=\S)/g, '$1\u200b')}</span>{size && <>{' '}<span className="cp-size">{size}</span></>}</Tag>;
}

// İkonlu bilgi kalemleri: her alanın ne olduğu ikonundan anlaşılır (ikonlar CSS maskesi; fazladan düğüm yok)
function Facts({ items, className, copy }) {
  if (!items.length) return null;
  return (
    <ul className={`cp-facts${className ? ` ${className}` : ''}`}>
      {items.map(f => (f.empty
        ? <li key={f.k} data-k={f.k} className="is-empty" aria-hidden="true" />
        : (
          <li key={f.k} data-k={f.k} title={f.label}>
            <span className="cp-sr">{f.label}: </span>
            {copy && f.copy ? <button type="button" data-copy={f.v} title={`${f.label} · kopyalamak için tıklayın`}>{f.v}</button> : f.v}
          </li>
        )
      ))}
    </ul>
  );
}

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function ProductCard({ p, view, index, ozelList, isCustomList = false, defaultList = null, discount, categories, markalar, order, siteSettings, gorunum, cartQ, onQty, quietDeal, hitQ, flipped, onDetail, onZoom }) {
  const [unitIdx, setUnitIdx] = useState(0);
  const d = describeProduct({ p, ozelList, unitIdx, isCustomList, defaultList, discount, categories, markalar, order, gorunum, quietDeal });
  const { list, multi, pr, barkod, tl, carpanInfo, loud, dealLabel, unitName, dispFinal, dispCrossed, dispUnitLabel, unitKey, facts, kdv } = d;

  const [imgGone, setImgGone] = useState(false);
  const dv = defaultVisual(siteSettings);
  const hasImg = !imgGone && (!!p.image || !!dv.url);
  const Glyph = dv.kind === 'elma' ? Ico.apple : Ico.box;

  const cardRef = useRef(null);
  const back = !!flipped;
  const previousBack = useRef(back);
  useLayoutEffect(() => {
    if (previousBack.current === back) return;
    previousBack.current = back;
    const card = cardRef.current;
    if (!card?.animate || reduced()) return;
    const motion = card.animate([
      { transform: 'perspective(1100px) rotateY(' + (back ? -16 : 16) + 'deg) scale(.98)', opacity: .72 },
      { transform: 'perspective(1100px) rotateY(0deg) scale(1)', opacity: 1 },
    ], { duration: 250, easing: 'cubic-bezier(.2,.75,.25,1)' });
    return () => motion.cancel();
  }, [back]);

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

  // Birim fiyatın yanında: "7,60 ₺ / adet" (birim mod) veya "152,00 ₺ / koli" (koli mod)
  const per = <span className="cp-per">/ {dispUnitLabel}</span>;
  // Sepet: seçili birimin miktarı
  const qty = cartQ?.[unitKey] || 0;
  const setQ = (n, el) => onQty(p.id, unitKey, n, el);
  const inCartAny = cartQ && Object.keys(cartQ).length > 0;
  const openDetail = () => onDetail(p.id, unitIdx);

  /* ---------- Liste satırı: hız görünümü, 3B yok; kimlik solda, para sağda ---------- */
  if (view === 'list') {
    const slotKeys = LIST_SLOTS.filter(s => gorunum[s.on]).map(s => s.k);
    const byKey = new Map(facts.map(f => [f.k, f]));
    const rowFacts = [
      ...slotKeys.map(k => byKey.get(k) || { k, empty: true }),
      ...facts.filter(f => !slotKeys.includes(f.k)),
    ];
    const hasReal = rowFacts.some(f => !f.empty);
    return (
      <div id={`cp-p-${p.id}`} className={`cp-row${pr.hasDeal ? ' has-deal' : ''}${inCartAny ? ' in-cart' : ''}`} style={{ '--i': Math.min(index, 14) }}>
        <button type="button" className={`cp-row-img${hasImg ? '' : ' is-type'}`} onClick={openDetail} aria-label={`${p.name}: künyeyi göster`}>
          {hasImg ? <ProductImage p={p} fallbackUrl={dv.url} onMissing={() => setImgGone(true)} /> : <Glyph size={24} stroke={1.5} />}
        </button>
        <div className="cp-row-main">
          <button type="button" style={{ textAlign: 'start' }} onClick={openDetail} title="Künyeyi göster">
            <Name name={p.name} as="span" className="cp-row-name" />
          </button>
          {gorunum.aciklama && p.aciklama && <ClampText className="cp-desc" text={p.aciklama} lines={1} />}
          {hasReal && <Facts items={rowFacts} className="cp-facts-slots" copy />}
          {units}
        </div>
        <div className="cp-row-price">
          <span className="cp-price-line">
            {pr.showCrossed && <Price className="cp-crossed" n={dispCrossed} sym={pr.sembol} />}
            {dealLabel && <span className="cp-price-badge">{dealLabel}</span>}
            <Price key={dispFinal} className={`cp-final${loud ? ' is-deal' : ''}`} n={dispFinal} sym={pr.sembol} />
            {per}
          </span>
          {(carpanInfo || tl != null) && (
            <span className="cp-tl">{[carpanInfo, tl != null ? `≈ ${fmtNum(tl)} ₺` : ''].filter(Boolean).join(' · ')}</span>
          )}
          {kdv && <span className="cp-kdv">{[kdv.short, kdv.other].filter(Boolean).join(' · ')}</span>}
        </div>
        <div className="cp-row-cart"><QtyControl qty={qty} unit={unitName} onChange={setQ} compact /></div>
      </div>
    );
  }

  /* ---------- Vitrin karosu ---------- */
  const priceLine = (
    <div className="cp-price-line">
      {pr.showCrossed && <Price className="cp-crossed" n={dispCrossed} sym={pr.sembol} />}
      {dealLabel && <span className="cp-price-badge">{dealLabel}</span>}
      <Price key={dispFinal} className={`cp-final${loud ? ' is-deal' : ''}`} n={dispFinal} sym={pr.sembol} />
      {per}
    </div>
  );
  const fine = [tl != null ? `≈ ${fmtNum(tl)} ₺` : '', kdv ? kdv.short : ''].filter(Boolean).join(' · ');
  const cartBtn = <div className="cp-tile-cart"><QtyControl qty={qty} unit={unitName} onChange={setQ} /></div>;
  const hit = hitQ ? facts.find(f => f.copy && f.v.toLocaleLowerCase('tr-TR').includes(hitQ)) : null;
  const visibleFacts = facts.filter(f => f.k !== 'koli');
  const front = hit ? [hit, ...visibleFacts.filter(f => f !== hit)] : visibleFacts;

  const onTileClick = (e) => {
    if (e.target.closest('button, input, label, .cp-tile-cart')) return;
    openDetail();
  };

  return (
    <article
      ref={cardRef}
      id={`cp-p-${p.id}`}
      className={`cp-card${hasImg ? '' : ' is-type'}${loud ? ' has-deal' : ''}${inCartAny ? ' in-cart' : ''}${back ? ' is-back' : ''}`}
      style={{ '--i': Math.min(index, 14) }}
    >
      <div className="cp-tile" style={{ cursor: 'pointer' }} onClick={onTileClick}>
        {hasImg ? (
          <ProductImage p={p} fallbackUrl={dv.url} onMissing={() => setImgGone(true)} />
        ) : (
          <span className="cp-tile-glyph" aria-hidden="true"><Glyph size={96} stroke={1.35} /></span>
        )}
        <button type="button" className="cp-tile-more" onClick={openDetail} aria-label={`${p.name}: künyeyi göster`} title="Künyeyi göster" tabIndex={back ? -1 : 0}>
          <Ico.info size={16} stroke={2.3} />
        </button>
        {cartBtn}
      </div>
      <div className="cp-info">
        {units}
        <Name name={p.name} className="cp-name" />
        {gorunum.aciklama && p.aciklama && <ClampText className="cp-desc" text={p.aciklama} lines={1} />}
        {priceLine}
        {fine && <p className="cp-fine" title={[fine, kdv?.other].filter(Boolean).join(' · ')}>{fine}</p>}
        <Facts items={front} className="cp-facts-one" />
      </div>

      {back && (
        <div className="cp-back" role="group" aria-label={`${p.name} künyesi`}>
          <header className="cp-back-head">
            {gorunum.barkod && <CardBarcode code={barkod} onZoom={code => onZoom(code, p.name)} />}
            <button type="button" className="cp-back-x" onClick={() => onDetail(null)} aria-label="Ön yüze dön" title="Ön yüze dön">
              <Ico.x size={15} stroke={2.2} />
            </button>
            <Name name={p.name} />
          </header>
          <Kunye facts={facts.filter(f => f.k !== 'barkod')} kdv={kdv} aciklama={gorunum.aciklama ? p.aciklama : ''} hasHeaderCode={gorunum.barkod && !!barkod} />
          <footer className="cp-back-foot">
            <QtyControl qty={qty} unit={unitName} onChange={setQ} compact separateRemove />
            <button type="button" className="cp-back-remove" disabled={!qty} onClick={() => setQ(0)}
              aria-label="Sepetten çıkar" title="Sepetten çıkar"><Ico.trash size={18} /></button>
          </footer>
        </div>
      )}
    </article>
  );
}

export default memo(ProductCard);
