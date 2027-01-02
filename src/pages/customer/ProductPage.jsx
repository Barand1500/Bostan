import { useEffect, useMemo, useRef, useState } from 'react';
import { Ico } from './icons';
import { fmtNum } from './pricing';
import { buildUnitCarpanMap, fmtQty, maxQtyForUnit } from './cart';
import { describeUnits, nameText, pickDefaultUnit, specRows } from './facts';
import { Money, Off, OutTag } from './Items';
import Packshot from './Packshot';
import QtyControl from './QtyControl';
import Barcode from './Barcode';

/*
 * Ürün sayfası: raf, şerit, arama, barkod, telefon — her yerden aynı sayfa açılır.
 * Solda reyon yolu ve altında ürün beyaz bir kaidede durur; sürükleyince döner, bırakınca yaylanıp öne döner.
 * Resim kutusu sağ sütunun boyunu alır (ekrana sığdıkça): iki taraf aynı hizada başlar ve biter.
 * Sağda ad, birimler, fiyat, sepete ekleme ve künye (patronun sırası); en altta barkodun kendisi.
 * Ürünler arasında ileri / geri gidince sayfa kapanıp açılmaz: kabuk yerinde kalır, yalnızca ürün kayarak değişir.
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

/*
 * Koli seçilince resim çoğaltılmaz: sahnenin köşesinde koli içini gösteren küçük bir kutu çıkar.
 * Kutudaki her kare bir adet (24'e kadar birebir), kareler sırayla dolar; yanında "1 koli içinde 6 adet".
 */
function packCols(n) {
  for (let c = Math.ceil(Math.sqrt(n)); c <= 6; c++) if (n % c === 0) return c;
  return Math.min(6, Math.ceil(Math.sqrt(n * 1.3)));
}

function PackBadge({ n, unit }) {
  const count = Math.max(2, Math.round(n));
  const cells = count <= 24 ? count : 16;
  return (
    <span className="cp-pack">
      <span className="cp-pack-box" style={{ '--cols': packCols(cells) }} aria-hidden="true">
        {Array.from({ length: cells }, (_, i) => <i key={i} style={{ '--i': i }} />)}
      </span>
      <span className="cp-pack-txt"><small>1 {unit} içinde</small><b>{fmtQty(n)} adet</b></span>
    </span>
  );
}

function useReduced() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function ProductBody({ p, unitIdx = null, ozelList, isCustomList, cartQ, ctx, trail = [], onCart, onZoom, inline = false, dir = 0 }) {
  const { discount, categories, markalar, order, gorunum } = ctx;
  const ds = useMemo(
    () => describeUnits({ p, ozelList, isCustomList, defaultList: p.fiyatlar, discount, categories, markalar, order, gorunum }),
    [p, ozelList, isCustomList, discount, categories, markalar, order, gorunum],
  );
  const [userSel, setUserSel] = useState(null);
  const initial = unitIdx != null ? ds.find(x => x.idx === unitIdx && x.unitFitsStock !== false) : null;
  const auto = initial || ds.find(x => cartQ?.[x.unitKey] > 0) || pickDefaultUnit(ds, gorunum?.fiyat_gosterim) || ds[0];
  const d = (userSel != null ? ds.find(x => x.idx === userSel && x.unitFitsStock !== false) : null) || auto;
  const inCart = cartQ?.[d.unitKey] || 0;
  const unitCarpanMap = useMemo(() => buildUnitCarpanMap(p, ozelList), [p, ozelList]);
  const maxQty = maxQtyForUnit({ p, unitKey: d.unitKey, carpan: d.pr.carpan, cartUnits: cartQ, unitCarpanMap });
  const [draft, setDraft] = useState(1);
  const [added, setAdded] = useState(0);
  const reduced = useReduced();
  const { ref: turnRef, handlers } = useTurn(!inline && !reduced);
  const packed = d.pr.carpan > 1;
  const unit = d.cartUnit;
  const out = p.inStock === false;
  const noUnitStock = !out && (d.unitFitsStock === false || (Number.isFinite(maxQty) && maxQty <= 0)) && inCart === 0;
  const safeDraft = Number.isFinite(maxQty) && maxQty > 0 ? Math.min(draft, maxQty) : draft;

  useEffect(() => {
    if (!added) return undefined;
    const t = setTimeout(() => setAdded(0), 1600);
    return () => clearTimeout(t);
  }, [added]);

  // Künye, patronun sırasıyla (kartın arka yüzüyle aynı liste)
  const rows = specRows(d, { withDate: true });
  const barkod = d.facts.find(f => f.k === 'barkod')?.v;

  const add = (el) => {
    ctx.onQty(p.id, d.unitKey, safeDraft, el);
    setAdded(Date.now());
  };

  return (
    <div className={`cp-pdp-in${dir ? ` is-nav${dir < 0 ? ' is-prev' : ''}` : ''}`}>
      <div className="cp-pdp-media">
        {trail.length > 0 && <p className="cp-trail">{trail.join(' › ')}</p>}
        <section className={`cp-pdp-stage${out ? ' is-out' : ''}`} {...handlers}>
          <div className="cp-turn" ref={turnRef}>
            <Packshot src={p.image} dv={ctx.dv} name={p.name} className="cp-hero" eager />
          </div>
          <div className="cp-plinth" aria-hidden="true" />
          {out ? <OutTag className="is-big" /> : d.dealLabel && <span className="cp-deal is-big">{d.dealLabel}</span>}
          {packed && <PackBadge key={d.idx} n={d.pr.carpan} unit={unit} />}
        </section>
      </div>

      <section className="cp-pdp-info">
        <h1 className="cp-pdp-name">{nameText(p.name)}</h1>
        {gorunum.aciklama && p.aciklama && <p className="cp-pdp-desc">{p.aciklama}</p>}

        {ds.length > 1 && (
          <div className="cp-units" role="radiogroup" aria-label="Birim">
            {ds.map(x => {
              const unavail = x.unitFitsStock === false;
              return (
                <button key={x.idx} type="button" role="radio" aria-checked={x.idx === d.idx} disabled={unavail} className={`cp-unit${x.idx === d.idx ? ' is-on' : ''}${unavail ? ' is-unavail' : ''}`} onClick={() => !unavail && setUserSel(x.idx)}>
                  <b>{x.unitName}{x.pr.carpan > 1 && <small> ×{fmtQty(x.pr.carpan)}</small>}</b>
                  {unavail ? <em className="cp-unit-no">Stok yetersiz</em> : <Money n={x.priceMain.n} sym={x.pr.sembol} />}
                </button>
              );
            })}
          </div>
        )}

        <div className="cp-pdp-price">
          {d.priceMain.crossed != null && (
            <p className="cp-pdp-old"><Off label={d.dealLabel} /><s><Money n={d.priceMain.crossed} sym={d.pr.sembol} /></s></p>
          )}
          <p className="cp-pdp-now"><Money n={d.priceMain.n} sym={d.pr.sembol} /><span>/ {d.priceMain.unit}</span></p>
          {d.packInfo && <p className="cp-pdp-sub">{d.packInfo}</p>}
          {(d.kdv || d.tl) && <p className="cp-pdp-kdv">{d.kdv?.short}{d.tl ? <span>≈ {fmtNum(d.tl)} ₺</span> : null}</p>}
        </div>

        {out ? (
          <div className="cp-buy">
            <p className="cp-buy-out" role="status">
              <Ico.ban size={22} stroke={2.1} />
              <span><b>Bu ürün şu an stokta yok</b><small>Stoğa girdiğinde buradan sepete ekleyebilirsiniz.</small></span>
            </p>
          </div>
        ) : noUnitStock ? (
          <div className="cp-buy">
            <p className="cp-buy-out" role="status">
              <Ico.ban size={22} stroke={2.1} />
              <span><b>Bu birim için stok yetersiz</b><small>Mevcut stok bu birim için yeterli değil.</small></span>
            </p>
          </div>
        ) : (
        <div className="cp-buy">
          {inCart > 0
            ? <QtyControl qty={inCart} max={maxQty} unit={unit} variant="line" onChange={(n, el) => ctx.onQty(p.id, d.unitKey, n, el)} />
            : <QtyControl qty={safeDraft} max={maxQty} unit={unit} variant="big" min={Number.isFinite(maxQty) && maxQty > 0 && maxQty < 1 ? maxQty : 1} onChange={(n) => setDraft(Number.isFinite(maxQty) ? Math.min(maxQty, Math.max(0.001, n)) : Math.max(1, n))} />}
          {inCart > 0 && !inline
            ? <button type="button" className={`cp-cta is-soft${added ? ' is-done' : ''}`} onClick={onCart}>{added ? <><Ico.check size={16} /> Eklendi</> : <>Sepete git <Ico.chev size={16} /></>}</button>
            : <button type="button" className="cp-cta" onClick={(e) => add(e.currentTarget)}>Sepete ekle</button>}
        </div>
        )}

        {rows.length > 0 && (
          <dl className="cp-spec">
            {rows.map(r => (
              <div key={r.k} className={[r.strong && 'is-strong', r.deal && 'is-deal', r.final && 'is-final', r.stock && 'is-stock'].filter(Boolean).join(' ')}>
                <dt>{r.label}</dt>
                <dd>
                  {r.copy
                    ? <button type="button" data-copy={r.v} title="Kopyalamak için tıklayın">{r.v}<Ico.copy size={13} /></button>
                    : <>{r.pct && <Off label={r.pct} />}{r.v}{r.per && <small> / {r.per}</small>}</>}
                </dd>
              </div>
            ))}
          </dl>
        )}

        {/* Barkod: okuyucu vizörü içinde, rakamlarıyla; yanında kopyala ve büyüt */}
        {barkod && (
          <div className="cp-ean">
            <button type="button" className="cp-ean-bars cp-laser" onClick={() => onZoom?.(barkod, p.name)} aria-label="Barkodu büyüt" title="Barkodu büyüt">
              <Barcode code={barkod} unit={2} height={60} digits />
            </button>
            <div className="cp-ean-acts">
              <button type="button" data-copy={barkod} title="Kopyalamak için tıklayın"><Ico.copy size={15} /> Kopyala</button>
              <button type="button" onClick={() => onZoom?.(barkod, p.name)}><Ico.zoom size={15} /> Büyüt</button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export default function ProductPage(props) {
  const { p, inline = false, onClose, onNav, canPrev, canNext, cartCount = 0, onCart } = props;
  const shellRef = useRef(null);
  const backRef = useRef(null);

  // Açılınca odak "Raf" düğmesinde; ileri / geri geçişte odak yerinde kalır
  useEffect(() => {
    if (!inline) backRef.current?.focus({ preventScroll: true });
  }, [inline]);

  useEffect(() => {
    if (inline) return undefined;
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (document.querySelector('.cp-layer')) return;
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
      if (e.key === 'ArrowRight' && canNext) { e.preventDefault(); onNav(1); }
      if (e.key === 'ArrowLeft' && canPrev) { e.preventDefault(); onNav(-1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inline, onClose, onNav, canNext, canPrev]);

  // Yeni ürüne geçince sayfa başa döner
  useEffect(() => { shellRef.current?.scrollTo({ top: 0 }); }, [p.id]);

  const body = <ProductBody key={p.id} {...props} />;
  if (inline) return <div className="cp-pdp is-inline">{body}</div>;

  return (
    <div className="cp-pdp" ref={shellRef} role="dialog" aria-modal="true" aria-label={p.name}>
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
