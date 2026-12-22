import { useEffect, useMemo, useRef, useState } from 'react';
import { Ico } from './icons';
import { fmtNum } from './pricing';
import { fmtQty } from './cart';
import { describeUnits, nameText } from './facts';
import { Money } from './Items';
import Packshot from './Packshot';
import QtyControl from './QtyControl';
import Barcode from './Barcode';

/*
 * Ürün sayfası: raf, şerit, arama, barkod, telefon — her yerden aynı sayfa açılır.
 * Solda ürün beyaz bir kaidede durur; sürükleyince döner, bırakınca yaylanıp öne döner.
 * Sağda ad, birimler, fiyat, sepete ekleme ve künye (patronun sırası); en altta barkodun kendisi.
 */
const K = 170;               // yay sertliği
const C = 2 * Math.sqrt(K);  // kritik sönüm: sallanmadan durur
const LIMIT = 30;            // en fazla dönüş (derece)

function useTurn(enabled) {
  const ref = useRef(null);
  const s = useRef({ a: 0, v: 0, raf: 0, drag: null });

  useEffect(() => {
    const st = s.current;
    const el = ref.current;
    const apply = () => {
      if (!el) return;
      el.style.setProperty('--turn', `${st.a.toFixed(2)}deg`);
      el.style.setProperty('--cos', Math.cos((st.a * Math.PI) / 180).toFixed(3));
      el.style.setProperty('--lit', (st.a / LIMIT).toFixed(3));
    };
    const settle = () => {
      cancelAnimationFrame(st.raf);
      let last = performance.now();
      const step = (now) => {
        const dt = Math.min(0.032, (now - last) / 1000);
        last = now;
        st.v += (-K * st.a - C * st.v) * dt;
        st.a += st.v * dt;
        apply();
        if (Math.abs(st.a) > 0.04 || Math.abs(st.v) > 0.04) st.raf = requestAnimationFrame(step);
        else { st.a = 0; st.v = 0; apply(); }
      };
      st.raf = requestAnimationFrame(step);
    };
    st.settle = settle;
    st.apply = apply;
    if (!enabled || !el) return undefined;
    // Açılışta bir kez hafifçe dönüp öne döner (uçuş bittikten sonra)
    const t = setTimeout(() => { st.a = -16; st.v = 0; apply(); settle(); }, 520);
    return () => { clearTimeout(t); cancelAnimationFrame(st.raf); };
  }, [enabled]);

  const handlers = enabled ? {
    onPointerDown: (e) => {
      if (e.button !== 0) return;
      const st = s.current;
      cancelAnimationFrame(st.raf);
      e.currentTarget.setPointerCapture?.(e.pointerId);
      st.drag = { x0: e.clientX, a0: st.a, samples: [{ x: e.clientX, t: e.timeStamp }] };
    },
    onPointerMove: (e) => {
      const st = s.current;
      if (!st.drag) return;
      const raw = st.drag.a0 + (e.clientX - st.drag.x0) * 0.32;
      // kenarda lastik gibi direnir
      st.a = Math.abs(raw) <= LIMIT ? raw : Math.sign(raw) * (LIMIT + (Math.abs(raw) - LIMIT) * 0.25);
      st.drag.samples.push({ x: e.clientX, t: e.timeStamp });
      if (st.drag.samples.length > 6) st.drag.samples.shift();
      st.apply?.();
    },
    onPointerUp: () => {
      const st = s.current;
      const d = st.drag;
      st.drag = null;
      if (!d) return;
      const first = d.samples[0];
      const last = d.samples[d.samples.length - 1];
      st.v = last.t > first.t ? ((last.x - first.x) / (last.t - first.t)) * 1000 * 0.32 : 0; // derece/sn
      st.settle?.();
    },
  } : {};
  if (enabled) handlers.onPointerCancel = handlers.onPointerUp;
  return { ref, handlers };
}

function useReduced() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default function ProductPage({
  p, unitIdx = 0, ozelList, isCustomList, cartQ, ctx, trail = [], onClose, onNav, canPrev, canNext,
  cartCount = 0, onCart, onZoom, inline = false,
}) {
  const { discount, categories, markalar, order, gorunum, quietDeal } = ctx;
  const ds = useMemo(
    () => describeUnits({ p, ozelList, isCustomList, defaultList: p.fiyatlar, discount, categories, markalar, order, gorunum, quietDeal }),
    [p, ozelList, isCustomList, discount, categories, markalar, order, gorunum, quietDeal],
  );
  const [sel, setSel] = useState(() => (ds.some(x => x.idx === unitIdx) ? unitIdx : ds[0].idx));
  const d = ds.find(x => x.idx === sel) || ds[0];
  const inCart = cartQ?.[d.unitKey] || 0;
  const [draft, setDraft] = useState(1);
  const [added, setAdded] = useState(0);
  const reduced = useReduced();
  const { ref: turnRef, handlers } = useTurn(!inline && !reduced);
  const backRef = useRef(null);
  const packed = d.pr.carpan > 1;
  const unit = d.priceMain.unit;

  useEffect(() => {
    if (inline) return undefined;
    backRef.current?.focus({ preventScroll: true });
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
      if (e.key === 'ArrowRight' && canNext) { e.preventDefault(); onNav(1); }
      if (e.key === 'ArrowLeft' && canPrev) { e.preventDefault(); onNav(-1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inline, onClose, onNav, canNext, canPrev]);

  useEffect(() => {
    if (!added) return undefined;
    const t = setTimeout(() => setAdded(0), 1600);
    return () => clearTimeout(t);
  }, [added]);

  // Künye, patronun sırasıyla
  const by = new Map(d.facts.map(f => [f.k, f]));
  const rows = [];
  const fact = (k, label) => { const f = by.get(k); if (f) rows.push({ k, label: label || f.label, v: f.v, copy: f.copy }); };
  fact('kod', 'Ürün kodu');
  fact('barkod', 'Barkod');
  fact('koli', 'Koli içi adet');
  fact('gr', 'Gramaj');
  if (d.kdv) {
    rows.push({ k: 'kdv', label: 'KDV oranı', v: `%${d.kdv.rate}` });
    rows.push({ k: 'kdvh', label: 'KDV hariç fiyat', v: `${fmtNum(d.kdv.haric)} ${d.kdv.sembol}`, per: unit });
    rows.push({ k: 'kdvd', label: 'KDV dahil fiyat', v: `${fmtNum(d.kdv.withKdv)} ${d.kdv.sembol}`, per: unit, strong: true });
  }
  fact('stok', 'Stok');
  fact('tarih', 'Fiyat güncellendi');
  const barkod = by.get('barkod')?.v;

  const add = (el) => {
    ctx.onQty(p.id, d.unitKey, draft, el);
    setAdded(Date.now());
  };

  const body = (
    <div className="cp-pdp-in">
      <section className={`cp-pdp-stage${packed ? ' is-packed' : ''}`} {...handlers}>
        <div className="cp-turn" ref={turnRef}>
          {packed && (
            <span className="cp-stack" aria-hidden="true">
              <Packshot src={p.image} dv={ctx.dv} name={p.name} eager />
              <Packshot src={p.image} dv={ctx.dv} name={p.name} eager />
            </span>
          )}
          <Packshot src={p.image} dv={ctx.dv} name={p.name} className="cp-hero" eager />
          {packed && <span className="cp-stack-n">{d.packInfo ? `×${fmtQty(d.pr.carpan)}` : ''}</span>}
        </div>
        <div className="cp-plinth" aria-hidden="true" />
        {d.dealLabel && <span className="cp-deal is-big">{d.dealLabel}</span>}
      </section>

      <section className="cp-pdp-info">
        {trail.length > 0 && <p className="cp-trail">{trail.join(' › ')}</p>}
        <h1 className="cp-pdp-name">{nameText(p.name)}</h1>
        {gorunum.aciklama && p.aciklama && <p className="cp-pdp-desc">{p.aciklama}</p>}

        {ds.length > 1 && (
          <div className="cp-units" role="radiogroup" aria-label="Birim">
            {ds.map(x => (
              <button key={x.idx} type="button" role="radio" aria-checked={x.idx === d.idx} className={`cp-unit${x.idx === d.idx ? ' is-on' : ''}`} onClick={() => setSel(x.idx)}>
                <b>{x.unitName}{x.pr.carpan > 1 && <small> ×{fmtQty(x.pr.carpan)}</small>}</b>
                <Money n={x.priceMain.n} sym={x.pr.sembol} />
              </button>
            ))}
          </div>
        )}

        <div className="cp-pdp-price">
          {d.priceMain.crossed != null && (
            <p className="cp-pdp-old">{d.dealLabel && <em>{d.dealLabel}</em>}<s><Money n={d.priceMain.crossed} sym={d.pr.sembol} /></s></p>
          )}
          <p className="cp-pdp-now"><Money n={d.priceMain.n} sym={d.pr.sembol} /><span>/ {unit}</span></p>
          {(d.packInfo || d.priceAdet) && (
            <p className="cp-pdp-sub">
              {d.packInfo}
              {d.priceAdet && <> · adet <Money n={d.priceAdet.n} sym={d.pr.sembol} /></>}
            </p>
          )}
          {(d.kdv || d.tl) && <p className="cp-pdp-kdv">{d.kdv?.short}{d.tl ? <span>≈ {fmtNum(d.tl)} ₺</span> : null}</p>}
        </div>

        <div className="cp-buy">
          {inCart > 0
            ? <QtyControl qty={inCart} unit={unit} variant="line" onChange={(n, el) => ctx.onQty(p.id, d.unitKey, n, el)} />
            : <QtyControl qty={draft} unit={unit} variant="big" min={1} onChange={(n) => setDraft(Math.max(1, n))} />}
          {inCart > 0 && !inline
            ? <button type="button" className={`cp-cta is-soft${added ? ' is-done' : ''}`} onClick={onCart}>{added ? <><Ico.check size={16} /> Eklendi</> : <>Sepete git <Ico.chev size={16} /></>}</button>
            : <button type="button" className="cp-cta" onClick={(e) => add(e.currentTarget)}>Sepete ekle</button>}
        </div>

        {rows.length > 0 && (
          <dl className="cp-spec">
            {rows.map(r => (
              <div key={r.k} className={r.strong ? 'is-strong' : ''}>
                <dt>{r.label}</dt>
                <dd>
                  {r.copy
                    ? <button type="button" data-copy={r.v} title="Kopyalamak için tıklayın">{r.v}<Ico.copy size={13} /></button>
                    : <>{r.v}{r.per && <small> / {r.per}</small>}</>}
                </dd>
              </div>
            ))}
          </dl>
        )}

        {barkod && (
          <div className="cp-ean">
            <button type="button" className="cp-ean-bars" onClick={() => onZoom?.(barkod, p.name)} aria-label="Barkodu büyüt">
              <Barcode code={barkod} unit={2} height={60} />
            </button>
            <button type="button" className="cp-ean-num" data-copy={barkod} title="Kopyalamak için tıklayın">{barkod}</button>
          </div>
        )}
      </section>
    </div>
  );

  if (inline) return <div className="cp-pdp is-inline">{body}</div>;

  return (
    <div className="cp-pdp" role="dialog" aria-modal="true" aria-label={p.name}>
      <header className="cp-pdp-bar">
        <button type="button" className="cp-back" ref={backRef} onClick={onClose}><Ico.chev size={18} stroke={2.4} className="cp-flip" /> <span>Raf</span></button>
        <div className="cp-pdp-nav">
          <button type="button" onClick={() => onNav(-1)} disabled={!canPrev} aria-label="Önceki ürün"><Ico.chev size={18} className="cp-flip" /></button>
          <button type="button" onClick={() => onNav(1)} disabled={!canNext} aria-label="Sonraki ürün"><Ico.chev size={18} /></button>
        </div>
        <button type="button" className="cp-pdp-cart" data-cart-target="" onClick={onCart} aria-label={`Sepet, ${cartCount} kalem`}>
          <Ico.basket size={20} />
          {cartCount > 0 && <i className="cp-badge">{cartCount}</i>}
        </button>
      </header>
      {body}
    </div>
  );
}
