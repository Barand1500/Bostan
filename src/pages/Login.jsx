import { useState, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { useData } from '../context/DataContext';
import { getCachedTheme, resolveLogoTheme } from '../utils/logoTheme';
import DotField from '../components/DotField';
import ScoreRings from '../components/ScoreRings';
import { introTimeLeft } from '../utils/introClock';
import '../styles/Login.css';

const API_URL = "/api"; // Production: Aynı domain üzerinden

/* ---------- Küçük SVG ikon seti (emoji yerine, her ekranda aynı görünür) ---------- */
const Icon = ({ name, size = 20 }) => {
  const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
  switch (name) {
    case 'user': return <svg {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" /></svg>;
    case 'lock': return <svg {...p}><rect x="4" y="10.5" width="16" height="10.5" rx="3" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></svg>;
    case 'mail': return <svg {...p}><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m4 7 8 6 8-6" /></svg>;
    case 'phone': return <svg {...p}><rect x="6.5" y="2.5" width="11" height="19" rx="2.5" /><path d="M10.5 18.5h3" /></svg>;
    case 'building': return <svg {...p}><path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16" /><path d="M16 9h2a2 2 0 0 1 2 2v10M3 21h18M8 7h4M8 11h4M8 15h4" /></svg>;
    case 'id': return <svg {...p}><rect x="3" y="5" width="18" height="14" rx="3" /><circle cx="9" cy="11" r="2" /><path d="M6.5 16c.6-1.3 1.5-2 2.5-2s1.9.7 2.5 2M14 10h4M14 13.5h3" /></svg>;
    case 'eye': return <svg {...p}><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>;
    case 'eye-off': return <svg {...p}><path d="M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.1 3.9M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.9 9.9 0 0 0 5.4-1.6" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></svg>;
    case 'arrow': return <svg {...p}><path d="M5 12h14M13 6l6 6-6 6" /></svg>;
    case 'back': return <svg {...p}><path d="M19 12H5M11 18l-6-6 6-6" /></svg>;
    case 'caps': return <svg {...p}><path d="M12 4 4 12h4v4h8v-4h4z" /><path d="M8 20h8" /></svg>;
    case 'alert': return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5M12 16h.01" /></svg>;
    case 'check': return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.7 2.7L16 9.5" /></svg>;
    case 'leaf': return <svg {...p}><path d="M5 19c0-9 5-14 15-14 0 10-5 15-14 15" /><path d="M5 19c3-4 6-7 10-9" /></svg>;
    case 'drop': return <svg {...p}><path d="M12 3s6 6.4 6 11a6 6 0 0 1-12 0c0-4.6 6-11 6-11Z" /></svg>;
    case 'grain': return <svg {...p}><path d="M12 21V8M12 8c0-2.5 1.5-4.5 4-5 0 2.5-1.5 4.5-4 5ZM12 8c0-2.5-1.5-4.5-4-5 0 2.5 1.5 4.5 4 5ZM12 14c0-2.5 1.5-4.5 4-5 0 2.5-1.5 4.5-4 5ZM12 14c0-2.5-1.5-4.5-4-5 0 2.5 1.5 4.5 4 5Z" /></svg>;
    case 'list': return <svg {...p}><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="18" r="1" /></svg>;
    case 'trend': return <svg {...p}><path d="m3 7 6 6 4-4 8 8" /><path d="M21 11v6h-6" /></svg>;
    case 'tag': return <svg {...p}><path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z" /><circle cx="7.5" cy="7.5" r="1.5" /></svg>;
    case 'box': return <svg {...p}><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z" /><path d="m3 7.5 9 4.5 9-4.5M12 12v9" /></svg>;
    case 'key': return <svg {...p}><circle cx="8" cy="15" r="4" /><path d="m11 12 9-9M17 6l3 3M15 8l2 2" /></svg>;
    default: return null;
  }
};

/* ---------- Yazılan giriş bilgisini tanır (sadece gösterim, gönderilen veri değişmez) ---------- */
function detectIdentity(value) {
  const t = value.trim();
  if (!t) return null;
  if (t.includes('@')) return { icon: 'mail', label: 'E-posta', who: 'Müşteri' };
  const compact = t.replace(/[\s().-]/g, '');
  if (/^\+?\d+$/.test(compact)) {
    const d = compact.replace(/^\+/, '');
    if (d.startsWith('0') || d.startsWith('90') || (d.length === 10 && d.startsWith('5'))) return { icon: 'phone', label: 'Telefon', who: 'Müşteri' };
    if (d.length === 11) return { icon: 'id', label: 'T.C. Kimlik', who: 'Müşteri' };
    if (d.length === 10) return { icon: 'building', label: 'VKN', who: 'Müşteri' };
    return { icon: 'id', label: 'Numara', who: 'Müşteri' };
  }
  return { icon: 'user', label: 'Kullanıcı adı', who: 'Personel' };
}

// "bugün 14:20", "dün 09:05", "12 Mart"
function formatUpdated(date) {
  if (!date) return null;
  const d = new Date(date);
  if (isNaN(d)) return null;
  const now = new Date();
  const time = d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  const dayDiff = Math.round((new Date(now.toDateString()) - new Date(d.toDateString())) / 86400000);
  if (dayDiff === 0) return `bugün ${time}`;
  if (dayDiff === 1) return `dün ${time}`;
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
}

const initials = (name) => (name || 'B').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0)).join('').toLocaleUpperCase('tr-TR');

/* Logo rozeti: beyaz daire içinde logo; logo yoksa site adının baş harfleri */
function LogoBadge({ logo, name, size = 44 }) {
  return (
    <span className="lx-badge" style={{ width: size, height: size }}>
      {logo
        ? <img src={logo} alt={name} />
        : <span className="lx-badge-mono" style={{ fontSize: size * 0.42 }}>{initials(name)}</span>}
    </span>
  );
}

/* ---------- Kart destesi (widget dili): kartlar sırayla öne gelir, öndeki savrulup arkaya geçer ---------- */
const ACC = 'var(--lx-accent)';
const BLUE = 'var(--lx-ring-2)';
const PINK = 'var(--lx-ring-3)';

const Skel = ({ w }) => <i className="lx-skel" style={w ? { width: w } : undefined} />;
const Head = ({ title, meta }) => <div className="lx-w-head"><h3 className="lx-w-title">{title}</h3>{meta}</div>;
const Live = ({ text }) => <span className="lx-w-live"><i className="lx-pulse" />{text}</span>;
// Parlayan ikon + büyük değer + soluk açıklama (referanstaki "7h 24m / Sleep time" satırı)
const Stat = ({ icon, color, value, label }) => (
  <div className="lx-w-stat" style={{ '--c': color }}>
    <span className="lx-w-ico"><Icon name={icon} size={24} /></span>
    <span className="lx-w-txt"><b>{value}</b><em>{label}</em></span>
  </div>
);

function buildDeck({ today, core }) {
  return [
    // 1) Günün özeti
    <>
      <Head title={<>Bugün · {today}</>} />
      <Stat icon="leaf" color={ACC} value={<>Güncel <small>canlı</small></>} label="Fiyat listesi" />
      <Stat icon="tag" color={PINK} value="Size özel" label="Fiyatlarınız" />
      <ScoreRings className="lx-w-rings" size={330}>
        <span className={`lx-w-score${String(core.value).length > 5 ? ' is-long' : ''}`}><b>{core.value}</b><small>{core.label}</small></span>
      </ScoreRings>
    </>,
    // 2) Fiyat güncellendi
    <>
      <Head title="Fiyat güncellendi" meta={<span className="lx-w-meta">az önce</span>} />
      <Stat
        icon="leaf"
        color={ACC}
        value={<>Domates <small>↓ düştü</small></>}
        label={<span className="lx-w-compare"><s><Skel w="34px" /> ₺</s><Icon name="arrow" size={14} /><span><Skel w="34px" /> ₺</span></span>}
      />
      <svg className="lx-w-spark" viewBox="0 0 300 60" preserveAspectRatio="none">
        <defs>
          <linearGradient id="lx-spark-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity=".3" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d="M0 10 L50 14 L100 8 L150 26 L200 30 L250 44 L300 48 L300 60 L0 60Z" fill="url(#lx-spark-fill)" />
        <polyline points="0,10 50,14 100,8 150,26 200,30 250,44 300,48" fill="none" stroke="currentColor" strokeWidth="3" pathLength="100" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </>,
    // 3) Size özel fiyat
    <>
      <Head title="Size özel fiyat" meta={<span className="lx-w-pill">Size özel</span>} />
      <Stat icon="list" color={BLUE} value={<span className="lx-w-strike"><Skel w="64px" /> ₺</span>} label="Liste fiyatı" />
      <Stat icon="check" color={ACC} value={<span className="lx-w-you"><Skel w="64px" /> ₺</span>} label="Sizin fiyatınız" />
    </>,
    // 4) Stok durumu
    <>
      <Head title="Stok durumu" meta={<Live text="Canlı" />} />
      {[
        { icon: 'drop', name: 'Ayran', color: BLUE, ok: true },
        { icon: 'leaf', name: 'Domates', color: ACC, ok: true },
        { icon: 'grain', name: 'Pirinç', color: PINK, ok: false },
      ].map(r => (
        <div key={r.name} className="lx-w-row" style={{ '--c': r.color }}>
          <span className="lx-w-ico lx-w-ico--sm"><Icon name={r.icon} size={18} /></span>
          <span className="lx-w-name">{r.name}</span>
          <span className={`lx-w-stock${r.ok ? '' : ' is-none'}`}>{r.ok ? 'Stokta' : 'Tükendi'}</span>
        </div>
      ))}
    </>,
  ];
}

const DECK_MS = 4200;       // otomatik geçiş aralığı
const DECK_IDLE_MS = 9000;  // kullanıcı elle değiştirdikten sonra otomatik geçişten önce bekleme
const SWIPE_PX = 80;        // bu kadar sürüklenince kart fırlatılır
const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/*
 * Kart destesi. Kartlar kendiliğinden döner; kullanıcı da değiştirebilir:
 *  - öndeki kartı sürükle/kaydır → o yöne fırlar, sıradaki gelir (az çekilirse yerine oturur)
 *  - karta tıkla/dokun → sıradaki
 *  - alttaki oklar ve noktalar, klavyede ← →
 */
function CardDeck({ cards }) {
  const n = cards.length;
  const [active, setActive] = useState(0);
  const [leaving, setLeaving] = useState(null);   // { i, dir: 'l' | 'r' } fırlatılan kart
  const [entering, setEntering] = useState(null); // geri gidince soldan gelen kart
  const [paused, setPaused] = useState(false);
  const [manual, setManual] = useState(false);
  const [dragX, setDragX] = useState(null);
  const drag = useRef(null);
  const [reduce] = useState(prefersReducedMotion);
  const [lead, setLead] = useState(introTimeLeft); // açılış animasyonu sürüyorsa ilk geçişi ertele

  const next = (dir = 'l', byUser = true) => {
    setLeaving({ i: active, dir });
    setEntering(null);
    setActive((active + 1) % n);
    setManual(byUser);
  };
  const prev = () => {
    const i = (active - 1 + n) % n;
    setLeaving(null);
    setEntering(i);
    setActive(i);
    setManual(true);
  };
  const goTo = (i) => {
    if (i === active) return;
    if (i === (active + 1) % n) return next('l');
    setLeaving(null);
    setEntering(i);
    setActive(i);
    setManual(true);
  };

  // Otomatik geçiş (fare üstündeyken ve sürüklerken bekler)
  useEffect(() => {
    if (paused || reduce || dragX !== null) return;
    const t = setTimeout(() => {
      setLeaving({ i: active, dir: 'l' });
      setEntering(null);
      setActive((active + 1) % n);
      setManual(false);
      setLead(0);
    }, (manual ? DECK_IDLE_MS : DECK_MS) + lead);
    return () => clearTimeout(t);
  }, [active, paused, reduce, n, manual, dragX, lead]);

  // Fırlatılan kart animasyon bitince destenin arkasına geçer
  useEffect(() => {
    if (leaving === null && entering === null) return;
    const t = setTimeout(() => { setLeaving(null); setEntering(null); }, 700);
    return () => clearTimeout(t);
  }, [leaving, entering]);

  // Sürükleme
  const onPointerDown = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag.current = { x: e.clientX, id: e.pointerId, moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 6) return;
    d.moved = true;
    setDragX(dx);
  };
  const onPointerUp = (e) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    setDragX(null);
    if (!d.moved) return next('l');                  // dokun/tıkla
    if (Math.abs(dx) > SWIPE_PX) next(dx < 0 ? 'l' : 'r'); // yeterince çekildi: fırlat
  };
  const onPointerCancel = () => { drag.current = null; setDragX(null); };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); next('l'); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
  };

  return (
    <div className="lx-deck" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="lx-deck-stack" tabIndex={0} role="group" aria-roledescription="kart destesi" aria-label="Canlı kartlar" onKeyDown={onKeyDown}>
        {cards.map((card, i) => {
          const pos = (i - active + n) % n;
          const out = leaving?.i === i;
          const front = pos === 0 && !out;
          const dragging = front && dragX !== null;
          const cls = out
            ? `is-out is-out-${leaving.dir}`
            : `pos-${pos}${entering === i ? ' is-enter' : ''}${dragging ? ' is-drag' : ''}`;
          return (
            <div
              key={i}
              className={`lx-deck-card ${cls}`}
              aria-hidden={!front}
              style={dragging ? { transform: `translateX(${dragX}px) rotate(${dragX * 0.045}deg)` } : undefined}
              {...(front ? { onPointerDown, onPointerMove, onPointerUp, onPointerCancel } : {})}
            >
              {card}
            </div>
          );
        })}
      </div>

      <div className="lx-deck-nav">
        <button type="button" className="lx-deck-btn" onClick={prev} aria-label="Önceki kart"><Icon name="back" size={16} /></button>
        <div className="lx-deck-dots">
          {cards.map((_, i) => (
            <button key={i} type="button" className={i === active ? 'is-on' : ''} onClick={() => goTo(i)} aria-label={`${i + 1}. kart`} aria-current={i === active} />
          ))}
        </div>
        <button type="button" className="lx-deck-btn" onClick={() => next('l')} aria-label="Sonraki kart"><Icon name="arrow" size={16} /></button>
      </div>
    </div>
  );
}

/* ---------- Mobil başlık: canlı halkalar ----------
 * Telefonda kart destesi yerine büyük halkalar. Her bilgi halkaların farklı bir hâlidir:
 * kaydırınca/dokununca yaylar yeni değerlerine akar, boncuklar yay boyunca kayar,
 * ortadaki daire ve alttaki yazı da değişir. Kendiliğinden de döner.
 */
const HERO_SWIPE_PX = 40;

function MobileHero({ items, logo, siteName }) {
  const n = items.length;
  const [idx, setIdx] = useState(0);
  const [dir, setDir] = useState(1);
  const [manual, setManual] = useState(false);
  const [reduce] = useState(prefersReducedMotion);
  const [lead, setLead] = useState(introTimeLeft); // açılış animasyonu sürüyorsa ilk geçişi ertele
  const start = useRef(null);

  useEffect(() => {
    if (reduce) return;
    const t = setTimeout(() => { setDir(1); setIdx(x => (x + 1) % n); setManual(false); setLead(0); }, (manual ? DECK_IDLE_MS : DECK_MS) + lead);
    return () => clearTimeout(t);
  }, [idx, manual, reduce, n, lead]);

  const go = (to, d) => { setDir(d); setIdx(((to % n) + n) % n); setManual(true); };

  const onPointerDown = (e) => {
    if (e.target.closest('button')) return; // noktalar kendi tıklamasını yapar
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const onPointerUp = (e) => {
    const s = start.current;
    start.current = null;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.abs(dx) > HERO_SWIPE_PX && Math.abs(dx) > Math.abs(dy)) go(idx + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
    else if (Math.abs(dx) < 8 && Math.abs(dy) < 8) go(idx + 1, 1); // dokunma
  };

  const item = items[idx];
  return (
    <header className="lx-hero" onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={() => { start.current = null; }}>
      <div className="lx-hero-top">
        <span className="lx-hero-brand"><LogoBadge logo={logo} name={siteName} size={34} /><b>{siteName}</b></span>
        <span className="lx-hero-live"><i className="lx-pulse" />Canlı</span>
      </div>

      <ScoreRings className="lx-hero-rings" size={184} values={item.values} animate morph delay={250}>
        <span key={idx} className="lx-hero-core">{item.core}</span>
      </ScoreRings>

      <div key={idx} className={`lx-hero-cap ${dir > 0 ? 'from-r' : 'from-l'}`} aria-live="polite">
        <span className="lx-hero-kicker">{item.kicker}</span>
        <strong className="lx-hero-title">{item.title}</strong>
      </div>

      <div className="lx-deck-dots lx-hero-dots">
        {items.map((_, k) => (
          <button key={k} type="button" className={k === idx ? 'is-on' : ''} onClick={() => go(k, k > idx ? 1 : -1)} aria-label={`${k + 1}. bilgi`} aria-current={k === idx} />
        ))}
      </div>
    </header>
  );
}

function buildHeroItems({ today, core }) {
  return [
    { values: [0.42, 0.62, 0.48], kicker: `Bugün · ${today}`, title: 'Fiyat listeniz güncel', core: <><b>{core.value}</b><small>{core.label}</small></> },
    { values: [0.26, 0.86, 0.22], kicker: 'Az önce', title: 'Domates fiyatı düştü', core: <><Icon name="trend" size={26} /><small>FİYAT</small></> },
    { values: [0.62, 0.36, 0.92], kicker: 'Size özel', title: 'Hesabınıza tanımlı fiyatlar', core: <><Icon name="tag" size={24} /><small>ÖZEL</small></> },
    { values: [0.9, 0.72, 0.3], kicker: 'Canlı', title: 'Stok durumu anlık', core: <><Icon name="box" size={24} /><small>STOK</small></> },
  ];
}

// Ekran genişliği mobil mi (değişince yeniden çizer)
const MOBILE_Q = '(max-width: 860px)';
const subscribeMobile = (cb) => {
  const m = window.matchMedia(MOBILE_Q);
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
};
const useIsMobile = () => useSyncExternalStore(subscribeMobile, () => window.matchMedia(MOBILE_Q).matches, () => false);

const isDesktop = () => typeof window !== 'undefined' && window.matchMedia('(min-width: 861px)').matches;

export default function Login({ onLogin }) {
  const { siteSettings, products, markalar, categories } = useData();
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [error, setError] = useState('');
  const [shake, setShake] = useState(false); // hata olunca kartı salla
  const [submitting, setSubmitting] = useState(false);
  const [showLoginPass, setShowLoginPass] = useState(false);
  const [capsOn, setCapsOn] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotError, setForgotError] = useState('');
  const [forgotMsg, setForgotMsg] = useState('');
  const [forgotStep, setForgotStep] = useState('email'); // 'email', 'verify', 'newpass'
  const [resetData, setResetData] = useState({ code: '', newPass: '', confirmNewPass: '' });
  const [showPass, setShowPass] = useState({ reset: false, resetConfirm: false });

  const siteName = siteSettings?.site_adi || 'Bostan Manav';
  const logo = siteSettings?.logo || '';

  // Logonun rengine göre tema (önce önbellek, sonra gerçek hesap)
  const [theme, setTheme] = useState(() => getCachedTheme(logo));
  useEffect(() => {
    let alive = true;
    resolveLogoTheme(logo).then(t => { if (alive) setTheme(t); });
    return () => { alive = false; };
  }, [logo]);

  const identity = useMemo(() => detectIdentity(user), [user]);
  const isSecure = typeof window !== 'undefined' && window.location.protocol === 'https:';
  const [autoFocus] = useState(isDesktop); // mobilde klavye ekranı kapatmasın

  // Gerçek veriden canlı mağaza bilgisi (veri yoksa gizlenir)
  const stats = useMemo(() => {
    const list = Array.isArray(products) ? products : [];
    let latest = null;
    for (const p of list) {
      for (const d of [p.lastPriceChange, p.lastInfoChange, p.updatedAt]) {
        if (d && (!latest || new Date(d) > latest)) latest = new Date(d);
      }
    }
    return {
      urun: list.length,
      marka: Array.isArray(markalar) ? markalar.length : 0,
      kategori: Array.isArray(categories) ? categories.filter(c => !c.parentId).length : 0,
      updated: formatUpdated(latest),
    };
  }, [products, markalar, categories]);

  const fmt = (n) => n.toLocaleString('tr-TR');

  // Canlı kartlar (masaüstü) ve halka başlığı (mobil): bugünün tarihi, ortada gerçek ürün sayısı (yoksa 7/24)
  const isMobile = useIsMobile();
  const { deck, heroItems } = useMemo(() => {
    const info = {
      today: new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }),
      core: stats.urun > 0 ? { value: stats.urun.toLocaleString('tr-TR'), label: 'ÜRÜN' } : { value: '7/24', label: 'AÇIK' },
    };
    return { deck: buildDeck(info), heroItems: buildHeroItems(info) };
  }, [stats.urun]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);

    try {
      const res = await fetch(`${API_URL}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identity: user, password: pass })
      });

      if (!res.ok) {
        throw new Error('Bilgileriniz hatali. Lütfen kontrol edip tekrar deneyin.');
      }

      const data = await res.json();

      // Backend'den gelen veriyi frontend formatina maple
      const mappedUser = {
        id: data.user.id,
        username: data.user.kullanici_adi || data.user.ad_soyad,
        contact: data.user.ad_soyad,
        role: data.role,
        allowedPages: data.role === 'staff' ? (data.user.yetkiler || []) : [],
        ...data.user,
        name: data.user.ad_soyad,
        taxId: data.user.vkn_tc,
        phone: data.user.telefon,
        email: data.user.eposta,
        address: data.user.adres || '',
        discount: data.user.iskonto_orani || '0',
        fiyatTanimlariId: data.user.fiyat_tanimlari_id ? parseInt(data.user.fiyat_tanimlari_id) : null
      };
      // Hashlenmiş şifreyi session'da saklama
      delete mappedUser.sifre;

      onLogin(mappedUser);
    } catch (err) {
      setError(err.message === 'Failed to fetch' ? 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.' : err.message);
      setShake(true);
      setSubmitting(false);
    }
  };

  const handleForgot = async (e) => {
    e.preventDefault();
    setForgotError('');
    setForgotMsg('');

    if (forgotStep === 'email') {
      try {
        const res = await fetch(`${API_URL}/send-reset-code`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: forgotEmail })
        });
        const data = await res.json();
        if (res.ok) {
          setForgotMsg(data.message);
          setForgotStep('verify');
        } else {
          setForgotError(data.error);
        }
      } catch { setForgotError('Bağlantı hatası.'); }
    } else if (forgotStep === 'verify') {
      if (resetData.code.length !== 6) return setForgotError('Lütfen 6 haneli kodu girin.');
      try {
        const res = await fetch(`${API_URL}/verify-reset-code`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: forgotEmail, code: resetData.code })
        });
        if (res.ok) {
          setForgotStep('newpass');
        } else {
          const data = await res.json();
          setForgotError(data.error || 'Kod geçersiz.');
        }
      } catch { setForgotError('Bağlantı hatası.'); }
    } else if (forgotStep === 'newpass') {
      if (resetData.newPass.length < 6) return setForgotError('Şifre en az 6 karakter olmalıdır.');
      if (resetData.newPass !== resetData.confirmNewPass) return setForgotError('Şifreler uyuşmuyor.');
      try {
        const res = await fetch(`${API_URL}/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: forgotEmail, code: resetData.code, newPassword: resetData.newPass })
        });
        if (res.ok) {
          setForgotMsg('Şifreniz başarıyla güncellendi! Giriş yapabilirsiniz.');
          setTimeout(() => {
            setForgot(false);
            setForgotStep('email');
            setForgotEmail('');
            setResetData({ code: '', newPass: '', confirmNewPass: '' });
          }, 3000);
        } else {
          setForgotError('Bir hata oluştu.');
        }
      } catch { setForgotError('Bağlantı hatası.'); }
    }
  };

  const backToLogin = () => { setForgot(false); setForgotStep('email'); setForgotError(''); setForgotMsg(''); };
  const trackCaps = (e) => { if (e.getModifierState) setCapsOn(e.getModifierState('CapsLock')); };

  const stepIndex = { email: 0, verify: 1, newpass: 2 }[forgotStep];
  const hasStats = stats.urun > 0;

  const statChips = hasStats ? (
    <div className="lx-stats">
      <span className="lx-stat"><b>{fmt(stats.urun)}</b> ürün</span>
      {stats.marka > 0 && <span className="lx-stat"><b>{fmt(stats.marka)}</b> marka</span>}
      {stats.kategori > 0 && <span className="lx-stat"><b>{fmt(stats.kategori)}</b> kategori</span>}
      {stats.updated && <span className="lx-stat lx-stat--live"><i className="lx-pulse" />Liste {stats.updated} güncellendi</span>}
    </div>
  ) : null;

  return (
    <div className="lx-root" style={theme.vars}>
      {/* Fareye tepki veren nokta zemini */}
      <DotField accent={theme.vars['--lx-accent']} base="196,200,207" />

      {/* Mobil: canlı halka başlığı */}
      {isMobile && <MobileHero items={heroItems} logo={logo} siteName={siteName} />}

      <div className="lx-shell">
        {/* Tek kart: giriş formu + canlı kartlar (referanstaki widget dili) */}
        <div className={`lx-card${shake ? ' lx-shake' : ''}`} onAnimationEnd={e => { if (e.animationName === 'lx-shake') setShake(false); }}>
          <div className="lx-brand-top">
            <LogoBadge logo={logo} name={siteName} size={40} />
            <span className="lx-brand-name">{siteName}</span>
          </div>

          <div className="lx-form-side">
          {!forgot ? (
            <>
              <div className="lx-head">
                <h1 className="lx-title">Hesabınıza giriş yapın</h1>
                <p className="lx-sub">Hesabınızı biz tanırız; bilgilerinizi yazmanız yeterli.</p>
              </div>

              <form onSubmit={handleSubmit} className="lx-form" noValidate>
                <div className="lx-field">
                  <label htmlFor="lx-identity">E-posta, telefon veya kullanıcı adı</label>
                  <div className="lx-input">
                    <span className="lx-input-ico"><Icon name={identity ? identity.icon : 'user'} /></span>
                    <input
                      id="lx-identity"
                      type="text"
                      placeholder="Giriş bilginizi yazın"
                      value={user}
                      onChange={e => { setUser(e.target.value); setError(''); }}
                      onKeyUp={trackCaps}
                      autoFocus={autoFocus}
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                    />
                    {identity?.who === 'Müşteri' && (
                      <span className="lx-chip" key={identity.label}>{identity.label}</span>
                    )}
                  </div>
                </div>

                <div className="lx-field">
                  <label htmlFor="lx-pass">Şifre</label>
                  <div className="lx-input">
                    <span className="lx-input-ico"><Icon name="lock" /></span>
                    <input
                      id="lx-pass"
                      type={showLoginPass ? 'text' : 'password'}
                      placeholder="Şifreniz"
                      value={pass}
                      onChange={e => { setPass(e.target.value); setError(''); }}
                      onKeyUp={trackCaps}
                      onKeyDown={trackCaps}
                      autoComplete="current-password"
                    />
                    <button type="button" className="lx-eye" onClick={() => setShowLoginPass(v => !v)} aria-label={showLoginPass ? 'Şifreyi gizle' : 'Şifreyi göster'}>
                      <Icon name={showLoginPass ? 'eye-off' : 'eye'} />
                    </button>
                  </div>
                  {capsOn && <span className="lx-hint lx-hint--warn"><Icon name="caps" size={14} /> Caps Lock açık</span>}
                </div>

                {error && <p className="lx-alert" role="alert"><Icon name="alert" size={18} />{error}</p>}

                <button type="submit" className="lx-btn" disabled={submitting}>
                  {submitting
                    ? <><span className="lx-spinner" /> Giriş yapılıyor…</>
                    : <>Giriş Yap <span className="lx-btn-arrow"><Icon name="arrow" size={18} /></span></>}
                </button>

                <button type="button" className="lx-link" onClick={() => setForgot(true)}>
                  Şifremi unuttum
                </button>
              </form>
            </>
          ) : (
            <>
              <div className="lx-head">
                <button type="button" className="lx-back" onClick={backToLogin}><Icon name="back" size={18} /> Giriş ekranına dön</button>
                <h1 className="lx-title">Şifre sıfırlama</h1>
                <div className="lx-steps" aria-label={`Adım ${stepIndex + 1} / 3`}>
                  {['E-posta', 'Kod', 'Yeni şifre'].map((s, i) => (
                    <span key={s} className={`lx-step${i < stepIndex ? ' is-done' : ''}${i === stepIndex ? ' is-active' : ''}`}>
                      <i>{i < stepIndex ? '✓' : i + 1}</i>{s}
                    </span>
                  ))}
                </div>
                <p className="lx-sub">
                  {forgotStep === 'email' && 'Sisteme kayıtlı e-posta adresinizi girin, size 6 haneli bir kod gönderelim.'}
                  {forgotStep === 'verify' && <><b>{forgotEmail}</b> adresine gönderilen 6 haneli kodu girin.</>}
                  {forgotStep === 'newpass' && 'Yeni şifrenizi belirleyin.'}
                </p>
              </div>

              <form onSubmit={handleForgot} className="lx-form">
                {forgotStep === 'email' && (
                  <div className="lx-field">
                    <label htmlFor="lx-femail">E-posta adresi</label>
                    <div className="lx-input">
                      <span className="lx-input-ico"><Icon name="mail" /></span>
                      <input
                        id="lx-femail"
                        type="email"
                        placeholder="ornek@mail.com"
                        value={forgotEmail}
                        onChange={e => { setForgotEmail(e.target.value); setForgotError(''); }}
                        autoFocus={autoFocus}
                        autoComplete="email"
                        required
                      />
                    </div>
                  </div>
                )}

                {forgotStep === 'verify' && (
                  <div className="lx-field">
                    <label htmlFor="lx-code">Doğrulama kodu</label>
                    <div className="lx-input lx-input--code">
                      <input
                        id="lx-code"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        placeholder="••••••"
                        maxLength="6"
                        value={resetData.code}
                        onChange={e => { setResetData({ ...resetData, code: e.target.value }); setForgotError(''); }}
                        autoFocus
                        required
                      />
                    </div>
                  </div>
                )}

                {forgotStep === 'newpass' && (
                  <>
                    <div className="lx-field">
                      <label htmlFor="lx-np1">Yeni şifre</label>
                      <div className="lx-input">
                        <span className="lx-input-ico"><Icon name="key" /></span>
                        <input
                          id="lx-np1"
                          type={showPass.reset ? 'text' : 'password'}
                          placeholder="En az 6 karakter"
                          value={resetData.newPass}
                          onChange={e => { setResetData({ ...resetData, newPass: e.target.value }); setForgotError(''); }}
                          autoComplete="new-password"
                          autoFocus
                          required
                        />
                        <button type="button" className="lx-eye" onClick={() => setShowPass(p => ({ ...p, reset: !p.reset }))} aria-label="Şifreyi göster/gizle">
                          <Icon name={showPass.reset ? 'eye-off' : 'eye'} />
                        </button>
                      </div>
                    </div>
                    <div className="lx-field">
                      <label htmlFor="lx-np2">Yeni şifre (tekrar)</label>
                      <div className="lx-input">
                        <span className="lx-input-ico"><Icon name="key" /></span>
                        <input
                          id="lx-np2"
                          type={showPass.resetConfirm ? 'text' : 'password'}
                          placeholder="Şifreyi tekrar girin"
                          value={resetData.confirmNewPass}
                          onChange={e => { setResetData({ ...resetData, confirmNewPass: e.target.value }); setForgotError(''); }}
                          autoComplete="new-password"
                          required
                        />
                        <button type="button" className="lx-eye" onClick={() => setShowPass(p => ({ ...p, resetConfirm: !p.resetConfirm }))} aria-label="Şifreyi göster/gizle">
                          <Icon name={showPass.resetConfirm ? 'eye-off' : 'eye'} />
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {forgotError && <p className="lx-alert" role="alert"><Icon name="alert" size={18} />{forgotError}</p>}
                {forgotMsg && <p className="lx-alert lx-alert--ok" role="status"><Icon name="check" size={18} />{forgotMsg}</p>}

                <button type="submit" className="lx-btn">
                  {forgotStep === 'email' ? 'Kod Gönder' : (forgotStep === 'verify' ? 'Kodu Doğrula' : 'Şifreyi Güncelle')}
                  <span className="lx-btn-arrow"><Icon name="arrow" size={18} /></span>
                </button>
              </form>
            </>
          )}
          </div>

          {!isMobile && (
            <aside className="lx-visual">
              <CardDeck cards={deck} />
            </aside>
          )}
        </div>

        <div className="lx-foot">
          {statChips}
          {isSecure && <span className="lx-secure"><Icon name="lock" size={13} /> Güvenli bağlantı</span>}
        </div>
      </div>
    </div>
  );
}
