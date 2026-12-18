// Logodan renk teması üretir (Tasarım 2.0).
// Logonun baskın tonunu (hue) bulur ve 60-30-10 kuralına uygun bir palet türetir:
//   %60 açık gri zemin, %30 beyaz kartlar + koyu yazı (sabit, CSS'te), %10 vurgu + halka renkleri (buradan).
// Logo yoksa veya okunamazsa Bostan yeşili kullanılır.

const FALLBACK = { h: 142, s: 0.72 };
const CACHE_KEY = 'lx-logo-theme';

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

// Logo değişti mi anlamak için kısa bir anahtar (base64 logolar çok uzun olabilir)
function logoKey(src) {
  if (!src) return '';
  let hash = 0;
  const step = Math.max(1, Math.floor(src.length / 400));
  for (let i = 0; i < src.length; i += step) hash = (hash * 31 + src.charCodeAt(i)) | 0;
  return `${src.length}:${hash}`;
}

/** Logoyu inceler: { hue: { h: 0-360, s: 0-1 } | null, transparent: bool } */
export function extractLogoHue(src) {
  return new Promise((resolve) => {
    if (!src) return resolve({ hue: null, transparent: false });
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
        let clear = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 128) { clear++; continue; } // şeffaf
          const p = rgbToHsl(data[i], data[i + 1], data[i + 2]);
          if (p.s < 0.25 || p.l < 0.12 || p.l > 0.92) continue; // gri / siyah / beyaz
          const bin = Math.floor(p.h / 10) % 36;
          bins[bin] += p.s;
          pixels.push({ ...p, bin });
        }
        // Kenar boşlukları şeffafsa logo "silüet" olarak kullanılabilir
        const transparent = clear / (size * size) > 0.08;
        if (pixels.length < 12) return resolve({ hue: null, transparent });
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
        resolve({ hue: { h: Math.round(h), s: sSum / n }, transparent });
      } catch {
        resolve({ hue: null, transparent: false }); // ör. başka domainden gelen görsel (CORS)
      }
    };
    img.onerror = () => resolve({ hue: null, transparent: false });
    img.src = src;
  });
}

// Halkaların ikinci ve üçüncü rengi için adaylar (tercih sırasıyla): mavi, pembe, yeşil, amber, mor.
// Logonun rengine çok yakın olanlar atlanır, böylece halkalar hep birbirinden ayrışır.
const RING_HUES = [210, 345, 135, 38, 265];
const hueDist = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };

/** Ton bilgisinden CSS değişkenleri üretir (açık zemin) */
export function buildTheme({ h, s } = FALLBACK) {
  const sat = Math.round(clamp(s * 100, 62, 85));
  // Canlı ton: halkalar, ikonlar, odak. Mavi/mor tonlar biraz açılır, sarılar koyulaşır.
  const L = (h >= 200 && h <= 290) ? 58 : (h >= 40 && h <= 75) ? 46 : 50;
  // Buton zemini: üstündeki beyaz yazı rahat okunsun diye daha koyu
  const strongL = (h >= 40 && h <= 200) ? 32 : 40;
  const [h2, h3] = RING_HUES.filter(x => hueDist(x, h) >= 50);
  return {
    '--lx-accent': `hsl(${h} ${sat}% ${L}%)`,
    '--lx-accent-strong': `hsl(${h} ${sat}% ${strongL}%)`,
    '--lx-accent-hover': `hsl(${h} ${sat}% ${strongL - 6}%)`,
    '--lx-accent-soft': `hsl(${h} ${sat}% ${L}% / .12)`,
    '--lx-accent-glow': `hsl(${h} ${sat}% ${L}% / .35)`,
    '--lx-ring-2': `hsl(${h2} 82% 58%)`,
    '--lx-ring-3': `hsl(${h3} 80% 62%)`,
  };
}

/**
 * Önbellekteki temayı hemen verir (ilk çizimde renk sıçraması olmasın).
 * Dönen değer: { vars: CSS değişkenleri, transparent: logo şeffaf mı }
 */
export function getCachedTheme(src) {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (c && c.key === logoKey(src)) return { vars: buildTheme(c.hue || FALLBACK), transparent: !!c.transparent };
  } catch { /* yoksay */ }
  return { vars: buildTheme(FALLBACK), transparent: false };
}

/** Logodan temayı hesaplar ve önbelleğe yazar */
export async function resolveLogoTheme(src) {
  const { hue, transparent } = await extractLogoHue(src);
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ key: logoKey(src), hue, transparent })); } catch { /* yoksay */ }
  return { vars: buildTheme(hue || FALLBACK), transparent };
}
