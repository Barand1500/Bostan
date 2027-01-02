import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { useData } from '../context/DataContext';
import { parseMusteriGorunum } from '../utils/musteriGorunum';
import { parseMagaza3d } from '../utils/magaza3d';
import { parseKampanya } from '../utils/kampanya';
import { foldTr } from '../utils/turkishSearch';
import { AnnouncementBar, CampaignHero } from './customer/CampaignBanner';
import useCatalog, { ancestorsOf, kidsOf } from './customer/useCatalog';
import useSpotlight from './customer/useSpotlight';
import { ShelfItem, ListRow, ListFrame, Money } from './customer/Items';
import { ReyonTree, SubShelves, BrandStrip, BrandPicker } from './customer/Browse';
import ProductPage from './customer/ProductPage';
import CartPanel from './customer/CartPanel';
import OrderTicket from './customer/OrderTicket';
import BarcodeScanner from './customer/BarcodeScanner';
import ProfilePanel from './customer/ProfilePanel';
import Barcode from './customer/Barcode';
import { buildLines, buildUnitCarpanMap, fmtQty, maxQtyForUnit, readCart, setQty, summarize, unitKeyOf, VIRTUAL_BASE_KEY, writeCart } from './customer/cart';
import { defaultVisual } from './customer/facts';
import { Ico } from './customer/icons';
import { fmtNum, parseDiscount, resolveActivePriceList, resolveIskontoOrder } from './customer/pricing';
import '../styles/cp-base.css';
import '../styles/cp-catalog.css';
import '../styles/cp-product.css';
import '../styles/cp-cart.css';

// 3D Mağaza ayrı parça olarak yalnızca açılınca iner (three.js ana sayfayı yavaşlatmaz)
const Store3D = lazy(() => import('./customer/store3d/Store3D'));
// Sesle sipariş paneli de yalnızca mikrofona basılınca iner
const VoiceOrder = lazy(() => import('./customer/voice/VoiceOrder'));

/*
 * MÜŞTERİ EKRANI — "Bostan Rafı"
 * Raf görünümü: her ürün çerçeveli bir gözde, ahşap raf tahtasının üstünde durur; altında market rafındaki
 * gibi bir etiket asılıdır (kod, barkod, fiyat, KDV, gramaj, koli içi). Kart dönünce arkasında künye vardır.
 * Liste görünümü: satır satır; başlıklı sütunlar (ürün, kod, barkod, gramaj, koli içi, fiyat, sepet).
 * Telefonda alt menü: Reyonlar · Markalar · Sepet · Hesap (barkod okutma arama kutusunun içinde).
 * Renk 60-30-10: %60 beyaz duvar ve etiket · %30 mavi yapı (raf, çizgi, lacivert yazı) · %10 canlı mavi vurgu.
 */

const API_URL = '/api';
const PAGE = 24;           // raf görünümünde sayfa başına ürün
const ROW_PAGE = 40;       // liste görünümünde sayfa başına satır
const LAST_N = 4;          // "Son siparişiniz" ilk açılışta kaç satır
const SIDE_W = 272;
const SIDE_MIN = 220;
const SIDE_MAX = 440;
const sideMax = () => Math.max(SIDE_MIN, Math.min(SIDE_MAX, Math.round(window.innerWidth * 0.34)));

const SORTS = [
  { value: 'default', label: 'Reyon sırası' },
  { value: 'a-z', label: 'İsim (A → Z)' },
  { value: 'z-a', label: 'İsim (Z → A)' },
  { value: 'price-asc', label: 'Fiyat (artan)' },
  { value: 'price-desc', label: 'Fiyat (azalan)' },
  { value: 'newest', label: 'En yeni eklenen' },
  { value: 'updated', label: 'Fiyatı en son değişen' },
];

const readLS = (k, fallback) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fallback; } catch { return fallback; } };
const writeLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* gizli sekme */ } };
const EMPTY = {};

function useMedia(query) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/*
 * Saf veri getiriciler (state'e dokunmaz): başarılıysa veri, olmazsa null döner.
 * fetchOzel: müşteriye atanmış fiyat listesi; liste "Varsayılan"ın kendisiyse özel liste sayılmaz (isDefault),
 * müşteri listesi olmayan müşteri gibi fiyatlanır (kampanyalar ve hesap indirimi öncelik sırasıyla uygulanır).
 */
async function getJson(url) {
  try {
    const r = await fetch(url);
    return r.ok ? await r.json() : null;
  } catch { return null; }
}
const fetchRates = async () => { const d = await getJson(`${API_URL}/para-birimleri`); return Array.isArray(d) ? d : null; };
const fetchAccount = async (id) => getJson(`${API_URL}/musteri-durum/${id}`);
async function fetchOzel(fiyatId) {
  const data = await getJson(`${API_URL}/fiyatlar/liste?fiyat_tanimi_id=${fiyatId}`);
  if (!Array.isArray(data)) return null;
  const isDefault = data.length > 0 && data.every(f => Number(f.varsayilan) === 1);
  const map = {};
  if (!isDefault) data.forEach(f => { (map[f.urun_id] ||= []).push(f); });
  return { map, isDefault };
}

/* Alttan açılan sayfa (telefonda), masaüstünde ortada pencere */
const fmtKur = (k) => Number(k).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

/** Döviz kurları ve fiyatların güncelliği: üst bantta arama kutusunun yanında, telefonda Filtre panelinde */
function Rates({ currencies, time, refreshing, stale = false, onRefresh, className = '', long = false }) {
  const label = stale
    ? `Fiyatlar güncellenemedi, son güncelleme ${time}. Yeniden dene`
    : `Fiyatlar ${time} itibarıyla güncel, şimdi yenile`;
  return (
    <div className={`cp-rates${className ? ` ${className}` : ''}`} role="group" aria-label="Döviz kurları">
      {currencies.map(pb => (
        <span key={pb.id} className="cp-rate">
          <small><i aria-hidden="true">{pb.sembol}</i>{pb.kisa_ad}</small>
          <b>{fmtKur(pb.kur)}<em> ₺</em></b>
        </span>
      ))}
      {/* Yenilenemezse "güncel" yazmaz: turuncu uyarı ve son başarılı güncellemenin saati */}
      <button type="button" className={`cp-rates-sync${refreshing ? ' is-busy' : ''}${stale ? ' is-stale' : ''}`} onClick={onRefresh} title={label} aria-label={label}>
        {stale && !refreshing ? <Ico.alert size={15} /> : <Ico.refresh size={15} />}
        {long
          ? (stale
            ? <><span className="is-long">Güncellenemedi · son güncelleme <b>{time}</b></span><em>Tekrar dene</em></>
            : <><span className="is-long">Fiyatlar <b>{time}</b> itibarıyla güncel</span><em>Yenile</em></>)
          : <span><small>{stale ? 'Güncellenemedi' : 'Güncel'}</small><b>{time}</b></span>}
      </button>
    </div>
  );
}

function Sheet({ title, onClose, children, className }) {
  const [closing, setClosing] = useState(false);
  const close = useCallback(() => { setClosing(true); setTimeout(onClose, 240); }, [onClose]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [close]);
  return (
    <div className={`cp-layer cp-layer-sheet${className ? ` ${className}` : ''}${closing ? ' is-closing' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
      <div className="cp-scrim" onClick={close} />
      <section className="cp-sheet">
        <span className="cp-handle" aria-hidden="true" />
        <header className="cp-sheet-head">
          <h2>{title}</h2>
          <button type="button" className="cp-icon" onClick={close} aria-label="Kapat"><Ico.x /></button>
        </header>
        <div className="cp-sheet-body">{typeof children === 'function' ? children(close) : children}</div>
      </section>
    </div>
  );
}

export default function CustomerPortal({ customer, onLogout, onSessionUpdate }) {
  const { categories, products, markalar, updateCustomer, refetchCatalog, siteSettings } = useData();
  const gorunum = useMemo(() => parseMusteriGorunum(siteSettings?.musteri_gorunum_ayarlari), [siteSettings?.musteri_gorunum_ayarlari]);
  const dv = useMemo(() => defaultVisual(siteSettings), [siteSettings]);
  // 3D Mağaza ayarları (Ayarlar > 3D Mağaza); kayıt yoksa eski Müşteri Ekranı anahtarına bakılır
  const m3d = useMemo(() => parseMagaza3d(siteSettings?.magaza3d_ayarlari, gorunum.magaza3d), [siteSettings?.magaza3d_ayarlari, gorunum.magaza3d]);
  const kampanya = useMemo(() => parseKampanya(siteSettings?.kampanya_ayarlari), [siteSettings?.kampanya_ayarlari]);

  const [search, setSearch] = useState('');
  const [catId, setCatIdRaw] = useState(() => readLS('cp2_cat', null));
  const [brands, setBrands] = useState([]);
  const [sortBy, setSortBy] = useState('default');
  // Eski kayıtlar ('list', 'serit') listeye açılır
  const [view, setViewRaw] = useState(() => (['list', 'serit', 'liste'].includes(readLS('cp2_view', 'raf')) ? 'liste' : 'raf'));
  const [catQuery, setCatQuery] = useState('');
  const [detail, setDetail] = useState(null);   // açık ürün sayfası { id, unitIdx, dir }
  const [flip, setFlip] = useState({ id: null, key: '' }); // arkası dönük kart (aynı anda tek kart)
  const [zoom, setZoom] = useState(null);       // büyütülmüş barkod { code, name }
  const [sortOpen, setSortOpen] = useState(false);
  const [sheet, setSheet] = useState(null);     // 'cats' | 'brands' | 'scan' | 'filter' | 'voice'
  const [showProfile, setShowProfile] = useState(false);
  const [showLogout, setShowLogout] = useState(false);
  const [toast, setToast] = useState(null);
  const [sync, setSync] = useState(() => ({ ok: true, at: new Date() })); // son başarılı güncelleme; ok=false → yenilenemedi
  const [refreshing, setRefreshing] = useState(false);
  const [paraBirimleri, setParaBirimleri] = useState([]);
  const [ozelState, setOzelState] = useState({ id: null, map: {}, isDefault: false });
  const [vis, setVis] = useState({ key: '', n: 0 });
  const [dockHidden, setDockHidden] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [showUp, setShowUp] = useState(false);   // bilgisayarda "yukarı çık" düğmesi
  const [onlyDeals, setOnlyDeals] = useState(false);
  const [sideW, setSideW] = useState(() => readLS('cp2_side_w', SIDE_W));
  const [cart, setCart] = useState(() => readCart(customer.id));
  const [showCart, setShowCart] = useState(false);
  const [ticket, setTicket] = useState(null);
  const [lastOrder, setLastOrder] = useState(() => readLS(`cp3_last_${customer.id}`, null));
  const [lastOpen, setLastOpen] = useState(false);
  const [store3d, setStore3d] = useState(false);
  const in3d = store3d && m3d.acik; // yönetici kapatırsa açık mağaza da kapanır

  const wide = useMedia('(min-width: 1180px)');
  const reduced = useMedia('(prefers-reduced-motion: reduce)');
  const rootRef = useRef(null);
  const hdrRef = useRef(null);
  const bodyRef = useRef(null);
  const mainRef = useRef(null);
  const searchRef = useRef(null);
  const sentinelRef = useRef(null);
  const cartRef = useRef(cart);
  const detailRef = useRef(detail);
  const dockHiddenRef = useRef(false);
  useSpotlight(mainRef);

  useEffect(() => { cartRef.current = cart; writeCart(customer.id, cart); }, [cart, customer.id]);
  useEffect(() => { detailRef.current = detail; }, [detail]);
  useEffect(() => { dockHiddenRef.current = dockHidden; }, [dockHidden]);
  // Eski iki tasarımdan kalan görünüm kaydı
  useEffect(() => { try { localStorage.removeItem('cp2_view_vitrin'); } catch { /* yok say */ } }, []);

  // Üst bandın yüksekliği: yapışkan yan menü ve başlıklar buna göre konumlanır
  useEffect(() => {
    const hdr = hdrRef.current;
    const root = rootRef.current;
    if (!hdr || !root) return undefined;
    const sync = () => root.style.setProperty('--hdr', `${hdr.offsetHeight}px`);
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(hdr);
    return () => ro.disconnect();
  }, []);

  const notify = useCallback((type, text, action) => setToast({ type, text, action, id: Date.now() }), []);
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), toast.action ? 5200 : 2800);
    return () => clearTimeout(t);
  }, [toast]);

  const discount = parseDiscount(String(customer.discount || '0'));
  const order = useMemo(() => resolveIskontoOrder(siteSettings?.iskonto_sirasi), [siteSettings?.iskonto_sirasi]);
  const siteName = siteSettings?.site_adi || '';
  const logo = siteSettings?.logo || '';

  /* ---------- Veri: para birimleri, özel fiyat listesi, hesap, "değişti" tetikleyicisi ---------- */
  useEffect(() => {
    let alive = true;
    fetchRates().then(d => { if (alive && d) setParaBirimleri(d); });
    return () => { alive = false; };
  }, []);

  const fiyatId = customer.fiyatTanimlariId;
  useEffect(() => {
    if (!fiyatId) return undefined;
    let alive = true;
    fetchOzel(fiyatId).then(o => { if (alive && o) setOzelState({ id: fiyatId, ...o }); });
    return () => { alive = false; };
  }, [fiyatId]);
  // Atanan liste "Varsayılan"ın kendisiyse özel liste sayılmaz (bkz. fetchOzel)
  const listOn = !!fiyatId && !(ozelState.id === fiyatId && ozelState.isDefault);
  const ozelFiyatlar = listOn && ozelState.id === fiyatId ? ozelState.map : EMPTY;

  // Hesabın iskontosu / fiyat listesi girişte oturuma yazılır; yönetici sonradan değiştirirse fiyatlar yeniden giriş beklemeden güncellenir
  const applyAccount = useEffectEvent((d) => {
    const disc = String(d.iskonto_orani || '0');
    const fid = d.fiyat_tanimlari_id ? parseInt(d.fiyat_tanimlari_id, 10) : null;
    if (String(customer.discount || '0') === disc && (customer.fiyatTanimlariId ?? null) === fid) return;
    onSessionUpdate?.(prev => (prev ? { ...prev, discount: disc, fiyatTanimlariId: fid } : prev));
  });
  const custId = customer.id;
  useEffect(() => {
    if (custId == null) return undefined;
    let alive = true;
    fetchAccount(custId).then(d => { if (alive && d) applyAccount(d); });
    return () => { alive = false; };
  }, [custId]);

  /*
   * Tetikleyici: sunucu, yönetici bir şeyi kaydettikçe artan bir sürüm tutar (GET /api/veri-surumu).
   * 15 saniyede bir (sekme açıkken), sekmeye dönünce ve internet gelince sürüm yoklanır; değiştiyse ürünler,
   * reyon / marka indirimleri, indirim sırası, özel fiyat listesi, kurlar ve hesap birlikte yeniden çekilir.
   * Yoklama ya da yenileme olmazsa "Güncel" yazısı söner ("Güncellenemedi"). Sunucu eski sürümse (uç yok) dakikada bir hepsi çekilir.
   */
  const pullAll = useEffectEvent(async () => {
    const [catOk, ozel, rates, acc] = await Promise.all([
      refetchCatalog(),
      fiyatId ? fetchOzel(fiyatId) : true,
      fetchRates(),
      custId != null ? fetchAccount(custId) : true,
    ]);
    if (ozel && ozel !== true) setOzelState({ id: fiyatId, ...ozel });
    if (rates) setParaBirimleri(rates);
    if (acc && acc !== true) applyAccount(acc);
    return !!(catOk && ozel && rates && acc);
  });
  const verRef = useRef(null);
  const legacyTick = useRef(0);
  const checkNow = useEffectEvent(async (force) => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 10000);
    try {
      const r = await fetch(`${API_URL}/veri-surumu`, { cache: 'no-store', signal: ctl.signal });
      if (r.status === 404) {
        legacyTick.current += 1;
        if (!force && legacyTick.current % 4 !== 0) return true;
        return await pullAll();
      }
      if (!r.ok) return false;
      const { v } = await r.json();
      if (!force && (verRef.current === null || verRef.current === v)) { verRef.current = v; return true; }
      const ok = await pullAll();
      if (ok) verRef.current = v; // olmazsa sürüm yazılmaz, sonraki yoklamada yeniden denenir
      return ok;
    } catch { return false; } finally { clearTimeout(timer); }
  });
  const runRef = useRef(null);
  useEffect(() => {
    let alive = true;
    let busy = null;
    const run = (force = false) => {
      if (busy) return busy;
      busy = checkNow(force).then(ok => {
        busy = null;
        if (alive) setSync(s => (ok ? { ok: true, at: new Date() } : { ...s, ok: false }));
      });
      return busy;
    };
    runRef.current = run;
    run();
    const t = setInterval(() => { if (document.visibilityState === 'visible') run(); }, 15000);
    const onVis = () => { if (document.visibilityState === 'visible') run(); };
    const onOnline = () => run();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('online', onOnline);
    return () => {
      alive = false;
      runRef.current = null;
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('online', onOnline);
    };
  }, []);
  const refresh = useCallback(async () => {
    if (!runRef.current) return;
    setRefreshing(true);
    await runRef.current(true);
    setRefreshing(false);
  }, []);

  /* ---------- Katalog ---------- */
  const cat = useCatalog({ categories, products, markalar, ozelFiyatlar, fiyatId: listOn ? fiyatId : null, discount, order, search, catId, brands, sortBy, onlyDeals, catQuery, showOut: gorunum.stoksuz !== 'gizle', fiyatGosterim: gorunum.fiyat_gosterim });
  const { kids, catById, base, productById, catCount, catPhotos, activeCat, activeCatId, dealIds, dealsEverywhere, dealsOn, q, filtered, grouped, sections, brandList } = cat;

  const cartLines = useMemo(
    () => buildLines({ cart, productById, ozelFiyatlar, hasFiyatTanimi: listOn, discount, categories, markalar, order }),
    [cart, productById, ozelFiyatlar, listOn, discount, categories, markalar, order],
  );
  const cartSum = useMemo(() => summarize(cartLines), [cartLines]);
  // Rozet, sepet paneliyle aynı sayar: yalnızca siparişe girecek kalemler (stokta olmayan / silinmiş sayılmaz)
  const cartCount = cartSum.count;

  /* ---------- Sepete ekleme: ürün görseli sepete uçar, sepet düğmesi zıplar ---------- */
  const bumpCart = useCallback(() => {
    document.querySelectorAll('[data-cart-target]').forEach(t => {
      t.classList.remove('cp-bump');
      void t.offsetWidth;
      t.classList.add('cp-bump');
    });
  }, []);

  const flyToCart = useCallback((from, imgSrc) => {
    if (!from || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { bumpCart(); return; }
    const scope = document.querySelector('.cp-pdp') || document;
    const target = [...scope.querySelectorAll('[data-cart-target]')].find(t => {
      const r = t.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(t).visibility !== 'hidden';
    });
    if (!target) return;
    const b = target.getBoundingClientRect();
    const sx = from.left + from.width / 2;
    const sy = from.top + from.height / 2;
    const dx = b.left + b.width / 2 - sx;
    const dy = b.top + b.height / 2 - sy;
    const dot = document.createElement('span');
    dot.className = 'cp-fly';
    const half = imgSrc ? 24 : 9;
    if (imgSrc) {
      dot.classList.add('is-ghost');
      const im = document.createElement('img');
      im.src = imgSrc;
      im.alt = '';
      dot.appendChild(im);
    }
    dot.style.left = `${sx - half}px`;
    dot.style.top = `${sy - half}px`;
    document.body.appendChild(dot);
    const anim = dot.animate([
      { transform: 'translate(0, 0) scale(.6)', opacity: 0 },
      { transform: 'translate(0, -20px) scale(1.08)', opacity: 1, offset: 0.16 },
      { transform: `translate(${dx * 0.55}px, ${Math.min(dy * 0.55, dy * 0.55 - 110)}px) scale(.95)`, opacity: 1, offset: 0.56 },
      { transform: `translate(${dx}px, ${dy}px) scale(.3)`, opacity: 0.6 },
    ], { duration: 700, easing: 'cubic-bezier(.45, .05, .35, 1)' });
    anim.onfinish = () => { dot.remove(); bumpCart(); };
  }, [bumpCart]);

  const clampQtyForCart = useCallback((pid, unitKey, wanted, currentCart) => {
    const p = productById.get(pid);
    if (!p || p.inStock === false) return { qty: 0, max: 0, capped: wanted > 0, unit: p?.unit || 'adet' };
    const { list } = resolveActivePriceList(p, ozelFiyatlar, listOn);
    const unitCarpanMap = buildUnitCarpanMap(p, list);
    const row = list ? (list.find(f => String(f.id) === unitKey) || list[0]) : null;
    const carpan = unitCarpanMap.get(unitKey) || 1;
    const unit = unitKey === VIRTUAL_BASE_KEY ? 'adet' : String(row?.birim_adi || p.unit || 'adet').toLocaleLowerCase('tr-TR');
    const max = maxQtyForUnit({ p, unitKey, carpan, cartUnits: currentCart?.[pid], unitCarpanMap });
    if (Number.isFinite(max) && wanted > max + 1e-9) {
      return { qty: Math.max(0, max), max, capped: true, unit };
    }
    return { qty: Math.max(0, wanted), max, capped: false, unit };
  }, [productById, ozelFiyatlar, listOn]);

  const onQty = useCallback((pid, unitKey, n, el) => {
    const prev = cartRef.current[pid]?.[unitKey] || 0;
    const p = productById.get(pid);
    if (n > prev && p?.inStock === false) return; // stokta olmayan artırılamaz
    let finalQty = n;
    if (n > prev) {
      const check = clampQtyForCart(pid, unitKey, n, cartRef.current);
      finalQty = check.qty;
      if (check.capped) {
        notify(
          'err',
          check.max > 0
            ? `Stok sınırı: ${p?.name || 'Bu ürün'} için en fazla ${fmtQty(check.max)} ${check.unit} ekleyebilirsiniz`
            : `${p?.name || 'Bu ürün'} için mevcut stok bu birime yetmiyor`,
        );
      }
      if (finalQty <= prev) {
        if (finalQty !== prev) setCart(c => setQty(c, pid, unitKey, finalQty));
        return;
      }
    }
    if (finalQty > prev) {
      navigator.vibrate?.(8);
      if (el) {
        const from = el.getBoundingClientRect();
        const cell = el.closest('[data-pid]') || el.closest('.cp-pdp');
        const ghost = prev === 0 ? (cell?.querySelector('.cp-shot img')?.currentSrc || '') : '';
        if (dockHiddenRef.current && window.matchMedia('(max-width: 860px)').matches) {
          setDockHidden(false);
          setTimeout(() => flyToCart(from, ghost), 300);
        } else flyToCart(from, ghost);
        const bay = cell?.querySelector('.cp-bay, .cp-row-img');
        if (bay?.animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          bay.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-6px) scale(1.02)', offset: 0.35 }, { transform: 'translateY(0)' }], { duration: 420, easing: 'cubic-bezier(.3, .7, .2, 1)' });
        }
      }
    }
    setCart(c => setQty(c, pid, unitKey, finalQty));
  }, [flyToCart, productById, clampQtyForCart, notify]);
  const onRemove = useCallback((pid, unitKey) => setCart(c => setQty(c, pid, unitKey, 0)), []);

  /* ---------- Ürün sayfası: raftaki ürün yerinden kalkıp sayfaya uçar, kapanınca aynı yere döner ---------- */
  const transition = useCallback((update, before, after) => {
    if (!document.startViewTransition || reduced) { update(); return; }
    before?.();
    const t = document.startViewTransition(() => { flushSync(update); after?.(); });
    const clean = () => document.querySelectorAll('.cp-shot').forEach(el => { if (el.style.viewTransitionName) el.style.viewTransitionName = ''; });
    t.finished.then(clean, clean);
  }, [reduced]);

  const openProduct = useCallback((id, unitIdx = null, el) => {
    const shot = el?.closest('[data-pid]')?.querySelector('.cp-shot');
    if (!window.history.state?.cpPdp) window.history.pushState({ ...(window.history.state || {}), cpPdp: true }, '');
    transition(
      () => { setDetail({ id, unitIdx }); setFlip({ id: null, key: '' }); },
      () => { if (shot) shot.style.viewTransitionName = 'cp-hero'; },
      () => {
        if (shot) shot.style.viewTransitionName = '';
        const hero = document.querySelector('.cp-pdp .cp-hero');
        if (hero && shot) hero.style.viewTransitionName = 'cp-hero';
      },
    );
  }, [transition]);

  const closeNow = useCallback(() => {
    const id = detailRef.current?.id;
    const hero = document.querySelector('.cp-pdp .cp-hero');
    transition(
      () => setDetail(null),
      () => { if (hero) hero.style.viewTransitionName = 'cp-hero'; },
      () => {
        const shot = id != null ? mainRef.current?.querySelector(`[data-pid="${id}"] .cp-shot`) : null;
        if (!shot) return;
        const r = shot.getBoundingClientRect();
        if (r.bottom < 60 || r.top > window.innerHeight - 40) shot.scrollIntoView({ block: 'center' });
        shot.style.viewTransitionName = 'cp-hero';
      },
    );
  }, [transition]);

  const closeProduct = useCallback(() => {
    if (window.history.state?.cpPdp) window.history.back();
    else closeNow();
  }, [closeNow]);

  useEffect(() => {
    const onPop = () => { if (detailRef.current) closeNow(); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [closeNow]);

  const flatIds = useMemo(() => sections.flatMap(s => s.items.map(p => p.id)), [sections]);
  const detailPos = detail ? flatIds.indexOf(detail.id) : -1;
  // Ürünler arasında: sayfa yerinde kalır, ürün kayarak değişir (arada raf görünmez)
  const navProduct = useCallback((dir) => {
    const next = flatIds[detailPos + dir];
    if (next == null) return;
    setDetail({ id: next, unitIdx: null, dir });
  }, [flatIds, detailPos]);

  const onZoom = useCallback((code, name) => setZoom({ code, name }), []);
  // Büyütülmüş barkod: Esc yalnızca barkodu kapatır
  useEffect(() => {
    if (!zoom) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setZoom(null); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [zoom]);

  // Kod ve barkoda tıklayınca panoya kopyalanır (tek dinleyici); kopyalanan öğe kısa süre işaretlenir
  useEffect(() => {
    const mark = (el) => {
      el.setAttribute('data-copied', '');
      setTimeout(() => el.removeAttribute('data-copied'), 1300);
    };
    const legacy = (text) => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
      document.body.appendChild(ta);
      ta.select();
      try { return document.execCommand('copy'); } catch { return false; } finally { ta.remove(); }
    };
    const onClick = (e) => {
      const el = e.target.closest?.('.cp-root [data-copy]');
      if (!el) return;
      const text = el.getAttribute('data-copy') || '';
      const fallback = () => { if (legacy(text)) mark(el); };
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => mark(el), fallback);
      else fallback();
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  /* ---------- Gezinme ---------- */
  const setCatId = useCallback((id) => { setCatIdRaw(id); writeLS('cp2_cat', id); }, []);
  const setView = (v) => { setViewRaw(v); writeLS('cp2_view', v); };
  const toTop = () => {
    const top = bodyRef.current ? bodyRef.current.getBoundingClientRect().top + window.scrollY - 8 : 0;
    if (window.scrollY > top) window.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' });
  };
  const pickCat = (id) => { setCatId(id); setBrands([]); setOnlyDeals(false); setCatQuery(''); toTop(); };
  const toggleDeals = () => { setOnlyDeals(v => !v); setCatId(null); toTop(); };
  const toggleBrand = (id) => setBrands(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  const resetAll = () => {
    setSearch(''); setCatId(null); setBrands([]); setSortBy('default'); setOnlyDeals(false);
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  };

  /* ---------- Barkod: okutulan ürün doğrudan sepete eklenir ("Geri al" ile) ---------- */
  const findBarcode = useCallback((code) => {
    for (const p of base) {
      const { list } = resolveActivePriceList(p, ozelFiyatlar, listOn);
      const row = Array.isArray(list) ? list.find(f => f.barkod && String(f.barkod).trim() === code) : null;
      if (row) return { p, unitKey: unitKeyOf(row), unit: row.birim_adi || p.unit };
      if (String(p.barkod || '').trim() === code || (p.allBarcodes || []).some(b => String(b).trim() === code)) {
        const first = Array.isArray(list) ? list[0] : null;
        return { p, unitKey: unitKeyOf(first), unit: first?.birim_adi || p.unit };
      }
    }
    return null;
  }, [base, ozelFiyatlar, listOn]);

  const scan = useCallback((raw, source) => {
    const code = String(raw || '').trim();
    setSheet(null);
    if (!code) { requestAnimationFrame(() => searchRef.current?.focus()); return; }
    const hit = findBarcode(code);
    if (hit && hit.p.inStock === false) {
      // Stokta olmayan ürün sepete girmez; kartı görünsün diye aramaya yazılır
      setCatId(null); setBrands([]); setOnlyDeals(false); setSearch(code);
      notify('err', `${hit.p.name} şu an stokta yok`);
      return;
    }
    if (hit) {
      const prev = cartRef.current[hit.p.id]?.[hit.unitKey] || 0;
      const check = clampQtyForCart(hit.p.id, hit.unitKey, prev + 1, cartRef.current);
      if (check.capped && check.qty <= prev) {
        notify('err', `${hit.p.name} için stok sınırına ulaşıldı`);
        return;
      }
      setCart(c => setQty(c, hit.p.id, hit.unitKey, check.qty));
      navigator.vibrate?.(14);
      bumpCart();
      const u = String(hit.unit || 'adet').toLocaleLowerCase('tr-TR');
      notify('ok', `${hit.p.name} · sepette ${fmtQty(check.qty)} ${u}`, { label: 'Geri al', fn: () => setCart(c => setQty(c, hit.p.id, hit.unitKey, prev)) });
      if (source === 'search') searchRef.current?.select();
      return;
    }
    setCatId(null);
    setBrands([]);
    setOnlyDeals(false);
    setSearch(code);
    notify('err', 'Bu barkodla ürün bulunamadı');
  }, [findBarcode, bumpCart, notify, setCatId, clampQtyForCart]);

  // El terminali: bir kutuya yazılmadan gelen hızlı rakam dizisi + Enter → barkod. "/" aramaya odaklar.
  useEffect(() => {
    let digits = '';
    let last = 0;
    const onKey = (e) => {
      const tag = e.target?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable;
      if (!e.ctrlKey && !e.altKey && !e.metaKey && !typing) {
        if (e.timeStamp - last > 100) digits = '';
        if (e.key === 'Enter' && digits.length >= 8) { e.preventDefault(); scan(digits, 'burst'); }
        digits = /^\d$/.test(e.key) ? digits + e.key : '';
        last = e.timeStamp;
      }
      if (e.key === '/' && !typing && !document.querySelector('.cp-pdp, .cp-layer, .s3-root')) { e.preventDefault(); searchRef.current?.focus(); }
      if (e.key === 'Escape' && showLogout) setShowLogout(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showLogout, scan]);

  /* ---------- Kaydırma: telefonda alt menü aşağı inerken gizlenir ---------- */
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 8);
      setShowUp(y > 700);
      if (Math.abs(y - last) < 8) return;
      setDockHidden(y > last && y > 160);
      last = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Açık bir sayfa varken arka plan kaymaz
  const docked = showCart && wide && !detail && !in3d;
  const locked = !!detail || !!sheet || showProfile || (showCart && !docked) || !!ticket || !!zoom || showLogout || in3d;
  useEffect(() => {
    document.documentElement.classList.toggle('cp-lock', locked);
    return () => document.documentElement.classList.remove('cp-lock');
  }, [locked]);

  /* ---------- Reyon menüsü genişliği: ince çizgiyi sürükleyerek ---------- */
  const commitSideW = useCallback((w) => {
    const v = Math.round(Math.max(SIDE_MIN, Math.min(sideMax(), w)));
    setSideW(v);
    writeLS('cp2_side_w', v);
  }, []);
  const startResize = (e) => {
    const body = bodyRef.current;
    if (e.button !== 0 || !body) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture?.(e.pointerId);
    const x0 = e.clientX;
    const max = sideMax();
    const w0 = Math.min(sideW, max);
    let w = w0;
    handle.classList.add('is-drag');
    document.documentElement.classList.add('cp-resizing');
    const move = (ev) => {
      w = Math.round(Math.max(SIDE_MIN, Math.min(max, w0 + ev.clientX - x0)));
      body.style.setProperty('--side-w', `${w}px`);
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      handle.classList.remove('is-drag');
      document.documentElement.classList.remove('cp-resizing');
      commitSideW(w);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  };

  /* ---------- Sayfalama (sonsuz kaydırma) ---------- */
  const pageSize = view === 'liste' ? ROW_PAGE : PAGE;
  const filterKey = `${q}|${activeCatId}|${brands.join(',')}|${sortBy}|${view}|${dealsOn}`;
  const visible = vis.key === filterKey ? vis.n : pageSize;
  const flipId = flip.key === filterKey ? flip.id : null;   // reyon / arama değişince kart öne döner
  const totalItems = filtered.length;
  const shown = useMemo(() => (
    sections.reduce((acc, s) => {
      const used = acc.length ? acc[acc.length - 1].offset + acc[acc.length - 1].items.length : 0;
      const items = s.items.slice(0, Math.max(0, visible - used));
      return items.length ? [...acc, { ...s, items, offset: used }] : acc;
    }, [])
  ), [sections, visible]);
  const hasMore = visible < totalItems;

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore) return undefined;
    const io = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) setVis(v => ({ key: filterKey, n: (v.key === filterKey ? v.n : pageSize) + pageSize }));
    }, { rootMargin: '900px' });
    io.observe(el);
    return () => io.disconnect();
  }, [filterKey, hasMore, visible, pageSize]);

  /* ---------- Kart dönüşü: köşedeki düğmeyle döner; Esc ya da kartın dışına tıklamak öne çevirir ---------- */
  useEffect(() => {
    if (flipId == null) return undefined;
    const front = () => setFlip({ id: null, key: '' });
    const onDown = (e) => {
      const t = e.target;
      if (t.closest?.(`[data-pid="${flipId}"]`) || t.closest?.('.cp-layer, .cp-pdp')) return;
      front();
    };
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('.cp-layer, .cp-pdp')) front(); };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [flipId]);

  /* ---------- Klavyeyle rafta gezinme: oklar ürünler arasında, + / − miktar ---------- */
  const onGridKey = (e) => {
    const t = e.target;
    if (!(t instanceof HTMLElement) || !t.matches('.cp-bay-btn, .cp-row-img, .cp-name button, .cp-row-name button')) return;
    const cell = t.closest('[data-pid]');
    if (!cell) return;
    if (e.key === '+' || e.key === '-') {
      const b = cell.querySelector(`[data-act="${e.key === '+' ? 'inc' : 'dec'}"]`);
      if (b && !b.disabled) { e.preventDefault(); b.click(); }
      return;
    }
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    const cells = [...mainRef.current.querySelectorAll('[data-pid]')];
    const i = cells.indexOf(cell);
    let j = -1;
    if (e.key === 'ArrowRight') j = i + 1;
    else if (e.key === 'ArrowLeft') j = i - 1;
    else {
      const r = cell.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const down = e.key === 'ArrowDown';
      let best = Infinity;
      cells.forEach((c, k) => {
        const s = c.getBoundingClientRect();
        if (down ? s.top <= r.top + 8 : s.top >= r.top - 8) return;
        const score = Math.abs(s.top - r.top) * 4 + Math.abs(s.left + s.width / 2 - cx);
        if (score < best) { best = score; j = k; }
      });
    }
    const next = cells[j]?.querySelector('.cp-bay-btn, .cp-row-img');
    if (!next) return;
    e.preventDefault();
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  };

  /* ---------- Son sipariş ---------- */
  // quiet: 3D Mağaza'nın kasasından gönderildi; onay fişin üstündeki damgadır, ayrıca bilet açılmaz
  const onSent = useCallback((o, { quiet = false } = {}) => {
    const keep = { no: o.no, at: o.at, items: o.items };
    setLastOrder(keep);
    writeLS(`cp3_last_${customer.id}`, keep);
    setCart({});
    setShowCart(false);
    if (!quiet) setTicket(o);
  }, [customer.id]);
  /* ---------- Sesle sipariş: söylenen kalemler sepetteki miktarın üstüne eklenir ("Geri al" ile) ---------- */
  const voiceAdd = useCallback((items) => {
    if (!items.length) return;
    const before = items.map(it => ({ ...it, prev: cartRef.current[it.pid]?.[it.unitKey] || 0 }));
    let cappedCount = 0;
    let addedCount = 0;
    let next = cartRef.current;
    for (const it of items) {
      const cur = next[it.pid]?.[it.unitKey] || 0;
      const check = clampQtyForCart(it.pid, it.unitKey, cur + it.qty, next);
      if (check.capped) cappedCount++;
      if (check.qty > cur) addedCount++;
      next = setQty(next, it.pid, it.unitKey, check.qty);
    }
    if (addedCount === 0) {
      notify('err', 'İstenen ürünler için mevcut stok yetersiz');
      return;
    }
    setCart(next);
    navigator.vibrate?.(14);
    bumpCart();
    const one = items.length === 1 ? items[0] : null;
    const baseText = one
      ? `${one.name} · ${fmtQty(one.qty)} ${String(one.unit || 'adet').toLocaleLowerCase('tr-TR')} sepete eklendi`
      : `${addedCount} kalem sepete eklendi`;
    const text = cappedCount > 0 ? `${baseText} (stok sınırına göre ayarlandı)` : baseText;
    notify('ok', text, { label: 'Geri al', fn: () => setCart(c => before.reduce((acc, it) => setQty(acc, it.pid, it.unitKey, it.prev), c)) });
  }, [bumpCart, notify, clampQtyForCart]);
  const voiceSearch = useCallback((phrase) => {
    setCatId(null);
    setBrands([]);
    setOnlyDeals(false);
    setSearch(phrase);
  }, [setCatId]);
  const voicePrice = useMemo(
    () => ({ ozelFiyatlar, hasFiyatTanimi: listOn, discount, categories, markalar, order }),
    [ozelFiyatlar, listOn, discount, categories, markalar, order],
  );
  // Eşitlikte öne geçecek ürünler: son siparişteki ve sepetteki
  const voiceBoost = useMemo(
    () => new Set([...(lastOrder?.items || []).map(it => it.pid), ...Object.keys(cart).map(Number)]),
    [lastOrder, cart],
  );

  const reorder = useCallback(() => {
    if (!lastOrder?.items?.length) return;
    const items = lastOrder.items.filter(it => { const p = productById.get(it.pid); return p && p.inStock !== false; });
    if (!items.length) { notify('err', 'Son siparişteki ürünler şu an stokta yok'); return; }
    let capped = 0;
    let added = 0;
    let next = cartRef.current;
    for (const it of items) {
      const cur = next[it.pid]?.[it.unitKey] || 0;
      const check = clampQtyForCart(it.pid, it.unitKey, cur + it.qty, next);
      if (check.capped) capped++;
      if (check.qty > cur) added++;
      next = setQty(next, it.pid, it.unitKey, check.qty);
    }
    if (added === 0) { notify('err', 'Son siparişteki ürünler için yeterli stok yok'); return; }
    setCart(next);
    bumpCart();
    notify('ok', capped > 0 ? `Son sipariş stoğa göre sepete kondu · ${added} kalem` : `Son sipariş sepete kondu · ${added} kalem`);
  }, [lastOrder, productById, bumpCart, notify, clampQtyForCart]);

  /* ---------- Görünüm hesapları ---------- */
  const currencies = paraBirimleri.filter(pb => pb.id !== 1);
  const refreshedAt = sync.at.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  const discNum = fmtNum(discount).replace(/,00$/, '');
  // Hesap indirimi kuponu yalnızca Hesabım'da durur (patron, 2026-12-23: "%36 iskonto sadece profilde gözüksün")
  const accountDeal = discount > 0 && !listOn ? { big: `%${discNum}`, text: 'Hesap indiriminiz tüm fiyatlarda' } : listOn ? { big: '₺', text: 'Hesabınıza tanımlı fiyatlar' } : null;
  const initials = (customer.name || '?').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0)).join('').toLocaleUpperCase('tr-TR');
  const activePath = useMemo(() => new Set(activeCatId != null ? ancestorsOf(catById, activeCatId).map(c => c.id) : []), [catById, activeCatId]);
  const crumbs = activeCat ? ancestorsOf(catById, activeCat.id).slice(0, -1) : [];
  const heading = q && /^\d{8,}$/.test(q) ? 'Barkod sonucu' : q ? `“${search.trim()}”` : activeCat ? activeCat.name : (brands.length ? 'Seçili markalar' : dealsOn ? 'İndirimli ürünler' : 'Tüm ürünler');
  const hitQ = /\d{3,}/.test(q) ? q : '';
  const roots = kidsOf(kids, null).filter(c => catCount.get(c.id));
  const dealCount = dealIds.size > 0 && !dealsEverywhere ? dealIds.size : 0;

  // Alt reyon rafları: seçili reyonun (ya da seçili alt reyonun kardeşlerinin) alt reyonları
  const subParent = activeCat
    ? (kidsOf(kids, activeCat.id).some(k => catCount.get(k.id)) ? activeCat : (activeCat.parentId ? catById.get(activeCat.parentId) || null : null))
    : null;
  const subs = subParent && !q ? kidsOf(kids, subParent.id).filter(k => catCount.get(k.id)) : [];

  const onFlip = useCallback((id) => setFlip(f => ({ id: f.key === filterKey && f.id === id ? null : id, key: filterKey })), [filterKey]);
  const ctx = useMemo(() => ({
    discount, categories, markalar, order, gorunum, dv, hitQ, onQty, onOpen: openProduct, onFlip, onZoom,
  }), [discount, categories, markalar, order, gorunum, dv, hitQ, onQty, openProduct, onFlip, onZoom]);

  const itemProps = (p) => {
    const { list, isCustomList } = resolveActivePriceList(p, ozelFiyatlar, listOn);
    return { p, ozelList: list, isCustomList, cartQ: cart[p.id], ctx, flipped: flipId === p.id };
  };

  const lastItems = useMemo(() => {
    if (!lastOrder?.items?.length) return [];
    const seen = new Set();
    return lastOrder.items.map(it => productById.get(it.pid)).filter(p => p && p.inStock !== false && !seen.has(p.id) && seen.add(p.id));
  }, [lastOrder, productById]);

  // Son sipariş: yalnızca ana sayfada (reyon, marka, indirim seçili değilken), liste görünümünde
  const showLast = grouped && activeCatId == null && !dealsOn && brands.length === 0 && lastItems.length > 0;

  const secHead = (s) => {
    const full = sections.find(x => x.key === s.key)?.items.length ?? s.items.length;
    return (
      <header className="cp-sec-head">
        <h3>{s.cat ? <button type="button" onClick={() => pickCat(s.cat.id)}>{s.cat.name}</button> : <span>{s.title}</span>}</h3>
        <em>{full}</em>
        {s.cat && <button type="button" className="cp-sec-all" onClick={() => pickCat(s.cat.id)} aria-label={`${s.cat.name}: tümünü gör`}>Tümü <Ico.chev size={15} /></button>}
      </header>
    );
  };

  const tree = (onDone) => (
    <ReyonTree
      kids={kids} catCount={catCount} catPhotos={catPhotos} activeCatId={dealsOn ? -1 : activeCatId} activePath={activePath}
      onPick={pickCat} total={base.length} dealCount={dealCount} dealsOn={dealsOn} onDeals={toggleDeals}
      query={catQuery} setQuery={setCatQuery} hits={cat.catHits} onDone={onDone}
    />
  );

  const sortMenu = (onPick) => (
    <div className="cp-menu" role="listbox" aria-label="Sıralama">
      {SORTS.map(s => (
        <button key={s.value} type="button" role="option" aria-selected={sortBy === s.value} className={sortBy === s.value ? 'is-on' : ''}
          onClick={() => { setSortBy(s.value); onPick?.(); }}>
          {s.label}{sortBy === s.value && <Ico.check size={14} />}
        </button>
      ))}
    </div>
  );

  const detailProduct = detail ? productById.get(detail.id) : null;

  return (
    <div className="cp-root" ref={rootRef}>
      {/* ===== Üst bant ===== */}
      <header className={`cp-top${scrolled ? ' is-scrolled' : ''}`} ref={hdrRef}>
        <div className="cp-top-in">
          <button type="button" className="cp-brandmark" onClick={resetAll} title="Tüm ürünler">
            <span className="cp-logo">{logo ? <img src={logo} alt="" /> : (siteName.charAt(0) || 'B')}</span>
            <span className="cp-sitename">{siteName}</span>
          </button>

          <div className="cp-search">
            <Ico.search size={19} />
            <input
              ref={searchRef}
              value={search}
              onChange={e => setSearch(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Escape') { setSearch(''); e.currentTarget.blur(); }
                if (e.key === 'Enter' && /^\d{8,}$/.test(search.trim())) { e.preventDefault(); scan(search, 'search'); }
              }}
              placeholder="Ürün, kod ya da barkod ara"
              enterKeyHint="search"
              aria-label="Ürün ara"
            />
            {search && <button type="button" className="cp-search-x" onClick={() => { setSearch(''); searchRef.current?.focus(); }} aria-label="Aramayı temizle"><Ico.x size={16} /></button>}
            <button type="button" className="cp-scan cp-mic" onClick={() => setSheet('voice')} title="Sesle sipariş" aria-label="Sesle sipariş"><Ico.mic size={19} /></button>
            <button type="button" className="cp-scan" onClick={() => setSheet('scan')} title="Kamerayla barkod oku" aria-label="Kamerayla barkod oku"><Ico.barcode size={20} /></button>
          </div>

          {/* Döviz kurları: düğme değil, arama kutusunun yanında açıkça yazar (patron, 2026-12-23) */}
          <Rates currencies={currencies} time={refreshedAt} refreshing={refreshing} stale={!sync.ok} onRefresh={refresh} />

          <div className="cp-top-act">
          <button type="button" className={`cp-cartpill${cartCount ? ' has-items' : ''}${showCart ? ' is-open' : ''}`} data-cart-target="" onClick={() => setShowCart(v => !v)} aria-label={`Sepet, ${cartCount} kalem`}>
            <Ico.basket size={20} />
            <span className="cp-cartpill-txt">{cartCount ? <Money key={Math.round(cartSum.total * 100)} n={cartSum.total} className="cp-roll" /> : 'Sepet'}</span>
            {cartCount > 0 && <i className="cp-badge">{cartCount}</i>}
          </button>

          <button type="button" className="cp-avatar" onClick={() => setShowProfile(true)} aria-label="Hesabım" title={customer.name}>{initials}</button>
          </div>
        </div>
      </header>

      <div className={`cp-body${docked ? ' has-cart' : ''}`} ref={bodyRef} style={{ '--side-w': `${sideW}px` }}>
        {/* ===== Reyon ağacı ===== */}
        <aside className="cp-side">{roots.length > 0 && tree()}</aside>
        {roots.length > 0 && (
          <div
            className="cp-resizer"
            role="separator"
            aria-orientation="vertical"
            aria-label="Reyon menüsünün genişliği"
            aria-valuemin={SIDE_MIN}
            aria-valuemax={SIDE_MAX}
            aria-valuenow={sideW}
            tabIndex={0}
            title="Sürükleyerek genişletin · çift tık: varsayılan"
            onPointerDown={startResize}
            onDoubleClick={() => commitSideW(SIDE_W)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); commitSideW(sideW + (e.key === 'ArrowRight' ? 16 : -16)); }
              if (e.key === 'Home') { e.preventDefault(); commitSideW(SIDE_W); }
            }}
          />
        )}

        {/* ===== Ürünler ===== */}
        <main className="cp-main" ref={mainRef} data-view={view} onKeyDown={onGridKey}>
          <AnnouncementBar duyuru={kampanya.duyuru} />
          <CampaignHero
            hero={kampanya.hero}
            products={products}
            markalar={markalar}
            categories={categories}
            activeBrands={brands}
            activeCatId={activeCatId}
            searchQuery={q}
            dealsOn={dealsOn}
            onAction={(card) => {
              setSearch('');
              if (card.hedefTip === 'marka' && card.hedefId) {
                const targetMarka = markalar.find((m) => Number(m.id) === Number(card.hedefId));
                const mFold = targetMarka ? foldTr(targetMarka.ad || '') : '';
                const sameCat = mFold
                  ? (categories.find((c) => !c.parentId && foldTr(c.name || '') === mFold)
                    || categories.find((c) => foldTr(c.name || '') === mFold))
                  : null;
                if (sameCat) {
                  pickCat(sameCat.id);
                } else {
                  setCatId(null);
                  setOnlyDeals(false);
                  setBrands([Number(card.hedefId)]);
                }
              } else if (card.hedefTip === 'kategori' && card.hedefId) {
                setBrands([]);
                setOnlyDeals(false);
                pickCat(Number(card.hedefId));
              } else if (card.hedefTip === 'firsatlar') {
                setCatId(null);
                setBrands([]);
                setOnlyDeals(true);
              }
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
          <div className="cp-bar">
            <div className="cp-bar-title">
              {crumbs.length > 0 && (
                <nav className="cp-crumbs" aria-label="Reyon yolu">
                  {crumbs.map(c => <button key={c.id} type="button" onClick={() => pickCat(c.id)}>{c.name}</button>)}
                </nav>
              )}
              <h2 key={heading}>{heading} <em>{filtered.length}</em></h2>
            </div>
            <div className="cp-bar-tools">
              <div className="cp-sort">
                <button type="button" className={`cp-tool${sortBy !== 'default' ? ' is-on' : ''}`} onClick={() => setSortOpen(v => !v)} aria-expanded={sortOpen} aria-label={`Sıralama: ${SORTS.find(s => s.value === sortBy)?.label}`} title="Sıralama">
                  <Ico.sort size={17} />
                  {sortBy !== 'default' && <span>{SORTS.find(s => s.value === sortBy)?.label}</span>}
                </button>
                {sortOpen && (
                  <>
                    <div className="cp-pop-scrim" onClick={() => setSortOpen(false)} />
                    <div className="cp-pop">{sortMenu(() => setSortOpen(false))}</div>
                  </>
                )}
              </div>
              <div className="cp-seg" role="group" aria-label="Görünüm">
                <button type="button" className={view === 'raf' ? 'is-on' : ''} onClick={() => setView('raf')} aria-pressed={view === 'raf'} title="Raf"><Ico.grid size={17} /></button>
                <button type="button" className={view === 'liste' ? 'is-on' : ''} onClick={() => setView('liste')} aria-pressed={view === 'liste'} title="Liste"><Ico.list size={17} /></button>
              </div>
              {m3d.acik && (
                <button type="button" className="cp-3d" onClick={() => setStore3d(true)} title="3D Mağaza: raflar arasında yürüyerek alışveriş">
                  <Ico.cube size={17} /><span>3D Mağaza</span>
                </button>
              )}
            </div>
          </div>

          {subs.length > 0 && (
            <SubShelves parent={subParent} items={subs} activeCatId={activeCatId} catCount={catCount} catPhotos={catPhotos} onPick={pickCat} />
          )}

          {!q && (brandList.length > 1 || brands.length > 0) && (
            <BrandStrip list={brandList} selected={brands} onToggle={toggleBrand} onClear={() => setBrands([])} />
          )}

          {base.length === 0 ? (
            <div className="cp-empty">
              <span className="cp-empty-ico"><Ico.bag size={34} stroke={1.6} /></span>
              <h3>Henüz ürün yok</h3>
            </div>
          ) : filtered.length === 0 ? (
            <div className="cp-empty">
              <span className="cp-empty-ico"><Ico.search size={32} stroke={1.6} /></span>
              <h3>{q ? <>“{search.trim()}” bulunamadı</> : 'Bu seçimde ürün yok'}</h3>
              <button type="button" className="cp-cta is-soft" onClick={resetAll}>Tüm ürünler</button>
            </div>
          ) : view === 'liste' ? (
            <ListFrame gorunum={gorunum}>
              {showLast && (
                <section className="cp-sec is-last">
                  <header className="cp-sec-head">
                    <h3><span>Son siparişiniz</span></h3>
                    <em>{lastItems.length}</em>
                    <button type="button" className="cp-sec-all" onClick={reorder}><Ico.refresh size={14} /> Tekrarla</button>
                  </header>
                  <div className="cp-lrows">
                    {(lastOpen ? lastItems : lastItems.slice(0, LAST_N)).map((p, i) => <ListRow key={p.id} {...itemProps(p)} index={i} eager />)}
                  </div>
                  {lastItems.length > LAST_N && (
                    <div className="cp-lmore">
                      <button type="button" aria-expanded={lastOpen} onClick={() => setLastOpen(v => !v)}>
                        {lastOpen ? 'Daha az göster' : `${lastItems.length - LAST_N} ürün daha`} <Ico.down size={15} />
                      </button>
                    </div>
                  )}
                </section>
              )}
              {shown.map(s => (
                <section key={s.key} className="cp-sec">
                  {grouped && secHead(s)}
                  <div className="cp-lrows">
                    {s.items.map((p, i) => <ListRow key={p.id} {...itemProps(p)} index={(s.offset + i) % ROW_PAGE} eager={s.offset + i < 12} />)}
                  </div>
                </section>
              ))}
            </ListFrame>
          ) : (
            shown.map(s => (
              <section key={s.key} className="cp-sec">
                {grouped && secHead(s)}
                <div className="cp-shelf">
                  {s.items.map((p, i) => <ShelfItem key={p.id} {...itemProps(p)} index={(s.offset + i) % PAGE} eager={s.offset + i < 8} />)}
                </div>
              </section>
            ))
          )}

          {hasMore && <div className="cp-more" aria-hidden="true"><span className="cp-spin" /></div>}
          <div ref={sentinelRef} className="cp-sentinel" />
          {/* Yukarı çık: yalnızca bilgisayarda; ürün alanının sağ altına yapışır (açık sepetin üstüne binmez) */}
          <div className="cp-up-rail">
            <button
              type="button" className={`cp-up${showUp ? ' is-on' : ''}`} tabIndex={showUp ? 0 : -1} aria-hidden={!showUp}
              onClick={() => window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })} aria-label="Sayfanın başına çık" title="Sayfanın başına çık"
            >
              <Ico.up size={20} stroke={2.3} />
            </button>
          </div>
        </main>

        {docked && (
          <CartPanel
            dock customer={customer} siteName={siteName || 'Bostan'} siteSettings={siteSettings} dv={dv} kdvOn={gorunum.kdv}
            lines={cartLines} sum={cartSum} onQty={onQty} onRemove={onRemove} onClose={() => setShowCart(false)}
            onSent={onSent} lastOrder={lastOrder} onReorder={reorder}
          />
        )}
      </div>

      {/* ===== Telefon: alt menü ===== */}
      <nav className={`cp-dock${dockHidden && !sheet ? ' is-hidden' : ''}`} aria-label="Hızlı menü">
        <button type="button" className={sheet === 'cats' ? 'is-on' : ''} onClick={() => setSheet('cats')}><Ico.layers size={21} /><span>Reyonlar</span></button>
        <button type="button" className={sheet === 'brands' ? 'is-on' : ''} onClick={() => setSheet('brands')} aria-label={`Markalar${brands.length ? `, ${brands.length} seçili` : ''}`}>
          <span className="cp-dock-ico"><Ico.brand size={21} />{brands.length > 0 && <i className="cp-badge is-acc">{brands.length}</i>}</span>
          <span>Markalar</span>
        </button>
        <button type="button" className={`cp-dock-cart${showCart ? ' is-on' : ''}`} data-cart-target="" onClick={() => setShowCart(true)}>
          <span className="cp-dock-ico"><Ico.basket size={22} />{cartCount > 0 && <i className="cp-badge">{cartCount}</i>}</span>
          <span>{cartCount ? <Money key={Math.round(cartSum.total * 100)} n={cartSum.total} className="cp-roll" /> : 'Sepet'}</span>
        </button>
        <button type="button" className={sheet === 'filter' ? 'is-on' : ''} onClick={() => setSheet('filter')} aria-label={`Filtre${sortBy !== 'default' ? `, sıralama: ${SORTS.find(s => s.value === sortBy)?.label}` : ''}`}>
          <span className="cp-dock-ico"><Ico.sliders size={21} />{sortBy !== 'default' && <i className="cp-dot" />}</span>
          <span>Filtre</span>
        </button>
        <button type="button" className={showProfile ? 'is-on' : ''} onClick={() => setShowProfile(true)}><Ico.user size={21} /><span>Hesap</span></button>
      </nav>

      {detailProduct && (() => {
        const { list, isCustomList } = resolveActivePriceList(detailProduct, ozelFiyatlar, listOn);
        const trail = ancestorsOf(catById, (detailProduct.categoryIds || [])[0]).map(c => c.name);
        return (
          <ProductPage
            p={detailProduct} unitIdx={detail.unitIdx} dir={detail.dir || 0} ozelList={list} isCustomList={isCustomList} cartQ={cart[detailProduct.id]} ctx={ctx}
            trail={trail} onClose={closeProduct} onNav={navProduct} canPrev={detailPos > 0} canNext={detailPos >= 0 && detailPos < flatIds.length - 1}
            cartCount={cartCount} onCart={() => { if (wide) closeProduct(); setShowCart(true); }} onZoom={onZoom}
          />
        );
      })()}

      {showCart && !docked && (
        <CartPanel
          customer={customer} siteName={siteName || 'Bostan'} siteSettings={siteSettings} dv={dv} kdvOn={gorunum.kdv}
          lines={cartLines} sum={cartSum} onQty={onQty} onRemove={onRemove} onClose={() => setShowCart(false)}
          onSent={onSent} lastOrder={lastOrder} onReorder={reorder}
        />
      )}

      {sheet === 'scan' && (
        <Sheet title="Barkod okut" className="is-center" onClose={() => setSheet(null)}>
          <BarcodeScanner onRead={(c) => scan(c, 'camera')} onManual={() => scan('')} />
        </Sheet>
      )}
      {sheet === 'voice' && (
        <Sheet title="Sesle sipariş" className="is-voice" onClose={() => setSheet(null)}>
          {(close) => (
            <Suspense fallback={null}>
              <VoiceOrder
                products={base} productById={productById} priceCtx={voicePrice} boost={voiceBoost} kdvOn={gorunum.kdv} dv={dv}
                onAdd={(items) => { voiceAdd(items); close(); }}
                onSearch={(phrase) => { voiceSearch(phrase); close(); }}
              />
            </Suspense>
          )}
        </Sheet>
      )}
      {sheet === 'cats' && (
        <Sheet title="Reyonlar" onClose={() => setSheet(null)}>
          {(close) => tree(close)}
        </Sheet>
      )}
      {sheet === 'brands' && (
        <Sheet title="Markalar" className="is-brands" onClose={() => setSheet(null)}>
          {(close) => (
            <BrandPicker
              list={brandList} selected={brands} onToggle={toggleBrand} onClear={() => setBrands([])}
              count={filtered.length} onDone={() => { close(); toTop(); }}
            />
          )}
        </Sheet>
      )}

      {/* Telefon: görünüm, sıralama ve döviz kurları tek panelde (alt menüde Filtre) */}
      {sheet === 'filter' && (
        <Sheet title="Filtre" className="is-filter" onClose={() => setSheet(null)}>
          {(close) => (
            <div className="cp-filt">
              <section>
                <h3>Görünüm</h3>
                <div className="cp-filt-views" role="radiogroup" aria-label="Görünüm">
                  {[['raf', Ico.grid, 'Raf', 'Resimli kartlar'], ['liste', Ico.list, 'Liste', 'Satır satır, sık']].map(([v, Ic, label, sub]) => (
                    <button key={v} type="button" role="radio" aria-checked={view === v} className={view === v ? 'is-on' : ''} onClick={() => setView(v)}>
                      <Ic size={20} />
                      <span><b>{label}</b><small>{sub}</small></span>
                    </button>
                  ))}
                </div>
                {m3d.acik && (
                  <button type="button" className="cp-filt-3d" onClick={() => { close(); setStore3d(true); }}>
                    <Ico.cube size={20} />
                    <span><b>3D Mağaza</b><small>Raflar arasında yürüyerek gezin</small></span>
                    <Ico.chev size={16} />
                  </button>
                )}
              </section>
              <section>
                <h3>Sıralama</h3>
                <div className="cp-filt-sorts" role="radiogroup" aria-label="Sıralama">
                  {SORTS.map(o => (
                    <button key={o.value} type="button" role="radio" aria-checked={sortBy === o.value} className={sortBy === o.value ? 'is-on' : ''} onClick={() => setSortBy(o.value)}>
                      <i aria-hidden="true" />{o.label}
                    </button>
                  ))}
                </div>
              </section>
              <section>
                <h3>Döviz kurları</h3>
                <Rates className="is-sheet" long currencies={currencies} time={refreshedAt} refreshing={refreshing} stale={!sync.ok} onRefresh={refresh} />
              </section>
              <button type="button" className="cp-cta cp-filt-done" onClick={() => { close(); toTop(); }}>{filtered.length} ürünü göster</button>
            </div>
          )}
        </Sheet>
      )}

      {zoom && (
        <div className="cp-layer cp-layer-center" role="dialog" aria-modal="true" aria-label="Barkod">
          <div className="cp-scrim" onClick={() => setZoom(null)} />
          <div className="cp-dialog cp-zoom">
            <p className="cp-zoom-name">{zoom.name}</p>
            <span className="cp-zoom-bars">
              <Barcode code={zoom.code} unit={window.innerWidth >= 440 ? 3 : 2} height={window.innerWidth >= 440 ? 132 : 88} digits />
            </span>
            <button type="button" className="cp-zoom-code" data-copy={zoom.code} title="Kopyalamak için tıklayın"><Ico.copy size={15} /> Numarayı kopyala</button>
            <button type="button" className="cp-cta is-soft" onClick={() => setZoom(null)} autoFocus>Kapat</button>
          </div>
        </div>
      )}

      {in3d && (
        <Suspense fallback={<div className="cp-3d-boot" aria-hidden="true"><span className="cp-spin" /></div>}>
          <Store3D
            products={base} kids={kids} catById={catById} ozelFiyatlar={ozelFiyatlar} listOn={listOn}
            pricing={{ discount, categories, markalar, order, gorunum, dv }}
            cart={cart} cartLines={cartLines} cartSum={cartSum} cartCount={cartCount} onQty={onQty}
            covered={showCart || !!detail || !!ticket || showProfile || !!sheet || showLogout || !!zoom}
            onOpenCart={() => setShowCart(true)} onOpenProduct={openProduct}
            customer={customer} siteSettings={siteSettings} kdvOn={gorunum.kdv} onSent={onSent} lastOrderNo={lastOrder?.no ?? null}
            siteName={siteName} logo={logo} reduced={reduced} config={m3d} onClose={() => setStore3d(false)}
          />
        </Suspense>
      )}

      {ticket && <OrderTicket order={ticket} siteName={siteName} onClose={() => setTicket(null)} />}

      {showProfile && (
        <ProfilePanel
          customer={customer}
          accountDeal={accountDeal}
          updateCustomer={updateCustomer}
          onSessionUpdate={onSessionUpdate}
          onClose={() => setShowProfile(false)}
          notify={notify}
          onLogout={() => { setShowProfile(false); setShowLogout(true); }}
        />
      )}

      {showLogout && (
        <div className="cp-layer cp-layer-center" role="alertdialog" aria-modal="true" aria-label="Çıkış">
          <div className="cp-scrim" onClick={() => setShowLogout(false)} />
          <div className="cp-dialog">
            <h3>Çıkış yapılsın mı?</h3>
            <div className="cp-dialog-btns">
              <button type="button" className="cp-cta is-soft" onClick={() => setShowLogout(false)}>Vazgeç</button>
              <button type="button" className="cp-cta is-bad" onClick={onLogout} autoFocus>Çıkış yap</button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className={`cp-toast is-${toast.type}`} key={toast.id} role="status">
          {toast.type === 'ok' ? <Ico.check size={16} /> : <Ico.alert />}
          <span>{toast.text}</span>
          {toast.action && <button type="button" onClick={() => { toast.action.fn(); setToast(null); }}>{toast.action.label}</button>}
        </div>
      )}
    </div>
  );
}
