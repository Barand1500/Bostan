import { memo, useMemo, useState } from 'react';
import { Ico } from './icons';
import { fmtNum } from './pricing';
import { describeUnits, nameText } from './facts';
import Packshot from './Packshot';
import QtyControl from './QtyControl';

/*
 * Raf ürünü ve şerit kartı. İkisi de aynı raf etiketini taşır, patronun sırasıyla:
 *   ad (bölünmeden) → ürün kodu · barkod (tıklayınca kopyalanır) → fiyat (eski üstte, yeni altta;
 *   üstte sade adet, altta belirgin koli) → "%1 KDV dahil" → altta solda gramaj, sağda koli içi.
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
export function PriceStack({ ds, d, onSel }) {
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
      {(d.kdv || d.tl) && (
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
  const hit = ctx.hitQ;
  return (
    <div className="cp-tag">
      <h3 className="cp-name"><button type="button" onClick={onOpen}>{nameText(p.name)}</button></h3>
      {ctx.gorunum.aciklama && p.aciklama && <p className="cp-desc">{p.aciklama}</p>}
      {ids.length > 0 && (
        <ul className="cp-ids">
          {ids.map(f => (
            <li key={f.k}>
              <button type="button" data-copy={f.v} className={hit && f.v.toLocaleLowerCase('tr-TR').includes(hit) ? 'is-hit' : ''} title={`${f.label}: kopyalamak için tıklayın`}>
                {f.k === 'kod' ? <Ico.hash size={12} stroke={2.2} /> : <Ico.barcode size={12} stroke={2.2} />}
                {f.v}
              </button>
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

export const ShelfItem = memo(function ShelfItem({ p, ozelList, isCustomList, cartQ, ctx, index = 0, eager = false }) {
  const { ds, d, setSel, qty, inCart } = useUnits({ p, ozelList, isCustomList, cartQ, ctx });
  const open = (e) => ctx.onOpen(p.id, d.idx, e.currentTarget);
  return (
    <article className={`cp-item${inCart ? ' is-in' : ''}`} data-pid={p.id} data-glow="" style={{ '--i': index }}>
      <div className="cp-bay">
        <button type="button" className="cp-bay-btn" onClick={open} aria-label={`${p.name}: ürün sayfası`}>
          <Packshot src={p.image} dv={ctx.dv} name={p.name} eager={eager} />
        </button>
        {d.dealLabel && <span className="cp-deal">{d.dealLabel}</span>}
      </div>
      <div className="cp-plank" aria-hidden="true" />
      <div className="cp-clip">
        <QtyControl qty={qty} unit={d.priceMain.unit} variant="dot" onChange={(n, el) => ctx.onQty(p.id, d.unitKey, n, el)} />
      </div>
      <Tag p={p} d={d} ds={ds} ctx={ctx} onSel={setSel} onOpen={open} />
    </article>
  );
});

export const StripCard = memo(function StripCard({ p, ozelList, isCustomList, cartQ, ctx, eager = false }) {
  const { ds, d, setSel, qty, inCart } = useUnits({ p, ozelList, isCustomList, cartQ, ctx });
  const open = (e) => ctx.onOpen(p.id, d.idx, e.currentTarget);
  return (
    <article className={`cp-card${inCart ? ' is-in' : ''}`} data-pid={p.id} data-glow="">
      <button type="button" className="cp-card-img" onClick={open} aria-label={`${p.name}: ürün sayfası`}>
        <Packshot src={p.image} dv={ctx.dv} name={p.name} eager={eager} />
      </button>
      {d.dealLabel && <span className="cp-deal">{d.dealLabel}</span>}
      <Tag p={p} d={d} ds={ds} ctx={ctx} onSel={setSel} onOpen={open} />
      <div className="cp-card-buy">
        <QtyControl qty={qty} unit={d.priceMain.unit} variant="bar" onChange={(n, el) => ctx.onQty(p.id, d.unitKey, n, el)} />
      </div>
    </article>
  );
});
