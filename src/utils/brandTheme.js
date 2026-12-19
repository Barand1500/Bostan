// Logodan marka rengi üretir.
// Logonun baskın tonunu (hue) bulur; tasarım dilindeki %10'luk vurgu rengi bu tondan çıkar.
// Siyah-beyaz bir logoda ya da logo yokken taze yeşil (Bostan) kullanılır.
// Böylece aynı arayüz manavda yeşil, fabrikada mavi, kuruyemişçide turuncu görünür.

const FALLBACK = { h: 142, s: 0.8 };
const CACHE_KEY = 'bx-brand-theme';
const INK = [0.055, 0.059, 0.047]; // #0e0f0c

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0));
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s, l };
}

function hslToRgb(h, s, l) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}

const channel = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

// Logo değişti mi anlamak için kısa bir anahtar (base64 logolar çok uzun olabilir)
function logoKey(src) {
  if (!src) return '';
  let hash = 0;
  const step = Math.max(1, Math.floor(src.length / 400));
  for (let i = 0; i < src.length; i += step) hash = (hash * 31 + src.charCodeAt(i)) | 0;
  return `${src.length}:${hash}`;
}

/** Logoyu inceler; baskın tonu döner: { h: 0-360, s: 0-1 } ya da renksizse null. */
export function extractLogoHue(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    if (!src.startsWith('data:')) img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 48;
        const canvas = document.createElement('canvas');
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        const bins = new Array(36).fill(0);
        const pixels = [];
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 128) continue; // şeffaf
          const p = rgbToHsl(data[i], data[i + 1], data[i + 2]);
          if (p.s < 0.25 || p.l < 0.12 || p.l > 0.92) continue; // gri / siyah / beyaz
          const bin = Math.floor(p.h / 10) % 36;
          bins[bin] += p.s;
          pixels.push({ ...p, bin });
        }
        if (pixels.length < 12) return resolve(null);
        const top = bins.indexOf(Math.max(...bins));
        // Seçilen dilim ve komşularındaki piksellerin dairesel ortalaması
        let x = 0, y = 0, sSum = 0, n = 0;
        for (const p of pixels) {
          const dist = Math.min(Math.abs(p.bin - top), 36 - Math.abs(p.bin - top));
          if (dist > 1) continue;
          const rad = (p.h * Math.PI) / 180;
          x += Math.cos(rad); y += Math.sin(rad); sSum += p.s; n++;
        }
        const h = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
        resolve({ h: Math.round(h), s: sSum / n });
      } catch {
        resolve(null); // ör. başka domainden gelen görsel (CORS)
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Tondan CSS değişkenleri üretir. Vurgunun üstündeki yazı (mürekkep ya da beyaz) kontrasta göre seçilir. */
export function buildTheme({ h, s } = FALLBACK) {
  const sat = clamp(s, 0.78, 0.92);
  // Mavi-mor tonlar biraz açılır; sarı-yeşiller parlak kalır
  const L = h >= 205 && h <= 285 ? 0.58 : 0.5;
  const lum = luminance(hslToRgb(h, sat, L));
  const onInk = contrast(lum, luminance(INK));
  const onWhite = contrast(lum, 1);
  const hsl = (sPct, lPct, a) => `hsl(${h} ${sPct}% ${lPct}%${a ? ` / ${a}` : ''})`;
  const satPct = Math.round(sat * 100);
  return {
    '--bx-accent': hsl(satPct, Math.round(L * 100)),
    '--bx-on-accent': onInk >= onWhite ? '#0e0f0c' : '#ffffff',
    '--bx-accent-deep': hsl(Math.min(satPct, 85), 27),
    '--bx-accent-soft': hsl(satPct, Math.round(L * 100), '.18'),
    '--bx-accent-glow': hsl(satPct, Math.round(L * 100), '.45'),
  };
}

/** Önbellekteki temayı hemen verir (ilk çizimde renk sıçraması olmasın). */
export function getCachedTheme(src) {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (c && c.key === logoKey(src)) return buildTheme(c.hue || FALLBACK);
  } catch { /* yoksay */ }
  return buildTheme(FALLBACK);
}

/** Logodan temayı hesaplar ve önbelleğe yazar. */
export async function resolveLogoTheme(src) {
  const hue = await extractLogoHue(src);
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ key: logoKey(src), hue })); } catch { /* yoksay */ }
  return buildTheme(hue || FALLBACK);
}

/** Temayı sayfanın kök elemanına yazar; tüm ekranlar aynı rengi kullanır. */
export function applyTheme(vars) {
  const style = document.documentElement.style;
  for (const [k, v] of Object.entries(vars)) style.setProperty(k, v);
}
