/* eslint-disable react-hooks/preserve-manual-memoization -- projede React Compiler yok; büyük ürün listesi için useMemo bilinçli */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useData } from '../context/DataContext';
import { parseMusteriGorunum } from '../utils/musteriGorunum';
import ProductCard from './customer/ProductCard';
import BarcodeScanner from './customer/BarcodeScanner';
import { VitrinBanner } from './customer/CatalogLayouts';
import ProductDetail from './customer/ProductDetail';
import { Barcode } from './customer/Kunye';
import useTilt from './customer/useTilt';
import { fold, monogram } from './customer/facts';
import ProfilePanel from './customer/ProfilePanel';
import CartPanel from './customer/CartPanel';
import { buildLines, countItems, readCart, setQty, summarize, writeCart } from './customer/cart';
import { Ico } from './customer/icons';
import { computePricing, fmtNum, parseDiscount, resolveActivePriceList, resolveIskontoOrder, sortPriceTL, timeAgo } from './customer/pricing';
import '../styles/CustomerPortal.css';
import '../styles/CustomerPortalVitrin.css';
import '../styles/CustomerPortalCart.css';
import '../styles/CustomerPortalDerinlik.css';
import '../styles/CatalogLayouts.css';
import '../styles/CustomerShopping.css';
import '../styles/CustomerCategories.css';

/*
 * MÜŞTERİ PORTALI — "Temiz ve Ferah" dili
 * Masaüstü: cam üst şerit + arama, kompakt karşılama, solda reyon/marka menüsü, sağda tam genişlik ürün ızgarası.
 * Mobil (uygulama gibi): yapışkan arama, kaydırılabilir reyon çipleri, iki sütun kartlar,
 *   sepet özeti çubuğu, yüzen cam alt menü, alttan açılan sayfalar.
 * 60-30-10: %60 beyaz zemin · %30 koyu metin + ince çizgi · %10 sabit yumuşak vurgu (tokens.css)
 */

const API_URL = '/api';
const PAGE = 24;

const SORTS = [
  { value: 'default', label: 'Reyon sırasına göre' },
  { value: 'a-z', label: 'İsim (A → Z)' },
  { value: 'z-a', label: 'İsim (Z → A)' },
  { value: 'price-asc', label: 'Fiyat (artan)' },
  { value: 'price-desc', label: 'Fiyat (azalan)' },
  { value: 'newest', label: 'En yeni eklenen' },
  { value: 'updated', label: 'Fiyatı en son güncellenen' },
];

const readLS = (k, fallback) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fallback; } catch { return fallback; } };
const writeLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* gizli sekme */ } };
const isMobileNow = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 860px)').matches;
const byOrder = (a, b) => ((a.sira ?? 999999) - (b.sira ?? 999999)) || a.name.localeCompare(b.name, 'tr');
const EMPTY = {};

// Kategori ağacı yardımcıları (kids: üst id → çocuklar, byId: id → kategori)
const kidsOf = (kids, id) => kids.get(id ?? null) || [];
const ancestorsOf = (byId, id) => { const out = []; let cur = byId.get(id); while (cur) { out.unshift(cur); cur = cur.parentId ? byId.get(cur.parentId) : null; } return out; };
const descendantsOf = (kids, id) => {
  const out = new Set([id]);
  const walk = (x) => kidsOf(kids, x).forEach(c => { if (!out.has(c.id)) { out.add(c.id); walk(c.id); } });
  walk(id);
  return out;
};

/* ---------- Alttan açılan sayfa (mobil) ---------- */
function Sheet({ title, onClose, children }) {
  const [closing, setClosing] = useState(false);
  const close = useCallback(() => { setClosing(true); setTimeout(onClose, 240); }, [onClose]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [close]);
  return (
    <div className={`cp-layer cp-layer-sheet${closing ? ' is-closing' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
      <div className="cp-scrim" onClick={close} />
      <section className="cp-sheet">
        <span className="cp-sheet-handle" aria-hidden="true" />
        <header className="cp-sheet-head">
          <h2>{title}</h2>
          <button type="button" className="cp-icon-btn" onClick={close} aria-label="Kapat"><Ico.x /></button>
        </header>
        <div className="cp-sheet-body">{typeof children === 'function' ? children(close) : children}</div>
      </section>
    </div>
  );
}

/* Reyonun yüzü: o reyondaki ilk ürün fotoğrafı (yönetici hiçbir şey yüklemez); yoksa iki harfli monogram */
function CatFace({ src, name, icon, children }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className={`cp-face${icon ? ' is-icon' : ''}`} aria-hidden="true">
      {children || (src && !broken
        ? <img src={src} alt="" loading="lazy" decoding="async" draggable="false" onError={() => setBroken(true)} />
        : <b>{monogram(name)}</b>)}
    </span>
  );
}

export default function CustomerPortal({ customer, onLogout, onSessionUpdate }) {
  const { categories, products, markalar, updateCustomer, refetchProducts, siteSettings } = useData();

  const [search, setSearch] = useState('');
  const [catId, setCatIdRaw] = useState(() => readLS('cp2_cat', null));
  const [brands, setBrands] = useState([]);
  const [sortBy, setSortBy] = useState('default');
  const gorunum = useMemo(() => parseMusteriGorunum(siteSettings?.musteri_gorunum_ayarlari), [siteSettings?.musteri_gorunum_ayarlari]);
  const design = gorunum.tasarim;
  const [views, setViews] = useState(() => ({
    mevcut: readLS('cp2_view', 'grid'),
    vitrin: readLS('cp2_view_vitrin', 'grid'),
  }));
  const view = views[design];
  const [catQuery, setCatQuery] = useState('');
  const [flipId, setFlipId] = useState(null);   // masaüstü: arka yüzü açık kart
  const [detail, setDetail] = useState(null);   // telefon: künye sayfası { id, unitIdx }
  const [zoom, setZoom] = useState(null);       // büyütülmüş barkod { code, name }
  const [allBrands, setAllBrands] = useState(false);
  const [brandQuery, setBrandQuery] = useState('');
  const [sortOpen, setSortOpen] = useState(false);
  const [sheet, setSheet] = useState(null); // 'cats' | 'filters' | null
  const [showProfile, setShowProfile] = useState(false);
  const [showLogout, setShowLogout] = useState(false);
  const [toast, setToast] = useState(null);
  const [lastRefreshed, setLastRefreshed] = useState(() => new Date());
  const [refreshing, setRefreshing] = useState(false);
  const [paraBirimleri, setParaBirimleri] = useState([]);
  const [ozelState, setOzelState] = useState({ id: null, map: {} });
  const [vis, setVis] = useState({ key: '', n: PAGE });
  const [dockHidden, setDockHidden] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [onlyDeals, setOnlyDeals] = useState(false);
  const [fxOpen, setFxOpen] = useState(false);
  const searchRef = useRef(null);
  const subsRef = useRef(null);
  const rootRef = useRef(null);
  const hdrRef = useRef(null);
  const sentinelRef = useRef(null);
  const topRef = useRef(null);
  const sideRef = useRef(null);
  const mainRef = useRef(null);
  useTilt(mainRef);
  // Sepet (müşteriye özel, tarayıcıda saklanır)
  const [cart, setCart] = useState(() => readCart(customer.id));
  const [showCart, setShowCart] = useState(false);
  const cartRef = useRef(cart);
  const dockHiddenRef = useRef(false);

  // Üst bandın yüksekliği: yapışkan reyon çipleri ve yan menü buna göre konumlanır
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

  useEffect(() => { cartRef.current = cart; writeCart(customer.id, cart); }, [cart, customer.id]);
  useEffect(() => { dockHiddenRef.current = dockHidden; }, [dockHidden]);

  // Eklenen ürün küçük bir topla sepete uçar, sepet düğmesi zıplar
  const flyToCart = useCallback((from, imgSrc) => {
    if (!from || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const target = [...document.querySelectorAll('[data-cart-target]')].find(t => {
      const r = t.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(t).display !== 'none';
    });
    if (!target) return;
    const b = target.getBoundingClientRect();
    const sx = from.left + from.width / 2, sy = from.top + from.height / 2;
    const dx = b.left + b.width / 2 - sx, dy = b.top + b.height / 2 - sy;
    const dot = document.createElement('span');
    dot.className = 'cp-fly';
    // İlk eklemede top yerine ürünün kendi görseli uçar (görsel zaten yüklü; resimsiz üründe top kalır)
    const half = imgSrc ? 23 : 14;
    if (imgSrc) {
      dot.classList.add('is-ghost');
      const im = document.createElement('img');
      im.src = imgSrc; im.alt = '';
      dot.appendChild(im);
    }
    dot.style.left = `${sx - half}px`;
    dot.style.top = `${sy - half}px`;
    document.body.appendChild(dot);
    const anim = dot.animate([
      { transform: 'translate(0, 0) scale(.6)', opacity: 0 },
      { transform: 'translate(0, -18px) scale(1.1)', opacity: 1, offset: 0.15 },
      { transform: `translate(${dx * 0.55}px, ${Math.min(dy * 0.55, dy * 0.55 - 110)}px) scale(1)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) scale(.3)`, opacity: 0.7 },
    ], { duration: 720, easing: 'cubic-bezier(.45, .05, .35, 1)' });
    anim.onfinish = () => {
      dot.remove();
      target.classList.remove('cp-bump');
      void target.offsetWidth; // animasyonu yeniden başlat
      target.classList.add('cp-bump');
    };
  }, []);

  const onQty = useCallback((pid, unitKey, n, el) => {
    const prev = cartRef.current[pid]?.[unitKey] || 0;
    if (n > prev) navigator.vibrate?.(8); // destekleyen telefonlarda hafif titreşim
    if (n > prev && el) {
      const from = el.getBoundingClientRect();
      const tile = el.closest('.cp-tile');
      // İlk eklemede (0 → 1) ürünün görseli uçar; sonraki artışlarda yalnızca küçük top
      const ghost = prev === 0 ? (tile?.querySelector(':scope > img')?.currentSrc || '') : '';
      if (dockHiddenRef.current && window.matchMedia('(max-width: 860px)').matches) {
        setDockHidden(false);
        setTimeout(() => flyToCart(from, ghost), 320);
      } else {
        flyToCart(from, ghost);
      }
      // Karo eklemeyi "onaylar": fareyle eğilmişken hafifçe içine çöker, dokunmatikte düğmeye doğru baş sallar
      if (tile?.animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        if (tile.hasAttribute('data-tilt')) {
          tile.animate([{ scale: 1 }, { scale: 0.965, offset: 0.35 }, { scale: 1 }], { duration: 380, easing: 'cubic-bezier(.3, .7, .2, 1)' });
        } else {
          tile.animate([
            { transform: 'perspective(900px) rotateX(0deg) rotateY(0deg) scale(1)' },
            { transform: 'perspective(900px) rotateX(-4deg) rotateY(5deg) scale(.985)', offset: 0.4 },
            { transform: 'perspective(900px) rotateX(0deg) rotateY(0deg) scale(1)' },
          ], { duration: 420, easing: 'cubic-bezier(.3, .7, .2, 1)' });
        }
      }
    }
    setCart(c => setQty(c, pid, unitKey, n));
  }, [flyToCart]);

  // Künye: masaüstünde kart arkasını döner (aynı anda tek kart), telefonda alttan sayfa açılır
  const onDetail = useCallback((id, unitIdx = 0) => {
    if (id == null) { setFlipId(null); return; }
    if (isMobileNow() || view === 'list') setDetail({ id, unitIdx });
    else setFlipId(cur => (cur === id ? null : id));
  }, [view]);
  const onZoom = useCallback((code, name) => setZoom({ code, name }), []);

  // Dönmüş kart: Esc ya da kartın dışına tıklayınca ön yüze döner
  useEffect(() => {
    if (flipId == null && !zoom) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (zoom) setZoom(null); else setFlipId(null);
    };
    const onDown = (e) => {
      if (flipId == null || zoom) return;
      if (e.target.closest?.(`#cp-p-${flipId}`)) return;
      setFlipId(null);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [flipId, zoom]);

  // Kod ve barkoda tıklayınca panoya kopyalanır: tek dinleyici, kopyalanınca öğe kısa süre işaretlenir
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const mark = (el) => {
      el.setAttribute('data-copied', '');
      setTimeout(() => el.removeAttribute('data-copied'), 1300);
    };
    // Pano API'si yalnızca https'te (ve odaktaki sekmede) çalışır; olmazsa eski yöntemle kopyalanır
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
      const el = e.target.closest?.('[data-copy]');
      if (!el) return;
      const text = el.getAttribute('data-copy') || '';
      const fallback = () => { if (legacy(text)) mark(el); el.focus?.({ preventScroll: true }); };
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => mark(el), fallback);
      else fallback();
    };
    root.addEventListener('click', onClick);
    return () => root.removeEventListener('click', onClick);
  }, []);

  const setCatId = useCallback((id) => { setCatIdRaw(id); writeLS('cp2_cat', id); }, []);
  const scan = useCallback(code => {
    setSheet(null);
    setCatId(null);
    setBrands([]);
    setOnlyDeals(false);
    setFlipId(null);
    setSearch(code.trim());
    window.scrollTo(0, 0);
    if (!code) requestAnimationFrame(() => searchRef.current?.focus());
  }, [setCatId]);
  const setView = (v) => {
    setViews(prev => ({ ...prev, [design]: v }));
    writeLS(design === 'mevcut' ? 'cp2_view' : `cp2_view_${design}`, v);
  };
  const notify = useCallback((type, text) => {
    setToast({ type, text, id: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  const discount = parseDiscount(String(customer.discount || '0'));
  const order = useMemo(() => resolveIskontoOrder(siteSettings?.iskonto_sirasi), [siteSettings?.iskonto_sirasi]);
  const siteName = siteSettings?.site_adi || '';
  const logo = siteSettings?.logo || '';

  /* ---------- Veri: para birimleri, özel fiyat listesi, otomatik yenileme ---------- */
  useEffect(() => {
    fetch(`${API_URL}/para-birimleri`).then(r => (r.ok ? r.json() : [])).then(d => setParaBirimleri(Array.isArray(d) ? d : [])).catch(() => {});
  }, []);

  const fiyatId = customer.fiyatTanimlariId;
  useEffect(() => {
    if (!fiyatId) return;
    let alive = true;
    fetch(`${API_URL}/fiyatlar/liste?fiyat_tanimi_id=${fiyatId}`)
      .then(r => (r.ok ? r.json() : []))
      .then(data => {
        if (!alive || !Array.isArray(data)) return;
        const map = {};
        data.forEach(f => { (map[f.urun_id] ||= []).push(f); });
        setOzelState({ id: fiyatId, map });
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [fiyatId]);
  const ozelFiyatlar = fiyatId && ozelState.id === fiyatId ? ozelState.map : EMPTY;

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await refetchProducts(); } finally {
      setLastRefreshed(new Date());
      setRefreshing(false);
    }
  }, [refetchProducts]);

  useEffect(() => {
    const t = setInterval(() => { refetchProducts().then(() => setLastRefreshed(new Date())); }, 60000);
    return () => clearInterval(t);
  }, [refetchProducts]);

  /* ---------- Kategori ağacı ---------- */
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
  const childrenOf = (id) => kidsOf(kids, id);
  const ancestors = (id) => ancestorsOf(catById, id);

  const base = useMemo(() => products.filter(p => p.inStock !== false), [products]);

  /* ---------- Sepet hesapları ---------- */
  const productById = useMemo(() => new Map(products.map(p => [p.id, p])), [products]);
  const cartLines = useMemo(
    () => buildLines({ cart, productById, ozelFiyatlar, hasFiyatTanimi: !!fiyatId, discount, categories, markalar, order }),
    [cart, productById, ozelFiyatlar, fiyatId, discount, categories, markalar, order]
  );
  const cartSum = useMemo(() => summarize(cartLines), [cartLines]);
  const cartCount = countItems(cart);
  // Her kategori için (alt kategoriler dahil) ürün sayısı
  const catCount = useMemo(() => {
    const counts = new Map();
    base.forEach(p => {
      const seen = new Set();
      (p.categoryIds || []).forEach(id => {
        let cur = catById.get(id);
        while (cur && !seen.has(cur.id)) { seen.add(cur.id); cur = cur.parentId ? catById.get(cur.parentId) : null; }
      });
      seen.forEach(id => counts.set(id, (counts.get(id) || 0) + 1));
    });
    return counts;
  }, [base, catById]);

  // Her reyonun "yüzü": o reyondaki (alt reyonlar dahil) ilk fotoğraflı ürünün görseli
  const catFace = useMemo(() => {
    const face = new Map();
    base.forEach(p => {
      if (!p.image) return;
      (p.categoryIds || []).forEach(id => {
        const seen = new Set();
        let cur = catById.get(id);
        while (cur && !seen.has(cur.id)) {
          seen.add(cur.id);
          if (!face.has(cur.id)) face.set(cur.id, p.image);
          cur = cur.parentId ? catById.get(cur.parentId) : null;
        }
      });
    });
    return face;
  }, [base, catById]);

  // Reyon araması: Türkçe harfe duyarsız; alt reyonları da bulur ("Ekol › Baharat")
  const cq = fold(catQuery.trim());
  const catHits = useMemo(() => {
    if (!cq) return null;
    const out = [];
    const walk = (parentId, path) => kidsOf(kids, parentId).forEach(c => {
      if (!catCount.get(c.id)) return;
      if (fold(c.name).includes(cq)) out.push({ cat: c, path });
      walk(c.id, [...path, c.name]);
    });
    walk(null, []);
    return out;
  }, [cq, kids, catCount]);

  const activeCat = catId != null ? catById.get(catId) || null : null;
  const activeCatId = activeCat ? activeCat.id : null; // silinmiş kategori kayıtlıysa yok say

  /* ---------- Filtre + sıralama ---------- */
  // "Size özel": indirimli (üstü çizili fiyatı olan) ürünler
  const dealIds = useMemo(() => {
    const out = new Set();
    for (const p of base) {
      const { list, isCustomList } = resolveActivePriceList(p, ozelFiyatlar, !!fiyatId);
      const ozelFiyat = Array.isArray(list) && list.length > 0 ? list[0] : null;
      const pr = computePricing({ p, ozelFiyat, isCustomList, defaultList: p.fiyatlar, discount, categories, markalar, order });
      if (pr.hasDeal && pr.showCrossed) out.add(p.id);
    }
    return out;
  }, [base, ozelFiyatlar, fiyatId, discount, categories, markalar, order]);
  // Hesabın tamamına indirim varsa (neredeyse her ürün indirimli) rozetler ve süzgeç anlamsızlaşır: sessiz kal
  const dealsEverywhere = base.length > 0 && dealIds.size >= base.length * 0.8;
  const dealsOn = onlyDeals && dealIds.size > 0 && !dealsEverywhere;
  const q = fold(search.trim());
  const filtered = useMemo(() => {
    const ids = activeCatId != null ? descendantsOf(kids, activeCatId) : null;
    return base.filter(p => {
      const { list: activePriceList } = resolveActivePriceList(p, ozelFiyatlar, !!fiyatId);
      const matchBarcode = !q
        || (p.barkod && fold(p.barkod).includes(q))
        || (Array.isArray(p.allBarcodes) && p.allBarcodes.some(b => fold(b).includes(q)))
        || (Array.isArray(activePriceList) && activePriceList.some(f => f.barkod && fold(f.barkod).includes(q)));
      const matchSearch = !q || fold(p.name).includes(q)
        || (p.stokKodu && fold(p.stokKodu).includes(q))
        || matchBarcode;
      const matchCat = !ids || (p.categoryIds || []).some(id => ids.has(id));
      const matchBrand = brands.length === 0 || brands.includes(p.markaId);
      return matchSearch && matchCat && matchBrand && (!dealsOn || dealIds.has(p.id));
    });
  }, [base, q, activeCatId, brands, kids, dealsOn, dealIds, ozelFiyatlar, fiyatId]);

  const sorted = useMemo(() => {
    if (sortBy === 'default') return filtered;
    const arr = [...filtered];
    const tl = (p) => {
      const { list, isCustomList } = resolveActivePriceList(p, ozelFiyatlar, !!fiyatId);
      return sortPriceTL({ p, ozelList: list, isCustomList, defaultList: p.fiyatlar, discount, categories, markalar, order, hasFiyatTanimi: !!fiyatId });
    };
    if (sortBy === 'a-z') arr.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    else if (sortBy === 'z-a') arr.sort((a, b) => b.name.localeCompare(a.name, 'tr'));
    else if (sortBy === 'price-asc') arr.sort((a, b) => tl(a) - tl(b));
    else if (sortBy === 'price-desc') arr.sort((a, b) => tl(b) - tl(a));
    else if (sortBy === 'newest') arr.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    else if (sortBy === 'updated') arr.sort((a, b) => new Date(b.lastPriceChange || b.updatedAt || 0) - new Date(a.lastPriceChange || a.updatedAt || 0));
    return arr;
  }, [filtered, sortBy, ozelFiyatlar, discount, categories, markalar, order, fiyatId]);

  // Varsayılan görünümde reyonlara göre bölümler; arama / reyon seçimi / sıralamada düz liste
  const grouped = !q && activeCatId == null && sortBy === 'default' && categories.length > 0;
  // Bölümler kök reyonlara göre (ağaç sırasıyla); içeride alt reyon sırası korunur
  const sections = useMemo(() => {
    if (!grouped) return [{ key: 'all', cat: null, items: sorted }];
    const order = new Map(); const rootOf = new Map();
    const walk = (parentId, root) => kidsOf(kids, parentId).forEach(c => {
      order.set(c.id, order.size); rootOf.set(c.id, root ?? c.id); walk(c.id, root ?? c.id);
    });
    walk(null, null);
    const buckets = new Map(); const loose = [];
    sorted.forEach(p => {
      const best = (p.categoryIds || []).filter(id => order.has(id)).sort((a, b) => order.get(a) - order.get(b))[0];
      if (best == null) { loose.push(p); return; }
      const r = rootOf.get(best);
      if (!buckets.has(r)) buckets.set(r, []);
      buckets.get(r).push({ p, o: order.get(best) });
    });
    const out = kidsOf(kids, null)
      .filter(c => buckets.has(c.id))
      .map(c => {
        const list = buckets.get(c.id).sort((a, b) => a.o - b.o);
        const subIds = new Set(list.map(x => x.p.categoryIds).flat());
        const subs = kidsOf(kids, c.id).filter(k => [...descendantsOf(kids, k.id)].some(id => subIds.has(id)));
        return { key: c.id, cat: c, subs, items: list.map(x => x.p) };
      });
    if (loose.length) out.push({ key: 'other', cat: null, subs: [], title: 'Diğer ürünler', items: loose });
    return out;
  }, [grouped, sorted, kids]);

  // Sonsuz kaydırma: filtre değişince baştan
  const filterKey = `${q}|${activeCatId}|${brands.join(',')}|${sortBy}|${view}|${dealsOn}`;
  const visibleCount = vis.key === filterKey ? vis.n : PAGE;
  const totalItems = sections.reduce((s, x) => s + x.items.length, 0);
  const hasMore = visibleCount < totalItems;

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore) return;
    const io = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) setVis(v => ({ key: filterKey, n: (v.key === filterKey ? v.n : PAGE) + PAGE }));
    }, { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [filterKey, hasMore, visibleCount, design]);

  // Bölümlere sırayla "görünür ürün" kotası dağıt; offset kart animasyon sırası için
  const shown = sections.reduce((acc, s) => {
    const used = acc.length ? acc[acc.length - 1].offset + acc[acc.length - 1].items.length : 0;
    const items = s.items.slice(0, Math.max(0, visibleCount - used));
    return items.length ? [...acc, { ...s, items, offset: used }] : acc;
  }, []);

  /* ---------- Markalar ---------- */
  const brandList = useMemo(() => {
    const ids = activeCatId != null ? descendantsOf(kids, activeCatId) : null;
    const count = new Map();
    base.forEach(p => {
      if (p.markaId == null) return;
      if (ids && !(p.categoryIds || []).some(id => ids.has(id))) return;
      count.set(p.markaId, (count.get(p.markaId) || 0) + 1);
    });
    return markalar.filter(m => count.has(m.id) || brands.includes(m.id))
      .map(m => ({ ...m, count: count.get(m.id) || 0 }))
      .sort((a, b) => {
        const sa = brands.includes(a.id) ? 1 : 0;
        const sb = brands.includes(b.id) ? 1 : 0;
        if (sa !== sb) return sb - sa;
        return b.count - a.count || String(a.ad).localeCompare(String(b.ad), 'tr');
      });
  }, [markalar, base, activeCatId, kids, brands]);

  const toggleBrand = (id) => setBrands(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));

  const currencies = paraBirimleri.filter(pb => pb.id !== 1);
  const discountText = discount > 0 && !fiyatId ? `hesabınıza özel %${discount} indirim` : (fiyatId ? 'size özel fiyat listesi' : '');

  /* ---------- Davranışlar ---------- */
  const resetAll = () => {
    setSearch(''); setCatId(null); setBrands([]); setSortBy('default'); setOnlyDeals(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const toggleDeals = () => {
    setOnlyDeals(v => !v);
    const top = topRef.current ? topRef.current.getBoundingClientRect().top + window.scrollY - 70 : 0;
    if (window.scrollY > top) window.scrollTo({ top, behavior: 'smooth' });
  };
  const pickCat = (id) => {
    setCatId(id);
    setCatQuery('');
    const top = topRef.current ? topRef.current.getBoundingClientRect().top + window.scrollY - 70 : 0;
    if (window.scrollY > top) window.scrollTo({ top, behavior: 'smooth' });
  };

  // Reyon başlığından ya da aramadan seçilen reyon, yan menüde görünür konuma kaydırılır (sayfa kaymaz)
  useEffect(() => {
    const side = sideRef.current;
    const row = side?.querySelector('.cp-cat.is-on');
    if (!side || !row) return;
    const s = side.getBoundingClientRect();
    const r = row.getBoundingClientRect();
    if (r.top < s.top + 56 || r.bottom > s.bottom - 12) side.scrollTo({ top: side.scrollTop + (r.top - s.top) - s.height / 2 + r.height / 2, behavior: 'smooth' });
  }, [catId, onlyDeals]);

  // "/" ile aramaya odaklan
  useEffect(() => {
    let digits = '';
    let last = 0;
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (!e.ctrlKey && !e.altKey && !e.metaKey && tag !== 'INPUT' && tag !== 'TEXTAREA'
        && !e.target?.isContentEditable && !document.querySelector('.cp-layer')) {
        if (e.timeStamp - last > 100) digits = '';
        if (e.key === 'Enter' && digits.length >= 8) {
          e.preventDefault();
          scan(digits);
        }
        digits = /^\d$/.test(e.key) ? digits + e.key : '';
        last = e.timeStamp;
      }
      if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA') { e.preventDefault(); searchRef.current?.focus(); }
      if (e.key === 'Escape' && showLogout) setShowLogout(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showLogout, scan]);

  // Yan menünün gerçek top konumuna göre max-height: sayfa en üstteyken de altı ekranın dışına taşmaz
  useEffect(() => {
    let raf = 0;
    const sync = () => {
      raf = 0;
      const el = sideRef.current;
      if (!el) return;
      const top = Math.max(86, Math.round(el.getBoundingClientRect().top));
      el.style.setProperty('--side-top', `${top}px`);
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(sync); };
    sync();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, []);

  // Mobil yüzen menü: aşağı kaydırınca gizlen, yukarı kaydırınca gel
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 8);
      if (Math.abs(y - last) < 8) return;
      setDockHidden(y > last && y > 160);
      last = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const initials = (customer.name || '?').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0)).join('').toLocaleUpperCase('tr-TR');
  const roots = childrenOf(null).filter(c => catCount.get(c.id));
  const heading = q && /^\d{8,}$/.test(q) ? 'Barkod sonucu' : q ? `“${search.trim()}” için sonuçlar` : activeCat ? activeCat.name : (brands.length ? 'Seçili markalar' : dealsOn ? 'Size özel fiyatlar' : 'Tüm ürünler');
  const crumbs = activeCat ? ancestors(activeCat.id).slice(0, -1) : [];
  const hasFilter = !!q || activeCatId != null || brands.length > 0 || dealsOn;
  const sortLabel = SORTS.find(s => s.value === sortBy)?.label;

  /* ---------- Parçalar ---------- */
  // Alt reyonlar yan menüde değil, başlığın altında çip satırı olarak durur (yan menü zıplamaz)
  const activeRootId = activeCat ? (ancestors(activeCat.id)[0]?.id ?? null) : null;
  const chipParent = activeCat
    ? (childrenOf(activeCat.id).some(k => catCount.get(k.id)) ? activeCat : (activeCat.parentId ? catById.get(activeCat.parentId) || null : null))
    : null;
  const chips = chipParent && !q ? childrenOf(chipParent.id).filter(k => catCount.get(k.id)) : [];

  useEffect(() => {
    const rail = subsRef.current;
    if (!rail) return;
    const active = rail.querySelector('.is-on');
    if (active) {
      const offset = active.getBoundingClientRect().left - rail.getBoundingClientRect().left;
      rail.scrollLeft += offset - (rail.clientWidth - active.offsetWidth) / 2;
    }
    const wheel = e => {
      if (e.ctrlKey || e.shiftKey || e.deltaX || !e.deltaY) return;
      const rest = rail.scrollWidth - rail.clientWidth - rail.scrollLeft;
      if (e.deltaY > 0 ? rest <= 1 : rail.scrollLeft <= 1) return;
      e.preventDefault();
      rail.scrollLeft += e.deltaY * (e.deltaMode ? 18 : 1);
    };
    rail.addEventListener('wheel', wheel, { passive: false });
    return () => rail.removeEventListener('wheel', wheel);
  }, [activeCatId, chipParent, chips.length, q]);

  const catRow = (c, path, onPick) => {
    const selectedChild = path == null && activeRootId === c.id && activeCatId !== c.id;
    const on = activeCatId === c.id || selectedChild;
    return (
      <li key={c.id}>
        <button type="button" className={`cp-cat${on ? ' is-on' : ''}`} onClick={() => { pickCat(c.id); onPick?.(); }} aria-current={on ? 'true' : undefined}>
          <CatFace src={catFace.get(c.id)} name={c.name} />
          <span className="cp-cat-name" title={c.name}>
            {path?.length > 0 && <small>{path.join(' › ')} ›</small>}
            {c.name.replace(/([&/])(?=\S)/g, '$1\u200b')}
            {selectedChild && <small>↳ {activeCat.name}</small>}
          </span>
          <em>{catCount.get(c.id)}</em>
        </button>
      </li>
    );
  };

  const renderCats = (onPick, inSheet) => (
    <>
      {(catCount.size > 12 || catQuery) && (
        <label className="cp-brand-search cp-cat-search">
          <Ico.search size={15} />
          <input
            type="search"
            value={catQuery}
            onChange={(e) => setCatQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && catHits && catHits.length > 0) { pickCat(catHits[0].cat.id); onPick?.(); }
              if (e.key === 'Escape' && catQuery) { e.stopPropagation(); setCatQuery(''); }
            }}
            placeholder="Reyon ara…"
            aria-label="Reyon ara"
            enterKeyHint="search"
          />
          {catQuery && (
            <button type="button" className="cp-brand-search-x" onClick={() => setCatQuery('')} aria-label="Reyon aramasını temizle"><Ico.x size={13} /></button>
          )}
        </label>
      )}
      <ul className={`cp-cats${inSheet ? ' cp-cats-grid' : ''}`}>
        {!catHits && (
          <li className="cp-cats-wide">
            <button type="button" className={`cp-cat${activeCatId == null && !dealsOn ? ' is-on' : ''}`} onClick={() => { setOnlyDeals(false); pickCat(null); onPick?.(); }}>
              <CatFace icon><Ico.grid size={16} /></CatFace>
              <span className="cp-cat-name">Tüm ürünler</span>
              <em>{base.length}</em>
            </button>
          </li>
        )}
        {!catHits && dealIds.size > 0 && !dealsEverywhere && (
          <li className="cp-cats-wide">
            <button type="button" className={`cp-cat cp-cat-deal${dealsOn ? ' is-on' : ''}`} onClick={() => { toggleDeals(); onPick?.(); }} aria-pressed={dealsOn}>
              <CatFace icon><Ico.tag size={16} /></CatFace>
              <span className="cp-cat-name">Size özel</span>
              <em>{dealIds.size}</em>
            </button>
          </li>
        )}
        {catHits ? catHits.map(h => catRow(h.cat, h.path, onPick)) : roots.map(c => catRow(c, null, onPick))}
        {catHits && catHits.length === 0 && <li className="cp-cats-empty">“{catQuery.trim()}” adında reyon yok</li>}
      </ul>
    </>
  );

  const renderBrands = (limit = 0) => {
    const q = brandQuery.trim().toLocaleLowerCase('tr-TR');
    const matched = q
      ? brandList.filter(m => String(m.ad || '').toLocaleLowerCase('tr-TR').includes(q))
      : brandList;
    const list = !q && limit > 0 ? matched.slice(0, limit) : matched;
    return (
      <>
        {brandList.length > 6 && (
          <label className="cp-brand-search">
            <Ico.search size={14} />
            <input
              type="search"
              value={brandQuery}
              onChange={(e) => setBrandQuery(e.target.value)}
              placeholder="Marka ara…"
              aria-label="Marka ara"
            />
            {brandQuery && (
              <button
                type="button"
                className="cp-brand-search-x"
                onClick={() => setBrandQuery('')}
                aria-label="Marka aramasını temizle"
              >
                <Ico.x size={13} />
              </button>
            )}
          </label>
        )}
        {list.length === 0 ? (
          <div className="cp-brands-empty">Marka bulunamadı</div>
        ) : (
          <div className="cp-brands">
            {list.map(m => (
              <button key={m.id} type="button" className={`cp-brand${brands.includes(m.id) ? ' is-on' : ''}`} onClick={() => toggleBrand(m.id)}>
                <span className="cp-brand-logo">{m.gorsel ? <img src={m.gorsel} alt="" /> : String(m.ad || '?').charAt(0)}</span>
                <span className="cp-brand-name">{m.ad}</span>
                <em>{m.count}</em>
              </button>
            ))}
          </div>
        )}
      </>
    );
  };

  const renderRates = () => currencies.length > 0 && (
    <div className="cp-rates">
      {currencies.map(pb => (
        <div key={pb.id} className="cp-rate">
          <span>{pb.sembol} {pb.kisa_ad}</span>
          <b>{Number(pb.kur).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} ₺</b>
        </div>
      ))}
    </div>
  );

  const renderSorts = (onPick) => (
    <div className="cp-sort-list" role="listbox">
      {SORTS.map(s => (
        <button key={s.value} type="button" role="option" aria-selected={sortBy === s.value} className={sortBy === s.value ? 'is-on' : ''}
          onClick={() => { setSortBy(s.value); onPick?.(); }}>
          <i />{s.label}
        </button>
      ))}
    </div>
  );

  // Kod ya da barkodla aranıyorsa (rakam içeren sorgu) kartın ön yüzünde eşleşen kalem öne geçer
  const hitQ = /\d{3,}/.test(q) ? q : '';
  const cardProps = { discount, categories, markalar, order, siteSettings, gorunum, onQty, quietDeal: dealsEverywhere, hitQ, onDetail, onZoom };

  return (
    <div className="cp-root cp-v" data-design={design} ref={rootRef}>
      {/* ===== Üst bant ===== */}
      <header className={`cp-top${scrolled ? ' is-scrolled' : ''}`} ref={hdrRef}>
        <div className="cp-top-in">
          <button type="button" className="cp-brandmark" onClick={resetAll} title="Tüm ürünler">
            <span className="cp-logo">{logo ? <img src={logo} alt="" /> : (siteName.charAt(0) || 'B')}</span>
            <span className="cp-sitename">{siteName}</span>
          </button>

          <div className="cp-search">
            <Ico.search />
            <input
              ref={searchRef}
              value={search}
              onChange={e => setSearch(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Escape') { setSearch(''); e.currentTarget.blur(); }
                if (e.key === 'Enter' && /^\d{8,}$/.test(search.trim())) { scan(search); e.currentTarget.select(); }
              }}
              placeholder="Ürün, kod veya barkod ara"
              enterKeyHint="search"
              aria-label="Ürün ara"
            />
            {search ? <button type="button" className="cp-search-x" onClick={() => { setSearch(''); searchRef.current?.focus(); }} aria-label="Aramayı temizle"><Ico.x size={16} /></button>
              : <kbd>/</kbd>}
            <button type="button" className="cp-scan" onClick={() => setSheet('scan')} title="Kamerayla barkod oku" aria-label="Kamerayla barkod oku">
              <Ico.barcode size={21} />
            </button>
          </div>

          <div className={`cp-fxw${fxOpen ? ' is-open' : ''}`} onMouseEnter={() => setFxOpen(true)} onMouseLeave={() => setFxOpen(false)}>
            <button type="button" className="cp-fxbtn" onClick={() => setFxOpen(v => !v)} aria-expanded={fxOpen} aria-label="Döviz kurları ve fiyat güncelliği" title="Döviz kurları">
              {currencies.length > 0 ? <span aria-hidden="true">$</span> : <Ico.refresh size={18} />}
              <i className="cp-fxdot" aria-hidden="true" />
            </button>
            {fxOpen && (
              <div className="cp-fxpop" role="dialog" aria-label="Döviz kurları">
                {currencies.length > 0 && (
                  <ul className="cp-fxlist">
                    {currencies.map((pb, i) => (
                      <li key={pb.id} style={{ '--i': i }}>
                        <span><b>{pb.sembol}</b>{pb.kisa_ad}</span>
                        <strong>{Number(pb.kur).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} ₺</strong>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="cp-fxfoot">
                  <span>Fiyatlar <b>{lastRefreshed.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</b> itibarıyla güncel</span>
                  <button type="button" className={refreshing ? 'is-busy' : ''} onClick={refresh} aria-label="Fiyatları şimdi yenile" title="Şimdi yenile"><Ico.refresh size={15} /></button>
                </div>
              </div>
            )}
          </div>

          <button type="button" className={`cp-cartbtn${cartCount ? ' has-items' : ''}`} data-cart-target onClick={() => setShowCart(true)} title="Sepetim">
            <Ico.basket size={20} />
            <span className="cp-cartbtn-txt">{cartCount ? <b key={cartSum.total}>{fmtNum(cartSum.total)} ₺</b> : 'Sepet'}</span>
            {cartCount > 0 && <i className="cp-badge">{cartCount}</i>}
          </button>

          <button type="button" className="cp-avatar" onClick={() => setShowProfile(true)} title="Hesabım">
            <span>{initials}</span>
          </button>
        </div>
      </header>

      <div className="cp-body" ref={topRef}>
        {/* ===== Masaüstü yan menü ===== */}
        <aside className="cp-side" ref={sideRef}>
          {roots.length > 0 && (
            <div className="cp-side-box">
              <h2 className="cp-side-title">Reyonlar</h2>
              {renderCats()}
            </div>
          )}
          {brandList.length > 0 && (
            <div className="cp-side-box">
              <h2 className="cp-side-title">
                <span>Markalar <em className="cp-side-count">{brandList.length}</em></span>
                {brands.length > 0 && <button type="button" className="cp-link" onClick={() => setBrands([])}>temizle</button>}
              </h2>
              {renderBrands(allBrands ? 0 : 8)}
              {!brandQuery.trim() && brandList.length > 8 && (
                <button type="button" className="cp-link" onClick={() => setAllBrands(v => !v)}>
                  {allBrands ? 'Daha az göster' : `Tüm markalar (${brandList.length})`}
                </button>
              )}
            </div>
          )}
        </aside>

        {/* ===== Ürünler ===== */}
        <main className="cp-main" ref={mainRef}>
          {design === 'vitrin' && view === 'grid' && !hasFilter && sortBy === 'default' && base.length > 0 && (
            <VitrinBanner products={base} deals={dealsEverywhere ? null : dealIds}
              onDeals={toggleDeals} onNewest={() => setSortBy('newest')} />
          )}
          <div className="cp-bar">
            <div className="cp-bar-title">
              {crumbs.length > 0 && (
                <div className="cp-crumbs">
                  {crumbs.map(c => <button key={c.id} type="button" onClick={() => pickCat(c.id)}>{c.name}</button>)}
                </div>
              )}
              <h2 key={heading}>{heading} <em>{filtered.length}</em></h2>
            </div>
            {roots.length > 0 && (
              <button
                type="button"
                className={`cp-mob-reyon${activeCatId != null ? ' is-on' : ''}`}
                onClick={() => setSheet('cats')}
                aria-label="Reyon filtresi"
              >
                <Ico.layers size={15} />
                <span>{activeCat ? activeCat.name : 'Reyonlar'}</span>
                <Ico.down size={14} />
              </button>
            )}
            <div className="cp-bar-tools">
              <div className="cp-sort">
                <button type="button" className={`cp-tool${sortBy !== 'default' ? ' is-on' : ''}`} onClick={() => setSortOpen(v => !v)} aria-expanded={sortOpen}>
                  <Ico.sort size={17} /> <span>{sortLabel}</span> <Ico.down size={15} />
                </button>
                {sortOpen && (
                  <>
                    <div className="cp-pop-scrim" onClick={() => setSortOpen(false)} />
                    <div className="cp-pop">{renderSorts(() => setSortOpen(false))}</div>
                  </>
                )}
              </div>
              <div className="cp-seg" role="group" aria-label="Görünüm">
                <button type="button" className={view === 'grid' ? 'is-on' : ''} onClick={() => setView('grid')} aria-label="Kart görünümü"><Ico.grid size={17} /></button>
                <button type="button" className={view === 'list' ? 'is-on' : ''} onClick={() => setView('list')} aria-label="Liste görünümü"><Ico.list size={17} /></button>
              </div>
            </div>
          </div>

          {chips.length > 0 && (
            <div ref={subsRef} className="cp-subs" role="group" aria-label={`${chipParent.name} alt reyonları`}>
              <button type="button" className={activeCatId === chipParent.id ? 'is-on' : ''} onClick={() => pickCat(chipParent.id)}>Tümü<em>{catCount.get(chipParent.id)}</em></button>
              {chips.map(c => (
                <button key={c.id} type="button" className={activeCatId === c.id ? 'is-on' : ''} onClick={() => pickCat(c.id)}>{c.name}<em>{catCount.get(c.id)}</em></button>
              ))}
            </div>
          )}

          {(brands.length > 0 || dealsOn || (activeCat && isMobileNow())) && (
            <div className="cp-active">
              {dealsOn && <button type="button" className="cp-pill cp-pill-deal" onClick={() => setOnlyDeals(false)}>Size özel <Ico.x size={13} /></button>}
              {activeCat && isMobileNow() && <button type="button" className="cp-pill cp-pill-cat" onClick={() => setCatId(null)}>{activeCat.name} <Ico.x size={13} /></button>}
              {brandList.filter(m => brands.includes(m.id)).map(m => (
                <button key={m.id} type="button" className="cp-pill" onClick={() => toggleBrand(m.id)}>{m.ad} <Ico.x size={13} /></button>
              ))}
              {hasFilter && <button type="button" className="cp-link" onClick={resetAll}>Tümünü temizle</button>}
            </div>
          )}

          {base.length === 0 ? (
            <div className="cp-empty">
              <div className="cp-empty-bag"><Ico.bag size={40} stroke={1.6} /></div>
              <h3>Henüz ürün yok</h3>
              <p>Ürünler eklendiğinde burada görünecek.</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="cp-empty">
              <div className="cp-empty-bag"><Ico.search size={38} stroke={1.6} /></div>
              <h3>{q ? <>“{search.trim()}” bulunamadı</> : 'Bu seçimde ürün yok'}</h3>
              <p>Yazımı kontrol edin ya da filtreleri temizleyin.</p>
              <button type="button" className="cp-btn cp-btn-red" onClick={resetAll}>Filtreleri temizle</button>
            </div>
          ) : (
            shown.map(s => (
              <section key={s.key} className="cp-section">
                {grouped && (
                  <h3 className="cp-sec-head">
                    <button type="button" onClick={() => s.cat && pickCat(s.cat.id)} disabled={!s.cat}>{s.cat ? s.cat.name : s.title}</button>
                    <em>{sections.find(x => x.key === s.key)?.items.length}</em>
                  </h3>
                )}
                {view === 'list' ? (
                  <div className="cp-rows">
                    {s.items.map((p, i) => {
                      const { list, isCustomList } = resolveActivePriceList(p, ozelFiyatlar, !!fiyatId);
                      return <ProductCard key={p.id} p={p} view="list" index={(s.offset + i) % PAGE} ozelList={list} isCustomList={isCustomList} defaultList={p.fiyatlar} cartQ={cart[p.id]} {...cardProps} />;
                    })}
                  </div>
                ) : (
                  <div className="cp-grid">
                    {s.items.map((p, i) => {
                      const { list, isCustomList } = resolveActivePriceList(p, ozelFiyatlar, !!fiyatId);
                      return <ProductCard key={p.id} p={p} view="grid" index={(s.offset + i) % PAGE} ozelList={list} isCustomList={isCustomList} defaultList={p.fiyatlar} cartQ={cart[p.id]} flipped={flipId === p.id} {...cardProps} />;
                    })}
                  </div>
                )}
              </section>
            ))
          )}

          {hasMore && <div className="cp-more"><span className="cp-spin" /> Ürünler yükleniyor…</div>}
          <div ref={sentinelRef} className="cp-sentinel" />
          {!hasMore && totalItems > PAGE && <p className="cp-end">Hepsi bu kadar · son yenileme {timeAgo(lastRefreshed)}</p>}
        </main>
      </div>

      {/* ===== Mobil: sepet özeti + yüzen alt menü ===== */}
      <div className={`cp-cartbar${cartCount > 0 && !showCart ? ' is-on' : ''}${dockHidden && !sheet ? ' is-low' : ''}`}>
        <button type="button" onClick={() => setShowCart(true)} tabIndex={cartCount > 0 ? 0 : -1}>
          <span className="cp-cartbar-ico"><Ico.basket size={20} /></span>
          <span className="cp-cartbar-txt"><b>Sepeti gör</b><small>{cartLines.filter(l => !l.missing).length} kalem</small></span>
          <b className="cp-cartbar-sum" key={cartSum.total}>{fmtNum(cartSum.total)} ₺</b>
        </button>
      </div>
      {(() => {
        // Kabartmalı yuva: aktif sekmenin altında yaylanarak kayan yükseltilmiş düğme (sepet ortadaki özel düğme)
        const dockOn = showCart ? 2 : showProfile ? 4 : sheet === 'cats' ? 1 : sheet === 'filters' ? 3 : 0;
        return (
          <nav className={`cp-dock${dockHidden && !sheet ? ' is-hidden' : ''}`} style={{ '--i': dockOn }} data-on={dockOn} aria-label="Hızlı menü">
            <i className="cp-dock-puck" aria-hidden="true" />
            <button type="button" className={dockOn === 0 ? 'is-on' : ''} aria-label="Ürünler" title="Ürünler" onClick={() => { setSheet(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><Ico.home /></button>
            <button type="button" className={dockOn === 1 ? 'is-on' : ''} aria-label="Reyonlar" title="Reyonlar" onClick={() => setSheet('cats')}><Ico.layers /></button>
            <button type="button" className={`cp-dock-main${showCart ? ' is-on' : ''}`} data-cart-target onClick={() => setShowCart(true)} aria-label="Sepetim" title="Sepetim">
              <Ico.basket size={24} />{cartCount > 0 && <i className="cp-badge">{cartCount}</i>}
            </button>
            <button type="button" className={dockOn === 3 ? 'is-on' : ''} aria-label="Sırala ve filtrele" title="Sırala ve filtrele" onClick={() => setSheet('filters')}>
              <Ico.sliders />{(sortBy !== 'default' || brands.length > 0) && <i className="cp-dock-dot" />}
            </button>
            <button type="button" className={dockOn === 4 ? 'is-on' : ''} aria-label="Hesabım" title="Hesabım" onClick={() => setShowProfile(true)}><Ico.user /></button>
          </nav>
        );
      })()}

      {sheet === 'scan' && (
        <Sheet title="Barkod oku" onClose={() => setSheet(null)}>
          <BarcodeScanner onRead={scan} onManual={() => scan('')} />
        </Sheet>
      )}
      {sheet === 'cats' && (
        <Sheet title="Reyonlar" onClose={() => setSheet(null)}>
          {(close) => (
            <div className="cp-catsheet">{renderCats(close, true)}</div>
          )}
        </Sheet>
      )}

      {sheet === 'filters' && (
        <Sheet title="Sırala ve filtrele" onClose={() => setSheet(null)}>
          {(close) => (
            <>
              <h3 className="cp-sheet-sub">Sıralama</h3>
              {renderSorts(close)}
              <h3 className="cp-sheet-sub">Görünüm</h3>
              <div className="cp-seg cp-seg-lg">
                <button type="button" className={view === 'grid' ? 'is-on' : ''} onClick={() => setView('grid')}><Ico.grid size={17} /> Kart</button>
                <button type="button" className={view === 'list' ? 'is-on' : ''} onClick={() => setView('list')}><Ico.list size={17} /> Liste</button>
              </div>
              {brandList.length > 0 && (<><h3 className="cp-sheet-sub">Markalar {brands.length > 0 && <button type="button" className="cp-link" onClick={() => setBrands([])}>temizle</button>}</h3>{renderBrands(0)}</>)}
              {currencies.length > 0 && (<><h3 className="cp-sheet-sub">Döviz kurları</h3>{renderRates()}</>)}
              <div className="cp-sheet-cta"><button type="button" className="cp-btn cp-btn-red cp-btn-block" onClick={close}>{filtered.length} ürünü göster</button></div>
            </>
          )}
        </Sheet>
      )}

      {detail && (() => {
        const p = productById.get(detail.id);
        if (!p) return null;
        const { list, isCustomList } = resolveActivePriceList(p, ozelFiyatlar, !!fiyatId);
        return (
          <Sheet title="Ürün künyesi" onClose={() => setDetail(null)}>
            <ProductDetail p={p} unitIdx={detail.unitIdx} ozelList={list} isCustomList={isCustomList} defaultList={p.fiyatlar} cartQ={cart[p.id]} {...cardProps} />
          </Sheet>
        );
      })()}

      {zoom && (
        <div className="cp-layer cp-layer-center cp-eanzoom" role="dialog" aria-modal="true" aria-label="Barkod">
          <div className="cp-scrim" onClick={() => setZoom(null)} />
          <div className="cp-dialog cp-ean-dialog">
            <p className="cp-ean-name">{zoom.name}</p>
            <Barcode code={zoom.code} unit={typeof window !== 'undefined' && window.innerWidth >= 440 ? 3 : 2} height={118} />
            <button type="button" className="cp-ean-code" data-copy={zoom.code} title="Kopyalamak için tıklayın">{zoom.code}</button>
            <p className="cp-ean-hint">Barkod okuyucunuz ekrandan okuyabiliyorsa buradan okutabilirsiniz.</p>
            <button type="button" className="cp-btn cp-btn-ghost" onClick={() => setZoom(null)} autoFocus>Kapat</button>
          </div>
        </div>
      )}

      {showCart && (
        <CartPanel
          customer={customer}
          siteName={siteName || 'Bostan'}
          siteSettings={siteSettings}
          lines={cartLines}
          sum={cartSum}
          onQty={onQty}
          onClose={() => setShowCart(false)}
          onSent={() => setCart({})}
          onBrowse={() => {}}
          notify={notify}
        />
      )}

      {showProfile && (
        <ProfilePanel
          customer={customer}
          discountText={discountText}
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
            <span className="cp-hand">Görüşmek üzere!</span>
            <h3>Çıkış yapılsın mı?</h3>
            <p>Fiyatlarınızı görmek için tekrar giriş yapmanız gerekecek.</p>
            <div className="cp-dialog-btns">
              <button type="button" className="cp-btn cp-btn-ghost" onClick={() => setShowLogout(false)}>Vazgeç</button>
              <button type="button" className="cp-btn cp-btn-red" onClick={onLogout} autoFocus>Çıkış yap</button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className={`cp-toast is-${toast.type}`} key={toast.id} role="status">
          {toast.type === 'ok' ? <Ico.check size={16} /> : <Ico.alert />} {toast.text}
        </div>
      )}
    </div>
  );
}
