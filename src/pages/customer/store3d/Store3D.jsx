import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Ico } from '../icons';
import { describeUnits, fold, nameText, pickDefaultUnit, specRows } from '../facts';
import { fmtNum, resolveActivePriceList } from '../pricing';
import { fmtQty } from '../cart';
import { Money, OutTag, PriceStack } from '../Items';
import QtyControl from '../QtyControl';
import Packshot from '../Packshot';
import StoreEngine from './engine';
import { buildLayout, groupAisles, placeName } from './layout';
import { buildStreetLayout } from './street';
import { buildHighlights, money } from './highlights';
import { stockFrac } from './packages';
import { DEFAULT_MAGAZA3D, activeSus, resolveTheme } from '../../../utils/magaza3d';
import { FEST_SOZ } from './crowdLines';
import { orderChannels, sendOrder } from '../sendOrder';
import CheckoutShow, { CashierSay } from './CheckoutShow';
import Sound from './sound';
import Minimap from './Minimap';
import Joystick from './Joystick';
import Announcer from './Announcer';
import { MESAJ, MESAJLAR, SOHBET_YAZI_MAX, basHarf, connectCanli, createRoom, renkOf } from './canli';
import { DANCES } from './danceMoves';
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
const LIVE_NOTE_KEY = 's3_live_note';
const STAFF_QUICK = ['Evet, lütfen', 'Teşekkürler, bakıyorum', 'Fiyat sorabilir miyim?'];
const STAFF_BYE_MS = 6000; // görevli ayrılınca kart bu kadar sonra kapanır
let feedSeq = 0;
let saySeq = 0;
const S = (t, k = '') => ({ t, k }); // kasiyerin sözü: { t: yazı, k: '' düz | 'b' kalın | 'deal' turuncu }

/** Aranan kelimeleri adın içinde vurgular (fold harf sayısını değiştirmez, konumlar birebir tutar) */
function Hi({ text, toks }) {
  const f = fold(text);
  const marks = [];
  toks.forEach(t => { for (let i = f.indexOf(t); i >= 0; i = f.indexOf(t, i + t.length)) marks.push([i, i + t.length]); });
  if (!marks.length) return text;
  marks.sort((a, b) => a[0] - b[0]);
  const out = [];
  let at = 0;
  marks.forEach(([a, b]) => {
    if (b <= at) return;
    const s = Math.max(a, at);
    if (s > at) out.push(text.slice(at, s));
    out.push(<mark key={s}>{text.slice(s, b)}</mark>);
    at = b;
  });
  if (at < text.length) out.push(text.slice(at));
  return out;
}

// Ödemeden çıkmaya çalışınca dönüşümlü uyarılar (n: arabadaki kalem)
const EXIT_MSG = [
  { t: 'Hey hey, nereye?', s: (n) => `Sanırım ödemeyi unuttunuz. Arabanızda ${n} kalem var, kasa hemen şurada.` },
  { t: 'Kapı sizi tanıdı', s: () => 'Araba dolu, sipariş yok. Bu kapı ancak siparişten sonra açılıyor.' },
  { t: 'Az kalsın!', s: (n) => `${n} kalem arabada sizi bekliyor. Önce kasaya uğrayalım mı?` },
];

const I = {
  back: (p) => <Ico.chev {...p} className="s3-flip-x" />,
  exit: ({ size = 22 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" /><path d="m9 16-4-4 4-4" /><path d="M5 12h10" />
    </svg>
  ),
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
  music: ({ size = 20 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" />
    </svg>
  ),
  wave: ({ size = 17 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9.5 11.5V5.8a1.4 1.4 0 0 1 2.8 0v5M12.3 10.8V4.4a1.4 1.4 0 0 1 2.8 0v6.6M15.1 11V6.4a1.4 1.4 0 0 1 2.8 0v7.1a7 7 0 0 1-7 7h-.6a6 6 0 0 1-4.6-2.2l-2.8-3.6a1.5 1.5 0 0 1 2.3-1.9l2.3 2.4V8.2a1.4 1.4 0 0 1 2.8 0" /><path d="M3.5 6.5a5 5 0 0 1 2-3M20.5 4.5a4 4 0 0 1 .8 2.6" />
    </svg>
  ),
  people: ({ size = 17 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="9" cy="8" r="3.3" /><path d="M2.8 19.5c.6-3.6 3-5.5 6.2-5.5s5.6 1.9 6.2 5.5" /><path d="M15.5 4.9a3.2 3.2 0 0 1 0 6.2M18 14.3c1.9.6 3 2.3 3.3 5.2" />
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
  onQty, covered = false, onOpenCart, onOpenProduct, siteName = '', logo = '', reduced = false, config = DEFAULT_MAGAZA3D, onClose,
  customer = null, siteSettings = null, kdvOn = true, onSent, // kasa gösterisi: fiş ve Siparişi Gönder
  lastOrderNo = null, // son gönderilen siparişin numarası (Canlı Pano'ya sepet özetiyle gider)
  preview = false, previewStop = null, // Ayarlar > 3D Mağaza önizlemesi: arayüz yok, kamera kendiliğinden gezer
  edit = false, editor = null, onEngine, // Mağaza Stüdyosu: kuşbakışı düzenleme (editor.js); arayüzü Stüdyo çizer
  watchRoom = null, // Canlı Pano: tavan kameraları (watch.js); oda yöneticinin izleme akışından gelir, arayüzü Pano çizer
}) {
  const { discount, categories, markalar, order, gorunum, dv } = pricing;
  const canvasRef = useRef(null);
  const tipRef = useRef(null);
  const engRef = useRef(null);
  const poseRef = useRef(null);
  const chipsRef = useRef(null);
  const searchRef = useRef(null);
  const rootRef = useRef(null); // önizleme kabı
  const visRef = useRef(true); // önizleme ekranda mı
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
  const [sel, setSel] = useState(0); // aramada klavyeyle seçili satır
  const resRef = useRef(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [bigMap, setBigMap] = useState(false);
  const hiRef = useRef(-1);
  const [toast, setToast] = useState(null);
  const [exitWarn, setExitWarn] = useState(null);
  const [chipEdge, setChipEdge] = useState({ l: false, r: false });
  const [locked, setLocked] = useState(false); // fare kilitli: oyunlardaki gibi bakış
  const [lockedOnce, setLockedOnce] = useState(false);
  // Canlı mağaza: aynı anda gezen öteki müşteriler (canli.js bağlantı, peers.js beden ve ad etiketi); Ayarlar > 3D Mağaza'dan kapatılır
  const watching = !!watchRoom;
  const liveOn = !preview && !edit && !watching && config.goster?.canli !== false;
  const [room] = useState(createRoom);
  const connRef = useRef(null);
  const [people, setPeople] = useState([]); // [{ id, ad, g }] yalnız gelince / gidince değişir
  const [feed, setFeed] = useState([]); // gelen mesajlar, girip çıkanlar
  const [staff, setStaff] = useState(null); // görevli sohbeti { ad, acik, l } (Canlı Pano'dan yönetici yazar)
  const [staffOpen, setStaffOpen] = useState(true);
  const [staffDraft, setStaffDraft] = useState('');
  const [staffErr, setStaffErr] = useState('');
  const staffListRef = useRef(null);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [whereOf, setWhereOf] = useState({}); // açık panelde: kim nerede, kaç metre
  const [liveNote, setLiveNote] = useState(false); // eski oturum (müşteri çerezi yok): mağaza açılınca bir kez söylenir
  // Kasa gösterisi: { at, phase: 'go' | 'scan' | 'ready' | 'sending' | 'sent', printed, kanal, err, sent, leaving }
  const [kasa, setKasa] = useState(null);
  const [dance, setDance] = useState(null); // dans ediliyorsa dans numarası
  const [say, setSay] = useState(null); // kasiyerin ekrandaki sözü: { id, segs, h (gösterilen ürün), ms }
  const sayRef = useRef(null);

  const productById = useMemo(() => new Map(products.map(p => [p.id, p])), [products]);
  // Yapı (ürün kümesi, reyon, stok, raf doluluğu kademesi, görsel) değişince mağaza yeniden kurulur; yalnızca fiyat değişince etiketler yenilenir
  const sig = useMemo(() => products.map(p => `${p.id}.${p.inStock === false ? 0 : stockFrac(p)}.${(p.categoryIds || [])[0] ?? ''}.${p.image || ''}`).join('|'), [products]);
  // Mağaza tipi: market (içeri girilir) ya da manav çarşısı (sokakta tezgahlar, street.js)
  const manav = config.tip === 'manav';
  // Mağaza Stüdyosu (yalnız market): elle verilen reyon yerleri ve reyona özel raf stilleri
  const place = manav ? null : config.duzen?.reyon;
  const shelfKey = manav ? '' : JSON.stringify(Object.entries(config.reyonOzel || {}).filter(([, v]) => v.raf).map(([k, v]) => [k, v.raf]));
  const layout = useMemo(() => (manav ? buildStreetLayout : buildLayout)(groupAisles(products, kids, catById, config.reyon), {
    cold: config.reyon?.soguk, pallets: config.goster?.koli !== false, place, shelf: shelfKey ? Object.fromEntries(JSON.parse(shelfKey)) : null,
  }), [manav, products, kids, catById, config.reyon, config.goster, place, shelfKey]);
  // Reyon düzeni, yerleşim ve sahne öğeleri değişince mağaza yeniden kurulur; renk, zemin ve ışık canlı güncellenir (applyTheme)
  const buildKey = useMemo(() => JSON.stringify([config.tip, config.manav?.tente, config.reyon, config.goster, resolveTheme(config).shelf, manav ? null : config.duzen, manav ? null : config.markaLogo, manav ? null : config.sus || 'oto', shelfKey]), [config, manav, shelfKey]);
  // Bayram ve Yılbaşı süsü (yalnız market): aynı anda yalnız biri; kasiyer de tebrik eder
  const [today] = useState(() => new Date());
  const sus = manav ? null : activeSus(config, today);
  // Etiket biçimi: Stüdyo'da sahne kurulmadan etiketler yeniden çizilir; müşteri ekranında mağaza yeniden kurulur
  const labelKey = useMemo(() => JSON.stringify([config.etiket, Object.entries(config.reyonOzel || {}).map(([k, v]) => [k, v.etiket || null])]), [config]);
  const cfgKey = edit ? 'edit' : `${buildKey}|${labelKey}`;

  const units = useCallback((p) => {
    const { list, isCustomList } = resolveActivePriceList(p, ozelFiyatlar, listOn);
    return describeUnits({ p, ozelList: list, isCustomList, defaultList: p.fiyatlar, discount, categories, markalar, order, gorunum });
  }, [ozelFiyatlar, listOn, discount, categories, markalar, order, gorunum]);

  const pickD = useCallback((p) => {
    const ds = units(p);
    return pickDefaultUnit(ds, gorunum?.fiyat_gosterim) || ds[0];
  }, [units, gorunum]);

  // Raf etiketi: kartla aynı varsayılan birim ve fiyat; marka, kod ve barkod Stüdyo'da açılırsa etikette görünür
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
      brand: p.markaAd || '',
      code: p.stokKodu || '',
      barcode: d.facts.find(f => f.k === 'barkod')?.v || '',
    };
  }, [pickD]);

  // Öne çıkanlar (indirim, fiyatı değişen, yeni, az kalan): LED yazı, afişler, anonslar
  const highlights = useMemo(() => buildHighlights(products, describe), [products, describe]);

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

  /* ---------- Kasa gösterisi (yalnız market): ürünler banda, bip bip okutma, fiş, Siparişi Gönder ---------- */
  const okLines = useMemo(() => cartLines.filter(l => !l.missing), [cartLines]);
  const speak = (s, ms = 5200) => {
    const text = s.segs.map(x => x.t).join('');
    setSay({ ...s, id: ++saySeq, ms });
    engRef.current?.kasaTalk(text.length * 0.055);
  };
  // Okuturken: sepette olmayan, başka reyondan indirimli bir ürün (gerçek veri); yoksa yeni gelen
  const crossSell = () => {
    const inCart = new Set(okLines.map(l => l.pid));
    const aisles = new Set(okLines.map(l => layout.where.get(l.pid)?.a).filter(a => a != null));
    const fits = (h) => !inCart.has(h.id) && layout.where.has(h.id);
    const deals = highlights.filter(h => h.kind === 'indirim' && fits(h));
    const h = deals.find(x => !aisles.has(layout.where.get(x.id).a)) || deals[0];
    if (h) {
      const a = layout.aisles[layout.where.get(h.id).a];
      return { h, segs: [S('Bu arada '), S(a.label, 'b'), S(' reyonunda da indirim var, bakınız!')] };
    }
    const y = highlights.find(x => x.kind === 'yeni' && fits(x));
    return y ? { h: y, segs: [S('Yeni gelen ürünlerimize de bakmak ister misiniz?')] } : null;
  };
  /** Sepet düğmesi, arabaya ya da kasaya tıklama: sepette ürün varsa kasa gösterisi, yoksa Sepet paneli */
  const openCart = (via) => {
    const eng = engRef.current;
    if (!manav && customer && okLines.length && !kasa && eng?.startCheckout(okLines.map(l => ({ key: l.key, pid: l.pid })))) {
      setKasa({ at: new Date(), phase: 'go', printed: 0, kanal: null, err: '', sent: null, leaving: false });
      setSay(null);
      setSearchOpen(false);
      setSearch('');
      setPeopleOpen(false);
      setExitWarn(null);
      setBigMap(false);
      return;
    }
    if (via === 'checkout') eng?.walkToCheckout();
    else onOpenCart();
  };
  const cartEv = useEffectEvent((via) => openCart(via));
  const kasaEv = useEffectEvent((type, d) => {
    if (type === 'arrive') {
      setKasa(k => k && { ...k, phase: 'scan' });
      speak({ segs: [S(sus ? `${FEST_SOZ[sus][0]} ` : 'Hoş geldiniz! '), S('Hemen okutuyorum.')] }, 3600);
    } else if (type === 'line') {
      setKasa(k => k && { ...k, printed: Math.max(k.printed, d + 1) });
      if (d + 1 === Math.max(1, Math.ceil(okLines.length * 0.45))) {
        const c = crossSell();
        if (c) speak(c, 9000);
      }
    } else if (type === 'ready') {
      setKasa(k => k && { ...k, phase: 'ready', printed: okLines.length });
      if (!say?.h) {
        speak(cartSum.saving > 0.004
          ? { segs: [S('Bugün '), S(money(cartSum.saving), 'deal'), S(' kazandınız!')] }
          : { segs: [S('Hepsi bu kadar. '), S('Siparişinizi gönderebilirsiniz.')] });
      }
    } else if (type === 'done') {
      setKasa(null);
      setSay(null);
    }
  });
  const kasaClose = () => {
    if (!kasa || kasa.phase === 'sending') return;
    engRef.current?.endCheckout();
    setKasa(k => k && { ...k, leaving: true });
    setSay(null);
  };
  const kasaSend = async (kanal, note) => {
    if (!kasa || kasa.phase !== 'ready') return;
    const lines = okLines;
    const sum = cartSum;
    setKasa(k => k && { ...k, phase: 'sending', kanal, err: '' });
    const r = await sendOrder({ kanal, customer, siteName: siteName || 'Bostan', siteSettings, lines, sum, note });
    if (r.error) { setKasa(k => k && { ...k, phase: 'ready', kanal: null, err: r.error }); return; }
    setKasa(k => k && { ...k, phase: 'sent', sent: { ...r.order, lines, sum } });
    engRef.current?.kasaSent();
    speak({ segs: [S(sus === 'yilbasi' ? 'Teşekkürler, mutlu yıllar!' : sus ? 'Teşekkürler, iyi bayramlar!' : 'Teşekkürler, yine bekleriz!')] }, 4200);
    onSent?.(r.order, { quiet: true });
  };
  const kasaGo = (pid) => {
    kasaClose();
    setTimeout(() => engRef.current?.routeTo(pid), 700);
  };
  // Sepet düzenlenirken boşaldıysa gösteri biter
  useEffect(() => {
    if (kasa && !kasa.sent && !kasa.leaving && !okLines.length) engRef.current?.endCheckout();
  }, [kasa, okLines.length]);
  // Konuşma balonu kasiyerin başının üstüne bağlanır (konumu motor her karede verir)
  const kasaOn = !!kasa;
  useEffect(() => { engRef.current?.kasaSay(kasaOn ? sayRef.current : null); }, [kasaOn, ready]);
  useEffect(() => {
    if (!say) return undefined;
    const t = setTimeout(() => setSay(s => (s?.id === say.id ? null : s)), say.ms || 5200);
    return () => clearTimeout(t);
  }, [say]);
  const kasaShift = useCallback((x, y) => engRef.current?.setViewShift(x, y), []);

  /* ---------- Motor ---------- */
  const createEngine = useEffectEvent((canvas, logoImg) => new StoreEngine(canvas, {
    layout, products: productById, describe, kunye: kunyeOf, dv, siteName, logoImg, mobile, reduced, sound: edit || watching ? null : sound, config, highlights, preview, previewStop,
    edit, editor, tipEl: tipRef.current, start: poseRef.current, room: watching ? watchRoom : liveOn ? room : null, watch: watching,
    on: {
      ready: () => { setReady(true); setHand(null); setHoverPid(null); setRoute(null); setKasa(null); setSay(null); setDance(null); },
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
      cart: (via) => cartEv(via),
      kasa: (type, d) => kasaEv(type, d),
      // Dans başlayınca Canlı Mağazadakiler de görür (balon yok, akışta "Dans ediyor")
      dance: (idx) => { setDance(idx); if (idx != null) sendLive('dans', { u: idx + 1 }); },
      aisle: (i) => setAisleIdx(i),
      route: (r) => setRoute(r),
      lock: (v) => { setLocked(v); if (v) setLockedOnce(true); },
      exitBlocked: () => setExitWarn(w => ({ id: Date.now(), n: (w?.n ?? -1) + 1 })),
      // "Beni götür" ile gelince ürün zaten ele gelir; kendi yürüyüp gelince haber ver
      arrive: (pid, auto) => { if (!auto) setToast({ text: 'Geldiniz, ürün tam karşınızda', id: Date.now() }); },
      // Canlı mağazada birine tıklayınca ona el sallanır
      peer: (id) => sendLive('selam', { h: id }),
    },
  }));
  const fillBasket = useEffectEvent((eng, initial) => {
    eng.setBasket(cartLines.filter(l => !l.missing).map(l => ({ key: l.key, pid: l.pid, qty: l.qty })), { initial });
  });

  // Stüdyo: yerleşim ya da ürünler değişince sahne aynı çizicide yeniden kurulur; yalnız etiket değiştiyse etiketler
  const builtRef = useRef(null);
  const engineReady = useEffectEvent((eng) => onEngine?.(eng));
  const markBuilt = useEffectEvent(() => { builtRef.current = { sig, build: buildKey, label: labelKey }; });
  const engSig = edit ? 'edit' : sig;
  useEffect(() => {
    if (!prep || !webgl || !canvasRef.current) return undefined;
    const eng = createEngine(canvasRef.current, prep.logo);
    engRef.current = eng;
    markBuilt();
    if (import.meta.env.DEV) window.__s3 = eng; // yalnız geliştirmede: tarayıcı testleri motora buradan ulaşır
    fillBasket(eng, true);
    if (preview && !visRef.current) eng.setActive(false);
    engineReady(eng);
    return () => {
      poseRef.current = { ...eng.getPose(), pitch: eng.pitch };
      engineReady(null);
      eng.dispose();
      engRef.current = null;
    };
  }, [prep, engSig, webgl, cfgKey, preview]);

  const rebuildNow = useEffectEvent(() => {
    const eng = engRef.current;
    const B = builtRef.current;
    if (!eng || !edit || !B) return;
    if (B.sig === sig && B.build === buildKey && B.label === labelKey) return;
    if (B.sig !== sig || B.build !== buildKey) {
      eng.o.describe = describe;
      eng.o.products = productById;
      eng.rebuild({ layout, config, highlights });
    } else eng.setLabels(config);
    builtRef.current = { sig, build: buildKey, label: labelKey };
  });
  useEffect(() => { rebuildNow(); }, [edit, sig, buildKey, labelKey, ready]);

  // Tema (duvar, tavan, zemin, ışık) sahne yeniden kurulmadan uygulanır
  useEffect(() => { engRef.current?.applyTheme(config); }, [config, ready]);

  // Önizleme: ekranda değilken çizim durur; durak seçilince kamera oraya yürür
  useEffect(() => {
    if (!preview || !rootRef.current) return undefined;
    const io = new IntersectionObserver(([en]) => { visRef.current = en.isIntersecting; engRef.current?.setActive(en.isIntersecting); });
    io.observe(rootRef.current);
    return () => io.disconnect();
  }, [preview]);
  useEffect(() => { if (preview) engRef.current?.tour?.focus(previewStop); }, [preview, previewStop, ready]);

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

  /* ---------- Canlı mağaza ---------- */
  const shown = liveOn ? people : [];
  const panelOpen = peopleOpen && shown.length > 0;
  const pushFeed = (item) => setFeed(f => [...f.slice(-2), { key: ++feedSeq, until: Date.now() + (item.kind === 'soz' ? 7000 : item.kind === 'not' ? 9000 : 4500), ...item }]);
  const onLive = useEffectEvent((kind, d) => {
    if (kind === 'liste') setPeople([...room.people.values()].map(q => ({ id: q.id, ad: q.ad, g: q.g })));
    else if (kind === 'geldi' || kind === 'gitti') pushFeed({ kind, kisi: { id: d.id, ad: d.ad, g: d.g } });
    else if (kind === 'soz') pushFeed({ kind, kisi: { id: d.kisi.id, ad: d.kisi.ad, g: d.kisi.g }, m: d.m, u: d.u, bana: d.bana });
    else if (kind === 'gorevli') {
      const c = room.staff;
      setStaff(c ? { ...c } : null);
      if (d.mine) return;
      const e = engRef.current;
      if (d.son) { e?.staff?.leave(); return; }
      if (!d.row) return;
      // Yeni görevli sözü: görevli yanına gelir ve söyler; kart bilgisayarda açılır. Telefonda sohbetin ilk sözünde kısa
      // haliyle başlar (açık kart ekranın ortasını kaplar, yanına gelen görevli görünmez); sonra müşterinin seçimi kalır
      const fresh = !staff?.acik;
      if (fresh) setStaffOpen(!mobile);
      else if (!mobile) setStaffOpen(true);
      setStaffErr('');
      sound.play('chime');
      const p = d.row.u != null ? productById.get(d.row.u) : null;
      if (e?.staff) {
        e.staff.come(() => ({ x: e.pos.x, z: e.pos.y }), { ad: c?.ad });
        e.staff.say(d.row.m || (p ? `Size bunu önerebilirim: ${p.name}` : ''));
      }
    }
    else if (kind === 'state' && d === 'oturumsuz') {
      // Canlı mağaza bu girişten sonra eklendi: eski oturumda müşteri çerezi yok
      let seen = false;
      try { seen = sessionStorage.getItem(LIVE_NOTE_KEY) === '1'; sessionStorage.setItem(LIVE_NOTE_KEY, '1'); } catch { /* yok say */ }
      if (!seen) setLiveNote(true);
    }
  });
  // Not, yükleme ve giriş bitince düşer (yükleme uzun sürerse görülmeden kaybolmasın)
  useEffect(() => {
    if (!liveNote || !ready || intro) return undefined;
    const t = setTimeout(() => { setLiveNote(false); pushFeed({ kind: 'not' }); }, 700);
    return () => clearTimeout(t);
  }, [liveNote, ready, intro]);
  // Sepet özeti yalnız yöneticinin Canlı Panosuna gider (ürün adı gitmez; pano kendi listesinden bulur)
  const cartBrief = useMemo(() => ({
    t: Math.round(cartSum.total * 100) / 100,
    l: okLines.slice(0, 200).map(l => [l.pid, l.qty, String(l.unit || '').slice(0, 12), Math.round(l.totalKdvli * l.kur * 100) / 100]),
    ...(lastOrderNo != null ? { o: String(lastOrderNo).slice(0, 32) } : {}), // Pano: değişince "Sipariş gönderdi"
  }), [okLines, cartSum.total, lastOrderNo]);
  const cartBriefRef = useRef(cartBrief);
  useEffect(() => {
    cartBriefRef.current = cartBrief;
    connRef.current?.cart(cartBrief);
  }, [cartBrief]);
  useEffect(() => {
    if (!liveOn) return undefined;
    const c = connectCanli(room, { getPose: () => engRef.current?.livePose() ?? null, onChange: (k, d) => onLive(k, d) });
    connRef.current = c;
    c.cart(cartBriefRef.current);
    return () => { c.close(); connRef.current = null; };
  }, [liveOn, room]);
  // Görevli sohbeti açıkken (sayfa yenilenince de) görevli müşterinin yanındadır; ayrılınca kart biraz sonra kapanır
  const staffOn = !!staff?.acik;
  useEffect(() => {
    const e = engRef.current;
    if (!ready || !e?.staff) return;
    if (staffOn) e.staff.come(() => ({ x: e.pos.x, z: e.pos.y }), { ad: room.staff?.ad });
  }, [staffOn, ready, room]);
  useEffect(() => {
    if (!staff || staff.acik) return undefined;
    const t = setTimeout(() => setStaff(null), STAFF_BYE_MS);
    return () => clearTimeout(t);
  }, [staff]);
  useEffect(() => {
    const el = staffListRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [staff?.l, staffOpen]);
  const replyStaff = async (text, close = false) => {
    const c = connRef.current;
    if (!c) return;
    setStaffErr('');
    if (!close) setStaffDraft('');
    if (close) engRef.current?.staff?.leave();
    const r = await c.reply(text, { close });
    if (r === 'bitti') setStaffErr('Görevli ayrıldı.');
    else if (r === 'hata' && !close) { setStaffErr('Gönderilemedi, tekrar deneyin.'); setStaffDraft(text); }
  };

  useEffect(() => {
    if (!feed.length) return undefined;
    const t = setTimeout(() => setFeed(f => f.filter(x => x.until > Date.now() + 50)), Math.max(60, feed[0].until - Date.now()));
    return () => clearTimeout(t);
  }, [feed]);
  const placeOf = useCallback((q) => placeName(layout, q?.x, q?.z), [layout]);
  // Panel açıkken kim nerede: saniyede bir (konum her karede değişir, liste her karede çizilmez)
  useEffect(() => {
    if (!panelOpen) return undefined;
    const run = () => {
      const me = engRef.current?.getPose();
      const out = {};
      for (const q of room.people.values()) out[q.id] = { place: placeOf(q), m: me && typeof q.x === 'number' ? Math.hypot(q.x - me.x, q.z - me.z) : null };
      setWhereOf(out);
    };
    const t0 = setTimeout(run, 0);
    const t = setInterval(run, 1000);
    return () => { clearTimeout(t0); clearInterval(t); };
  }, [panelOpen, room, placeOf]);

  useEffect(() => {
    if (!exitWarn) return undefined;
    const t = setTimeout(() => setExitWarn(null), 7000);
    return () => clearTimeout(t);
  }, [exitWarn]);

  // Reyon şeridi: fare tekerleği yana kaydırır; kenarlarda devamı varsa ok düğmeleri görünür
  useEffect(() => {
    const el = chipsRef.current;
    if (!el) return undefined;
    const edges = () => {
      const l = el.scrollLeft > 4;
      const r = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      setChipEdge(p => (p.l === l && p.r === r ? p : { l, r }));
    };
    const onWheel = (e) => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 32 : 1);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('scroll', edges, { passive: true });
    const ro = new ResizeObserver(edges);
    ro.observe(el);
    return () => { el.removeEventListener('wheel', onWheel); el.removeEventListener('scroll', edges); ro.disconnect(); };
  }, []);
  const chipScroll = (dir) => chipsRef.current?.scrollBy({ left: dir * chipsRef.current.clientWidth * 0.7, behavior: reduced ? 'auto' : 'smooth' });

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
  const bare = preview || edit || watching; // önizleme, Stüdyo ve Canlı Pano: müşteri arayüzü, geri tuşu ve Esc yok
  useEffect(() => {
    if (bare) return undefined;
    if (!window.history.state?.s3) window.history.pushState({ ...(window.history.state || {}), s3: true }, '');
    const h = () => onPop();
    window.addEventListener('popstate', h);
    return () => window.removeEventListener('popstate', h);
  }, [bare]);

  // G: herkese el salla (yanında kimse yoksa bir şey yapmaz)
  const onKeyG = useEffectEvent((e) => {
    if (e.code !== 'KeyG' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !shown.length || covered) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    sendLive('selam');
  });
  useEffect(() => {
    if (bare || !liveOn) return undefined;
    const h = (e) => onKeyG(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [bare, liveOn]);

  const onEsc = useEffectEvent((e) => {
    if (e.key !== 'Escape' || document.querySelector('.cp-layer, .cp-pdp, .cp-umenu')) return;
    // Bu Esc fare kilidini bıraktıysa başka bir şey kapatmaz
    if (engRef.current?.justUnlocked()) return;
    if (kasa) kasaClose();
    else if (hand) engRef.current?.dropHand();
    else if (panelOpen) setPeopleOpen(false);
    else if (bigMap) setBigMap(false);
    else if (help) closeHelp();
    else if (searchOpen) { setSearchOpen(false); setSearch(''); }
    else if (route) engRef.current?.cancelRoute();
    else close();
  });
  useEffect(() => {
    if (bare) return undefined;
    const h = (e) => onEsc(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [bare]);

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
  /** Canlı mağaza: hazır mesaj (h: yalnız o kişiye el salla; "Şuna bak": eldeki ya da imlecin altındaki ürün de gider) */
  function sendLive(m, { h = null, u = null } = {}) {
    const c = connRef.current;
    if (!c || !MESAJ[m]) return;
    const pid = m === 'bak' ? (hand ?? hoverPid ?? null) : null;
    const p = pid != null ? productById.get(pid) : null;
    const to = h ? room.people.get(h) : null;
    c.send(m, { h, u: p ? p.id : u }).then((ok) => {
      if (!ok || MESAJ[m].dance) return;
      const text = to ? `El salladınız: ${to.ad}` : p ? `Herkese gösterdiniz: ${p.name}` : m === 'selam' ? 'Herkese el salladınız' : `Herkese: ${MESAJ[m].say}`;
      setToast({ text, id: Date.now() });
    });
  }
  const goPeer = (id) => {
    setPeopleOpen(false);
    engRef.current?.walkToPeer(id);
  };
  const goTo = (p) => {
    setSearchOpen(false);
    setSearch('');
    engRef.current?.routeTo(p.id);
  };
  const goAisle = (a) => {
    setSearchOpen(false);
    setSearch('');
    engRef.current?.walkToAisle(a.idx);
  };
  const choose = (o) => { if (o) { if (o.kind === 'a') goAisle(o.a); else goTo(o.p); } };

  /*
   * Arama: kelimeler sırasız eşleşir ("abali yag" → ABALI AYÇİÇEK YAĞI); en iyi eşleşen üstte:
   * tam kod/barkod > adın başı > kelime başı > adın içinde. Adı eşleşen reyonlar en üstte önerilir.
   */
  const results = useMemo(() => {
    const q = fold(search.trim()).replace(/\s+/g, ' ');
    if (q.length < 2) return { toks: [], opts: [], total: 0 };
    const toks = q.split(' ').filter(Boolean);
    const digits = /^\d+$/.test(q);
    const aisles = layout.aisles
      .filter(a => toks.every(t => fold(a.label).includes(t)))
      .slice(0, 3)
      .map(a => ({ kind: 'a', a }));
    const scored = [];
    for (const p of products) {
      if (!layout.where.has(p.id)) continue;
      const name = fold(p.name);
      const sp = ` ${name}`;
      const code = fold(p.stokKodu);
      const bar = String(p.barkod || '');
      let s = 0;
      if (code === q || bar === q) s = 1000;
      else if (digits && (code.startsWith(q) || bar.startsWith(q))) s = 700;
      else if (code.includes(q) || (digits && bar.includes(q))) s = 350;
      if (toks.every(t => name.includes(t))) {
        let n = 100;
        if (name.startsWith(q)) n = 600;
        else if (sp.includes(` ${q}`)) n = 500;
        else if (toks.every(t => sp.includes(` ${t}`))) n = 400;
        s = Math.max(s, n);
      }
      if (s) scored.push([s - name.length * 0.01, p]);
    }
    scored.sort((a, b) => b[0] - a[0]);
    const items = scored.slice(0, 30).map(([, p]) => ({ kind: 'p', p }));
    return { toks, opts: [...aisles, ...items], total: scored.length, shown: items.length, aisles: aisles.length };
  }, [search, products, layout]);
  // Seçili satır listede görünür kalır
  useEffect(() => { resRef.current?.querySelector('.is-sel')?.scrollIntoView({ block: 'nearest' }); }, [sel]);

  const hoverP = hoverPid != null ? productById.get(hoverPid) : null;
  const hoverD = hoverP ? describe(hoverP) : null;
  const routeP = route ? productById.get(route.pid) : null;
  const routeAisle = routeP ? layout.aisles[layout.where.get(routeP.id)?.a] : null;
  const cur = aisleIdx >= 0 ? layout.aisles[aisleIdx] : null;

  if (bare) {
    return (
      <div ref={rootRef} className={`s3-root s3-preview${edit ? ' s3-edit' : ''}${watching ? ' s3-watch' : ''}`} aria-hidden={edit ? undefined : 'true'}>
        {webgl ? <canvas ref={canvasRef} className="s3-canvas" tabIndex={edit ? 0 : -1} aria-label={edit ? 'Mağaza: düzenlemek için nesneleri tutup sürükleyin' : undefined} /> : <p className="s3-pv-nogl">Bu tarayıcıda 3D önizleme açılamıyor (WebGL kapalı).</p>}
        <div className={`s3-loading${ready || !webgl ? ' is-done' : ''}`}>
          <div className="s3-loading-in">
            <span className="s3-cube" aria-hidden="true"><i /><i /><i /></span>
            <b>{edit ? 'Stüdyo hazırlanıyor' : watching ? 'Kameralar açılıyor' : 'Önizleme hazırlanıyor'}</b>
            <small>{layout.aisles.length} {manav ? 'tezgah' : 'reyon'} · {products.length} ürün</small>
          </div>
        </div>
      </div>
    );
  }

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
    <div className={`s3-root${mobile ? ' is-touch' : ''}${hand ? ' has-hand' : ''}${kasa ? ' is-kasa' : ''}`} role="dialog" aria-label="3D Mağaza">
      <canvas ref={canvasRef} className="s3-canvas" tabIndex={-1} />

      {/* Üst bant: geri, reyonlar, arama, ses, yardım, sepet */}
      <div className="s3-top">
        <button type="button" className="s3-btn s3-glass s3-back" onClick={close} aria-label="Kataloğa dön">
          <I.back size={18} /><span>Kataloğa dön</span>
        </button>
        <div className={`s3-chipbar${chipEdge.l ? ' can-l' : ''}${chipEdge.r ? ' can-r' : ''}`}>
        <nav className="s3-chips s3-glass" ref={chipsRef} aria-label="Reyonlar">
          {layout.aisles.map(a => (
            <button key={a.key} type="button" data-i={a.idx} className={`s3-chip${a.idx === aisleIdx ? ' is-on' : ''}`} onClick={() => engRef.current?.walkToAisle(a.idx)} title={`${a.label}: oraya yürü`}>
              <i>{a.num}</i>{a.label}
            </button>
          ))}
        </nav>
          <button type="button" className="s3-chipnav is-l" onClick={() => chipScroll(-1)} aria-label="Önceki reyonlar" tabIndex={-1}><I.back size={16} /></button>
          <button type="button" className="s3-chipnav is-r" onClick={() => chipScroll(1)} aria-label="Sonraki reyonlar" tabIndex={-1}><Ico.chev size={16} /></button>
        </div>
        <div className={`s3-find${searchOpen ? ' is-open' : ''}`}>
          {searchOpen ? (
            <div className="s3-search s3-glass">
              <Ico.search size={17} />
              <input
                ref={searchRef} autoFocus value={search} onChange={e => { setSearch(e.target.value); setSel(0); }} placeholder="Ürün, kod ya da barkod ara"
                onKeyDown={e => {
                  const n = results.opts.length;
                  if (e.key === 'ArrowDown' && n) { e.preventDefault(); setSel(s => (s + 1) % n); }
                  else if (e.key === 'ArrowUp' && n) { e.preventDefault(); setSel(s => (s - 1 + n) % n); }
                  else if (e.key === 'Enter') choose(results.opts[Math.min(sel, n - 1)]);
                }}
                aria-activedescendant={results.opts.length ? `s3-opt-${Math.min(sel, results.opts.length - 1)}` : undefined}
                aria-label="Ürün ara"
              />
              <button type="button" className="s3-x" onClick={() => { setSearchOpen(false); setSearch(''); }} aria-label="Aramayı kapat"><Ico.x size={15} /></button>
            </div>
          ) : (
            <button type="button" className="s3-ibtn s3-glass" onClick={() => setSearchOpen(true)} aria-label="Ürün ara" title="Ürün ara, yol tarifi al"><Ico.search size={19} /></button>
          )}
          {searchOpen && search.trim().length >= 2 && (
            <div className="s3-results s3-glass" role="listbox" aria-label="Arama sonuçları" ref={resRef}>
              {results.opts.length === 0 && (
                <p className="s3-empty"><b>“{search.trim()}” bulunamadı</b>Ürün adının bir kısmını, stok kodunu ya da barkodu yazmayı deneyin.</p>
              )}
              {results.opts.map((o, i) => {
                const on = i === Math.min(sel, results.opts.length - 1);
                const head = i === 0 && o.kind === 'a' ? 'Reyonlar' : (i === results.aisles && o.kind === 'p' ? `${results.total} ürün${results.total > results.shown ? ` · en iyi ${results.shown}` : ''}` : null);
                if (o.kind === 'a') {
                  return [
                    head && <p className="s3-res-head" key="ha">{head}</p>,
                    <button key={`a${o.a.idx}`} id={`s3-opt-${i}`} type="button" role="option" aria-selected={on} className={on ? 'is-sel' : ''} onMouseEnter={() => setSel(i)} onClick={() => goAisle(o.a)}>
                      <span className="s3-res-num">{o.a.num}</span>
                      <span className="s3-res-txt"><b><Hi text={o.a.label} toks={results.toks} /></b><small>{o.a.products.length} ürün · oraya yürü</small></span>
                      <I.walk size={16} />
                    </button>,
                  ];
                }
                const p = o.p;
                const a = layout.aisles[layout.where.get(p.id).a];
                const d = describe(p);
                return [
                  head && <p className="s3-res-head" key="hp">{head}</p>,
                  <button key={p.id} id={`s3-opt-${i}`} type="button" role="option" aria-selected={on} className={on ? 'is-sel' : ''} onMouseEnter={() => setSel(i)} onClick={() => goTo(p)}>
                    <span className="s3-res-img"><Packshot src={p.image} dv={dv} name={p.name} /></span>
                    <span className="s3-res-txt">
                      <b><Hi text={p.name} toks={results.toks} /></b>
                      <small><I.pin size={12} /> Reyon {a.num} · {a.label}{p.stokKodu ? <> · <Hi text={String(p.stokKodu)} toks={results.toks} /></> : null}</small>
                    </span>
                    {d.out
                      ? <span className="s3-res-out">Stokta Yok</span>
                      : <span className={`s3-res-price${d.crossed != null ? ' is-deal' : ''}`}>{fmtNum(d.price)} <small>{d.sym}</small></span>}
                  </button>,
                ];
              })}
            </div>
          )}
        </div>
        <button type="button" className={`s3-ibtn s3-glass${soundOn ? ' is-on' : ''}`} onClick={toggleSound} aria-pressed={soundOn} aria-label={soundOn ? 'Sesi kapat' : 'Sesi aç'} title={soundOn ? 'Sesi kapat' : 'Sesi aç'}><I.sound on={soundOn} /></button>
        <button type="button" className="s3-ibtn s3-glass s3-help-btn" onClick={() => setHelp(true)} aria-label="Nasıl gezilir" title="Nasıl gezilir"><I.help /></button>
        <button type="button" className={`s3-cart s3-glass${cartCount ? ' has-items' : ''}`} onClick={() => openCart('btn')} aria-label={`Sepet, ${cartCount} kalem`}>
          <Ico.basket size={19} />
          <span>{cartCount ? <Money key={Math.round(cartSum.total * 100)} n={cartSum.total} className="cp-roll" /> : 'Sepet'}</span>
          {cartCount > 0 && <i className="cp-badge">{cartCount}</i>}
        </button>
      </div>

      {/* Bulunduğun reyon */}
      {ready && !intro && cur && !hand && !kasa && (
        <div className="s3-here s3-glass" key={cur.idx}>
          <i>{cur.num}</i><span>{cur.label}</span><small>{cur.products.length} ürün</small>
        </div>
      )}

      {/* Canlı mağaza: yanındakiler, hazır mesajlar */}
      {ready && !intro && shown.length > 0 && (
        <div className={`s3-live${panelOpen ? ' is-open' : ''}`}>
          <button type="button" className="s3-live-btn s3-glass" onClick={() => setPeopleOpen(!panelOpen)} aria-expanded={panelOpen} aria-label={`Mağazada ${shown.length} kişi daha var`} title="Mağazadakiler">
            <span className="s3-live-stack">
              {shown.slice(0, 3).map(q => <i key={q.id} style={{ '--c': renkOf(q.g) }}>{basHarf(q.ad)}</i>)}
              {shown.length > 3 && <i className="is-more">+{shown.length - 3}</i>}
            </span>
            <span className="s3-live-txt"><span className="is-long">Mağazada </span><b>{shown.length} kişi</b><span className="is-long"> daha var</span></span>
          </button>
          {panelOpen && (
            <div className="s3-live-panel s3-glass" role="dialog" aria-label="Mağazadakiler">
              <header>
                <span><b>Mağazadakiler</b><small>Şu an sizinle birlikte gezenler</small></span>
                <button type="button" className="s3-x" onClick={() => setPeopleOpen(false)} aria-label="Kapat"><Ico.x size={15} /></button>
              </header>
              <ul>
                {shown.map(q => {
                  const w = whereOf[q.id];
                  return (
                    <li key={q.id}>
                      <i className="s3-live-badge" style={{ '--c': renkOf(q.g) }}>{basHarf(q.ad)}</i>
                      <span className="s3-live-who">
                        <b>{q.ad}</b>
                        <small>{w ? `${w.place}${w.m != null ? ` · ${Math.max(1, Math.round(w.m))} m` : ''}` : ' '}</small>
                      </span>
                      <button type="button" className="s3-live-ic" onClick={() => sendLive('selam', { h: q.id })} aria-label={`El salla: ${q.ad}`} title="El salla"><I.wave size={16} /></button>
                      <button type="button" className="s3-live-go" onClick={() => goPeer(q.id)} title="Yanına yürü"><I.walk size={15} /> Yanına git</button>
                    </li>
                  );
                })}
              </ul>
              <div className="s3-live-msgs" role="group" aria-label="Herkese hazır mesaj">
                <small>Herkese</small>
                <div>
                  {MESAJLAR.map(m => (
                    <button key={m.key} type="button" onClick={() => sendLive(m.key)} title={m.key === 'bak' ? 'Elinizdeki ya da baktığınız ürünü gösterir' : undefined}>
                      {m.key === 'selam' && <I.wave size={15} />}{m.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
      {liveOn && feed.length > 0 && !panelOpen && !hand && (
        <ol className="s3-feed" aria-live="polite">
          {feed.map(f => {
            if (f.kind === 'not') {
              return (
                <li key={f.key} className="s3-feed-item s3-glass is-note">
                  <i className="s3-live-badge is-ico"><I.people size={17} /></i>
                  <span className="s3-live-who"><b>Canlı mağaza</b><small>Mağazadaki öteki müşterileri görmek için bir kez çıkış yapıp yeniden giriş yapın.</small></span>
                </li>
              );
            }
            const p = f.kind === 'soz' && f.m === 'bak' && f.u != null ? productById.get(f.u) : null;
            const here = f.kind !== 'gitti' && room.people.has(f.kisi.id);
            const text = f.kind === 'geldi' ? 'Mağazaya girdi' : f.kind === 'gitti' ? 'Mağazadan çıktı'
              : f.bana && f.m === 'selam' ? 'Size el salladı' : p ? `Şuna bak: ${p.name}` : MESAJ[f.m]?.say;
            return (
              <li key={f.key} className={`s3-feed-item s3-glass${f.bana ? ' is-me' : ''}`}>
                <i className="s3-live-badge" style={{ '--c': renkOf(f.kisi.g) }}>{basHarf(f.kisi.ad)}</i>
                <span className="s3-live-who"><b>{f.kisi.ad}</b><small>{text}</small></span>
                {p && layout.where.has(p.id) ? <button type="button" className="s3-live-go" onClick={() => engRef.current?.routeTo(p.id)}><I.pin size={14} /> Göster</button>
                  : here && f.kind === 'soz' && f.m !== 'gorusuruz' && f.m !== 'tamam' ? <button type="button" className="s3-live-go" onClick={() => goPeer(f.kisi.id)}><I.walk size={14} /> Yanına git</button>
                    : null}
              </li>
            );
          })}
        </ol>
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

      {/* Görevli sohbeti: yönetici Canlı Pano'dan yazar, görevli yanınıza gelir */}
      {staff && ready && !intro && !hand && !kasa && (
        <section className={`s3-staff s3-glass${staffOpen ? ' is-open' : ''}${staff.acik ? '' : ' is-done'}`} aria-label="Mağaza görevlisi" aria-live="polite">
          <header>
            <button type="button" className="s3-staff-head" onClick={() => setStaffOpen(!staffOpen)} aria-expanded={staffOpen}>
              <i className="s3-live-badge" style={{ '--c': '#2f3fb8' }}>{basHarf(staff.ad)}</i>
              <span className="s3-live-who">
                <b>{staff.ad}</b>
                <small>{staff.acik ? 'Mağaza görevlisi · yanınızda' : 'Görevli ayrıldı'}</small>
              </span>
            </button>
            {staff.acik
              ? <button type="button" className="s3-x" onClick={() => replyStaff('', true)} aria-label="Sohbeti bitir" title="Sohbeti bitir"><Ico.x size={16} /></button>
              : <button type="button" className="s3-x" onClick={() => setStaff(null)} aria-label="Kapat"><Ico.x size={16} /></button>}
          </header>
          {!staffOpen && (() => {
            const last = [...staff.l].reverse().find(r => r.k === 'g');
            const lp = last?.u != null ? productById.get(last.u) : null;
            const txt = last?.m || (lp ? `Öneri: ${lp.name}` : '');
            return txt ? <button type="button" className="s3-staff-peek" onClick={() => setStaffOpen(true)}>{txt}{staff.acik && <span>Cevapla</span>}</button> : null;
          })()}
          {staffOpen && (
            <>
              <ol className="s3-staff-list" ref={staffListRef}>
                {staff.l.map((r, i) => {
                  const p = r.u != null ? productById.get(r.u) : null;
                  return (
                    <li key={`${r.t}-${i}`} className={r.k === 'm' ? 'is-me' : ''}>
                      {r.m && <p>{r.m}</p>}
                      {p && (
                        <div className="s3-staff-prod">
                          <span className="s3-staff-img">{p.image ? <img src={p.image} alt="" loading="lazy" /> : <Ico.box size={18} />}</span>
                          <b>{p.name}</b>
                          <span className="s3-staff-acts">
                            {layout.where.has(p.id) && <button type="button" onClick={() => engRef.current?.routeTo(p.id)}><I.pin size={14} /> Göster</button>}
                            <button type="button" onClick={() => onOpenProduct(p.id)}>İncele</button>
                          </span>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
              {staff.acik && (
                <>
                  <div className="s3-staff-quick">
                    {STAFF_QUICK.map(t => <button key={t} type="button" onClick={() => replyStaff(t)}>{t}</button>)}
                  </div>
                  <form className="s3-staff-form" onSubmit={(ev) => { ev.preventDefault(); if (staffDraft.trim()) replyStaff(staffDraft); }}>
                    <input
                      value={staffDraft} onChange={(ev) => setStaffDraft(ev.target.value)} maxLength={SOHBET_YAZI_MAX}
                      placeholder="Görevliye yazın" aria-label="Görevliye mesaj" enterKeyHint="send"
                    />
                    <button type="submit" disabled={!staffDraft.trim()} aria-label="Gönder"><Ico.send size={17} /></button>
                  </form>
                </>
              )}
              {staffErr && <p className="s3-staff-err" role="alert">{staffErr}</p>}
            </>
          )}
        </section>
      )}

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

      {/* Mağaza anonsu: arada bir, gerçek veriden; bir şey açıkken bekler */}
      {ready && (
        <Announcer
          enabled={!intro && config?.goster?.anons !== false}
          busy={covered || help || bigMap || searchOpen || hand != null || !!exitWarn || !!route || !!toast || !!kasa}
          highlights={highlights} layout={layout} siteName={siteName} cartCount={cartCount} sound={sound} reduced={reduced}
          onShow={(pid) => engRef.current?.routeTo(pid)}
        />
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
      {mobile && ready && !intro && !hand && !kasa && <Joystick onMove={(x, y) => engRef.current?.setStick(x, y)} />}
      {mobile && ready && !intro && !hand && !kasa && !edit && !preview && dance == null && (
        <button type="button" className="s3-dance-btn s3-glass" onClick={() => engRef.current?.startDance()} aria-label="Dans et">
          <I.music size={20} />
        </button>
      )}

      {/* Dans: ne dansı yapıldığı ve nasıl biteceği */}
      {dance != null && (
        <div className="s3-dance s3-glass" role="status" key={dance}>
          <I.music size={16} /><b>{DANCES[dance]?.label}</b><span>{mobile ? 'Çubuğa dokununca biter' : 'Yürüyünce biter'}</span>
        </div>
      )}

      {/* Bilgisayar: kısa ipucu */}
      {!mobile && ready && !intro && !hand && !kasa && dance == null && (
        <div className="s3-keys" aria-hidden="true">
          <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / oklar yürü</span>
          <span><kbd>Shift</kbd> koş</span>
          {shown.length > 0 && <span><kbd>G</kbd> el salla</span>}
          <span><kbd>O</kbd> oyna, kendini gör</span>
          {locked
            ? <span>Tıkla: ürünü al ya da oraya yürü · <kbd>Esc</kbd> imleç</span>
            : <span>Boş yere tıkla: fareyle bak · Ürüne tıkla: eline al</span>}
        </div>
      )}

      {/* Bilgisayar: fare kilitliyken ortada nişangâh; kilit hiç açılmadıysa nasıl açılacağı */}
      {!mobile && ready && !intro && !hand && locked && dance == null && <div className="s3-cross" aria-hidden="true" />}
      {!mobile && ready && !intro && !hand && !locked && !lockedOnce && !help && !route && !covered && !bigMap && !exitWarn && !kasa && dance == null && (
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
          <button type="button" className="s3-btn s3-glass s3-skip" onClick={() => engRef.current?.skipIntro()}>{manav ? 'Çarşıya gir' : 'İçeri gir'} <Ico.chev size={16} /></button>
        </>
      )}

      {/* Yardım */}
      {help && (
        <div className="s3-layer" role="dialog" aria-label="Nasıl gezilir">
          <div className="s3-scrim" onClick={closeHelp} />
          <div className="s3-help s3-glass">
            <h3>{manav ? 'Çarşıya hoş geldiniz' : '3D mağazaya hoş geldiniz'}</h3>
            <p>{manav ? 'Tezgahların önünde dolaşın, ürünü elinize alın, arabanıza atın.' : 'Raflar arasında yürüyün, ürünü elinize alın, arabanıza atın.'}</p>
            <ul>
              {mobile ? (
                <>
                  <li><span className="s3-k"><I.drag /></span><span><b>Sürükle</b> etrafa bak</span></li>
                  <li><span className="s3-k"><I.tap /></span><span><b>Yere dokun</b> oraya yürü</span></li>
                  <li><span className="s3-k"><I.stick /></span><span><b>Sol alttaki çubuk</b> yürü</span></li>
                  <li><span className="s3-k"><I.music size={16} /></span><span><b>Nota düğmesi</b> dans et, kendini gör</span></li>
                  <li><span className="s3-k"><Ico.bag size={16} /></span><span><b>Ürüne dokun</b> eline al</span></li>
                </>
              ) : (
                <>
                  <li><span className="s3-k"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span><span><b>ya da oklar</b> yürü, dön</span></li>
                  <li><span className="s3-k"><kbd>Shift</kbd></span><span><b>basılı tut</b> koş</span></li>
                  <li><span className="s3-k"><kbd>O</kbd></span><span><b>oyna</b> kamera arkana geçer, kendini dans ederken görürsün</span></li>
                  <li><span className="s3-k"><I.mouse /></span><span><b>Boş yere bir kez tıkla</b> fareyle etrafa bak, basılı tutmadan · <b>Esc</b> imleci bırakır</span></li>
                  <li><span className="s3-k"><Ico.bag size={16} /></span><span><b>Ortadaki işaretle ürüne tıkla</b> eline al · <b>yere tıkla</b> oraya yürü</span></li>
                </>
              )}
              <li><span className="s3-k"><I.pin size={16} /></span><span><b>Ara</b> yerde yol tarifi çıkar</span></li>
              <li><span className="s3-k"><Ico.basket size={16} /></span><span><b>Arabaya ya da kasaya</b> {mobile ? 'dokun' : 'tıkla'}, {manav ? 'sepeti aç' : 'kasada ürünlerin okutulsun'}</span></li>
            </ul>
            <button type="button" className="cp-cta" onClick={closeHelp} autoFocus>Alışverişe başla</button>
          </div>
        </div>
      )}

      {/* Yükleniyor */}
      <div className={`s3-loading${ready ? ' is-done' : ''}`} aria-hidden={ready}>
        <div className="s3-loading-in">
          <span className="s3-cube" aria-hidden="true"><i /><i /><i /></span>
          <b>{manav ? 'Çarşı hazırlanıyor' : 'Mağaza hazırlanıyor'}</b>
          <small>{manav ? `${layout.aisles.length} tezgah · ${products.length} ürün tezgahlara diziliyor` : `${layout.aisles.length} reyon · ${products.length} ürün raflara diziliyor`}</small>
        </div>
      </div>

      {toast && <div className="s3-toast" key={toast.id} role="status"><Ico.check size={15} /> {toast.text}</div>}

      {/* Kasa: yürüyen bant, bip bip okutma, fiş, Siparişi Gönder */}
      {kasa && <CashierSay elRef={sayRef} say={kasa.leaving ? null : say} dv={dv} onGo={kasaGo} />}
      {kasa && !kasa.leaving && (kasa.sent || okLines.length > 0) && (
        <CheckoutShow
          kasa={kasa} lines={kasa.sent ? kasa.sent.lines : okLines} sum={kasa.sent ? kasa.sent.sum : cartSum}
          siteName={siteName} customer={customer} kdvOn={kdvOn} channels={orderChannels(siteSettings)} mobile={mobile}
          onSkip={() => engRef.current?.kasaSkip()} onSend={kasaSend} onEdit={onOpenCart} onClose={kasaClose} onShift={kasaShift}
        />
      )}

      {/* Ödemeden çıkış denemesi */}
      {exitWarn && !hand && (() => {
        const m = EXIT_MSG[exitWarn.n % EXIT_MSG.length];
        return (
          <div className="s3-exit s3-glass" key={exitWarn.id} role="alert">
            <span className="s3-exit-ico"><I.exit /></span>
            <span className="s3-exit-txt"><b>{m.t}</b><small>{m.s(cartCount)}</small></span>
            <button type="button" className="s3-x" onClick={() => setExitWarn(null)} aria-label="Kapat"><Ico.x size={15} /></button>
            <div className="s3-exit-act">
              <button type="button" className="cp-cta" onClick={() => { setExitWarn(null); openCart('checkout'); }}><Ico.basket size={16} /> Kasaya git</button>
              <button type="button" className="s3-exit-ghost" onClick={() => { setExitWarn(null); onOpenCart(); }}>Sepeti aç</button>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
