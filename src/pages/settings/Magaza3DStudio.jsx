import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Store3D from '../customer/store3d/Store3D';
import { LABEL_SIZES, drawShelfLabel } from '../customer/store3d/art';
import { ROTATABLE, snapshotDuzen } from '../customer/store3d/editor';
import { presetDuzen } from '../customer/store3d/layout';
import { fold } from '../customer/facts';
import {
  AFIS_BOYUT, AFIS_CERCEVE, ETIKET_BILGI, ETIKET_BOYUTLARI, ETIKET_RENKLERI, ETIKET_STILLERI, KURYELER, MARKA_LOGO, SAKSILAR, SHELVES, SUSLER, activeSus, etiketOf,
} from '../../utils/magaza3d';
import { I } from './icons';
import { Switch } from './ui';
import './magaza3d-studio.css';

/*
 * Mağaza Stüdyosu: yönetici 3D mağazayı içinde dolaşarak düzenler (yalnız market tipi).
 *   Sahne: Store3D (edit) + editor.js. Kuşbakışı ya da içeriden bakış; nesneler tutulup taşınır, saksı ve afiş eklenir.
 *   Sağ panel: hiçbir şey seçili değilse mağaza geneli (Görünüm, Etiketler, Reyonlar: hazır dizilişler, Sahne: marka
 *   logoları); bir nesne seçilince yalnız onun ayarları (reyon: yönü, raf stili, soğutucu, reyona özel fiyat etiketi;
 *   pano: yönü; afiş: ürün, boyut, çerçeve; saksı: tür). Reyon, pano ve sepet R ile ya da üstündeki Döndür düğmesiyle döner.
 *   Bütün değişiklikler Ayarlar > 3D Mağaza'nın taslağına yazılır (patch); Kaydet'e basılana kadar müşteriler görmez.
 *   Geri al / yinele bölümün geçmişindedir (Ctrl+Z, Ctrl+Y).
 */

const NO_CART = {};
const NO_LINES = [];
const NO_SUM = { total: 0, count: 0 };
const noop = () => {};
let toastSeq = 0;
const nextToast = () => ++toastSeq;
const isTouch = () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

const Ix = {
  orbit: (p) => <I.cube {...p} />,
  walk: ({ size = 18 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="13" cy="4.5" r="1.8" /><path d="m9 21 2.5-6.5L14 16v5M7.5 11.5 10 8.5l3.5-.5 2 3.5 3 1M11.5 14.5 13 9" />
    </svg>
  ),
  undo: ({ size = 18 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg>
  ),
  redo: ({ size = 18 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 14 5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></svg>
  ),
  rotL: ({ size = 18 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5" /><path d="M4 4v4.5h4.5" /></svg>
  ),
  rotR: ({ size = 18 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.4-5.7L20 8.5" /><path d="M20 4v4.5h-4.5" /></svg>
  ),
  minus: ({ size = 18 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M5 12h14" /></svg>
  ),
  home: ({ size = 18 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" /><rect x="8.5" y="8.5" width="7" height="7" rx="1.5" /></svg>
  ),
  snow: ({ size = 16 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9" /><path d="m9.5 4.5 2.5 2 2.5-2M9.5 19.5l2.5-2 2.5 2" /></svg>
  ),
  frame: ({ size = 18 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="3.5" width="14" height="17" rx="1.5" /><rect x="8" y="6.5" width="8" height="7" rx="1" /><path d="M8 17h5" /></svg>
  ),
  paint: ({ size = 18 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.9 1.6-1.7 0-1.4-1.2-1.7-1.2-2.9 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5C21 6 17 3 12 3Z" /><circle cx="7.5" cy="11" r="1.1" fill="currentColor" /><circle cx="10.5" cy="7.2" r="1.1" fill="currentColor" /><circle cx="15" cy="7.5" r="1.1" fill="currentColor" /></svg>
  ),
  list: ({ size = 18 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" fill="currentColor" /><circle cx="4.5" cy="12" r="1" fill="currentColor" /><circle cx="4.5" cy="18" r="1" fill="currentColor" /></svg>
  ),
  leaf: ({ size = 18 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14Z" /><path d="M5 19 13 11" /></svg>
  ),
  focus: ({ size = 17 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m20 20-3.6-3.6M11 8.5v5M8.5 11h5" /></svg>
  ),
  turn: ({ size = 18 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" /><path d="M19.5 4v4h-4" /><rect x="9.3" y="9.3" width="5.4" height="5.4" rx="1" /></svg>
  ),
  board: ({ size = 18 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4.5" y="3.5" width="15" height="12" rx="1.8" /><path d="M8 7.5h8M8 11h5M8 15.5V21M16 15.5V21" /></svg>
  ),
};

// Ön ucun (tabela, pano yüzü) baktığı yön: editor.js rotate(_, to)
const YONLER = ['Girişe', 'Sağa', 'Arkaya', 'Sola'];

// Hazır dizilişler (layout.js: presetDuzen)
const PRESETS = [
  { k: 'klasik', l: 'Klasik Sıralar', d: 'Sıra sıra, girişe göre ortalı' },
  { k: 'cadde', l: 'Fırsat Caddesi', d: 'Ortada geniş cadde, Fırsat Köşesi tam ortada' },
  { k: 'enine', l: 'Enine Reyonlar', d: 'Reyonlar ortadaki koridora bakar' },
  { k: 'depo', l: 'Depo Düzeni', d: 'Reyonlar arasında palet yığınları' },
];

/* Hazır dizilişlerin kuşbakışı çizimi: reyonlar, Fırsat Köşesi (turuncu), paletler, giriş */
function PresetArt({ k }) {
  const bar = '#a9b5ef';
  const v = (x, y, h = 14) => <rect key={`${x}-${y}`} x={x} y={y} width="8" height={h} rx="1.5" fill={bar} />;
  const hz = (x, y, w = 24) => <rect key={`${x}-${y}`} x={x} y={y} width={w} height="7" rx="1.5" fill={bar} />;
  const deal = (x, y) => <rect x={x} y={y} width="8" height="8" rx="2" fill="#ea580c" />;
  return (
    <svg viewBox="0 0 80 54" aria-hidden="true">
      <rect x="1" y="1" width="78" height="52" rx="6" fill="#f6f7fb" stroke="#dfe4f2" />
      <rect x="33" y="50" width="14" height="4" fill="#f6f7fb" />
      {k === 'klasik' && <>{[13, 25, 37, 49, 61].map(x => v(x, 8))}{[19, 31, 43, 55].map(x => v(x, 27))}{deal(9, 42)}</>}
      {k === 'cadde' && <>{[6, 16, 56, 66].map(x => v(x, 7))}{[6, 16, 56, 66].map(x => v(x, 26))}{deal(36, 22)}</>}
      {k === 'enine' && <>{[7, 17, 27].map(y => hz(6, y))}{[7, 17, 27].map(y => hz(50, y))}{deal(36, 10)}</>}
      {k === 'depo' && <>{[10, 36, 62].map(x => v(x, 7))}{[10, 36, 62].map(x => v(x, 27))}{[[22, 10], [48, 10], [22, 30], [48, 30]].map(([x, y]) => <rect key={`p${x}${y}`} x={x} y={y} width="6" height="8" rx="1" fill="#d6b888" />)}</>}
    </svg>
  );
}

/* Kurye araçlarının yandan küçük çizimleri (Sahne > Kurye Aracı); sağa doğru gider */
const KURYE_SHORT = { panelvan: 'Panelvan', elektrik: 'Elektrikli Van', kamyonet: 'Kamyonet', motor: 'Motosiklet', kapali: 'Kapalı' };
function CourierArt({ k }) {
  const ACC = '#4f63e0';
  const wheel = (x, r = 4.2) => <g key={x}><circle cx={x} cy={30 - r} r={r} fill="#2a2f44" /><circle cx={x} cy={30 - r} r={r * 0.42} fill="#c9ced9" /></g>;
  return (
    <svg viewBox="0 0 64 34" aria-hidden="true">
      <path d="M3 30.5h58" stroke="#dfe4f2" strokeWidth="1.2" />
      {k === 'panelvan' && <>
        <path d="M4 8a3 3 0 0 1 3-3h37l9 9.5h2.5a2 2 0 0 1 2 2V25a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" fill="#fbfcfe" stroke="#c4cada" />
        <path d="M45 7.5h-1.5v7h8z" fill="#26304d" />
        <rect x="8" y="10" width="26" height="6" rx="1.5" fill={ACC} />
        <rect x="4.5" y="20" width="52" height="1.8" fill={ACC} />
        {wheel(15)}{wheel(48)}
      </>}
      {k === 'elektrik' && <>
        <path d="M6 9a4 4 0 0 1 4-4h31c3 0 5 1.5 7 4l5 6.5h1.5a2.5 2.5 0 0 1 2.5 2.5V24a3 3 0 0 1-3 3H8a2 2 0 0 1-2-2z" fill={ACC} />
        <path d="M43 10h4.5l4.5 5.5h-9z" fill="#26304d" />
        <rect x="10" y="12" width="25" height="6" rx="1.5" fill="#ffffff" />
        <rect x="11.5" y="13.5" width="3" height="3" rx=".8" fill={ACC} />
        <rect x="54" y="17" width="3.5" height="1.4" rx=".7" fill="#eaf1ff" />
        {wheel(16)}{wheel(46)}
      </>}
      {k === 'kamyonet' && <>
        <rect x="9" y="21" width="44" height="4" fill="#3a4258" />
        <rect x="4" y="3" width="36" height="20" rx="1.5" fill="#fbfcfe" stroke="#c4cada" />
        <rect x="8" y="9.5" width="28" height="6.5" rx="1.5" fill={ACC} />
        <path d="M42 10a2 2 0 0 1 2-2h7c1.5 0 2.5.8 3.2 2l2.8 6v9a2 2 0 0 1-2 2H42z" fill={ACC} />
        <path d="M46 10.5h5.5l2.8 5.5H46z" fill="#26304d" />
        {wheel(14, 4.6)}{wheel(50, 4.6)}
      </>}
      {k === 'motor' && <>
        <rect x="11" y="8" width="13" height="10" rx="2" fill="#fbfcfe" stroke="#c4cada" />
        <rect x="12.5" y="11.5" width="10" height="3" rx="1" fill={ACC} />
        <path d="M13 20a3 3 0 0 1 3-3h14l3 6h9l4-11h2.5l-4 14H18a5 5 0 0 1-5-5z" fill={ACC} />
        <rect x="16" y="15.5" width="13" height="2.6" rx="1.3" fill="#232838" />
        <path d="M47.5 12l-1.5-5.5M44 6.5h5" stroke="#232838" strokeWidth="1.8" strokeLinecap="round" />
        {wheel(18, 4.6)}{wheel(47, 4.6)}
      </>}
      {k === 'kapali' && <>
        <path d="M24 13h16l1.6 15H22.4z" fill="#f2ede3" stroke="#c9b48e" />
        <path d="M28 13v-2a4 4 0 0 1 8 0v2" fill="none" stroke="#c9b48e" strokeWidth="1.4" />
        <path d="M18 6l28 24" stroke="#8c94b3" strokeWidth="1.6" strokeLinecap="round" />
      </>}
    </svg>
  );
}

/* Saksı türlerinin küçük çizimleri (ekleme çubuğu ve tür seçimi) */
function PlantArt({ t }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <path d="M13 27h14l-2 9H15z" fill="#3a4256" />
      {t === 'bush' && <><circle cx="20" cy="17" r="8" fill="#4f8a5a" /><circle cx="14.5" cy="20" r="5.5" fill="#79ac6f" /><circle cx="25.5" cy="20.5" r="5" fill="#5f9a62" /></>}
      {t === 'blade' && <>{[-9, -5, -1, 3, 7].map((d, i) => <path key={i} d={`M20 27 C${20 + d * 0.4} 20 ${20 + d} 12 ${20 + d * 1.1} ${6 + (i % 2) * 3}`} stroke={i % 2 ? '#79ac6f' : '#4f8a5a'} strokeWidth="2.6" fill="none" strokeLinecap="round" />)}</>}
      {t === 'agac' && <><path d="M20 27V14" stroke="#7a5a3a" strokeWidth="2.2" /><circle cx="20" cy="10" r="7" fill="#4f8a5a" /><circle cx="15" cy="13" r="4.5" fill="#79ac6f" /><circle cx="25" cy="12.5" r="4.5" fill="#5f9a62" /></>}
    </svg>
  );
}

const STIL_SW = { beyaz: ['#ffffff', '#121a3e'], sari: ['#ffd84a', '#1c1a10'], koyu: ['#20264c', '#ffffff'], karton: ['#d6b888', '#33230f'] };
const CERCEVE_SW = { lacivert: '#2c3560', ahsap: '#d8b98d', beyaz: '#fbfcfe', siyah: '#1b2030' };

/** Etiketin canlı önizlemesi: gerçek iki ürün (biri indirimliyse o da) aynı çizimle */
function LabelPreview({ opt, samples }) {
  const ref = useRef(null);
  const sz = LABEL_SIZES[opt.boyut] || LABEL_SIZES.o;
  const list = samples || NO_LINES;
  useEffect(() => {
    const c = ref.current;
    if (!c || !list.length) return;
    const gap = 14;
    c.width = sz.w;
    c.height = list.length * sz.h + (list.length - 1) * gap;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    list.forEach((info, i) => drawShelfLabel(ctx, 0, i * (sz.h + gap), info, opt));
  }, [opt, list, sz]);
  if (!list.length) return null;
  // ekrandaki boy rafta görüneceği ölçüye göre: küçük etiket önizlemede de küçük
  const scale = sz.qw / LABEL_SIZES.b.qw;
  return (
    <div className="m3s-lab-pv">
      <canvas ref={ref} style={{ width: `${Math.round(scale * 100)}%` }} aria-label="Etiket önizlemesi" role="img" />
    </div>
  );
}

/** Fiyat etiketi tasarımı: biçim, vurgu rengi, boyut, bilgiler */
function LabelDesigner({ value, onChange, samples }) {
  const set = (k, val) => onChange({ ...value, [k]: val });
  const setBilgi = (k, val) => onChange({ ...value, bilgi: { ...value.bilgi, [k]: val } });
  return (
    <div className="m3s-lab">
      <LabelPreview opt={value} samples={samples} />
      <div className="m3s-fld">
        <span className="m3s-fld-l">Biçim</span>
        <div className="m3s-tiles is-4" role="radiogroup" aria-label="Etiket biçimi">
          {Object.entries(ETIKET_STILLERI).map(([k, s]) => (
            <button key={k} type="button" role="radio" aria-checked={value.stil === k} className={value.stil === k ? 'is-on' : ''} onClick={() => set('stil', k)} title={s.desc}>
              <span className="m3s-sw-tag" style={{ background: STIL_SW[k][0], color: STIL_SW[k][1] }}><i /><b>12,50</b></span>
              <small>{s.label}</small>
            </button>
          ))}
        </div>
      </div>
      <div className="m3s-fld">
        <span className="m3s-fld-l">Vurgu Rengi <em>indirimsiz etiketin solunda şerit</em></span>
        <div className="m3s-dots" role="radiogroup" aria-label="Vurgu rengi">
          <button type="button" role="radio" aria-checked={!value.renk} className={`is-none${!value.renk ? ' is-on' : ''}`} onClick={() => set('renk', null)} aria-label="Şeritsiz" title="Şeritsiz" />
          {ETIKET_RENKLERI.map(c => (
            <button key={c} type="button" role="radio" aria-checked={value.renk === c} className={value.renk === c ? 'is-on' : ''} style={{ '--c': c }} onClick={() => set('renk', c)} aria-label={c} />
          ))}
        </div>
      </div>
      <div className="m3s-fld">
        <span className="m3s-fld-l">Boyut</span>
        <div className="m3s-seg" role="radiogroup" aria-label="Etiket boyutu">
          {Object.entries(ETIKET_BOYUTLARI).map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={value.boyut === k} className={value.boyut === k ? 'is-on' : ''} onClick={() => set('boyut', k)}>{l}</button>
          ))}
        </div>
      </div>
      <div className="m3s-fld">
        <span className="m3s-fld-l">Etikette Görünenler</span>
        <ul className="m3s-checks">
          <li className="is-fixed"><span><b>Ürün Adı, Fiyat ve KDV</b><small>Her etikette; eski fiyat üstte çizili</small></span><I.lock size={15} /></li>
          {ETIKET_BILGI.map(f => (
            <li key={f.key}>
              <span><b>{f.label}</b><small>{f.desc}</small></span>
              <Switch checked={!!value.bilgi[f.key]} onChange={(on) => setBilgi(f.key, on)} label={f.label} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Afiş: hangi ürün (otomatik ya da seçilen), boyut, çerçeve */
function PosterPanel({ it, products, highlights, onSet, onRemove }) {
  const [q, setQ] = useState('');
  const byId = useMemo(() => new Map(products.map(p => [String(p.id), p])), [products]);
  const cur = it.pid != null ? byId.get(String(it.pid)) : null;
  const list = useMemo(() => {
    const t = fold(q.trim());
    if (t.length < 2) return highlights.slice(0, 8).map(h => ({ p: h.p, tag: h.kind === 'indirim' ? `%${h.pct} indirim` : h.kind === 'yeni' ? 'Yeni' : h.kind === 'fiyat' ? 'Fiyatı değişti' : 'Stokta az' }));
    const toks = t.split(/\s+/).filter(Boolean);
    return products.filter(p => { const n = fold(`${p.name} ${p.stokKodu || ''} ${p.markaAd || ''}`); return toks.every(x => n.includes(x)); }).slice(0, 30).map(p => ({ p }));
  }, [q, products, highlights]);
  return (
    <>
      <div className="m3s-fld">
        <span className="m3s-fld-l">Afişteki Ürün</span>
        <button type="button" className={`m3s-pick${it.pid == null ? ' is-on' : ''}`} onClick={() => onSet({ pid: null })}>
          <span className="m3s-pick-ico"><I.spark size={17} /></span>
          <span><b>Otomatik</b><small>İndirimli ve öne çıkan ürünlerden sırayla</small></span>
          {it.pid == null && <I.check size={16} />}
        </button>
        {cur && (
          <div className="m3s-pick is-on is-static">
            <span className="m3s-pick-ico"><I.box size={17} /></span>
            <span><b>{cur.name}</b><small>{[cur.markaAd, cur.stokKodu].filter(Boolean).join(' · ') || 'Seçili ürün'}</small></span>
            <I.check size={16} />
          </div>
        )}
        <label className="m3s-search">
          <I.search size={16} />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Ürün ara: ad, kod, marka" aria-label="Afiş için ürün ara" />
        </label>
        <small className="m3s-cap">{q.trim().length < 2 ? 'Öne çıkanlar' : `${list.length} sonuç`}</small>
        <ul className="m3s-res">
          {list.map(({ p, tag }) => (
            <li key={p.id}>
              <button type="button" className={String(it.pid) === String(p.id) ? 'is-on' : ''} onClick={() => onSet({ pid: p.id })}>
                <b>{p.name}</b>
                <small>{tag || [p.markaAd, p.stokKodu].filter(Boolean).join(' · ')}</small>
              </button>
            </li>
          ))}
          {!list.length && <li className="m3s-none">Eşleşen ürün yok</li>}
        </ul>
      </div>
      <div className="m3s-fld">
        <span className="m3s-fld-l">Boyut</span>
        <div className="m3s-seg" role="radiogroup" aria-label="Afiş boyutu">
          {Object.entries(AFIS_BOYUT).map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={it.boyut === k} className={it.boyut === k ? 'is-on' : ''} onClick={() => onSet({ boyut: k })}>{l}</button>
          ))}
        </div>
      </div>
      <div className="m3s-fld">
        <span className="m3s-fld-l">Çerçeve</span>
        <div className="m3s-tiles is-4" role="radiogroup" aria-label="Çerçeve rengi">
          {Object.entries(AFIS_CERCEVE).map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={it.cerceve === k} className={it.cerceve === k ? 'is-on' : ''} onClick={() => onSet({ cerceve: k })}>
              <span className="m3s-sw-frame" style={{ '--c': CERCEVE_SW[k] }}><i /></span>
              <small>{l}</small>
            </button>
          ))}
        </div>
      </div>
      <button type="button" className="st-btn is-danger-soft is-block" onClick={onRemove}><I.trash size={17} />Afişi Kaldır</button>
    </>
  );
}

export default function Magaza3DStudio({
  value: v, dirty, saving, patch, onSave, onDiscard, onClose, undo, redo, canUndo, canRedo,
  gorunum, sahne, custom, onResetRenk, themeLabel, shelfOpts = [], reyon, store,
}) {
  const [eng, setEng] = useState(null);
  const [sel, setSel] = useState(null);
  const [view, setView] = useState('orbit');
  const [placing, setPlacing] = useState(null);
  const [tab, setTab] = useState('gorunum');
  const [toast, setToast] = useState(null);
  const [touch] = useState(isTouch);
  const labelsRef = useRef(null);
  const rotRef = useRef(null);
  const ed = eng?.editor || null;

  const say = (text, tone = 'ok') => setToast({ text, tone, id: nextToast() });
  const setDuzen = (part, text) => { patch(c => ({ ...c, duzen: { ...c.duzen, ...part } })); if (text) say(text); };

  // Düzenleyicinin geri çağrıları: motor bir kez kurulur; değişen tek şey patch, o da ref'ten okunur
  const patchRef = useRef(patch);
  useEffect(() => { patchRef.current = patch; }, [patch]);
  const editorCb = useMemo(() => ({
    select: (it) => setSel(it),
    change: (part, text) => {
      patchRef.current(c => ({ ...c, duzen: { ...c.duzen, ...part } }));
      if (text) setToast({ text, tone: 'ok', id: nextToast() });
    },
    blocked: (text) => setToast({ text, tone: 'warn', id: nextToast() }),
    view: (x) => setView(x),
    placing: (k) => setPlacing(k),
    get labelsEl() { return labelsRef.current; },
    get actionEl() { return rotRef.current; },
  }), []);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), toast.tone === 'warn' ? 3200 : 2200);
    return () => clearTimeout(t);
  }, [toast]);

  // Sayfa kaymasın; Ctrl+Z / Ctrl+Y geri al, yinele
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);
  const keyRef = useRef(null);
  useEffect(() => { keyRef.current = { undo, redo }; });
  useEffect(() => {
    const h = (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); keyRef.current.undo(); }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); keyRef.current.redo(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  /* ---------- Reyona özel ayar ---------- */
  const catKey = sel?.kind === 'aisle' && sel.catId != null ? String(sel.catId) : null;
  const ozel = catKey ? v.reyonOzel[catKey] || {} : {};
  const setOzel = (fn) => patch(c => {
    const ro = { ...c.reyonOzel };
    const next = fn({ ...(ro[catKey] || {}) });
    Object.keys(next).forEach(k => next[k] == null && delete next[k]);
    if (Object.keys(next).length) ro[catKey] = next; else delete ro[catKey];
    return { ...c, reyonOzel: ro };
  });

  /* ---------- Etiket önizlemesi: gerçek ürünler ---------- */
  const samples = useMemo(() => {
    if (!eng) return null;
    const pool = sel?.kind === 'aisle' ? sel.a.products.map(x => x.p) : eng.layout.aisles.flatMap(a => a.products.slice(0, 4).map(x => x.p));
    const desc = (p) => { try { return eng.o.describe(p); } catch { return null; } };
    const infos = pool.filter(p => p.inStock !== false).slice(0, 40).map(desc).filter(Boolean);
    const plain = infos.find(d => !d.deal) || infos[0];
    const deal = infos.find(d => d.deal);
    return [plain, deal].filter(Boolean);
  }, [eng, sel]);

  /* ---------- Afiş ve saksı: şu anki yerleşimin kopyası üstünden ---------- */
  const setPoster = (part) => {
    if (!eng || sel?.kind !== 'poster') return;
    const a = snapshotDuzen(eng.layout, eng.plan, 'afis');
    a[sel.i] = { ...a[sel.i], ...part };
    setDuzen({ afis: a });
  };
  const setPlant = (t) => {
    if (!eng || sel?.kind !== 'plant') return;
    const s = snapshotDuzen(eng.layout, eng.plan, 'saksi');
    s[sel.i] = { ...s[sel.i], t };
    setDuzen({ saksi: s });
  };

  const focusAisle = (catId) => {
    if (!ed) return;
    const it = ed.items.find(x => x.kind === 'aisle' && String(x.catId) === String(catId));
    if (!it) return;
    ed.select(it.id);
    ed.focus(it.id);
  };
  const add = (kind, t) => { if (!ed) return; if (view !== 'orbit' && kind === 'plant') ed.setView('orbit'); ed.startPlace(kind, t); };

  /* ---------- Hazır dizilişler: şu anki reyon yerleri hangisiyle aynıysa o seçili görünür ---------- */
  const presetOn = useMemo(() => {
    if (!eng?.layout) return null;
    const cur = JSON.stringify(v.duzen.reyon || {});
    return PRESETS.find(p => JSON.stringify(presetDuzen(p.k, eng.layout.aisles).reyon) === cur)?.k || null;
  }, [eng, v.duzen.reyon]);
  const applyPreset = (p) => {
    if (!eng?.layout) return;
    ed?.select(null);
    setDuzen(presetDuzen(p.k, eng.layout.aisles), `${p.l} dizilişi uygulandı · geri almak için Ctrl+Z`);
    ed?.home();
  };

  const canTurn = !!sel && ROTATABLE.has(sel.kind);
  const hint = placing
    ? (placing === 'poster' ? 'Afişi duvara yerleştirmek için tıklayın · Esc: vazgeç' : 'Saksıyı yerleştirmek için tıklayın · Esc: vazgeç')
    : canTurn
      ? (touch ? `${sel.name}: tutup taşıyın · Döndür düğmesiyle çevirin` : `${sel.name}: tutup taşıyın · R: döndür (tutarken de)`)
      : view === 'walk'
      ? (touch ? 'Sürükle: bak · İki parmak: ileri, geri · Nesneyi tut: taşı' : 'WASD: yürü · Sürükle: etrafa bak · Nesneyi tut: taşı')
      : (touch ? 'Sürükle: kaydır · İki parmak: yakınlaştır, döndür · Nesneyi tut: taşı' : 'Sürükle: kaydır · Sağ tık sürükle: döndür · Tekerlek: yakınlaştır · Nesneyi tut: taşı');

  const tabs = [
    { k: 'gorunum', l: 'Görünüm', ico: Ix.paint },
    { k: 'etiket', l: 'Etiketler', ico: I.tag },
    { k: 'reyon', l: 'Reyonlar', ico: Ix.list },
    { k: 'sahne', l: 'Sahne', ico: Ix.leaf },
  ];
  const r = reyon;
  const shelfSel = ozel.raf || null;
  // Yön seçimi (reyon ve pano): ön ucu nereye baksın
  const yonField = (what) => (
    <div className="m3s-fld">
      <span className="m3s-fld-l">Yönü <em>{what} nereye baksın{touch ? '' : ' · R ile de döner'}</em></span>
      <div className="m3s-seg" role="radiogroup" aria-label={`${sel.name} yönü`}>
        {YONLER.map((l, i) => (
          <button key={l} type="button" role="radio" aria-checked={(sel.rot || 0) === i} className={(sel.rot || 0) === i ? 'is-on' : ''} onClick={() => ed?.rotate(1, i)}>{l}</button>
        ))}
      </div>
    </div>
  );

  const panel = (() => {
    if (sel?.kind === 'aisle') {
      const cold = sel.catId != null && r.isOn(v.reyon.soguk, sel.catId);
      const own = !!ozel.etiket;
      return (
        <div className="m3s-sec">
          <header className="m3s-obj">
            <span className="m3s-obj-no">{sel.num}</span>
            <div><b>{sel.name}</b><small>{sel.a.products.length} ürün · {sel.S} raf bölümü</small></div>
          </header>
          <div className="m3s-row2">
            <button type="button" className="st-btn is-ghost is-sm" onClick={() => ed?.focus(sel.id)}><Ix.focus />Yakınlaş</button>
            <button type="button" className="st-btn is-ghost is-sm" onClick={() => { ed?.setView('walk'); }}><Ix.walk size={16} />İçeriden Bak</button>
          </div>
          {yonField('Ön ucu ve tabelası')}
          {catKey == null ? (
            <p className="m3s-note"><I.info size={15} />Kategorisiz ürünlerin reyonu. Yerini taşıyabilirsiniz; özel ayar için ürünlere kategori verin.</p>
          ) : <>
            {sel.a.parts > 1 && <p className="m3s-note"><I.info size={15} />{sel.a.name} {sel.a.parts} reyona yayılıyor; buradaki ayarlar hepsine uygulanır.</p>}
            <div className="m3s-fld">
              <span className="m3s-fld-l">Raf Stili</span>
              <div className="m3s-tiles is-4" role="radiogroup" aria-label="Raf stili">
                <button type="button" role="radio" aria-checked={!shelfSel} className={!shelfSel ? 'is-on' : ''} onClick={() => setOzel(o => ({ ...o, raf: null }))}>
                  <span className="m3s-tile-art is-theme"><I.spark size={18} /></span><small>Mağazanınki</small>
                </button>
                {shelfOpts.map(o => (
                  <button key={o.value} type="button" role="radio" aria-checked={shelfSel === o.value} className={shelfSel === o.value ? 'is-on' : ''} onClick={() => setOzel(x => ({ ...x, raf: o.value }))}>
                    <span className="m3s-tile-art">{o.art}</span><small>{SHELVES[o.value]}</small>
                  </button>
                ))}
              </div>
            </div>
            <ul className="m3s-checks">
              <li>
                <span><b>Soğutucu Dolap</b><small>Camlı, içi ışıklı dolap</small></span>
                <Switch checked={cold} onChange={(on) => r.toggleIn('soguk', sel.catId, on)} label="Soğutucu Dolap" />
              </li>
              <li>
                <span><b>Bu Reyona Özel Etiket</b><small>{own ? 'Aşağıdaki ayarlar yalnız bu reyonda' : 'Mağazanın etiket ayarı kullanılıyor'}</small></span>
                <Switch checked={own} onChange={(on) => setOzel(o => ({ ...o, etiket: on ? { ...v.etiket, bilgi: { ...v.etiket.bilgi } } : null }))} label="Bu Reyona Özel Etiket" />
              </li>
            </ul>
            {own && <LabelDesigner value={etiketOf(v, sel.catId)} onChange={(e) => setOzel(o => ({ ...o, etiket: e }))} samples={samples} />}
            <button type="button" className="st-btn is-ghost is-block" onClick={() => { r.toggleIn('gizli', sel.catId, true); ed?.select(null); say(`${sel.name} 3D'de gizlendi; Reyonlar sekmesinden geri açabilirsiniz`); }}>
              <I.eyeOff size={17} />3D'de Gizle
            </button>
          </>}
        </div>
      );
    }
    if (sel?.kind === 'poster') {
      return (
        <div className="m3s-sec">
          <header className="m3s-obj"><span className="m3s-obj-ico"><Ix.frame /></span><div><b>Duvar Afişi</b><small>{sel.d === 'B' ? 'Arka duvarda' : sel.d === 'L' ? 'Sol duvarda' : 'Sağ duvarda'} · duvar boyunca sürükleyin</small></div></header>
          <PosterPanel key={sel.id} it={sel} products={store.products} highlights={eng?.highlights || []} onSet={setPoster} onRemove={() => ed?.remove(sel.id)} />
        </div>
      );
    }
    if (sel?.kind === 'plant') {
      return (
        <div className="m3s-sec">
          <header className="m3s-obj"><span className="m3s-obj-ico"><Ix.leaf /></span><div><b>{sel.name}</b><small>Saksı · tutup istediğiniz yere taşıyın</small></div></header>
          <div className="m3s-fld">
            <span className="m3s-fld-l">Tür</span>
            <div className="m3s-tiles" role="radiogroup" aria-label="Saksı türü">
              {Object.entries(SAKSILAR).map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={sel.t === k} className={sel.t === k ? 'is-on' : ''} onClick={() => setPlant(k)}>
                  <span className="m3s-tile-art"><PlantArt t={k} /></span><small>{l}</small>
                </button>
              ))}
            </div>
          </div>
          <button type="button" className="st-btn is-danger-soft is-block" onClick={() => ed?.remove(sel.id)}><I.trash size={17} />Saksıyı Kaldır</button>
        </div>
      );
    }
    if (sel?.kind === 'board') {
      return (
        <div className="m3s-sec">
          <header className="m3s-obj"><span className="m3s-obj-ico"><Ix.board /></span><div><b>Reyon Panosu</b><small>Girişte reyonların numaralı listesi</small></div></header>
          <p className="m3s-note"><I.info size={15} />Reyon adları ve numaraları kendiliğinden yazılır. Tutup istediğiniz yere taşıyabilirsiniz.</p>
          {yonField('Pano yüzü')}
          <button type="button" className="st-btn is-ghost is-block" onClick={() => setDuzen({ pano: null }, 'Reyon panosu ilk yerine döndü')} disabled={!v.duzen.pano}>
            <I.refresh size={17} />İlk Yerine Al
          </button>
        </div>
      );
    }
    if (sel?.kind === 'island' || sel?.kind === 'basket') {
      const island = sel.kind === 'island';
      return (
        <div className="m3s-sec">
          <header className="m3s-obj"><span className="m3s-obj-ico">{island ? <I.tag size={18} /> : <I.cart size={18} />}</span><div><b>{sel.name}</b><small>{island ? 'İndirimli ürünlerin basamaklı standı' : 'Girişteki el sepetleri'}</small></div></header>
          <p className="m3s-note"><I.info size={15} />{island ? 'Ürünler kendiliğinden gelir: indirim varsa indirimliler, yoksa yeni ürünler. Tutup taşıyabilirsiniz.' : 'Tutup girişin yakınında istediğiniz yere taşıyabilirsiniz.'}</p>
          {!island && <button type="button" className="st-btn is-ghost is-block" onClick={() => ed?.rotate(1)}><Ix.turn size={17} />Döndür</button>}
          <button type="button" className="st-btn is-ghost is-block" onClick={() => setDuzen(island ? { ada: null } : { sepet: null }, island ? 'Fırsat Köşesi ilk yerine döndü' : 'Sepet yığını ilk yerine döndü')} disabled={!(island ? v.duzen.ada : v.duzen.sepet)}>
            <I.refresh size={17} />İlk Yerine Al
          </button>
        </div>
      );
    }
    // Mağaza geneli
    return (
      <>
        <div className="m3s-tabs" role="tablist" aria-label="Mağaza ayarları">
          {tabs.map(t => (
            <button key={t.k} type="button" role="tab" aria-selected={tab === t.k} className={tab === t.k ? 'is-on' : ''} onClick={() => setTab(t.k)}>
              <t.ico size={17} /><span>{t.l}</span>
            </button>
          ))}
        </div>
        {tab === 'gorunum' && (
          <div className="m3s-sec m3s-gorunum">
            <div className="m3s-h"><b>Tema</b><small>Hazır bir görünüm seçin, aşağıda kendinize göre değiştirin</small></div>
            {gorunum}
            <button type="button" className="st-btn is-ghost is-sm m3s-reset" onClick={onResetRenk} disabled={!custom}><I.refresh size={16} />{themeLabel} Temasına Dön</button>
          </div>
        )}
        {tab === 'etiket' && (
          <div className="m3s-sec">
            <div className="m3s-h"><b>Fiyat Etiketleri</b><small>Bütün raflar; bir reyona tıklayıp yalnız ona özel etiket de verebilirsiniz</small></div>
            <LabelDesigner value={v.etiket} onChange={(e) => patch(c => ({ ...c, etiket: e }))} samples={samples} />
            <p className="m3s-note"><I.info size={15} />İndirimli ürünlerin etiketi her biçimde turuncudur; stokta olmayanlarda fiyatın yerinde “Stokta Yok” yazar.</p>
          </div>
        )}
        {tab === 'reyon' && (
          <div className="m3s-sec">
            <div className="m3s-h"><b>Hazır Dizilişler</b><small>Birini seçin, sonra istediğiniz reyonu tutup taşıyın ya da {touch ? 'Döndür düğmesiyle' : 'R ile'} çevirin</small></div>
            <div className="m3s-presets" role="radiogroup" aria-label="Hazır dizilişler">
              {PRESETS.map(p => (
                <button key={p.k} type="button" role="radio" aria-checked={presetOn === p.k} className={presetOn === p.k ? 'is-on' : ''} onClick={() => applyPreset(p)} disabled={!eng}>
                  <PresetArt k={p.k} />
                  <b>{p.l}</b>
                  <small>{p.d}</small>
                </button>
              ))}
            </div>
            <div className="m3s-h"><b>Reyonlar</b><small>Sıra numarası tabelalarda ve müşterinin reyon şeridinde görünür. Yerini değiştirmek için 3D'de tutup taşıyın.</small></div>
            <ol className="m3s-rl">
              {r.rows.map((c, idx) => {
                const hid = r.isOn(v.reyon.gizli, c.id);
                const isCold = r.isOn(v.reyon.soguk, c.id);
                const n = r.counts.get(c.id) || 0;
                return (
                  <li key={c.id} className={`${hid ? 'is-off' : ''}${!n ? ' is-empty' : ''}`}>
                    <button type="button" className="m3s-rl-main" onClick={() => focusAisle(c.id)} disabled={hid || !n} title={hid ? '3D\'de gizli' : !n ? 'Ürünü yok' : 'Göster'}>
                      <span className="m3s-rl-no">{r.numbers.get(c.id) ?? '–'}</span>
                      <span className="m3s-rl-n"><b>{c.name}</b><small>{n ? `${n} ürün` : 'Ürün yok'}{hid ? ' · gizli' : ''}</small></span>
                    </button>
                    <button type="button" className={`m3s-ib${isCold ? ' is-cold' : ''}`} aria-pressed={isCold} onClick={() => r.toggleIn('soguk', c.id, !isCold)} title={r.cold} aria-label={`${c.name}: ${r.cold}`}><Ix.snow /></button>
                    <button type="button" className={`m3s-ib${hid ? '' : ' is-on'}`} aria-pressed={!hid} onClick={() => r.toggleIn('gizli', c.id, !hid)} title={hid ? '3D\'de göster' : '3D\'de gizle'} aria-label={`${c.name}: 3D'de göster`}>{hid ? <I.eyeOff size={16} /> : <I.eye size={16} />}</button>
                    <span className="m3s-rl-arr">
                      <button type="button" className="m3s-ib" onClick={() => r.moveTo(c.id, idx - 1)} disabled={idx === 0} aria-label={`${c.name} yukarı`}><I.up size={15} /></button>
                      <button type="button" className="m3s-ib" onClick={() => r.moveTo(c.id, idx + 1)} disabled={idx === r.rows.length - 1} aria-label={`${c.name} aşağı`}><I.down size={15} /></button>
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
        {tab === 'sahne' && (
          <div className="m3s-sec">
            <div className="m3s-h"><b>Sahne Öğeleri</b><small>Kapattıklarınız 3D'de görünmez</small></div>
            {sahne}
            <div className="m3s-h"><b>Marka Logoları</b><small>Yalnız logosu yüklenmiş markalar görünür (Ayarlar &gt; Markalar)</small></div>
            <ul className="m3s-checks">
              {MARKA_LOGO.map(f => (
                <li key={f.key}>
                  <span><b>{f.label}</b><small>{f.desc}</small></span>
                  <Switch checked={!!v.markaLogo?.[f.key]} onChange={(on) => patch(c => ({ ...c, markaLogo: { ...c.markaLogo, [f.key]: on } }))} label={`Marka logoları: ${f.label}`} />
                </li>
              ))}
            </ul>
            <div className="m3s-h"><b>Bayram ve Yılbaşı Süsü</b><small>Aynı anda yalnız biri açık olur</small></div>
            <div className="m3s-fld">
              <div className="m3s-seg is-grid" role="radiogroup" aria-label="Bayram ve Yılbaşı süsü">
                {Object.entries(SUSLER).map(([k, o]) => (
                  <button key={k} type="button" role="radio" aria-checked={(v.sus || 'oto') === k} className={(v.sus || 'oto') === k ? 'is-on' : ''} onClick={() => patch(c => ({ ...c, sus: k }))} title={o.label}>{o.short || o.label}</button>
                ))}
              </div>
              <small className="m3s-fld-note">{SUSLER[v.sus || 'oto'].desc}.{(v.sus || 'oto') === 'oto' ? (activeSus(v) ? ` Şu an açık: ${SUSLER[activeSus(v)].label}.` : ' Şu an hiçbiri açık değil.') : ''}</small>
            </div>
            <div className="m3s-h"><b>Kurye Aracı</b><small>Kasada sipariş gönderilince gelip kese kâğıdını alan araç</small></div>
            <div className="m3s-fld">
              <div className="m3s-tiles m3s-veh" role="radiogroup" aria-label="Kurye aracı">
                {Object.keys(KURYELER).map(k => (
                  <button key={k} type="button" role="radio" aria-checked={(v.kurye || 'panelvan') === k} className={(v.kurye || 'panelvan') === k ? 'is-on' : ''} onClick={() => patch(c => ({ ...c, kurye: k }))} title={KURYELER[k].label}>
                    <span className="m3s-tile-art"><CourierArt k={k} /></span>
                    <small>{KURYE_SHORT[k]}</small>
                  </button>
                ))}
              </div>
              <small className="m3s-fld-note">{KURYELER[v.kurye || 'panelvan'].desc}.{(v.kurye || 'panelvan') !== 'kapali' ? ' Stüdyoda araç meydandaki park yerinde durur.' : ''}</small>
            </div>
            <div className="m3s-h"><b>Yerleşimi Sıfırla</b><small>Elle eklediğiniz ve taşıdıklarınız ilk hallerine döner</small></div>
            <div className="m3s-row2 is-col">
              <button type="button" className="st-btn is-ghost is-sm" onClick={() => setDuzen({ saksi: null }, 'Saksılar ilk haline döndü')} disabled={!v.duzen.saksi}><I.refresh size={16} />Saksılar</button>
              <button type="button" className="st-btn is-ghost is-sm" onClick={() => setDuzen({ afis: null }, 'Afişler otomatiğe döndü')} disabled={!v.duzen.afis}><I.refresh size={16} />Duvar Afişleri</button>
              <button type="button" className="st-btn is-ghost is-sm" onClick={() => setDuzen({ ada: null, sepet: null, pano: null }, 'Fırsat Köşesi, sepetler ve reyon panosu ilk yerine döndü')} disabled={!v.duzen.ada && !v.duzen.sepet && !v.duzen.pano}><I.refresh size={16} />Fırsat Köşesi, Sepetler ve Pano</button>
            </div>
          </div>
        )}
      </>
    );
  })();

  return createPortal(
    <div className={`m3s st-layer${placing ? ' is-placing' : ''}`} role="dialog" aria-modal="true" aria-label="Mağaza Stüdyosu">
      <header className="m3s-top">
        <button type="button" className="m3s-back" onClick={onClose} aria-label="Ayarlara dön"><I.back size={18} /><span>Ayarlar</span></button>
        <div className="m3s-title">
          <b>Mağaza Stüdyosu</b>
          <small className={dirty ? 'is-dirty' : 'is-saved'}><i />{saving ? 'Kaydediliyor…' : dirty ? 'Kaydedilmemiş değişiklikler' : 'Müşterilerin gördüğü hali'}</small>
        </div>
        <div className="m3s-view" role="radiogroup" aria-label="Bakış">
          <button type="button" role="radio" aria-checked={view === 'orbit'} className={view === 'orbit' ? 'is-on' : ''} onClick={() => ed?.setView('orbit')}><Ix.orbit size={17} /><span>Kuşbakışı</span></button>
          <button type="button" role="radio" aria-checked={view === 'walk'} className={view === 'walk' ? 'is-on' : ''} onClick={() => ed?.setView('walk')}><Ix.walk size={17} /><span>İçeriden Bak</span></button>
        </div>
        <div className="m3s-acts">
          <button type="button" className="m3s-ib is-lg" onClick={undo} disabled={!canUndo} aria-label="Geri al" title="Geri al (Ctrl+Z)"><Ix.undo /></button>
          <button type="button" className="m3s-ib is-lg" onClick={redo} disabled={!canRedo} aria-label="Yinele" title="Yinele (Ctrl+Y)"><Ix.redo /></button>
          <button type="button" className="st-btn is-ghost is-sm m3s-hide-s" onClick={onDiscard} disabled={!dirty || saving}>Vazgeç</button>
          <button type="button" className="st-btn is-sm" onClick={onSave} disabled={!dirty || saving}><I.check size={16} />Kaydet</button>
        </div>
      </header>

      <div className="m3s-body">
        <div className="m3s-stage">
          <Store3D
            edit editor={editorCb} onEngine={setEng} config={v}
            products={store.products} kids={store.kids} catById={store.catById} ozelFiyatlar={NO_CART} listOn={false} pricing={store.pricing}
            cart={NO_CART} cartLines={NO_LINES} cartSum={NO_SUM} cartCount={0} onQty={noop}
            onOpenCart={noop} onOpenProduct={noop} onClose={noop}
            siteName={store.siteName} logo={store.logo} reduced={store.reduced}
          />
          <div className="m3s-labels" ref={labelsRef} aria-hidden="true" />
          {/* seçili reyon, pano ya da sepetin üstünde durur; yerini editor.js her karede verir */}
          <button type="button" ref={rotRef} className="m3s-rot" onClick={() => ed?.rotate(1)} title="Döndür (R)" tabIndex={canTurn ? 0 : -1} aria-hidden={!canTurn}>
            <Ix.turn size={16} />Döndür{!touch && <kbd>R</kbd>}
          </button>

          <div className="m3s-dock" role="toolbar" aria-label="Ekle">
            <span className="m3s-dock-l">Ekle</span>
            {Object.entries(SAKSILAR).map(([k, l]) => (
              <button key={k} type="button" className={placing === 'plant' && ed?.place?.t === k ? 'is-on' : ''} onClick={() => add('plant', k)} title={`${l} ekle`}>
                <span className="m3s-dock-art"><PlantArt t={k} /></span><small>{l}</small>
              </button>
            ))}
            <button type="button" className={placing === 'poster' ? 'is-on' : ''} onClick={() => add('poster')} title="Duvara afiş ekle">
              <span className="m3s-dock-art is-ico"><Ix.frame size={22} /></span><small>Afiş</small>
            </button>
            {placing && <button type="button" className="m3s-dock-x" onClick={() => ed?.cancelPlace()} aria-label="Eklemekten vazgeç"><I.x size={16} /></button>}
          </div>

          {view === 'orbit' && (
            <div className="m3s-cam" role="toolbar" aria-label="Kamera">
              <button type="button" onClick={() => ed?.rotateBy(Math.PI / 4)} aria-label="Sola döndür" title="Sola döndür (Q)"><Ix.rotL /></button>
              <button type="button" onClick={() => ed?.rotateBy(-Math.PI / 4)} aria-label="Sağa döndür" title="Sağa döndür (E)"><Ix.rotR /></button>
              <i />
              <button type="button" onClick={() => ed?.zoomBy(0.78)} aria-label="Yakınlaş" title="Yakınlaş"><I.plus size={18} /></button>
              <button type="button" onClick={() => ed?.zoomBy(1.28)} aria-label="Uzaklaş" title="Uzaklaş"><Ix.minus /></button>
              <i />
              <button type="button" onClick={() => ed?.home()} aria-label="Bütün mağazayı göster" title="Bütün mağazayı göster"><Ix.home /></button>
            </div>
          )}

          {/* ipucu her değiştiğinde görünür, birkaç saniye sonra söner (eklerken hep açık) */}
          <p key={hint} className="m3s-hint" aria-live="polite">{hint}</p>
          {toast && <div key={toast.id} className={`m3s-toast is-${toast.tone}`} role="status">{toast.tone === 'warn' ? <I.alert size={16} /> : <I.check size={16} />}{toast.text}</div>}
        </div>

        <aside className="m3s-panel" aria-label={sel ? `${sel.name} ayarları` : 'Mağaza ayarları'}>
          {sel && (
            <button type="button" className="m3s-crumb" onClick={() => ed?.select(null)}><I.back size={15} />Mağaza Ayarları</button>
          )}
          {panel}
        </aside>
      </div>
    </div>,
    document.body,
  );
}
