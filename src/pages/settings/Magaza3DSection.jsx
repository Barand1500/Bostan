import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import { FLOORS, LIGHTS, SHELVES, SHOW_FIELDS, THEMES, parseMagaza3d, resolveTheme } from '../../utils/magaza3d';
import { parseMusteriGorunum } from '../../utils/musteriGorunum';
import { defaultVisual } from '../customer/facts';
import { resolveIskontoOrder } from '../customer/pricing';
import { I } from './icons';
import { useMedia, useNotify, useSection } from './registry';
import { Card, SectionHead, Switch } from './ui';

// three.js yalnızca önizleme açılınca, ayrı parçada yüklenir
const Store3D = lazy(() => import('../customer/store3d/Store3D'));

/*
 * Ayarlar > 3D Mağaza: müşterilere açık/kapalı, hazır tema + ince ayar (duvar, tavan, zemin, raf, ışık),
 * reyon düzeni (sıra, soğutucu, gizle), sahne öğeleri ve sağda canlı 3D önizleme.
 * Kayıt: site_settings.magaza3d_ayarlari (utils/magaza3d.js biçimi).
 */

const WALLS = ['#f6f7fb', '#f3ece2', '#e9ebef', '#e6eee3', '#eaf0f8', '#f4e8e1', '#e7e0d3'];
const CEILS = ['#ffffff', '#fbf8f3', '#eef0f3', '#e9e4da', '#3a3f4b', '#2c3560'];
const FLOOR_SW = {
  karo: ['#eee6da', '#f2efe9', '#e3e5e8', '#dad2c4', '#c9ccd1'],
  parke: ['#c9a27a', '#dcbf98', '#b38660', '#9a6f4e', '#e2cfb4'],
  beton: ['#cfd2d6', '#bfc3c8', '#dad7d0', '#aab0b7', '#e4e3df'],
  mozaik: ['#e9e4d8', '#efeae1', '#ddd6ca', '#e2e2df', '#d7cfc2'],
};
const SHELF_COL = { beyaz: ['#f8f9fc', '#d9deea'], ahsap: ['#dcbd93', '#b48d5c'], antrasit: ['#4b515d', '#353a44'] };
const LAMP = { gunduz: '#ffffff', sicak: '#fff1dc', aksam: '#ffe6c2' };
const TINT = { gunduz: null, sicak: ['#ffb14d', 0.07], aksam: ['#ff8a3d', 0.14] };
const SKY = {
  gunduz: 'linear-gradient(180deg, #bcd2fb, #e6eefd 60%, #f7f4ee)',
  sicak: 'linear-gradient(180deg, #c3d3f2, #f1ede6 58%, #fbe9d2)',
  aksam: 'linear-gradient(180deg, #2f3a6b, #8b6f9e 48%, #f0ad86 78%, #f8d2aa)',
};
const STOPS = [
  { id: null, label: 'Otomatik Tur' }, { id: 'genel', label: 'Genel Bakış' }, { id: 'reyon', label: 'Reyon' },
  { id: 'kasa', label: 'Kasa' }, { id: 'cephe', label: 'Dış Cephe' },
];
const SHOW_ICO = { kasiyer: 'user', ledYazi: 'spark', anons: 'msg', koli: 'package', afis: 'image' };
const NO_CART = {};
const NO_LINES = [];
const NO_SUM = { total: 0 };
const noop = () => {};
const byOrder = (a, b) => ((a.sira ?? 999999) - (b.sira ?? 999999)) || String(a.name).localeCompare(String(b.name), 'tr');

/* ---------- Renk yardımcıları ---------- */
const rgbOf = (h) => { const n = parseInt(String(h).slice(1), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const lum = (h) => { const [r, g, b] = rgbOf(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
const shade = (h, k) => {
  const c = rgbOf(h).map(v => Math.round(Math.max(0, Math.min(255, k >= 0 ? v + (255 - v) * k : v * (1 + k)))));
  return `#${c.map(v => v.toString(16).padStart(2, '0')).join('')}`;
};

/** Değeri gecikmeli izler (yeniden kurulum gerektiren değişiklikler art arda gelince bir kez kurulsun) */
function useDebounced(value, ms) {
  const [d, setD] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setD(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return d;
}

/* ---------- Küçük ikonlar ---------- */
const S = ({ size = 18, children }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const Ix = {
  wall: (p) => <S {...p}><rect x="3.5" y="5" width="17" height="14" rx="2" /><path d="M3.5 9.7h17M3.5 14.3h17M9 5v4.7M15 9.7v4.6M9 14.3V19" /></S>,
  ceiling: (p) => <S {...p}><path d="M3.5 5h17M12 5v4" /><path d="M7.5 13a4.5 4.5 0 0 1 9 0Z" /><path d="M12 16.5v1M8 18.5l-.7.8M16 18.5l.7.8" /></S>,
  floor: (p) => <S {...p}><path d="M7 6h10l4.5 13h-19Z" /><path d="M12 6v13M4.6 12.5h14.8" /></S>,
  shelf: (p) => <S {...p}><rect x="4.5" y="3.5" width="15" height="17" rx="1.6" /><path d="M4.5 9.2h15M4.5 14.8h15M8 7.2v2M11 6.6v2.6M14.5 12.4v2.4M8 18v2.6M12 18.2v2.4" /></S>,
  sun: (p) => <S {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4" /></S>,
  warm: (p) => <S {...p}><path d="M3 17.5h18M6 21h12" /><path d="M7.5 17.5a4.5 4.5 0 0 1 9 0" /><path d="M12 6.5v2.5M5.6 9.6l1.6 1.4M18.4 9.6l-1.6 1.4" /></S>,
  moon: (p) => <S {...p}><path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10Z" /><path d="M16.5 4v3M15 5.5h3" /></S>,
  snow: (p) => <S {...p}><path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9" /><path d="m9.5 4.5 2.5 2 2.5-2M9.5 19.5l2.5-2 2.5 2" /></S>,
  play: (p) => <S {...p}><path d="M8 5.5v13l10.5-6.5Z" fill="currentColor" /></S>,
  drop: (p) => <S {...p}><path d="m14.5 6.5 3 3M6 18l-1.5 1.5M7 15l8.6-8.6a2.1 2.1 0 0 1 3 3L10 18l-4 1 1-4Z" /></S>,
};
const LIGHT_ICO = { gunduz: Ix.sun, sicak: Ix.warm, aksam: Ix.moon };

/* ---------- Çizimler: tema kartı, zemin, raf ---------- */

/** Mağazanın içinden küçük bir görünüm: tavan, duvarlar, zemin deseni, iki yanda raflar */
function RoomArt({ th }) {
  const V = [80, 46];
  const fl = th.floorColor;
  const line = shade(fl, lum(fl) < 0.45 ? -0.35 : -0.16);
  const fx = (xb) => 52 + (xb / 160) * 56;
  const conv = (n) => Array.from({ length: n - 1 }, (_, i) => {
    const xb = ((i + 1) * 160) / n;
    return <line key={`c${i}`} x1={xb} y1="100" x2={fx(xb)} y2="64" />;
  });
  const hor = (ys) => ys.map(y => <line key={`h${y}`} x1={52 - ((y - 64) / 36) * 52} y1={y} x2={108 + ((y - 64) / 36) * 52} y2={y} />);
  let pattern;
  if (th.floor === 'karo') pattern = [...conv(6), ...hor([67.5, 72, 78.5, 88])];
  else if (th.floor === 'parke') pattern = [...conv(18), ...[[30, 92], [62, 84], [96, 77], [128, 88], [44, 72], [112, 70]].map(([x, y]) => <line key={`t${x}`} x1={x} y1={y} x2={x + 2.6} y2={y} />)];
  else if (th.floor === 'beton') pattern = [...conv(2), ...hor([76])];
  else pattern = [...conv(8), ...hor([67, 71, 77, 86])];
  const dots = th.floor === 'mozaik'
    ? [[20, 94], [38, 86], [58, 92], [74, 80], [92, 88], [116, 94], [134, 84], [66, 70], [100, 72], [48, 77], [124, 76], [84, 96], [28, 98], [146, 97]]
    : [];
  const [sf, se] = SHELF_COL[th.shelf] || SHELF_COL.beyaz;
  const tint = TINT[th.light];
  const lamp = LAMP[th.light] || '#fff';
  const gondola = (side) => {
    const s = side; // -1 sol, 1 sağ
    const ox = (x) => (s < 0 ? x : 160 - x);
    const t = 0.55;
    const fx0 = 46;
    const bx = fx0 + (V[0] - fx0) * t;
    const top0 = 40;
    const bot0 = 100;
    const topB = top0 + (V[1] - top0) * t;
    const botB = bot0 + (V[1] - bot0) * t;
    const boards = [0.18, 0.38, 0.58, 0.78].map(k => [top0 + (bot0 - top0) * k, topB + (botB - topB) * k]);
    const goods = ['#7c8cf0', '#f59e5b', '#5fb79a', '#f2c94c', '#e88aa0'];
    return (
      <g>
        <polygon points={`${ox(fx0)},${top0} ${ox(bx)},${topB} ${ox(bx)},${botB} ${ox(fx0)},${bot0}`} fill={sf} />
        {boards.map(([ya, yb], i) => {
          const ya2 = ya - 5.5;
          const yb2 = yb - 2.6;
          return (
            <g key={i}>
              <polygon points={`${ox(fx0 + 1)},${ya2} ${ox(bx - 1)},${yb2} ${ox(bx - 1)},${yb} ${ox(fx0 + 1)},${ya}`} fill={goods[(i + (s > 0 ? 2 : 0)) % goods.length]} opacity=".55" />
              <line x1={ox(fx0)} y1={ya} x2={ox(bx)} y2={yb} stroke={se} strokeWidth="1.3" />
            </g>
          );
        })}
        <rect x={s < 0 ? 30 : 114} y={top0} width="16" height={bot0 - top0} fill={se} />
        <rect x={s < 0 ? 30 : 114} y={top0} width="16" height="4" fill="#4f63e0" opacity=".85" />
      </g>
    );
  };
  return (
    <svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="st-m3-room">
      <polygon points="0,0 160,0 108,28 52,28" fill={th.ceiling} />
      <polygon points="58,0 66,0 76,28 73,28" fill={lamp} stroke="rgba(18,26,62,.08)" strokeWidth=".6" />
      <polygon points="94,0 102,0 87,28 84,28" fill={lamp} stroke="rgba(18,26,62,.08)" strokeWidth=".6" />
      <polygon points="0,0 52,28 52,64 0,100" fill={shade(th.wall, -0.07)} />
      <polygon points="160,0 108,28 108,64 160,100" fill={shade(th.wall, -0.035)} />
      <rect x="52" y="28" width="56" height="36" fill={th.wall} />
      <rect x="52" y="37" width="56" height="1.6" fill="#4f63e0" opacity=".8" />
      <rect x="67" y="41" width="26" height="6" rx="1" fill="#2f3fb8" />
      <rect x="71" y="43.4" width="18" height="1.2" rx=".6" fill="#fff" opacity=".9" />
      <polygon points="0,100 52,64 108,64 160,100" fill={fl} />
      <g stroke={line} strokeWidth=".7" opacity=".6">{pattern}</g>
      {dots.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r=".9" fill={shade(fl, -0.3)} opacity=".7" />)}
      {gondola(-1)}
      {gondola(1)}
      {tint && <rect width="160" height="100" fill={tint[0]} opacity={tint[1]} />}
    </svg>
  );
}

/** Zemin türü düğmesindeki küçük desen (yukarıdan) */
function FloorArt({ kind, color }) {
  const l = shade(color, lum(color) < 0.45 ? -0.35 : -0.16);
  let g;
  if (kind === 'karo') g = [<path key="a" d="M0 20h64M21 0v40M43 0v40" />];
  else if (kind === 'parke') g = [<path key="a" d="M0 8h64M0 16h64M0 24h64M0 32h64M14 0v8M40 8v8M24 16v8M52 16v8M8 24v8M34 32v8" />];
  else if (kind === 'beton') g = [<path key="a" d="M32 0v40M0 20h64" opacity=".5" />];
  else g = [<path key="a" d="M0 13.3h64M0 26.6h64M16 0v40M32 0v40M48 0v40" />];
  const chips = kind === 'mozaik' ? [[5, 5], [11, 9], [24, 4], [38, 8], [56, 5], [7, 20], [27, 19], [44, 22], [58, 18], [12, 33], [21, 30], [36, 34], [52, 31]] : [];
  return (
    <svg viewBox="0 0 64 40" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="st-m3-pat">
      <rect width="64" height="40" fill={color} />
      {kind === 'beton' && <><circle cx="16" cy="12" r="11" fill={shade(color, -0.05)} opacity=".6" /><circle cx="48" cy="30" r="13" fill={shade(color, 0.12)} opacity=".6" /></>}
      <g stroke={l} strokeWidth="1" fill="none" opacity=".7">{g}</g>
      {chips.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 3 ? 0.9 : 1.4} fill={i % 2 ? shade(color, -0.32) : shade(color, 0.5)} />)}
    </svg>
  );
}

/** Raf stili düğmesindeki küçük raf */
function ShelfArt({ kind }) {
  const [f, e] = SHELF_COL[kind] || SHELF_COL.beyaz;
  const goods = ['#7c8cf0', '#f59e5b', '#5fb79a', '#f2c94c'];
  return (
    <svg viewBox="0 0 64 40" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="st-m3-pat">
      <rect width="64" height="40" fill="#f3f4f8" />
      <rect x="10" y="4" width="44" height="34" rx="1.5" fill={f} stroke={e} strokeWidth="1.2" />
      {[13, 23, 33].map((y, i) => (
        <g key={y}>
          {[0, 1, 2, 3].map(k => <rect key={k} x={13 + k * 10} y={y - 7} width="7" height="7" rx="1" fill={goods[(k + i) % 4]} opacity=".75" />)}
          <rect x="10" y={y} width="44" height="2" fill={e} />
        </g>
      ))}
    </svg>
  );
}

/* ---------- Parçalar ---------- */

function Swatches({ value, options, onChange, label }) {
  const custom = !options.includes(value);
  return (
    <div className="st-m3-sw" role="radiogroup" aria-label={label}>
      {options.map(c => (
        <button key={c} type="button" role="radio" aria-checked={value === c} aria-label={`${label}: ${c.toUpperCase()}`} title={c.toUpperCase()}
          className={`${value === c ? 'is-on' : ''}${lum(c) < 0.5 ? ' is-dark' : ''}`} style={{ '--c': c }} onClick={() => onChange(c)}>
          {value === c && <I.check size={14} />}
        </button>
      ))}
      <label className={`st-m3-sw-own${custom ? ' is-on' : ''}${custom && lum(value) < 0.5 ? ' is-dark' : ''}`} style={custom ? { '--c': value } : undefined} title="Özel Renk Seç">
        <input type="color" value={value} onChange={e => onChange(e.target.value.toLowerCase())} aria-label={`${label}: özel renk`} />
        {custom ? <I.check size={14} /> : <Ix.drop size={15} />}
      </label>
      <code className="st-m3-hex">{value.toUpperCase()}</code>
    </div>
  );
}

function Tiles({ value, options, onChange, label, className = '' }) {
  return (
    <div className={`st-m3-tiles ${className}`} role="radiogroup" aria-label={label}>
      {options.map(o => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value}
          className={`st-m3-tile${value === o.value ? ' is-on' : ''}`} onClick={() => onChange(o.value)}>
          <span className={`st-m3-tile-art ${o.tone || ''}`} style={o.bg ? { background: o.bg } : undefined}>{o.art}</span>
          <span className="st-m3-tile-txt">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

function TuneRow({ id, icon: Ic, title, hint, changed, children }) {
  return (
    <div className="st-m3-row" id={id}>
      <div className="st-m3-row-h">
        <span className="st-m3-row-ico"><Ic size={19} /></span>
        <div>
          <b>{title}{changed && <i className="st-m3-chg" title="Temadan farklı" aria-label="Temadan farklı" />}</b>
          <small>{hint}</small>
        </div>
      </div>
      <div className="st-m3-row-c">{children}</div>
    </div>
  );
}

/** Önizleme başlamadan önce: temanın küçük çizimi büyük boyda */
function Poster({ th, onStart, busy }) {
  return (
    <div className="st-m3-poster">
      <RoomArt th={th} />
      {onStart && (
        <button type="button" className="st-btn st-m3-start" onClick={onStart}><Ix.play size={16} />Önizlemeyi Başlat</button>
      )}
      {busy && <span className="st-m3-busy"><i className="st-spin" style={{ width: 16, height: 16 }} />Önizleme Yükleniyor</span>}
    </div>
  );
}

/* ---------- Bölüm ---------- */

export default function Magaza3DSection() {
  const { siteSettings, updateSiteSettings, categories, products, markalar } = useData();
  const notify = useNotify();
  const gorunum = useMemo(() => parseMusteriGorunum(siteSettings?.musteri_gorunum_ayarlari), [siteSettings?.musteri_gorunum_ayarlari]);
  const base = useMemo(() => parseMagaza3d(siteSettings?.magaza3d_ayarlari, gorunum.magaza3d), [siteSettings?.magaza3d_ayarlari, gorunum.magaza3d]);
  const [edit, setEdit] = useState(null); // null = değişiklik yok
  const [saving, setSaving] = useState(false);
  const v = edit || base;
  const th = resolveTheme(v);
  const theme = THEMES[v.tema] || THEMES.ferah;
  const custom = Object.keys(v.renk).length > 0;
  const dirty = !!edit && JSON.stringify(parseMagaza3d(edit)) !== JSON.stringify(base);
  const patch = (fn) => setEdit(prev => fn(prev || base));

  /* Tema ve ince ayar: temayla aynı değer seçilirse ince ayar silinir */
  const pickTheme = (key) => patch(c => ({ ...c, tema: key, renk: {} }));
  const setRenk = (key, val) => patch(c => {
    const renk = { ...c.renk };
    const t = THEMES[c.tema] || THEMES.ferah;
    if (val === t[key]) delete renk[key]; else renk[key] = val;
    return { ...c, renk };
  });
  const setFloor = (kind) => patch(c => {
    const renk = { ...c.renk };
    const t = THEMES[c.tema] || THEMES.ferah;
    if (kind === t.floor) { delete renk.floor; delete renk.floorColor; } else { renk.floor = kind; renk.floorColor = FLOOR_SW[kind][0]; }
    return { ...c, renk };
  });
  const resetRenk = () => patch(c => ({ ...c, renk: {} }));

  /* Reyonlar: kök kategoriler; sıra = groupAisles ile aynı (sira önce, kalanlar katalog sırasıyla) */
  const shown = useMemo(() => (gorunum.stoksuz === 'gizle' ? products.filter(p => p.inStock !== false) : products), [products, gorunum.stoksuz]);
  const { kids, catById } = useMemo(() => {
    const byId = new Map(categories.map(c => [c.id, c]));
    const k = new Map();
    categories.forEach(c => {
      const key = c.parentId ?? null;
      if (!k.has(key)) k.set(key, []);
      k.get(key).push(c);
    });
    k.forEach(list => list.sort(byOrder));
    return { kids: k, catById: byId };
  }, [categories]);
  const counts = useMemo(() => {
    const m = new Map();
    shown.forEach(p => {
      let cur = catById.get((p.categoryIds || [])[0]);
      const seen = new Set();
      while (cur?.parentId && !seen.has(cur.id)) { seen.add(cur.id); cur = catById.get(cur.parentId); }
      if (cur) m.set(cur.id, (m.get(cur.id) || 0) + 1);
    });
    return m;
  }, [shown, catById]);
  const roots = kids.get(null) || [];
  const rank = new Map(v.reyon.sira.map((id, i) => [String(id), i]));
  const rows = roots
    .map((c, i) => ({ c, r: rank.has(String(c.id)) ? rank.get(String(c.id)) : v.reyon.sira.length + i }))
    .sort((a, b) => a.r - b.r)
    .map(x => x.c);
  const isOn = (list, id) => list.some(x => String(x) === String(id));
  const toggleIn = (key, id, on) => patch(c => {
    const list = c.reyon[key].filter(x => String(x) !== String(id));
    return { ...c, reyon: { ...c.reyon, [key]: on ? [...list, id] : list } };
  });
  const moveTo = (id, to) => {
    const ids = rows.map(c => c.id).filter(x => x !== id);
    ids.splice(Math.max(0, Math.min(ids.length, to)), 0, id);
    patch(c => ({ ...c, reyon: { ...c.reyon, sira: ids } }));
  };
  // Reyon numaraları 3D'deki gibi: gizli ve ürünsüz reyonlar sayılmaz
  const numbers = new Map();
  for (const c of rows) if (!isOn(v.reyon.gizli, c.id) && counts.get(c.id)) numbers.set(c.id, numbers.size + 1);
  const num = numbers.size;
  const soguk = rows.filter(c => isOn(v.reyon.soguk, c.id) && !isOn(v.reyon.gizli, c.id)).length;
  const gizli = rows.filter(c => isOn(v.reyon.gizli, c.id)).length;

  // Sürükle-bırak: tutamaçtan işaretçiyle; satırların ortasına göre yeni yer hesaplanır
  const listRef = useRef(null);
  const drag = useRef(null);
  const [dragId, setDragId] = useState(null);
  const gripDown = (id) => (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { id, pid: e.pointerId };
    setDragId(id);
  };
  const gripMove = (e) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pid || !listRef.current) return;
    let to = 0;
    [...listRef.current.children].forEach(li => {
      if (li.dataset.id === String(d.id)) return;
      const r = li.getBoundingClientRect();
      if (e.clientY > r.top + r.height / 2) to++;
    });
    if (rows.findIndex(c => c.id === d.id) !== to) moveTo(d.id, to);
    if (e.clientY < 70) window.scrollBy(0, -14);
    else if (e.clientY > window.innerHeight - 70) window.scrollBy(0, 14);
  };
  const gripUp = (e) => {
    if (drag.current && e.pointerId === drag.current.pid) { drag.current = null; setDragId(null); }
  };
  // Klavyeyle taşınınca odak tutamaçta kalsın
  const focusId = useRef(null);
  const gripKey = (id, idx) => (e) => {
    const to = e.key === 'ArrowUp' ? idx - 1 : e.key === 'ArrowDown' ? idx + 1 : -1;
    if (to < 0 || to >= rows.length) return;
    e.preventDefault();
    focusId.current = id;
    moveTo(id, to);
  };
  useEffect(() => {
    if (focusId.current == null) return;
    listRef.current?.querySelector(`[data-id="${focusId.current}"] .st-m3-grip`)?.focus();
    focusId.current = null;
  });

  const save = async () => {
    setSaving(true);
    const result = await updateSiteSettings({ magaza3d_ayarlari: JSON.stringify(parseMagaza3d(v)) });
    setSaving(false);
    if (result.success) { setEdit(null); notify({ ok: true, text: '3D Mağaza ayarları kaydedildi.' }); }
    else notify({ ok: false, text: result.error || 'Ayarlar kaydedilemedi.' });
  };

  useSection('magaza3d', {
    dirty, saving,
    summary: `${base.acik ? 'Açık' : 'Kapalı'} · ${(THEMES[base.tema] || THEMES.ferah).label}`,
    onSave: save, onDiscard: () => setEdit(null),
  });

  /* ---------- Canlı önizleme ---------- */
  const touch = useMedia('(max-width: 860px), (pointer: coarse)');
  const reduced = useMedia('(prefers-reduced-motion: reduce)');
  const stageRef = useRef(null);
  // Masaüstünde göründüğü an, mobilde düğmeyle başlar; bir kez başlayınca pencere daralsa da açık kalır
  const [live, setLive] = useState(false);
  const [stop, setStop] = useState(null);
  useEffect(() => {
    if (touch || live || !stageRef.current) return undefined;
    const io = new IntersectionObserver(([en]) => { if (en.isIntersecting) setLive(true); }, { rootMargin: '120px' });
    io.observe(stageRef.current);
    return () => io.disconnect();
  }, [touch, live]);
  // Reyon ve sahne öğeleri sahneyi yeniden kurar: art arda tıklamalar bir kez kurulsun; zemin rengi sürüklenirken doku her an çizilmesin
  const dReyon = useDebounced(v.reyon, 650);
  const dGoster = useDebounced(v.goster, 650);
  const dFloor = useDebounced(`${v.renk.floor || ''}|${v.renk.floorColor || ''}`, 140);
  // Raf stili de sahneyi yeniden kurar: temalar arasında hızlı gezinirken renkler anında, raflar en sonda değişsin
  const dShelf = useDebounced(th.shelf, 650);
  const pvCfg = useMemo(() => {
    const [f, fc] = dFloor.split('|');
    const renk = { ...v.renk, shelf: dShelf };
    delete renk.floor;
    delete renk.floorColor;
    if (f) renk.floor = f;
    if (fc) renk.floorColor = fc;
    return { ...v, renk, reyon: dReyon, goster: dGoster };
  }, [v, dReyon, dGoster, dFloor, dShelf]);
  const pricing = useMemo(() => ({
    discount: 0, categories, markalar, order: resolveIskontoOrder(siteSettings?.iskonto_sirasi), gorunum, dv: defaultVisual(siteSettings),
  }), [categories, markalar, siteSettings, gorunum]);

  const floorOpts = Object.entries(FLOORS).map(([k, label]) => ({ value: k, label, art: <FloorArt kind={k} color={th.floor === k ? th.floorColor : FLOOR_SW[k][0]} /> }));
  const shelfOpts = Object.entries(SHELVES).map(([k, label]) => ({ value: k, label, art: <ShelfArt kind={k} /> }));
  const lightOpts = Object.entries(LIGHTS).map(([k, label]) => {
    const Ic = LIGHT_ICO[k];
    return { value: k, label, bg: SKY[k], art: <Ic size={20} />, tone: k === 'aksam' ? 'is-night' : '' };
  });

  return (
    <>
      <SectionHead id="magaza3d" icon="cube" title="3D Mağaza" desc="Müşterilerin raflar arasında yürüyerek gezdiği mağazanın görünümünü ve reyon düzenini ayarlayın." />
      <div className="st-m3">
        <div className="st-stack st-m3-main">
          <Card title="Müşteri Erişimi">
            <ul className="st-toggles">
              <li id="st-f-m3-acik" className={v.acik ? 'is-on' : ''}>
                <button type="button" className="st-toggle-hit" onClick={() => patch(c => ({ ...c, acik: !c.acik }))} aria-label="Müşterilere 3D Mağazayı Göster" tabIndex={-1} />
                <span className="st-toggle-ico"><I.cube size={19} /></span>
                <div>
                  <b>Müşterilere 3D Mağazayı Göster</b>
                  <p>Müşteriler raflar arasında yürüyerek alışveriş yapar. Kapatınca müşteri ekranındaki 3D Mağaza düğmesi kaybolur, alışverişin geri kalanı aynen çalışır; buradaki ayarlar saklanır.</p>
                </div>
                <Switch checked={v.acik} onChange={(on) => patch(c => ({ ...c, acik: on }))} label="Müşterilere 3D Mağazayı Göster" />
              </li>
            </ul>
          </Card>

          <Card title="Tema" sub="Hazır bir görünümle başlayın; aşağıdaki ince ayarlarla kendinize göre değiştirin.">
            <div className="st-m3-themes" role="radiogroup" aria-label="Tema" id="st-f-m3-tema">
              {Object.entries(THEMES).map(([key, t]) => {
                const on = v.tema === key;
                const look = on ? th : resolveTheme({ tema: key, renk: {} });
                return (
                  <button key={key} type="button" role="radio" aria-checked={on} className={`st-m3-theme${on ? ' is-on' : ''}`} onClick={() => pickTheme(key)}>
                    <span className="st-m3-theme-art"><RoomArt th={look} /></span>
                    <span className="st-m3-theme-txt">
                      <b>{t.label}</b>
                      <small>{FLOORS[look.floor]} · {LIGHTS[look.light]}</small>
                    </span>
                    {on && custom && <em className="st-m3-tag">İnce Ayarlı</em>}
                    {on && <i className="st-opt-check"><I.check size={14} /></i>}
                  </button>
                );
              })}
            </div>
          </Card>

          <Card title="İnce Ayar" sub={`${theme.label} temasının üstüne kendi dokunuşlarınız. Değiştirmedikleriniz temadan gelir.`}
            right={<button type="button" className="st-btn is-ghost is-sm" onClick={resetRenk} disabled={!custom}><I.refresh size={16} />Temaya Dön</button>}>
            <div className="st-m3-tune">
              <TuneRow id="st-f-m3-wall" icon={Ix.wall} title="Duvar Rengi" hint="Yan ve arka duvarlar" changed={!!v.renk.wall}>
                <Swatches value={th.wall} options={WALLS} onChange={c => setRenk('wall', c)} label="Duvar Rengi" />
              </TuneRow>
              <TuneRow id="st-f-m3-ceiling" icon={Ix.ceiling} title="Tavan Rengi" hint="Işık şeritleri tavanda kalır" changed={!!v.renk.ceiling}>
                <Swatches value={th.ceiling} options={CEILS} onChange={c => setRenk('ceiling', c)} label="Tavan Rengi" />
              </TuneRow>
              <TuneRow id="st-f-m3-floor" icon={Ix.floor} title="Zemin" hint="Türü ve rengi" changed={!!(v.renk.floor || v.renk.floorColor)}>
                <Tiles value={th.floor} options={floorOpts} onChange={setFloor} label="Zemin Türü" className="is-4" />
                <Swatches value={th.floorColor} options={FLOOR_SW[th.floor] || FLOOR_SW.karo} onChange={c => setRenk('floorColor', c)} label="Zemin Rengi" />
              </TuneRow>
              <TuneRow id="st-f-m3-shelf" icon={Ix.shelf} title="Raf Stili" hint="Raf gövdesi ve tahtaları" changed={!!v.renk.shelf}>
                <Tiles value={th.shelf} options={shelfOpts} onChange={k => setRenk('shelf', k)} label="Raf Stili" />
              </TuneRow>
              <TuneRow id="st-f-m3-light" icon={I.bulb} title="Işık" hint="Işığın rengi ve mağazanın havası" changed={!!v.renk.light}>
                <Tiles value={th.light} options={lightOpts} onChange={k => setRenk('light', k)} label="Işık" className="is-light" />
              </TuneRow>
            </div>
          </Card>

          <Card title="Reyon Düzeni" sub="Her ana kategori mağazada bir reyondur. Sürükleyerek ya da oklarla sıralayın; girişe en yakın reyon en üstteki."
            right={<button type="button" className="st-btn is-ghost is-sm" onClick={() => patch(c => ({ ...c, reyon: { ...c.reyon, sira: [] } }))} disabled={!v.reyon.sira.length}><I.refresh size={16} />Katalog Sırası</button>}>
            <div className="st-m3-rsum" aria-live="polite">
              <span><b>{num}</b> reyon</span>
              <span className={soguk ? 'is-cold' : ''}><Ix.snow size={14} /><b>{soguk}</b> soğutucu</span>
              <span className={gizli ? 'is-hid' : ''}><I.eyeOff size={14} /><b>{gizli}</b> gizli</span>
            </div>
            {rows.length === 0 ? (
              <p className="st-m3-none">Henüz kategori yok. Kategoriler bölümünden ana kategori ekleyince reyonlar burada listelenir.</p>
            ) : (
              <div className="st-m3-rt" id="st-f-m3-reyon">
                <div className="st-m3-rt-head" aria-hidden="true">
                  <span /><span>Sıra</span><span>Reyon</span><span id="st-f-m3-soguk">Soğutucu</span><span id="st-f-m3-gizli">3D'de Göster</span><span />
                </div>
                <ol ref={listRef}>
                  {rows.map((c, idx) => {
                    const hid = isOn(v.reyon.gizli, c.id);
                    const cold = isOn(v.reyon.soguk, c.id);
                    const n = counts.get(c.id) || 0;
                    return (
                      <li key={c.id} data-id={c.id} className={`st-m3-rr${hid ? ' is-off' : ''}${dragId === c.id ? ' is-drag' : ''}${!n ? ' is-empty' : ''}`}>
                        <button type="button" className="st-m3-grip" aria-label={`${c.name}: taşımak için sürükleyin ya da yukarı/aşağı ok tuşlarına basın`}
                          onPointerDown={gripDown(c.id)} onPointerMove={gripMove} onPointerUp={gripUp} onPointerCancel={gripUp}
                          onKeyDown={gripKey(c.id, idx)}>
                          <I.grip size={18} />
                        </button>
                        <span className="st-m3-no">{numbers.get(c.id) ?? '–'}</span>
                        <div className="st-m3-rn">
                          <b>{c.name}</b>
                          <small>{n ? `${n} ürün` : 'Ürün yok, 3D\'de görünmez'}{cold && !hid ? ' · camlı dolap' : ''}{hid ? ' · 3D\'de gizli' : ''}</small>
                        </div>
                        <span className="st-m3-sx is-s1" data-l="Soğutucu">
                          <Switch checked={cold} onChange={(on) => toggleIn('soguk', c.id, on)} label={`${c.name}: Soğutucu`} />
                        </span>
                        <span className="st-m3-sx is-s2" data-l="3D'de Göster">
                          <Switch checked={!hid} onChange={(on) => toggleIn('gizli', c.id, !on)} label={`${c.name}: 3D'de Göster`} />
                        </span>
                        <span className="st-m3-arrows">
                          <button type="button" className="st-iconbtn is-sm" onClick={() => moveTo(c.id, idx - 1)} disabled={idx === 0} aria-label={`${c.name} yukarı`}><I.up size={17} /></button>
                          <button type="button" className="st-iconbtn is-sm" onClick={() => moveTo(c.id, idx + 1)} disabled={idx === rows.length - 1} aria-label={`${c.name} aşağı`}><I.down size={17} /></button>
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
            <p className="st-m3-foot"><I.info size={15} /><span>Soğutucu reyonlar camlı, ışıklı dolapta durur. Gizlenen reyonlar 3D'de hiç yer almaz, katalogda görünmeye devam eder. Kategorisi olmayan ürünler en sondaki “Diğer Ürünler” reyonundadır.</span></p>
          </Card>

          <Card title="Sahne Öğeleri" sub="Mağazayı canlandıran ayrıntılar. Kapattıklarınız 3D'de görünmez.">
            <ul className="st-toggles">
              {SHOW_FIELDS.map(f => {
                const Ic = I[SHOW_ICO[f.key]] || I.info;
                const on = v.goster[f.key] !== false;
                const set = (val) => patch(c => ({ ...c, goster: { ...c.goster, [f.key]: val } }));
                return (
                  <li key={f.key} id={`st-f-m3-g-${f.key}`} className={on ? 'is-on' : ''}>
                    <button type="button" className="st-toggle-hit" onClick={() => set(!on)} aria-label={f.label} tabIndex={-1} />
                    <span className="st-toggle-ico"><Ic size={19} /></span>
                    <div><b>{f.label}</b><p>{f.desc}</p></div>
                    <Switch checked={on} onChange={set} label={f.label} />
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>

        <aside className="st-m3-pv" aria-label="Canlı Önizleme">
          <div className="st-m3-pv-cap">
            <span className="st-bp-cap">Canlı Önizleme</span>
            <span className={`st-m3-live${live ? ' is-on' : ''}`}><i />{live ? theme.label : 'Hazır'}</span>
          </div>
          <div className="st-m3-stage" ref={stageRef}>
            {live ? (
              <Suspense fallback={<Poster th={th} busy />}>
                <Store3D
                  preview previewStop={stop} config={pvCfg}
                  products={shown} kids={kids} catById={catById} ozelFiyatlar={NO_CART} listOn={false} pricing={pricing}
                  cart={NO_CART} cartLines={NO_LINES} cartSum={NO_SUM} cartCount={0} onQty={noop}
                  onOpenCart={noop} onOpenProduct={noop} onClose={noop}
                  siteName={siteSettings?.site_adi || ''} logo={siteSettings?.logo || ''} reduced={reduced}
                />
              </Suspense>
            ) : <Poster th={th} onStart={touch ? () => setLive(true) : null} />}
            {!v.acik && <span className="st-m3-off"><I.eyeOff size={14} />Müşterilere Kapalı</span>}
          </div>
          <div className="st-m3-stops" role="radiogroup" aria-label="Kamera">
            {STOPS.map(s => (
              <button key={s.label} type="button" role="radio" aria-checked={stop === s.id} className={stop === s.id ? 'is-on' : ''} onClick={() => setStop(s.id)} disabled={!live}>{s.label}</button>
            ))}
          </div>
          <small className="st-pv-cap">Renk, zemin ve ışık anında değişir; reyon düzeni ve sahne öğeleri bir an sonra yeniden kurulur. Kaydet'e basana kadar müşteriler değişikliği görmez.</small>
        </aside>
      </div>
    </>
  );
}
