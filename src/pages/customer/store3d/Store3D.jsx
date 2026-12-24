import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Ico } from '../icons';
import { describeUnits, fold, nameText, pickDefaultUnit, specRows } from '../facts';
import { fmtNum, resolveActivePriceList } from '../pricing';
import { fmtQty } from '../cart';
import { Money, OutTag, PriceStack } from '../Items';
import QtyControl from '../QtyControl';
import Packshot from '../Packshot';
import StoreEngine from './engine';
import { buildLayout, groupAisles } from './layout';
import Sound from './sound';
import Minimap from './Minimap';
import Joystick from './Joystick';
import './store3d.css';

/*
 * 3D Mağaza: müşteri ekranının içinde yürünen market. Bilgisayarda WASD / ok tuşları ve fare, telefonda
 * sürükle-bak, yere dokun-yürü ve yürüme çubuğu. Fiyat, birim, KDV ve sepet kartlarla AYNI hesaptan gelir
 * (describeUnits, pickDefaultUnit, specRows, onQty); 3D yalnızca başka bir görünümdür.
 * Bu klasör ve CustomerPortal'daki "3D Mağaza" düğmesi kaldırılınca özellik tamamen çıkar.
 */

const cap = (s) => { const t = String(s || ''); return t.charAt(0).toLocaleUpperCase('tr-TR') + t.slice(1); };
const trimN = (n) => String(Math.round(Number(n) * 1000) / 1000).replace('.', ',');
const HELP_KEY = 's3_help_v2';

const I = {
  back: (p) => <Ico.chev {...p} className="s3-flip-x" />,
  pin: ({ size = 18 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" />
    </svg>
  ),
  sound: ({ on, size = 19 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4z" />
      {on ? <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /> : <path d="m16 9.5 5 5M21 9.5l-5 5" />}
    </svg>
  ),
  map: ({ size = 17 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m3 6.5 6-2.5 6 2.5 6-2.5v13.5l-6 2.5-6-2.5-6 2.5z" /><path d="M9 4v13.5M15 6.5V20" />
    </svg>
  ),
  help: ({ size = 19 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" /><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.6M12 17v.01" />
    </svg>
  ),
  drag: ({ size = 18 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10.5V4a1.5 1.5 0 0 1 3 0v6.5M14 10.5V5.5a1.5 1.5 0 0 1 3 0V12M17 11.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.5a6 6 0 0 1-5-2.7L5 15.5a1.5 1.5 0 0 1 2.4-1.8L8 14.5" />
    </svg>
  ),
  tap: ({ size = 18 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="3" fill="currentColor" /><circle cx="12" cy="12" r="8" strokeOpacity=".45" />
    </svg>
  ),
  stick: ({ size = 18 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="3.5" fill="currentColor" />
    </svg>
  ),
  mouse: ({ size = 18 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <rect x="6.5" y="3" width="11" height="18" rx="5.5" /><path d="M12 7v3" />
    </svg>
  ),
  walk: ({ size = 17 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="13" cy="4.5" r="1.8" /><path d="m9 21 2.5-6.5L14 16v5M7.5 11.5 10 8.5l3.5-.5 2 3.5 3 1M11.5 14.5 13 9" />
    </svg>
  ),
};

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

/** Elde tutulan ürünün paneli: ad, kod/barkod, fiyat (birim seçici), miktar, Sepete ekle */
function HandPanel({ p, units, cartQ, fiyatGosterim, flipped, mobile, onAdd, onDrop, onFlip, onUnit, onPage }) {
  const ds = useMemo(() => units(p), [units, p]);
  const [sel, setSel] = useState(null);
  const [amt, setAmt] = useState(1);
  const auto = ds.find(x => cartQ?.[x.unitKey] > 0) || pickDefaultUnit(ds, fiyatGosterim) || ds[0];
  const d = (sel != null ? ds.find(x => x.idx === sel) : null) || auto;
  const inCart = cartQ?.[d.unitKey] || 0;
  const out = p.inStock === false;
  const ids = d.facts.filter(f => f.k === 'kod' || f.k === 'barkod');
  const unitChanged = useEffectEvent(() => onUnit(d));
  useEffect(() => { unitChanged(); }, [d.idx]);

  return (
    <aside className="s3-panel" role="dialog" aria-label={p.name}>
      <header className="s3-panel-head">
        <h3>{nameText(p.name)}</h3>
        <button type="button" className="s3-x" onClick={onDrop} aria-label="Rafa bırak" title="Rafa bırak (Esc)"><Ico.x size={17} /></button>
      </header>
      {ids.length > 0 && (
        <ul className="cp-ids s3-ids">
          {ids.map(f => (
            <li key={f.k}>
              <button type="button" data-copy={f.v} title={`${f.label}: kopyalamak için tıklayın`}>
                {f.k === 'kod' ? <Ico.hash size={12} stroke={2.2} /> : <Ico.barcode size={12} stroke={2.2} />}{f.v}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="s3-price"><PriceStack ds={ds} d={d} onSel={setSel} /></div>
      {d.packInfo && <p className="s3-note"><Ico.box size={14} /> {d.packInfo}</p>}
      {out ? <OutTag className="s3-out" /> : (
        <div className="s3-buy">
          <QtyControl qty={amt} unit={d.cartUnit} variant="big" min={1} onChange={(n) => setAmt(Math.max(1, n))} />
          <button type="button" className="cp-cta s3-add" onClick={() => onAdd(d, amt)}><Ico.basket size={18} /> Sepete ekle</button>
        </div>
      )}
      {inCart > 0 && <p className="s3-incart"><Ico.check size={13} /> Sepette {fmtQty(inCart)} {d.cartUnit}</p>}
      <footer className="s3-panel-foot">
        <button type="button" onClick={onFlip}><Ico.turn size={15} /> {flipped ? 'Ön yüzü göster' : 'Künyeyi çevir'}</button>
        <button type="button" onClick={() => onPage(d.idx)}><Ico.open size={15} /> Ürün sayfası</button>
      </footer>
      {!mobile && <p className="s3-panel-hint">Ürüne tıklayınca da döner · Esc: rafa bırak</p>}
    </aside>
  );
}

export default function Store3D({
  products, kids, catById, ozelFiyatlar, listOn, pricing, cart, cartLines, cartSum, cartCount,
  onQty, covered = false, onOpenCart, onOpenProduct, siteName = '', logo = '', reduced = false, onClose,
}) {
  const { discount, categories, markalar, order, gorunum, dv } = pricing;
  const canvasRef = useRef(null);
  const tipRef = useRef(null);
  const engRef = useRef(null);
  const poseRef = useRef(null);
  const chipsRef = useRef(null);
  const searchRef = useRef(null);
  const [mobile] = useState(() => window.matchMedia('(pointer: coarse)').matches);
  const [webgl] = useState(hasWebGL);
  const [sound] = useState(() => new Sound());
  const [prep, setPrep] = useState(null);
  const [ready, setReady] = useState(false);
  const [intro, setIntro] = useState(true);
  const [help, setHelp] = useState(false);
  const [hoverPid, setHoverPid] = useState(null);
  const [hand, setHand] = useState(null);
  const [flipped, setFlipped] = useState(false);
  const [aisleIdx, setAisleIdx] = useState(-1);
  const [route, setRoute] = useState(null);
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [bigMap, setBigMap] = useState(false);
  const hiRef = useRef(-1);
  const [toast, setToast] = useState(null);
  const [locked, setLocked] = useState(false); // fare kilitli: oyunlardaki gibi bakış
  const [lockedOnce, setLockedOnce] = useState(false);

  const productById = useMemo(() => new Map(products.map(p => [p.id, p])), [products]);
  // Yapı (ürün kümesi, reyon, stok, görsel) değişince mağaza yeniden kurulur; yalnızca fiyat değişince etiketler yenilenir
  const sig = useMemo(() => products.map(p => `${p.id}.${p.inStock === false ? 0 : 1}.${(p.categoryIds || [])[0] ?? ''}.${p.image || ''}`).join('|'), [products]);
  const layout = useMemo(() => buildLayout(groupAisles(products, kids, catById)), [products, kids, catById]);

  const units = useCallback((p) => {
    const { list, isCustomList } = resolveActivePriceList(p, ozelFiyatlar, listOn);
    return describeUnits({ p, ozelList: list, isCustomList, defaultList: p.fiyatlar, discount, categories, markalar, order, gorunum });
  }, [ozelFiyatlar, listOn, discount, categories, markalar, order, gorunum]);

  const pickD = useCallback((p) => {
    const ds = units(p);
    return pickDefaultUnit(ds, gorunum?.fiyat_gosterim) || ds[0];
  }, [units, gorunum]);

  // Raf etiketi: kartla aynı varsayılan birim ve fiyat
  const describe = useCallback((p) => {
    const d = pickD(p);
    return {
      name: p.name,
      unit: `${cap(d.priceMain.unit)}${d.pr.carpan > 1 ? ` ×${trimN(d.pr.carpan)}` : ''}`,
      price: d.priceMain.n,
      crossed: d.priceMain.crossed,
      deal: d.dealLabel || '',
      kdv: d.kdv?.short || '',
      sym: d.pr.sembol || '₺',
      out: p.inStock === false,
    };
  }, [pickD]);

  const kunyeOf = useCallback((p, d = pickD(p)) => ({
    name: p.name,
    rows: specRows(d).map(r => ({ ...r, label: r.k === 'koli' ? 'Koli Çarpanı' : r.label })),
    barcode: d.facts.find(f => f.k === 'barkod')?.v || '',
  }), [pickD]);

  /* ---------- Hazırlık: yazı tipi ve logo (tabelalara çizilir) ---------- */
  useEffect(() => {
    let alive = true;
    const fontP = document.fonts?.ready ? document.fonts.ready.catch(() => null) : Promise.resolve();
    const logoP = logo ? new Promise(res => {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => res(im);
      im.onerror = () => res(null);
      im.src = logo;
    }) : Promise.resolve(null);
    const late = new Promise(res => setTimeout(() => res(null), 1800));
    Promise.race([Promise.all([fontP, logoP]), late]).then(r => { if (alive) setPrep({ logo: Array.isArray(r) ? r[1] : null }); });
    return () => { alive = false; };
  }, [logo]);

  /* ---------- Motor ---------- */
  const createEngine = useEffectEvent((canvas, logoImg) => new StoreEngine(canvas, {
    layout, products: productById, describe, kunye: kunyeOf, dv, siteName, logoImg, mobile, reduced, sound,
    tipEl: tipRef.current, start: poseRef.current,
    on: {
      ready: () => { setReady(true); setHand(null); setHoverPid(null); setRoute(null); },
      introDone: () => {
        setIntro(false);
        let seen = false;
        try { seen = localStorage.getItem(HELP_KEY) === '1'; } catch { /* yok say */ }
        if (!seen) setHelp(true);
      },
      hover: (pid) => setHoverPid(pid),
      handOpen: (pid) => { setHand(pid); setFlipped(false); },
      handClosed: () => { setHand(null); setFlipped(false); },
      flip: (v) => setFlipped(v),
      cart: () => onOpenCart(),
      aisle: (i) => setAisleIdx(i),
      route: (r) => setRoute(r),
      lock: (v) => { setLocked(v); if (v) setLockedOnce(true); },
      // "Beni götür" ile gelince ürün zaten ele gelir; kendi yürüyüp gelince haber ver
      arrive: (pid, auto) => { if (!auto) setToast({ text: 'Geldiniz, ürün tam karşınızda', id: Date.now() }); },
    },
  }));
  const fillBasket = useEffectEvent((eng, initial) => {
    eng.setBasket(cartLines.filter(l => !l.missing).map(l => ({ key: l.key, pid: l.pid, qty: l.qty })), { initial });
  });

  useEffect(() => {
    if (!prep || !webgl || !canvasRef.current) return undefined;
    const eng = createEngine(canvasRef.current, prep.logo);
    engRef.current = eng;
    if (import.meta.env.DEV) window.__s3 = eng; // yalnız geliştirmede: tarayıcı testleri motora buradan ulaşır
    fillBasket(eng, true);
    return () => {
      poseRef.current = { ...eng.getPose(), pitch: eng.pitch };
      eng.dispose();
      engRef.current = null;
    };
  }, [prep, sig, webgl]);

  // Fiyat / indirim değişince etiketler yeniden çizilir
  useEffect(() => {
    const eng = engRef.current;
    if (!eng) return;
    eng.o.describe = describe;
    eng.o.kunye = kunyeOf;
    eng.o.products = productById;
    eng.refresh();
  }, [describe, kunyeOf, productById]);

  useEffect(() => { if (engRef.current) fillBasket(engRef.current, false); }, [cartLines]);

  const paused = covered || help || bigMap;
  useEffect(() => { engRef.current?.setPaused(paused); }, [paused, ready]);

  useEffect(() => () => sound.dispose(), [sound]);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // Geçerli reyon şeritte ortaya kayar
  useEffect(() => {
    const el = chipsRef.current?.querySelector(`[data-i="${aisleIdx}"]`);
    el?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  }, [aisleIdx, reduced]);

  /* ---------- Geri tuşu ve Esc ---------- */
  const close = useCallback(() => {
    if (window.history.state?.s3) window.history.back();
    else onClose();
  }, [onClose]);
  const closeHelp = () => {
    setHelp(false);
    try { localStorage.setItem(HELP_KEY, '1'); } catch { /* yok say */ }
  };
  const onPop = useEffectEvent(() => { if (!window.history.state?.s3) onClose(); });
  useEffect(() => {
    if (!window.history.state?.s3) window.history.pushState({ ...(window.history.state || {}), s3: true }, '');
    const h = () => onPop();
    window.addEventListener('popstate', h);
    return () => window.removeEventListener('popstate', h);
  }, []);

  const onEsc = useEffectEvent((e) => {
    if (e.key !== 'Escape' || document.querySelector('.cp-layer, .cp-pdp, .cp-umenu')) return;
    // Bu Esc fare kilidini bıraktıysa başka bir şey kapatmaz
    if (engRef.current?.justUnlocked()) return;
    if (hand) engRef.current?.dropHand();
    else if (bigMap) setBigMap(false);
    else if (help) closeHelp();
    else if (searchOpen) { setSearchOpen(false); setSearch(''); }
    else if (route) engRef.current?.cancelRoute();
    else close();
  });
  useEffect(() => {
    const h = (e) => onEsc(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  /* ---------- Eylemler ---------- */
  const toggleSound = () => {
    const next = !soundOn;
    sound.enable(next);
    if (next) sound.play('ui');
    setSoundOn(next);
  };
  const handProduct = hand != null ? productById.get(hand) : null;
  const addFromHand = (d, amt) => {
    const eng = engRef.current;
    const p = handProduct;
    if (!eng || !p) return;
    const prev = cart[p.id]?.[d.unitKey] || 0;
    eng.handToCart(() => {
      onQty(p.id, d.unitKey, prev + amt, null);
      setToast({ text: `${p.name} · sepette ${fmtQty(prev + amt)} ${d.cartUnit}`, id: Date.now() });
    });
  };
  const goTo = (p) => {
    setSearchOpen(false);
    setSearch('');
    engRef.current?.routeTo(p.id);
  };

  const results = useMemo(() => {
    const q = fold(search.trim());
    if (q.length < 2) return [];
    const out = [];
    for (const p of products) {
      if (!layout.where.has(p.id)) continue;
      if (fold(p.name).includes(q) || String(p.stokKodu || '').includes(q) || String(p.barkod || '').includes(q)) {
        out.push(p);
        if (out.length >= 8) break;
      }
    }
    return out;
  }, [search, products, layout]);

  const hoverP = hoverPid != null ? productById.get(hoverPid) : null;
  const hoverD = hoverP ? describe(hoverP) : null;
  const routeP = route ? productById.get(route.pid) : null;
  const routeAisle = routeP ? layout.aisles[layout.where.get(routeP.id)?.a] : null;
  const cur = aisleIdx >= 0 ? layout.aisles[aisleIdx] : null;

  if (!webgl) {
    return (
      <div className="s3-root s3-fallback" role="dialog" aria-label="3D Mağaza">
        <div className="s3-card">
          <h2>3D mağaza bu cihazda açılamıyor</h2>
          <p>Tarayıcınız 3D çizimi (WebGL) desteklemiyor ya da kapalı. Katalogdan alışverişe devam edebilirsiniz.</p>
          <button type="button" className="cp-cta" onClick={onClose}>Kataloğa dön</button>
        </div>
      </div>
    );
  }

  return (
    <div className={`s3-root${mobile ? ' is-touch' : ''}${hand ? ' has-hand' : ''}`} role="dialog" aria-label="3D Mağaza">
      <canvas ref={canvasRef} className="s3-canvas" tabIndex={-1} />

      {/* Üst bant: geri, reyonlar, arama, ses, yardım, sepet */}
      <div className="s3-top">
        <button type="button" className="s3-btn s3-glass s3-back" onClick={close} aria-label="Kataloğa dön">
          <I.back size={18} /><span>Kataloğa dön</span>
        </button>
        <nav className="s3-chips s3-glass" ref={chipsRef} aria-label="Reyonlar">
          {layout.aisles.map(a => (
            <button key={a.key} type="button" data-i={a.idx} className={`s3-chip${a.idx === aisleIdx ? ' is-on' : ''}`} onClick={() => engRef.current?.walkToAisle(a.idx)} title={`${a.label}: oraya yürü`}>
              <i>{a.num}</i>{a.label}
            </button>
          ))}
        </nav>
        <div className={`s3-find${searchOpen ? ' is-open' : ''}`}>
          {searchOpen ? (
            <div className="s3-search s3-glass">
              <Ico.search size={17} />
              <input
                ref={searchRef} autoFocus value={search} onChange={e => setSearch(e.target.value)} placeholder="Ürün ara, yol tarifi al"
                onKeyDown={e => { if (e.key === 'Enter' && results[0]) goTo(results[0]); }}
                aria-label="Ürün ara"
              />
              <button type="button" className="s3-x" onClick={() => { setSearchOpen(false); setSearch(''); }} aria-label="Aramayı kapat"><Ico.x size={15} /></button>
            </div>
          ) : (
            <button type="button" className="s3-ibtn s3-glass" onClick={() => setSearchOpen(true)} aria-label="Ürün ara" title="Ürün ara, yol tarifi al"><Ico.search size={19} /></button>
          )}
          {searchOpen && search.trim().length >= 2 && (
            <div className="s3-results s3-glass" role="listbox" aria-label="Arama sonuçları">
              {results.length === 0 && <p className="s3-empty">Bulunamadı</p>}
              {results.map(p => {
                const a = layout.aisles[layout.where.get(p.id).a];
                return (
                  <button key={p.id} type="button" role="option" aria-selected="false" onClick={() => goTo(p)}>
                    <span className="s3-res-img"><Packshot src={p.image} dv={dv} name={p.name} /></span>
                    <span className="s3-res-txt"><b>{p.name}</b><small><I.pin size={12} /> Reyon {a.num} · {a.label}</small></span>
                    <I.walk size={16} />
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <button type="button" className={`s3-ibtn s3-glass${soundOn ? ' is-on' : ''}`} onClick={toggleSound} aria-pressed={soundOn} aria-label={soundOn ? 'Sesi kapat' : 'Sesi aç'} title={soundOn ? 'Sesi kapat' : 'Sesi aç'}><I.sound on={soundOn} /></button>
        <button type="button" className="s3-ibtn s3-glass s3-help-btn" onClick={() => setHelp(true)} aria-label="Nasıl gezilir" title="Nasıl gezilir"><I.help /></button>
        <button type="button" className={`s3-cart s3-glass${cartCount ? ' has-items' : ''}`} onClick={onOpenCart} aria-label={`Sepet, ${cartCount} kalem`}>
          <Ico.basket size={19} />
          <span>{cartCount ? <Money key={Math.round(cartSum.total * 100)} n={cartSum.total} className="cp-roll" /> : 'Sepet'}</span>
          {cartCount > 0 && <i className="cp-badge">{cartCount}</i>}
        </button>
      </div>

      {/* Bulunduğun reyon */}
      {ready && !intro && cur && !hand && (
        <div className="s3-here s3-glass" key={cur.idx}>
          <i>{cur.num}</i><span>{cur.label}</span><small>{cur.products.length} ürün</small>
        </div>
      )}

      {/* Üstüne gelinen ürün */}
      <div ref={tipRef} className={`s3-tip${hoverD && !hand ? ' is-on' : ''}`} aria-hidden="true">
        {hoverD && (
          <>
            <b>{hoverD.name}</b>
            {hoverD.out ? <span className="s3-tip-out">Stokta Yok</span> : (
              <span className="s3-tip-price">
                {hoverD.crossed != null && <s>{fmtNum(hoverD.crossed)} {hoverD.sym}</s>}
                <em>{fmtNum(hoverD.price)} {hoverD.sym}</em>
                <small>{hoverD.unit}</small>
              </span>
            )}
          </>
        )}
      </div>

      {/* Yol tarifi */}
      {route && routeP && !hand && (
        <div className="s3-route s3-glass" role="status">
          <span className="s3-route-ico"><I.pin size={20} /></span>
          <span className="s3-route-txt">
            <b>{routeP.name}</b>
            <small>{Math.max(1, Math.round(route.dist))} m · Reyon {routeAisle?.num} · {routeAisle?.label}</small>
          </span>
          <button type="button" className="cp-cta s3-route-go" onClick={() => engRef.current?.followRoute()}><I.walk /> Beni götür</button>
          <button type="button" className="s3-x" onClick={() => engRef.current?.cancelRoute()} aria-label="Yol tarifini kapat"><Ico.x size={16} /></button>
        </div>
      )}

      {/* Harita */}
      {ready && (
        <div className="s3-map s3-glass">
          <Minimap layout={layout} engRef={engRef} onPick={(x, z) => engRef.current?.walkToPoint(x, z)} />
          <button type="button" className="s3-map-big" onClick={() => setBigMap(true)} aria-label="Haritayı büyüt" title="Haritayı büyüt"><I.map /></button>
        </div>
      )}
      {bigMap && (
        <div className="s3-layer" role="dialog" aria-label="Mağaza haritası">
          <div className="s3-scrim" onClick={() => setBigMap(false)} />
          <div className="s3-bigmap s3-glass">
            <header><h3>Mağaza haritası</h3><span>Bir reyona dokunun, oraya yürüyün</span><button type="button" className="s3-x" onClick={() => setBigMap(false)} aria-label="Kapat"><Ico.x size={17} /></button></header>
            <div className="s3-bigmap-body">
              <div className="s3-bigmap-map">
                <Minimap layout={layout} engRef={engRef} big hiRef={hiRef} className="is-big"
                  onAisle={(i) => { setBigMap(false); engRef.current?.walkToAisle(i); }}
                  onPick={(x, z) => { setBigMap(false); engRef.current?.walkToPoint(x, z); }} />
              </div>
              <ol className="s3-aisles" aria-label="Reyonlar">
                {layout.aisles.map(a => (
                  <li key={a.key}>
                    <button type="button" className={a.idx === aisleIdx ? 'is-here' : ''}
                      onMouseEnter={() => { hiRef.current = a.idx; }} onMouseLeave={() => { hiRef.current = -1; }}
                      onFocus={() => { hiRef.current = a.idx; }} onBlur={() => { hiRef.current = -1; }}
                      onClick={() => { hiRef.current = -1; setBigMap(false); engRef.current?.walkToAisle(a.idx); }}>
                      <i>{a.num}</i>
                      <span><b>{a.label}</b><small>{a.idx === aisleIdx ? 'Buradasınız' : `${a.products.length} ürün`}</small></span>
                      <I.walk size={15} />
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      )}

      {/* Telefon: yürüme çubuğu */}
      {mobile && ready && !intro && !hand && <Joystick onMove={(x, y) => engRef.current?.setStick(x, y)} />}

      {/* Bilgisayar: kısa ipucu */}
      {!mobile && ready && !intro && !hand && (
        <div className="s3-keys" aria-hidden="true">
          <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / oklar yürü</span>
          <span><kbd>Shift</kbd> koş</span>
          {locked
            ? <span>Tıkla: ürünü al ya da oraya yürü · <kbd>Esc</kbd> imleç</span>
            : <span>Boş yere tıkla: fareyle bak · Ürüne tıkla: eline al</span>}
        </div>
      )}

      {/* Bilgisayar: fare kilitliyken ortada nişangâh; kilit hiç açılmadıysa nasıl açılacağı */}
      {!mobile && ready && !intro && !hand && locked && <div className="s3-cross" aria-hidden="true" />}
      {!mobile && ready && !intro && !hand && !locked && !lockedOnce && !help && !route && !covered && !bigMap && (
        <div className="s3-lockhint" aria-hidden="true"><I.mouse size={16} /> Fareyle etrafa bakmak için boş bir yere tıklayın</div>
      )}

      {/* Elde tutulan ürün */}
      {handProduct && (
        <HandPanel
          key={handProduct.id} p={handProduct} units={units} cartQ={cart[handProduct.id]} fiyatGosterim={gorunum?.fiyat_gosterim}
          flipped={flipped} mobile={mobile}
          onAdd={addFromHand}
          onDrop={() => engRef.current?.dropHand()}
          onFlip={() => engRef.current?.flipHand()}
          onUnit={(d) => engRef.current?.setHandInfo(kunyeOf(handProduct, d))}
          onPage={(idx) => onOpenProduct(handProduct.id, idx)}
        />
      )}

      {/* Giriş */}
      {ready && intro && (
        <>
          <div className="s3-welcome" aria-live="polite">
            <small>Hoş geldiniz</small>
            <b>{siteName || 'Mağaza'}</b>
          </div>
          <button type="button" className="s3-btn s3-glass s3-skip" onClick={() => engRef.current?.skipIntro()}>İçeri gir <Ico.chev size={16} /></button>
        </>
      )}

      {/* Yardım */}
      {help && (
        <div className="s3-layer" role="dialog" aria-label="Nasıl gezilir">
          <div className="s3-scrim" onClick={closeHelp} />
          <div className="s3-help s3-glass">
            <h3>3D mağazaya hoş geldiniz</h3>
            <p>Raflar arasında yürüyün, ürünü elinize alın, arabanıza atın.</p>
            <ul>
              {mobile ? (
                <>
                  <li><span className="s3-k"><I.drag /></span><span><b>Sürükle</b> etrafa bak</span></li>
                  <li><span className="s3-k"><I.tap /></span><span><b>Yere dokun</b> oraya yürü</span></li>
                  <li><span className="s3-k"><I.stick /></span><span><b>Sol alttaki çubuk</b> yürü</span></li>
                  <li><span className="s3-k"><Ico.bag size={16} /></span><span><b>Ürüne dokun</b> eline al</span></li>
                </>
              ) : (
                <>
                  <li><span className="s3-k"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span><span><b>ya da oklar</b> yürü, dön</span></li>
                  <li><span className="s3-k"><kbd>Shift</kbd></span><span><b>basılı tut</b> koş</span></li>
                  <li><span className="s3-k"><I.mouse /></span><span><b>Boş yere bir kez tıkla</b> fareyle etrafa bak, basılı tutmadan · <b>Esc</b> imleci bırakır</span></li>
                  <li><span className="s3-k"><Ico.bag size={16} /></span><span><b>Ortadaki işaretle ürüne tıkla</b> eline al · <b>yere tıkla</b> oraya yürü</span></li>
                </>
              )}
              <li><span className="s3-k"><I.pin size={16} /></span><span><b>Ara</b> yerde yol tarifi çıkar</span></li>
              <li><span className="s3-k"><Ico.basket size={16} /></span><span><b>Arabaya ya da kasaya</b> {mobile ? 'dokun' : 'tıkla'}, sepeti aç</span></li>
            </ul>
            <button type="button" className="cp-cta" onClick={closeHelp} autoFocus>Alışverişe başla</button>
          </div>
        </div>
      )}

      {/* Yükleniyor */}
      <div className={`s3-loading${ready ? ' is-done' : ''}`} aria-hidden={ready}>
        <div className="s3-loading-in">
          <span className="s3-cube" aria-hidden="true"><i /><i /><i /></span>
          <b>Mağaza hazırlanıyor</b>
          <small>{layout.aisles.length} reyon · {products.length} ürün raflara diziliyor</small>
        </div>
      </div>

      {toast && <div className="s3-toast" key={toast.id} role="status"><Ico.check size={15} /> {toast.text}</div>}
    </div>
  );
}
