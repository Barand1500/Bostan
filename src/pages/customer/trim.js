/*
 * Paket fotoğrafının "dolu" kısmını ölçer: beyaz zeminli fotoğrafta ürünün gerçek sınırları.
 * Böylece her ürün rafa tabanından oturur ve büyük/küçük boşluklu fotoğraflar aynı boyda görünür.
 *
 * Sonuç: { l, t, r, b } (0–1 arası kesirler), ar (genişlik / yükseklik), white (zemin beyaz mı).
 * Fotoğraf başka bir alan adından geliyorsa tarayıcı pikselleri okutmaz; o zaman null (düz gösterim).
 * Ölçüm 64 piksellik küçük kopyada, boşta (requestIdleCallback) yapılır ve tarayıcıda saklanır.
 */
const KEY = 'cp3_trim_v1';
const mem = new Map();
let stored = null;
let saveTimer = 0;

function store() {
  if (stored) return stored;
  try { stored = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { stored = {}; }
  return stored;
}

function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const s = store();
      const keys = Object.keys(s);
      if (keys.length > 4000) keys.slice(0, keys.length - 3000).forEach(k => { delete s[k]; });
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch { /* depolama dolu ya da kapalı */ }
  }, 900);
}

/** Daha önce ölçüldüyse sonucu (null dahil) döndürür; hiç ölçülmediyse undefined */
export function cachedTrim(url) {
  if (!url) return null;
  if (mem.has(url)) return mem.get(url);
  const s = store();
  if (Object.prototype.hasOwnProperty.call(s, url)) {
    mem.set(url, s[url]);
    return s[url];
  }
  return undefined;
}

function remember(url, box) {
  mem.set(url, box);
  store()[url] = box;
  persist();
}

const near = (d, i) => d[i + 3] < 24 || (d[i] > 236 && d[i + 1] > 236 && d[i + 2] > 236);

function analyze(img) {
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  if (!nw || !nh) return null;
  const S = 64;
  const k = S / Math.max(nw, nh);
  const w = Math.max(1, Math.round(nw * k));
  const h = Math.max(1, Math.round(nh * k));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data; // başka alan adındaki görselde SecurityError fırlatır
  const ar = nw / nh;
  // Köşeler beyaz değilse zemin renkli bir fotoğraftır: kırpma yapılmaz, çerçeveli fotoğraf gibi durur
  const corners = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + w - 1) * 4];
  if (corners.filter(i => near(d, i)).length < 3) return { l: 0, t: 0, r: 1, b: 1, ar, white: false };
  let l = w; let t = h; let r = -1; let b = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (near(d, (y * w + x) * 4)) continue;
      if (x < l) l = x;
      if (x > r) r = x;
      if (y < t) t = y;
      if (y > b) b = y;
    }
  }
  if (r < l || b < t) return null;
  const f = (n, m) => Math.round(Math.min(1, Math.max(0, n / m)) * 1000) / 1000;
  return { l: f(l - 0.5, w), t: f(t - 0.5, h), r: f(r + 1.5, w), b: f(b + 1.5, h), ar: Math.round(ar * 1000) / 1000, white: true };
}

const idle = typeof window !== 'undefined' && window.requestIdleCallback
  ? (fn) => window.requestIdleCallback(fn, { timeout: 600 })
  : (fn) => setTimeout(fn, 30);

/** Yüklenmiş görseli ölçer (boşta) ve sonucu done(box) ile bildirir */
export function measureTrim(img, done) {
  const url = img.currentSrc || img.src;
  const hit = cachedTrim(url);
  if (hit !== undefined) { done(hit); return; }
  idle(() => {
    let box;
    try { box = analyze(img); } catch { box = null; }
    remember(url, box);
    done(box);
  });
}

/** Ölçüme göre görselin yerleşimi (CSS değişkenleri); kırpılamayan görselde null */
export function trimStyle(box) {
  if (!box || !box.white) return null;
  const ch = Math.max(0.05, box.b - box.t);
  const cw = Math.max(0.05, box.r - box.l);
  return {
    '--ar': box.ar,
    '--ch': ch,
    '--ca': Math.round(((cw * box.ar) / ch) * 1000) / 1000,
    '--cx': Math.round(((box.l + box.r) / 2) * 1000) / 1000,
    '--cb': box.b,
  };
}
