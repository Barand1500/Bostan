import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import { ETIKET_BOYUTLARI, ETIKET_STILLERI, FLOORS, LIGHTS, SAATLER, SHELVES, SHOW_FIELDS, STORE_TYPES, TENTES, THEMES, parseMagaza3d, resolveTheme } from '../../utils/magaza3d';
import { parseMusteriGorunum } from '../../utils/musteriGorunum';
import { defaultVisual } from '../customer/facts';
import { resolveIskontoOrder } from '../customer/pricing';
import { I } from './icons';
import PanoArt from './PanoArt';
import { useMedia, useNotify, useSection } from './registry';
import { Card, SectionHead, Switch } from './ui';

// three.js yalnızca önizleme açılınca, ayrı parçada yüklenir
const Store3D = lazy(() => import('../customer/store3d/Store3D'));
// Mağaza Stüdyosu: 3D içinde Sims gibi düzenleme (yalnız market); three.js ile birlikte ayrı parçada yüklenir
const Studio = lazy(() => import('./Magaza3DStudio'));
// Canlı Pano: mağazadakileri tavan kameralarından izleme; o da ayrı parçada
const Pano = lazy(() => import('./CanliPano'));

/*
 * Ayarlar > 3D Mağaza: müşterilere açık/kapalı, mağaza tipi (market ya da manav çarşısı),
 * markette hazır tema + ince ayar (duvar, tavan, zemin, raf, ışık), çarşıda tente ve saat,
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
const SHOW_ICO = { kasiyer: 'user', ledYazi: 'spark', anons: 'msg', koli: 'package', afis: 'image', canli: 'globe' };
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
  awning: (p) => <S {...p}><path d="M3.5 5h17l-1.6 6.5H5.1Z" /><path d="M8.2 5 7.6 11.5M12 5v6.5M15.8 5l.6 6.5" /><path d="M5.1 11.5a1.9 1.9 0 0 0 3.8 0 1.9 1.9 0 0 0 3.8 0 1.9 1.9 0 0 0 3.8 0 1.9 1.9 0 0 0 2.4 1.6" /><path d="M5.5 14v6.5M18.5 14v6.5" /></S>,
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

/* ---------- Manav çarşısı çizimleri: sokak, tente ---------- */

const TENTE_COL = { klasik: ['#cf3f3a'], yesil: ['#2f8a57'], renkli: ['#cf3f3a', '#2f8a57', '#e0832b', '#3a74bf', '#d9a92e', '#8a55a6'] };
const STREET_SKY = { gunduz: ['#7fa9e6', '#e6eef8'], gunbatimi: ['#4b5a95', '#ffc98f'], aksam: ['#0e1430', '#5a4f78'] };
const SAAT_BG = {
  gunduz: 'linear-gradient(180deg, #8fb6ec, #e6eef8)',
  gunbatimi: 'linear-gradient(180deg, #4b5a95, #d68a8a 55%, #ffd39a)',
  aksam: 'linear-gradient(180deg, #0e1430, #2b3366 60%, #7a5f7e)',
};
const SAAT_ICO = { gunduz: Ix.sun, gunbatimi: Ix.warm, aksam: Ix.moon };
const FACADES = ['#f3d9a4', '#cfe3cf', '#f2c9b8', '#cbdcee', '#efe3c8', '#e6cfe0'];
const HEAPS = ['#e0412b', '#f08c2a', '#f2c94c', '#7cb342', '#a0322f', '#5b8f3a', '#e86a3a', '#c9b037'];
const STALLS = [[1.1, 2.3], [2.5, 3.5], [3.7, 4.6], [4.8, 5.6], [5.8, 6.5]];
const SEGS = [1, 2.4, 3.6, 4.7, 5.7, 7.2];
const SW = 1.25; // sokağın yarı genişliği (m)

/** Manav çarşısı: iki yanda tenteli tezgahlar ve kasalar, sonda kasa; seçili tente ve saate göre */
function StreetArt({ tente = 'klasik', saat = 'gunduz' }) {
  const gid = useId();
  const pal = TENTE_COL[tente] || TENTE_COL.klasik;
  const sky = STREET_SKY[saat] || STREET_SKY.gunduz;
  const night = saat === 'aksam';
  // Basit perspektif: göz 0,7 m yükseklikte
  const pt = (x, y, z) => [80 + (x / z) * 70, 50 + ((0.7 - y) / z) * 70];
  const poly = (pts) => pts.map(q => pt(...q).map(n => n.toFixed(1)).join(',')).join(' ');
  const out = [];
  [-1, 1].forEach(s => {
    const X = s * SW;
    SEGS.slice(1).forEach((b, i) => {
      const a = SEGS[i];
      const m = (a + b) / 2;
      out.push(<polygon key={`w${s}${i}`} points={poly([[X, 0, a], [X, 0, b], [X, 3.2, b], [X, 3.2, a]])} fill={FACADES[(i * 2 + (s > 0 ? 1 : 0)) % FACADES.length]} />);
      out.push(<polygon key={`p${s}${i}`} points={poly([[X, 1.95, m - 0.22], [X, 1.95, m + 0.22], [X, 2.55, m + 0.22], [X, 2.55, m - 0.22]])} fill={night ? '#ffd98a' : '#56677f'} />);
    });
    STALLS.forEach(([a, b], i) => {
      const k = i + (s > 0 ? 2 : 0);
      out.push(<polygon key={`i${s}${i}`} points={poly([[X, 0, a], [X, 0, b], [X, 1.6, b], [X, 1.6, a]])} fill={night ? '#7a5634' : '#4d3d33'} />);
      // iki kat kasa ve üstlerinde ürün yığınları
      [[s * 1.1, 0.42, 0.7], [s * 0.96, 0.16, 0.44]].forEach(([x, y0, y1], t) => {
        out.push(<polygon key={`c${s}${i}${t}`} points={poly([[x, y0, a + 0.06], [x, y0, b - 0.06], [x, y1, b - 0.06], [x, y1, a + 0.06]])} fill={t ? '#c0915c' : '#a87a49'} />);
        [0, 1, 2].forEach(j => {
          const z = a + 0.24 + ((b - a - 0.48) * j) / 2;
          const col = HEAPS[(k * 3 + j + t * 5) % HEAPS.length];
          [-0.07, 0, 0.07].forEach((dz, q) => {
            const [cx, cy] = pt(x - s * 0.05, y1 + (q === 1 ? 0.07 : 0.04), z + dz);
            out.push(<circle key={`h${s}${i}${t}${j}${q}`} cx={cx.toFixed(1)} cy={cy.toFixed(1)} r={(0.075 * 70 / z).toFixed(2)} fill={col} />);
          });
        });
      });
      // çizgili tente ve saçak
      const n = 4;
      for (let j = 0; j < n; j++) {
        const za = a + ((b - a) * j) / n;
        const zb = a + ((b - a) * (j + 1)) / n;
        const col = j % 2 ? '#fbf7ef' : pal[(k + (j >> 1)) % pal.length];
        out.push(<polygon key={`a${s}${i}${j}`} points={poly([[X, 1.62, za], [X, 1.62, zb], [s * 0.78, 1.24, zb], [s * 0.78, 1.24, za]])} fill={col} />);
        out.push(<polygon key={`v${s}${i}${j}`} points={poly([[s * 0.78, 1.24, za], [s * 0.78, 1.24, zb], [s * 0.78, 1.12, zb], [s * 0.78, 1.12, za]])} fill={col} />);
      }
    });
  });
  // sokak sonunda kasa: tezgah ve lacivert çizgili tente
  const back = [
    <polygon key="bw" points={poly([[-SW, 0, 7.2], [SW, 0, 7.2], [SW, 3.2, 7.2], [-SW, 3.2, 7.2]])} fill="#f0e2c4" />,
    <polygon key="bd" points={poly([[-0.5, 0, 7.2], [0.5, 0, 7.2], [0.5, 1.3, 7.2], [-0.5, 1.3, 7.2]])} fill={night ? '#7a5634' : '#4d3d33'} />,
    ...[-0.62, 0.62].map(x => <polygon key={`bp${x}`} points={poly([[x - 0.16, 1.95, 7.2], [x + 0.16, 1.95, 7.2], [x + 0.16, 2.5, 7.2], [x - 0.16, 2.5, 7.2]])} fill={night ? '#ffd98a' : '#56677f'} />),
    ...[0, 1, 2, 3, 4, 5].map(j => <polygon key={`ba${j}`} points={poly([[-0.6 + j * 0.2, 1.45, 7.2], [-0.4 + j * 0.2, 1.45, 7.2], [-0.4 + j * 0.2, 1.15, 6.75], [-0.6 + j * 0.2, 1.15, 6.75]])} fill={j % 2 ? '#fbf7ef' : '#3a4fd0'} />),
    <polygon key="bk" points={poly([[-0.5, 0, 6.8], [0.5, 0, 6.8], [0.5, 0.5, 6.8], [-0.5, 0.5, 6.8]])} fill="#b98a55" />,
  ];
  // süs ipleri ve flamalar
  const strings = [2.4, 4.2, 6].map((z, i) => {
    const q = (t) => [-SW + 2 * SW * t, 2.2 - 0.32 * 4 * t * (1 - t), z];
    const [x0, y0] = pt(...q(0));
    const [xm, ym] = pt(0, 2.2 - 0.32 * 2, z);
    const [x1, y1] = pt(...q(1));
    return (
      <g key={`s${i}`}>
        <path d={`M${x0.toFixed(1)} ${y0.toFixed(1)}Q${xm.toFixed(1)} ${ym.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`} fill="none" stroke="#3b3b44" strokeWidth=".5" />
        {[0.14, 0.28, 0.42, 0.56, 0.7, 0.84].map((t, j) => {
          const [x, y] = q(t);
          return night
            ? <circle key={j} cx={pt(x, y, z)[0].toFixed(1)} cy={pt(x, y - 0.03, z)[1].toFixed(1)} r={(0.05 * 70 / z).toFixed(2)} fill="#ffe3a0" />
            : <polygon key={j} points={poly([[x - 0.08, y, z], [x + 0.08, y, z], [x, y - 0.17, z]])} fill={j % 2 ? '#f2c94c' : pal[(i + j) % pal.length]} />;
        })}
      </g>
    );
  });
  return (
    <svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="st-m3-room">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={sky[0]} />
          <stop offset="1" stopColor={sky[1]} />
        </linearGradient>
      </defs>
      <rect width="160" height="60" fill={`url(#${gid})`} />
      {night && [[70, 8], [88, 14], [79, 21], [94, 6], [66, 18]].map(([x, y]) => <circle key={`${x}`} cx={x} cy={y} r=".6" fill="#fff" opacity=".8" />)}
      <polygon points={poly([[-SW, 0, 1], [SW, 0, 1], [SW, 0, 7.2], [-SW, 0, 7.2]])} fill="#d8d0c2" />
      <g stroke="#bdb3a3" strokeWidth=".6">
        {[1.3, 1.7, 2.2, 2.9, 3.8, 5].map(z => {
          const [xa, y] = pt(-SW, 0, z);
          const [xb] = pt(SW, 0, z);
          return <line key={z} x1={xa.toFixed(1)} y1={y.toFixed(1)} x2={xb.toFixed(1)} y2={y.toFixed(1)} />;
        })}
        <line x1="80" y1={pt(0, 0, 1)[1].toFixed(1)} x2="80" y2={pt(0, 0, 7.2)[1].toFixed(1)} />
      </g>
      {back}
      {out}
      {strings}
      {saat === 'gunbatimi' && <rect width="160" height="100" fill="#ff8a3d" opacity=".1" />}
      {night && <rect width="160" height="100" fill="#0b1230" opacity=".28" />}
    </svg>
  );
}

/** Tente rengi düğmesindeki çizgili, dişli tente */
function TenteArt({ kind }) {
  const pal = TENTE_COL[kind] || TENTE_COL.klasik;
  return (
    <svg viewBox="0 0 64 40" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="st-m3-pat">
      <rect width="64" height="40" fill="#f3efe6" />
      <rect y="5" width="64" height="2.4" fill="#6b5643" />
      {Array.from({ length: 8 }, (_, i) => (
        <path key={i} d={`M${i * 8} 7.4h8v18a4 4 0 0 1-8 0Z`} fill={i % 2 ? '#fbf7ef' : pal[(i >> 1) % pal.length]} />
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

/** Önizleme başlamadan önce: temanın (çarşıda sokağın) küçük çizimi büyük boyda */
function Poster({ th, street, onStart, busy }) {
  return (
    <div className="st-m3-poster">
      {street ? <StreetArt tente={street.tente} saat={street.saat} /> : <RoomArt th={th} />}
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
  // Geri al / yinele (Stüdyo'daki taşımalar dahil her değişiklik): değişiklikten önceki hali saklanır
  const [hist, setHist] = useState({ undo: [], redo: [] });
  const patch = (fn) => {
    const cur = edit || base;
    setHist(h => ({ undo: [...h.undo.slice(-59), cur], redo: [] }));
    setEdit(prev => fn(prev || base));
  };
  const undo = () => {
    const prev = hist.undo[hist.undo.length - 1];
    if (!prev) return;
    setHist(h => ({ undo: h.undo.slice(0, -1), redo: [...h.redo, v] }));
    setEdit(prev);
  };
  const redo = () => {
    const next = hist.redo[hist.redo.length - 1];
    if (!next) return;
    setHist(h => ({ undo: [...h.undo, v], redo: h.redo.slice(0, -1) }));
    setEdit(next);
  };
  const forget = () => setHist({ undo: [], redo: [] });
  const [studio, setStudio] = useState(false);
  const [pano, setPano] = useState(false);
  // Manav çarşısı: tema ve ince ayar yerine tente ve saat; reyon yerine tezgah
  const manav = v.tip === 'manav';
  const setManav = (key, val) => patch(c => ({ ...c, manav: { ...c.manav, [key]: val } }));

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
  const cold = manav ? 'Soğuk Vitrin' : 'Soğutucu';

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
    if (result.success) { setEdit(null); forget(); notify({ ok: true, text: '3D Mağaza ayarları kaydedildi.' }); }
    else notify({ ok: false, text: result.error || 'Ayarlar kaydedilemedi.' });
    return !!result.success;
  };
  const discard = () => { setEdit(null); forget(); };

  useSection('magaza3d', {
    dirty, saving,
    summary: `${base.acik ? 'Açık' : 'Kapalı'} · ${base.tip === 'manav' ? STORE_TYPES.manav.label : (THEMES[base.tema] || THEMES.ferah).label}`,
    onSave: save, onDiscard: discard,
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
  // Mağaza tipi ve tente de sahneyi yeniden kurar; saat anında değişir
  const dTip = useDebounced(v.tip, 300);
  const dTente = useDebounced(v.manav.tente, 650);
  const pvCfg = useMemo(() => {
    const [f, fc] = dFloor.split('|');
    const renk = { ...v.renk, shelf: dShelf };
    delete renk.floor;
    delete renk.floorColor;
    if (f) renk.floor = f;
    if (fc) renk.floorColor = fc;
    return { ...v, tip: dTip, manav: { ...v.manav, tente: dTente }, renk, reyon: dReyon, goster: dGoster };
  }, [v, dReyon, dGoster, dFloor, dShelf, dTip, dTente]);
  const pricing = useMemo(() => ({
    discount: 0, categories, markalar, order: resolveIskontoOrder(siteSettings?.iskonto_sirasi), gorunum, dv: defaultVisual(siteSettings),
  }), [categories, markalar, siteSettings, gorunum]);

  const floorOpts = Object.entries(FLOORS).map(([k, label]) => ({ value: k, label, art: <FloorArt kind={k} color={th.floor === k ? th.floorColor : FLOOR_SW[k][0]} /> }));
  const shelfOpts = Object.entries(SHELVES).map(([k, label]) => ({ value: k, label, art: <ShelfArt kind={k} /> }));
  const lightOpts = Object.entries(LIGHTS).map(([k, label]) => {
    const Ic = LIGHT_ICO[k];
    return { value: k, label, bg: SKY[k], art: <Ic size={20} />, tone: k === 'aksam' ? 'is-night' : '' };
  });
  const tenteOpts = Object.entries(TENTES).map(([k, label]) => ({ value: k, label, art: <TenteArt kind={k} /> }));
  const saatOpts = Object.entries(SAATLER).map(([k, label]) => {
    const Ic = SAAT_ICO[k];
    return { value: k, label, bg: SAAT_BG[k], art: <Ic size={20} />, tone: k === 'gunduz' ? '' : 'is-night' };
  });
  const stopLabel = (s) => (!manav ? s.label : s.id === 'cephe' ? 'Giriş Kemeri' : s.id === 'reyon' ? 'Tezgah' : s.label);

  /* ---------- Paylaşılan parçalar: sayfada (manav) ve Mağaza Stüdyosu'nda (market) aynı denetimler ---------- */
  const themeGrid = (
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
  );
  const tuneBlock = (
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
  );
  const sahneList = (
    <ul className="st-toggles">
      {SHOW_FIELDS.map(f => {
        const Ic = I[SHOW_ICO[f.key]] || I.info;
        const on = v.goster[f.key] !== false;
        const label = (manav && f.manav?.label) || f.label;
        const desc = (manav && f.manav?.desc) || f.desc;
        const set = (val) => patch(c => ({ ...c, goster: { ...c.goster, [f.key]: val } }));
        return (
          <li key={f.key} id={`st-f-m3-g-${f.key}`} className={on ? 'is-on' : ''}>
            <button type="button" className="st-toggle-hit" onClick={() => set(!on)} aria-label={label} tabIndex={-1} />
            <span className="st-toggle-ico"><Ic size={19} /></span>
            <div><b>{label}</b><p>{desc}</p></div>
            <Switch checked={on} onChange={set} label={label} />
          </li>
        );
      })}
    </ul>
  );
  // Ürün adları Pano'da sepet satırlarına yazılır (stokta olmayanlar da: sepette kalmış olabilir)
  const productById = useMemo(() => new Map(products.map(p => [p.id, p])), [products]);
  const panoCard = (
    <Card title="Canlı Pano" className="st-m3-pano" sub={manav
      ? 'Çarşıdakileri tavandaki kameralardan izleyin: kim hangi tezgahta, sepetinde ne var, anında görün.'
      : 'Mağazadakileri tavandaki kameralardan izleyin: kim hangi reyonda, sepetinde ne var, anında görün.'}>
      <div className="st-m3-sh">
        <button type="button" className="st-m3-sh-art" onClick={() => setPano(true)} aria-label="Canlı Pano'yu aç">
          <PanoArt />
          <span className="st-m3-sh-play"><I.eye size={20} />Panoyu Aç</span>
        </button>
        <ul className="st-m3-sh-list">
          <li><b>4 kamera</b><span>girişten kasaya, 1–4 tuşlarıyla geçilir</span></li>
          <li><b>Sepetler</b><span>kim nerede, sepetinde ne var, ne kadar tuttu</span></li>
          <li><b>Takip</b><span>birine tıklayınca tavan kamerası onu izler</span></li>
          <li><b>Yalnız yönetici</b><span>müşteri ekranında hiçbir şey değişmez</span></li>
        </ul>
      </div>
      <button type="button" className="st-btn is-block" onClick={() => setPano(true)}><I.eye size={18} />Canlı Pano'yu Aç</button>
    </Card>
  );
  const studioCard = (
    <Card title="Mağaza Stüdyosu" className="st-m3-studio" sub="Mağazanın içinde dolaşarak düzenleyin: reyonları tutup taşıyın, afiş ve saksı ekleyin, fiyat etiketlerini tasarlayın.">
      <div className="st-m3-sh">
        <button type="button" className="st-m3-sh-art" onClick={() => setStudio(true)} aria-label="Mağaza Stüdyosu'nu aç">
          <RoomArt th={th} />
          <span className="st-m3-sh-play"><I.cube size={22} />Stüdyoyu Aç</span>
        </button>
        <ul className="st-m3-sh-list">
          <li><b>{num}</b> reyon{Object.keys(v.duzen.reyon).length ? ' · elle yerleştirildi' : ' · otomatik dizili'}</li>
          <li><b>{v.duzen.afis ? v.duzen.afis.length : 'Otomatik'}</b>{v.duzen.afis ? ' duvar afişi' : ' duvar afişleri'}</li>
          <li><b>{v.duzen.saksi ? v.duzen.saksi.length : 'Varsayılan'}</b>{v.duzen.saksi ? ' saksı' : ' saksılar'}</li>
          <li><b>{ETIKET_STILLERI[v.etiket.stil]?.label || 'Beyaz'}</b> fiyat etiketi · {ETIKET_BOYUTLARI[v.etiket.boyut]}</li>
        </ul>
      </div>
      <button type="button" className="st-btn is-block" onClick={() => setStudio(true)}><I.cube size={18} />Mağaza Stüdyosu'nu Aç</button>
    </Card>
  );

  return (
    <>
      <SectionHead id="magaza3d" icon="cube" title="3D Mağaza" desc="Müşterilerin yürüyerek gezdiği 3D mağazanın tipini, görünümünü ve reyon düzenini ayarlayın." />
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

          <Card title="Mağaza Tipi" sub="Müşteriler kapalı bir markette mi, yoksa tenteli tezgahların sıralandığı açık hava bir çarşı sokağında mı gezsin?">
            <div className="st-m3-themes st-m3-types" role="radiogroup" aria-label="Mağaza Tipi" id="st-f-m3-tip">
              {Object.entries(STORE_TYPES).map(([key, t]) => {
                const on = v.tip === key;
                return (
                  <button key={key} type="button" role="radio" aria-checked={on} className={`st-m3-theme${on ? ' is-on' : ''}`} onClick={() => patch(c => ({ ...c, tip: key }))}>
                    <span className="st-m3-theme-art">{key === 'manav' ? <StreetArt tente={v.manav.tente} saat={v.manav.saat} /> : <RoomArt th={th} />}</span>
                    <span className="st-m3-theme-txt">
                      <b>{t.label}</b>
                      <small>{t.desc}</small>
                    </span>
                    {on && <i className="st-opt-check"><I.check size={14} /></i>}
                  </button>
                );
              })}
            </div>
          </Card>

          {manav && (
            <Card title="Çarşı Görünümü" sub="Sokağın havası: tezgahların tente rengi ve günün saati.">
              <div className="st-m3-tune">
                <TuneRow id="st-f-m3-tente" icon={Ix.awning} title="Tente Rengi" hint="Tezgahların üstündeki çizgili tenteler">
                  <Tiles value={v.manav.tente} options={tenteOpts} onChange={k => setManav('tente', k)} label="Tente Rengi" />
                </TuneRow>
                <TuneRow id="st-f-m3-saat" icon={Ix.sun} title="Günün Saati" hint="Gökyüzü, ışık; akşam fenerler yanar">
                  <Tiles value={v.manav.saat} options={saatOpts} onChange={k => setManav('saat', k)} label="Günün Saati" className="is-light" />
                </TuneRow>
              </div>
            </Card>
          )}

          {!manav && studioCard}
          {panoCard}

          {manav && <>
          <Card title={manav ? 'Tezgah Düzeni' : 'Reyon Düzeni'} sub={manav
            ? 'Her ana kategori çarşıda bir tezgahtır. Sürükleyerek ya da oklarla sıralayın; girişe en yakın tezgah en üstteki.'
            : 'Her ana kategori mağazada bir reyondur. Sürükleyerek ya da oklarla sıralayın; girişe en yakın reyon en üstteki.'}
            right={<button type="button" className="st-btn is-ghost is-sm" onClick={() => patch(c => ({ ...c, reyon: { ...c.reyon, sira: [] } }))} disabled={!v.reyon.sira.length}><I.refresh size={16} />Katalog Sırası</button>}>
            <div className="st-m3-rsum" aria-live="polite">
              <span><b>{num}</b> {manav ? 'tezgah' : 'reyon'}</span>
              <span className={soguk ? 'is-cold' : ''}><Ix.snow size={14} /><b>{soguk}</b> {manav ? 'soğuk vitrin' : 'soğutucu'}</span>
              <span className={gizli ? 'is-hid' : ''}><I.eyeOff size={14} /><b>{gizli}</b> gizli</span>
            </div>
            {rows.length === 0 ? (
              <p className="st-m3-none">Henüz kategori yok. Kategoriler bölümünden ana kategori ekleyince reyonlar burada listelenir.</p>
            ) : (
              <div className="st-m3-rt" id="st-f-m3-reyon">
                <div className="st-m3-rt-head" aria-hidden="true">
                  <span /><span>Sıra</span><span>{manav ? 'Tezgah' : 'Reyon'}</span><span id="st-f-m3-soguk">{cold}</span><span id="st-f-m3-gizli">3D'de Göster</span><span />
                </div>
                <ol ref={listRef}>
                  {rows.map((c, idx) => {
                    const hid = isOn(v.reyon.gizli, c.id);
                    const isCold = isOn(v.reyon.soguk, c.id);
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
                          <small>{n ? `${n} ürün` : 'Ürün yok, 3D\'de görünmez'}{isCold && !hid ? (manav ? ' · soğuk vitrin' : ' · camlı dolap') : ''}{hid ? ' · 3D\'de gizli' : ''}</small>
                        </div>
                        <span className="st-m3-sx is-s1" data-l={cold}>
                          <Switch checked={isCold} onChange={(on) => toggleIn('soguk', c.id, on)} label={`${c.name}: ${cold}`} />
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
            <p className="st-m3-foot"><I.info size={15} /><span>{manav
              ? 'Soğuk vitrinli tezgahlarda kasaların üstünde eğik bir cam siper durur. Gizlenen tezgahlar 3D\'de hiç yer almaz, katalogda görünmeye devam eder. Kategorisi olmayan ürünler en sondaki “Diğer Ürünler” tezgahındadır.'
              : 'Soğutucu reyonlar camlı, ışıklı dolapta durur. Gizlenen reyonlar 3D\'de hiç yer almaz, katalogda görünmeye devam eder. Kategorisi olmayan ürünler en sondaki “Diğer Ürünler” reyonundadır.'}</span></p>
          </Card>

          <Card title="Sahne Öğeleri" sub={manav ? 'Çarşıyı canlandıran ayrıntılar. Kapattıklarınız 3D\'de görünmez.' : 'Mağazayı canlandıran ayrıntılar. Kapattıklarınız 3D\'de görünmez.'}>
            {sahneList}
          </Card>
          </>}
        </div>

        <aside className="st-m3-pv" aria-label="Canlı Önizleme">
          <div className="st-m3-pv-cap">
            <span className="st-bp-cap">Canlı Önizleme</span>
            <span className={`st-m3-live${live && !studio && !pano ? ' is-on' : ''}`}><i />{live && !studio && !pano ? (manav ? STORE_TYPES.manav.label : theme.label) : 'Hazır'}</span>
          </div>
          <div className="st-m3-stage" ref={stageRef}>
            {live && !studio && !pano ? (
              <Suspense fallback={<Poster th={th} street={manav ? v.manav : null} busy />}>
                <Store3D
                  preview previewStop={stop} config={pvCfg}
                  products={shown} kids={kids} catById={catById} ozelFiyatlar={NO_CART} listOn={false} pricing={pricing}
                  cart={NO_CART} cartLines={NO_LINES} cartSum={NO_SUM} cartCount={0} onQty={noop}
                  onOpenCart={noop} onOpenProduct={noop} onClose={noop}
                  siteName={siteSettings?.site_adi || ''} logo={siteSettings?.logo || ''} reduced={reduced}
                />
              </Suspense>
            ) : <Poster th={th} street={manav ? v.manav : null} onStart={touch ? () => setLive(true) : null} />}
            {!v.acik && <span className="st-m3-off"><I.eyeOff size={14} />Müşterilere Kapalı</span>}
          </div>
          <div className="st-m3-stops" role="radiogroup" aria-label="Kamera">
            {STOPS.map(s => (
              <button key={s.label} type="button" role="radio" aria-checked={stop === s.id} className={stop === s.id ? 'is-on' : ''} onClick={() => setStop(s.id)} disabled={!live}>{stopLabel(s)}</button>
            ))}
          </div>
          <small className="st-pv-cap">{manav
            ? 'Günün saati anında değişir; tente, tezgah düzeni ve sahne öğeleri bir an sonra yeniden kurulur. Kaydet\'e basana kadar müşteriler değişikliği görmez.'
            : 'Renk, zemin ve ışık anında değişir; reyon düzeni ve sahne öğeleri bir an sonra yeniden kurulur. Kaydet\'e basana kadar müşteriler değişikliği görmez.'}</small>
        </aside>
      </div>
      {pano && (
        <Suspense fallback={<div className="st-pano-boot" role="status" style={{ position: 'fixed', inset: 0, zIndex: 150, background: '#0b0e18' }} />}>
          <Pano
            config={base} names={productById} onClose={() => setPano(false)}
            store={{ products: shown, kids, catById, pricing, siteName: siteSettings?.site_adi || '', logo: siteSettings?.logo || '', reduced }}
          />
        </Suspense>
      )}
      {studio && !manav && (
        <Suspense fallback={<div className="m3s-boot" role="status"><span className="s3-cube" aria-hidden="true"><i /><i /><i /></span>Stüdyo açılıyor</div>}>
          <Studio
            value={v} base={base} dirty={dirty} saving={saving} patch={patch} onSave={save} onDiscard={discard} onClose={() => setStudio(false)}
            undo={undo} redo={redo} canUndo={hist.undo.length > 0} canRedo={hist.redo.length > 0}
            gorunum={<>{themeGrid}{tuneBlock}</>} sahne={sahneList} shelfOpts={shelfOpts} custom={custom} onResetRenk={resetRenk} themeLabel={theme.label}
            reyon={{ rows, numbers, counts, cold, isOn, toggleIn, moveTo }}
            store={{ products: shown, kids, catById, pricing, siteName: siteSettings?.site_adi || '', logo: siteSettings?.logo || '', reduced }}
          />
        </Suspense>
      )}
    </>
  );
}
