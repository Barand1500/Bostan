import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Ico } from './icons';
import { fmtNum } from './pricing';
import { describeUnits, nameText, specRows } from './facts';
import Packshot from './Packshot';
import QtyControl from './QtyControl';
import Barcode from './Barcode';

/*
 * Raf ürünü ve şerit kartı.
 *   Raf: çerçeveli bir göz; ürün ahşap raf tahtasının üstünde durur, altında raf etiketi asılıdır.
 *   Şerit: yatay kayan, sade kart: görsel, ad, kod, fiyat ve yanında "Ekle".
 * Etiket patronun sırasıyla: ad (bölünmeden) → ürün kodu · barkod (tıklayınca kopyalanır) → fiyat
 * (eski üstte, yeni altta; üstte sade adet, altta belirgin koli) → "%1 KDV dahil" → solda gramaj, sağda koli içi.
 * İki kart da köşedeki düğmeyle döner; arka yüzde künye (ürün sayfasıyla aynı sıra) ve barkodun çizimi vardır.
 */

export function Money({ n, sym = '₺', className }) {
  const s = fmtNum(n);
  const i = s.lastIndexOf(',');
  return <span className={`cp-m${className ? ` ${className}` : ''}`}><b>{s.slice(0, i)}</b><small>{s.slice(i)} {sym}</small></span>;
}

const cap = (s) => { const t = String(s || ''); return t.charAt(0).toLocaleUpperCase('tr-TR') + t.slice(1); };
const unitLabel = (d) => cap(d.priceMain.unit);
const packMark = (d) => (d.pr.carpan > 1 ? `×${String(Math.round(d.pr.carpan * 1000) / 1000).replace('.', ',')}` : '');

/** Fiyat satırları: birden çok birimde satırlar aynı zamanda birim seçicidir */
export function PriceStack({ ds, d, onSel, kdv = true }) {
  const multi = ds.length > 1;
  const lines = multi
    ? ds.map(x => ({ key: x.idx, idx: x.idx, unit: unitLabel(x), mark: packMark(x), n: x.priceMain.n, sym: x.pr.sembol, crossed: x.idx === d.idx ? x.priceMain.crossed : null, strong: x.idx === d.idx }))
    : [
      d.priceAdet && { key: 'adet', unit: 'Adet', mark: '', n: d.priceAdet.n, sym: d.pr.sembol, crossed: null, strong: false },
      { key: 'main', unit: unitLabel(d), mark: packMark(d), n: d.priceMain.n, sym: d.pr.sembol, crossed: d.priceMain.crossed, strong: true },
    ].filter(Boolean);
  return (
    <div className={`cp-prices${multi ? ' is-multi' : ''}`} role={multi ? 'radiogroup' : undefined} aria-label={multi ? 'Birim seçin' : undefined}>
      {lines.map(l => {
        const row = (
          <>
            <span className="cp-pl-u">{l.unit}{l.mark && <small>{l.mark}</small>}</span>
            <Money n={l.n} sym={l.sym} />
          </>
        );
        return (
          <div key={l.key} className={`cp-pl${l.strong ? ' is-main' : ''}`}>
            {l.crossed != null && (
              <div className="cp-pl-old">
                {d.dealLabel && <em>{d.dealLabel}</em>}
                <s><Money n={l.crossed} sym={l.sym} /></s>
              </div>
            )}
            {multi
              ? <button type="button" role="radio" aria-checked={l.strong} className="cp-pl-row" onClick={() => onSel(l.idx)}>{row}</button>
              : <div className="cp-pl-row">{row}</div>}
          </div>
        );
      })}
      {kdv && (d.kdv || d.tl) && (
        <p className="cp-kdv">
          {d.kdv?.short}
          {d.tl ? <span>≈ {fmtNum(d.tl)} ₺</span> : null}
        </p>
      )}
    </div>
  );
}

function Tag({ p, d, ds, ctx, onSel, onOpen }) {
  const ids = d.facts.filter(f => f.k === 'kod' || f.k === 'barkod');
  const gr = d.facts.find(f => f.k === 'gr');
  const koli = d.facts.find(f => f.k === 'koli');
  return (
    <div className="cp-tag">
      <h3 className="cp-name"><button type="button" onClick={onOpen}>{nameText(p.name)}</button></h3>
      {ctx.gorunum.aciklama && p.aciklama && <p className="cp-desc">{p.aciklama}</p>}
      {ids.length > 0 && (
        <ul className="cp-ids">
          {ids.map(f => (
            <li key={f.k}>
              <IdChip f={f} hit={ctx.hitQ} icon />
            </li>
          ))}
        </ul>
      )}
      <PriceStack ds={ds} d={d} onSel={onSel} />
      {(gr || koli) && (
        <div className="cp-foot">
          <span>{gr && <><Ico.scale size={13} /> {gr.v}</>}</span>
          <span>{koli && <>Koli içi <b>{koli.n}</b></>}</span>
        </div>
      )}
    </div>
  );
}

function IdChip({ f, hit, icon = false }) {
  const isHit = hit && f.v.toLocaleLowerCase('tr-TR').includes(hit);
  return (
    <button type="button" data-copy={f.v} className={isHit ? 'is-hit' : ''} title={`${f.label}: kopyalamak için tıklayın`}>
      {icon && (f.k === 'kod' ? <Ico.hash size={12} stroke={2.2} /> : <Ico.barcode size={12} stroke={2.2} />)}
      {f.v}
    </button>
  );
}

function useUnits({ p, ozelList, isCustomList, cartQ, ctx }) {
  const { discount, categories, markalar, order, gorunum, quietDeal } = ctx;
  const ds = useMemo(
    () => describeUnits({ p, ozelList, isCustomList, defaultList: p.fiyatlar, discount, categories, markalar, order, gorunum, quietDeal }),
    [p, ozelList, isCustomList, discount, categories, markalar, order, gorunum, quietDeal],
  );
  // Sepette olan birim seçili başlar; yoksa yöneticinin ilk satırı
  const [sel, setSel] = useState(() => (ds.find(x => cartQ?.[x.unitKey] > 0) || ds.find(x => x.idx === 0) || ds[0]).idx);
  const d = ds.find(x => x.idx === sel) || ds[0];
  const qty = cartQ?.[d.unitKey] || 0;
  const inCart = !!cartQ && Object.values(cartQ).some(v => v > 0);
  return { ds, d, setSel, qty, inCart };
}

/*
 * Kartın dönüşü: yarıda öne doğru kalkar, öbür yüzde hafifçe fazla dönüp yerine oturur.
 * Durduğu yüzü CSS tutar (.is-flipped); hareketi Web Animations çizer. "Hareketi azalt" açıksa anında döner.
 */
function useFlip(flipped) {
  const ref = useRef(null);
  const prev = useRef(flipped);
  const [backOn, setBackOn] = useState(flipped);
  if (flipped && !backOn) setBackOn(true);   // arka yüz ilk dönüşte kurulur, sonra kalır
  useLayoutEffect(() => {
    if (prev.current === flipped) return undefined;
    prev.current = flipped;
    const el = ref.current;
    if (!el?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const [a, b] = flipped ? [0, 180] : [180, 0];
    const s = flipped ? 1 : -1;
    const anim = el.animate([
      { transform: `rotateY(${a}deg)` },
      { transform: `translateZ(70px) rotateY(${a + s * 96}deg)`, offset: 0.46 },
      { transform: `translateZ(8px) rotateY(${b + s * 7}deg)`, offset: 0.8 },
      { transform: `rotateY(${b}deg)` },
    ], { duration: 780, easing: 'cubic-bezier(.32, .62, .26, 1)' });
    return () => anim.cancel();
  }, [flipped]);
  return { ref, backOn };
}

function TurnButton({ onClick, back = false }) {
  return (
    <button type="button" className={`cp-turnbtn${back ? ' is-back' : ''}`} onClick={onClick}
      aria-label={back ? 'Ön yüze dön' : 'Künyeyi göster'} title={back ? 'Ön yüze dön' : 'Künye'}>
      <Ico.turn size={15} stroke={2.1} />
    </button>
  );
}

/** Kartın arka yüzü: künye (ürün sayfasıyla aynı sıra), en altta barkod çizimi ve ürün sayfası */
function Back({ p, d, ctx, flipped, onFlip }) {
  const rows = specRows(d);
  const barkod = d.facts.find(f => f.k === 'barkod')?.v;
  return (
    <div className="cp-rear" inert={!flipped || undefined} aria-hidden={!flipped}>
      <header className="cp-rear-head">
        <span>Künye</span>
        <TurnButton back onClick={onFlip} />
      </header>
      <h4 className="cp-rear-name">{nameText(p.name)}</h4>
      {rows.length > 0 ? (
        <dl className="cp-rear-rows">
          {rows.map(r => (
            <div key={r.k} className={r.strong ? 'is-strong' : ''}>
              <dt>{r.short || r.label}</dt>
              <dd>
                {r.copy
                  ? <button type="button" data-copy={r.v} title="Kopyalamak için tıklayın">{r.v}</button>
                  : <>{r.v}{r.per && <small> /{r.per}</small>}</>}
              </dd>
            </div>
          ))}
        </dl>
      ) : <div className="cp-rear-rows" />}
      {barkod && (
        <button type="button" className="cp-rear-ean" onClick={() => ctx.onZoom?.(barkod, p.name)} aria-label="Barkodu büyüt">
          <Barcode code={barkod} unit={1} height={34} />
        </button>
      )}
      <button type="button" className="cp-rear-open" onClick={() => ctx.onOpen(p.id, d.idx, null)}>
        Ürün sayfası <Ico.chev size={15} stroke={2.4} />
      </button>
    </div>
  );
}

export const ShelfItem = memo(function ShelfItem({ p, ozelList, isCustomList, cartQ, ctx, index = 0, eager = false, flipped = false }) {
  const { ds, d, setSel, qty, inCart } = useUnits({ p, ozelList, isCustomList, cartQ, ctx });
  const { ref, backOn } = useFlip(flipped);
  const open = (e) => ctx.onOpen(p.id, d.idx, e.currentTarget);
  const flip = ctx.onFlip ? () => ctx.onFlip(p.id) : null;
  return (
    <article className={`cp-item${inCart ? ' is-in' : ''}${flipped ? ' is-flipped' : ''}`} data-pid={p.id} data-glow="" style={{ '--i': index }}>
      <div className="cp-flipper" ref={ref}>
        <div className="cp-front" inert={flipped || undefined}>
          <div className="cp-bay">
            <button type="button" className="cp-bay-btn" onClick={open} aria-label={`${p.name}: ürün sayfası`}>
              <Packshot src={p.image} dv={ctx.dv} name={p.name} eager={eager} />
            </button>
            {d.dealLabel && <span className="cp-deal">{d.dealLabel}</span>}
            {flip && <TurnButton onClick={flip} />}
          </div>
          <div className="cp-plank" aria-hidden="true" />
          <div className="cp-clip">
            <QtyControl qty={qty} unit={d.priceMain.unit} variant="dot" onChange={(n, el) => ctx.onQty(p.id, d.unitKey, n, el)} />
          </div>
          <Tag p={p} d={d} ds={ds} ctx={ctx} onSel={setSel} onOpen={open} />
        </div>
        {flip && backOn && <Back p={p} d={d} ctx={ctx} flipped={flipped} onFlip={flip} />}
      </div>
    </article>
  );
});

export const StripCard = memo(function StripCard({ p, ozelList, isCustomList, cartQ, ctx, index = 0, eager = false, flipped = false }) {
  const { ds, d, setSel, qty, inCart } = useUnits({ p, ozelList, isCustomList, cartQ, ctx });
  const { ref, backOn } = useFlip(flipped);
  const open = (e) => ctx.onOpen(p.id, d.idx, e.currentTarget);
  const flip = ctx.onFlip ? () => ctx.onFlip(p.id) : null;
  const ids = d.facts.filter(f => f.k === 'kod' || f.k === 'barkod');
  const gr = d.facts.find(f => f.k === 'gr');
  const koli = d.facts.find(f => f.k === 'koli');
  return (
    <article className={`cp-card${inCart ? ' is-in' : ''}${flipped ? ' is-flipped' : ''}`} data-pid={p.id} data-glow="" style={{ '--i': index }}>
      <div className="cp-flipper" ref={ref}>
        <div className="cp-front" inert={flipped || undefined}>
          <div className="cp-card-img">
            <button type="button" className="cp-card-imgbtn" onClick={open} aria-label={`${p.name}: ürün sayfası`}>
              <Packshot src={p.image} dv={ctx.dv} name={p.name} eager={eager} />
            </button>
            {d.dealLabel && <span className="cp-deal">{d.dealLabel}</span>}
            {flip && <TurnButton onClick={flip} />}
          </div>
          <div className="cp-card-body">
            <h3 className="cp-card-name"><button type="button" onClick={open}>{nameText(p.name)}</button></h3>
            {ids.length > 0 && (
              <p className="cp-card-ids">{ids.map(f => <IdChip key={f.k} f={f} hit={ctx.hitQ} />)}</p>
            )}
            {(gr || koli) && (
              <p className="cp-card-q">
                <span>{gr ? gr.v : ''}</span>
                {koli && <span>Koli içi <b>{koli.n}</b></span>}
              </p>
            )}
            <PriceStack ds={ds} d={d} onSel={setSel} kdv={false} />
            <div className="cp-card-buy">
              {(d.kdv || d.tl) && <span className="cp-card-kdv">{[d.kdv?.short, d.tl ? `≈ ${fmtNum(d.tl)} ₺` : ''].filter(Boolean).join(' · ')}</span>}
              <QtyControl qty={qty} unit={d.priceMain.unit} variant="pill" onChange={(n, el) => ctx.onQty(p.id, d.unitKey, n, el)} />
            </div>
          </div>
        </div>
        {flip && backOn && <Back p={p} d={d} ctx={ctx} flipped={flipped} onFlip={flip} />}
      </div>
    </article>
  );
});
