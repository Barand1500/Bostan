import { fmtNum } from '../pricing';
import { ean13Bars, isEan13 } from '../../../utils/ean13';
import { code128Bars } from '../../../utils/code128';

/*
 * 3D mağazanın bütün çizimleri (canvas): raf etiketi, künye kartı, tabelalar, ahşap, zemin, ürün kesimi.
 * Renkler müşteri ekranının jetonlarıyla aynı: indigo vurgu, turuncu indirim, kırmızı yalnızca "Stokta Yok".
 */
export const C = {
  ink: '#121a3e', ink2: '#2c3560', mute: '#5b6485', mute2: '#8c94b3', line: '#e1e6f4', tint: '#eef2fe', wall: '#f4f6fc',
  acc: '#4f63e0', accDeep: '#2f3fb8', deal: '#ea580c', dealDeep: '#c2410c', dealSoft: '#fff1e7', ok: '#16a34a', bad: '#d92d20',
};
export const FONT = '"Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
export const font = (w, px) => `${w} ${px}px ${FONT}`;

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function rr(ctx, x, y, w, h, r) {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

/** Sığmayan metni "…" ile kısaltır */
export function fitText(ctx, text, max) {
  const s = String(text || '');
  if (ctx.measureText(s).width <= max) return s;
  let lo = 0;
  let hi = s.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ctx.measureText(`${s.slice(0, mid).trimEnd()}…`).width <= max) lo = mid; else hi = mid - 1;
  }
  return `${s.slice(0, lo).trimEnd()}…`;
}

/**
 * Satıra sığmayan tek kelimeyi parçalar ("AYCA&OZISIK&ERSOZ"): sığan en uzun baştan, mümkünse & / - . gibi
 * bir işaretin arkasından; yoksa harf sınırından.
 */
function splitLong(ctx, w, max) {
  const out = [];
  let rest = w;
  while (rest.length > 1 && ctx.measureText(rest).width > max) {
    let cut = 1;
    while (cut < rest.length - 1 && ctx.measureText(rest.slice(0, cut + 1)).width <= max) cut++;
    const sign = /^.*[&/\-.,+_]/.exec(rest.slice(0, cut));
    if (sign && sign[0].length >= 3) cut = sign[0].length;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest) out.push(rest);
  return out;
}

/** Kelime kelime satırlara böler (sığmayan uzun kelime de bölünür); son satır sığmazsa kısaltılır */
export function wrapText(ctx, text, max, lines) {
  // glue: kelimenin devamı (araya boşluk girmez)
  const toks = [];
  for (const w of String(text || '').split(/\s+/).filter(Boolean)) {
    splitLong(ctx, w, max).forEach((t, k) => toks.push({ t, glue: k > 0 }));
  }
  const join = (list) => list.map((x, j) => (j && !x.glue ? ' ' : '') + x.t).join('');
  const out = [];
  let cur = '';
  for (let i = 0; i < toks.length; i++) {
    const { t, glue } = toks[i];
    const next = cur ? (glue ? cur + t : `${cur} ${t}`) : t;
    if (ctx.measureText(next).width <= max || !cur) { cur = next; continue; }
    out.push(cur);
    cur = t;
    if (out.length === lines - 1) { cur = join(toks.slice(i)); break; }
  }
  if (cur) out.push(cur);
  return out.slice(0, lines).map((l, i, a) => (i === a.length - 1 ? fitText(ctx, l, max) : l));
}

/** Yazıyı kutuya sığacak en büyük puntoyla yazar */
function fitFont(ctx, text, weight, maxPx, minPx, maxW) {
  let px = maxPx;
  ctx.font = font(weight, px);
  while (px > minPx && ctx.measureText(text).width > maxW) { px -= 2; ctx.font = font(weight, px); }
  return px;
}

const money = (n, sym = '₺') => `${fmtNum(n)} ${sym}`;

/* ---------- Doku çizimleri ---------- */

/** Açık meşe raf tahtası (boyuna tekrarlanır) */
export function woodCanvas() {
  const c = makeCanvas(1024, 64);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, '#efdcbb');
  g.addColorStop(1, '#e3c79c');
  x.fillStyle = g;
  x.fillRect(0, 0, 1024, 64);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 46; i++) {
    const y = rnd() * 64;
    x.strokeStyle = `rgba(150, 102, 48, ${0.05 + rnd() * 0.11})`;
    x.lineWidth = 0.6 + rnd() * 1.6;
    x.beginPath();
    for (let px = 0; px <= 1024; px += 16) x.lineTo(px, y + Math.sin(px / (60 + rnd() * 40) + i) * (1.5 + rnd() * 2));
    x.stroke();
  }
  return c;
}

/** Açık renk zemin karosu; 1 karo = 1 m, doku 4 × 4 karo */
export function floorCanvas() {
  const c = makeCanvas(1024, 1024);
  const x = c.getContext('2d');
  let seed = 3;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      // hafif krem karo: göz almaz, beyaz rafları ve ürünleri öne çıkarır
      const v = 236 + Math.round(rnd() * 4);
      x.fillStyle = `rgb(${v}, ${v - 8}, ${v - 21})`;
      x.fillRect(i * 256, j * 256, 256, 256);
    }
  }
  for (let k = 0; k < 9000; k++) {
    x.fillStyle = `rgba(120, 110, 95, ${rnd() * 0.05})`;
    x.fillRect(rnd() * 1024, rnd() * 1024, 2, 2);
  }
  x.fillStyle = '#d8cdb9';
  for (let i = 0; i <= 4; i++) {
    x.fillRect(i * 256 - 2, 0, 4, 1024);
    x.fillRect(0, i * 256 - 2, 1024, 4);
  }
  return c;
}

/** Dış meydan: açık taş */
export function stoneCanvas() {
  const c = makeCanvas(512, 512);
  const x = c.getContext('2d');
  x.fillStyle = '#e9e6df';
  x.fillRect(0, 0, 512, 512);
  let seed = 5;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 8; j++) {
      const off = j % 2 ? 64 : 0;
      const v = 226 + Math.round(rnd() * 10);
      x.fillStyle = `rgb(${v}, ${v - 2}, ${v - 7})`;
      x.fillRect(i * 128 + off + 2, j * 64 + 2, 124, 60);
      x.fillRect(i * 128 + off - 512 + 2, j * 64 + 2, 124, 60);
    }
  }
  return c;
}

/** Rafın arka paneli: beyaz, ince delikli */
export function panelCanvas() {
  const c = makeCanvas(256, 256);
  const x = c.getContext('2d');
  x.fillStyle = '#fbfcfe';
  x.fillRect(0, 0, 256, 256);
  x.fillStyle = 'rgba(18, 26, 62, 0.07)';
  for (let i = 8; i < 256; i += 16) for (let j = 8; j < 256; j += 16) { x.beginPath(); x.arc(i, j, 1.8, 0, Math.PI * 2); x.fill(); }
  return c;
}

/** Gökyüzü: dışarıdan bakınca açık, ferah */
export function skyCanvas() {
  const c = makeCanvas(8, 512);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#bcd2fb');
  g.addColorStop(0.45, '#dfe9fd');
  g.addColorStop(0.62, '#f7f9ff');
  g.addColorStop(1, '#f1eee8');
  x.fillStyle = g;
  x.fillRect(0, 0, 8, 512);
  return c;
}

/** Ürün altındaki yumuşak gölge */
export function shadowCanvas() {
  const c = makeCanvas(128, 64);
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 32, 2, 64, 32, 62);
  g.addColorStop(0, 'rgba(18, 26, 62, 0.42)');
  g.addColorStop(0.55, 'rgba(18, 26, 62, 0.14)');
  g.addColorStop(1, 'rgba(18, 26, 62, 0)');
  x.fillStyle = g;
  x.save();
  x.scale(1, 0.5);
  x.fillRect(0, 0, 128, 128);
  x.restore();
  return c;
}

/** Yerde hedef halkası (yere tıklayınca / dokununca) */
export function ringCanvas() {
  const c = makeCanvas(128, 128);
  const x = c.getContext('2d');
  x.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  x.lineWidth = 10;
  x.beginPath(); x.arc(64, 64, 50, 0, Math.PI * 2); x.stroke();
  x.strokeStyle = C.acc;
  x.lineWidth = 5;
  x.beginPath(); x.arc(64, 64, 50, 0, Math.PI * 2); x.stroke();
  x.fillStyle = 'rgba(79, 99, 224, 0.18)';
  x.beginPath(); x.arc(64, 64, 46, 0, Math.PI * 2); x.fill();
  return c;
}

/** Yol tarifi şeridi: indigo bant, üstünde beyaz oklar (v boyunca tekrarlanır) */
export function routeCanvas() {
  const c = makeCanvas(64, 128);
  const x = c.getContext('2d');
  x.fillStyle = C.acc;
  rr(x, 4, 0, 56, 128, 0);
  x.fill();
  x.fillStyle = 'rgba(255, 255, 255, 0.18)';
  x.fillRect(4, 0, 6, 128);
  x.fillRect(54, 0, 6, 128);
  x.strokeStyle = '#fff';
  x.lineWidth = 9;
  x.lineCap = 'round';
  x.lineJoin = 'round';
  x.beginPath();
  x.moveTo(16, 82); x.lineTo(32, 56); x.lineTo(48, 82);
  x.stroke();
  return c;
}

/** Üstüne gelinen ürünün çerçevesi */
export function frameCanvas() {
  const c = makeCanvas(256, 320);
  const x = c.getContext('2d');
  x.shadowColor = 'rgba(79, 99, 224, 0.75)';
  x.shadowBlur = 18;
  x.strokeStyle = C.acc;
  x.lineWidth = 9;
  rr(x, 16, 16, 224, 288, 30);
  x.stroke();
  return c;
}

/** Sepet sepeti teli: şeffaf zeminde ızgara */
export function wireCanvas() {
  const c = makeCanvas(256, 256);
  const x = c.getContext('2d');
  x.strokeStyle = '#ffffff';
  x.lineWidth = 7;
  for (let i = 0; i <= 256; i += 32) {
    x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 256); x.stroke();
    x.beginPath(); x.moveTo(0, i); x.lineTo(256, i); x.stroke();
  }
  return c;
}

/* ---------- Tabelalar ---------- */

/** Koridorun üstündeki asılı tabela: numara + reyon adı + ürün sayısı */
export function signCanvas({ num, name, count }) {
  const W = 1024;
  const H = 300;
  const c = makeCanvas(W, H);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, C.acc);
  g.addColorStop(1, C.accDeep);
  x.fillStyle = g;
  rr(x, 0, 0, W, H, 46);
  x.fill();
  x.fillStyle = 'rgba(255, 255, 255, 0.10)';
  rr(x, 10, 10, W - 20, H - 20, 38);
  x.fill();
  // numara
  x.fillStyle = '#fff';
  x.beginPath(); x.arc(150, H / 2, 98, 0, Math.PI * 2); x.fill();
  x.fillStyle = C.accDeep;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  fitFont(x, String(num), 800, 110, 60, 160);
  x.fillText(String(num), 150, H / 2 + 6);
  // ad
  x.textAlign = 'left';
  x.fillStyle = '#fff';
  const px = fitFont(x, name, 800, 104, 46, W - 310);
  x.fillText(fitText(x, name, W - 310), 280, count != null ? H / 2 - 22 : H / 2 + 4);
  if (count != null) {
    x.font = font(650, Math.min(46, px * 0.55));
    x.fillStyle = 'rgba(255, 255, 255, 0.78)';
    x.fillText(`${count} ürün`, 282, H / 2 + 62);
  }
  return c;
}

/** Raf ucu (koridora bakan yan): dikey reyon adı. short: alt yarıda marka logoları var (decor.js), ad üst yarıya sığar */
export function endcapCanvas({ num, name, short = false }) {
  const W = 256;
  const H = 1024;
  const c = makeCanvas(W, H);
  const x = c.getContext('2d');
  x.fillStyle = C.acc;
  x.fillRect(0, 0, W, H);
  x.fillStyle = 'rgba(255, 255, 255, 0.12)';
  x.fillRect(0, 0, W, 14);
  x.fillStyle = '#fff';
  x.beginPath(); x.arc(W / 2, 130, 82, 0, Math.PI * 2); x.fill();
  x.fillStyle = C.accDeep;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  fitFont(x, String(num), 800, 96, 50, 130);
  x.fillText(String(num), W / 2, 136);
  const len = short ? 290 : 700;
  x.save();
  x.translate(W / 2 + 6, short ? 396 : 610);
  x.rotate(-Math.PI / 2);
  x.fillStyle = '#fff';
  fitFont(x, name, 800, short ? 84 : 96, short ? 34 : 40, len);
  x.fillText(fitText(x, name, len), 0, 0);
  x.restore();
  if (short) {
    x.fillStyle = 'rgba(255, 255, 255, 0.22)';
    x.fillRect(46, 566, W - 92, 3);
  }
  return c;
}

/** Raf başlığı: alt reyon adı */
export function topperCanvas(name) {
  const c = makeCanvas(1024, 112);
  const x = c.getContext('2d');
  x.fillStyle = C.tint;
  x.fillRect(0, 0, 1024, 112);
  x.fillStyle = C.acc;
  x.fillRect(0, 104, 1024, 8);
  x.fillStyle = C.accDeep;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  fitFont(x, name, 800, 64, 34, 960);
  x.fillText(fitText(x, name, 960), 512, 54);
  return c;
}

/** Düz yazılı bant (cephe tabelası, kasa) */
export function bandCanvas(text, { sub = '', w = 2048, h = 320, logo = null, light = false } = {}) {
  // light: beyaz bant, indigo yazı (indigo zeminin üstünde, örn. elektrikli kurye aracı)
  const c = makeCanvas(w, h);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, light ? '#ffffff' : C.acc);
  g.addColorStop(1, light ? '#eef1fd' : C.accDeep);
  x.fillStyle = g;
  rr(x, 0, 0, w, h, h * 0.22);
  x.fill();
  let left = h * 0.34;
  if (logo !== false) {
    const s = h * 0.66;
    x.fillStyle = light ? C.tint : '#fff';
    rr(x, left, (h - s) / 2, s, s, s * 0.26);
    x.fill();
    if (logo && logo.width) {
      const k = Math.min((s * 0.78) / logo.width, (s * 0.78) / logo.height);
      x.drawImage(logo, left + (s - logo.width * k) / 2, (h - logo.height * k) / 2, logo.width * k, logo.height * k);
    } else {
      x.fillStyle = C.acc;
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.font = font(800, s * 0.56);
      x.fillText((String(text).trim().charAt(0) || 'B').toLocaleUpperCase('tr-TR'), left + s / 2, h / 2 + s * 0.04);
    }
    left += s + h * 0.26;
  }
  x.textAlign = 'left';
  x.textBaseline = 'middle';
  x.fillStyle = light ? C.accDeep : '#fff';
  const maxW = w - left - h * 0.3;
  fitFont(x, text, 800, h * 0.46, h * 0.2, maxW);
  x.fillText(fitText(x, text, maxW), left, sub ? h * 0.4 : h / 2 + h * 0.02);
  if (sub) {
    x.font = font(650, h * 0.17);
    x.fillStyle = light ? C.mute : 'rgba(255, 255, 255, 0.8)';
    x.fillText(fitText(x, sub, maxW), left + 2, h * 0.73);
  }
  return c;
}

/** Reyon panosunun tuval boyu (genişlik 1024): reyon sayısına göre */
export function directoryHeight(n) {
  const cols = n > 30 ? 3 : n > 12 ? 2 : 1;
  return Math.max(520, 210 + Math.ceil(n / cols) * 52 + 40);
}

/** Girişteki reyon panosu: numara ve ad, sütun sütun */
export function directoryCanvas(aisles, siteName) {
  const cols = aisles.length > 30 ? 3 : aisles.length > 12 ? 2 : 1;
  const perCol = Math.ceil(aisles.length / cols);
  const W = 1024;
  const rowH = 52;
  const H = directoryHeight(aisles.length);
  const c = makeCanvas(W, H);
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  rr(x, 0, 0, W, H, 40);
  x.fill();
  x.fillStyle = C.acc;
  rr(x, 0, 0, W, 150, 40);
  x.fill();
  x.fillRect(0, 110, W, 40);
  x.fillStyle = '#fff';
  x.textBaseline = 'middle';
  x.font = font(800, 62);
  x.fillText('Reyonlar', 56, 64);
  x.font = font(650, 30);
  x.fillStyle = 'rgba(255, 255, 255, 0.8)';
  x.fillText(fitText(x, siteName || '', W - 120), 58, 116);
  const colW = (W - 80) / cols;
  aisles.forEach((a, i) => {
    const col = Math.floor(i / perCol);
    const row = i % perCol;
    const px = 40 + col * colW;
    const py = 200 + row * rowH;
    x.fillStyle = C.tint;
    x.beginPath(); x.arc(px + 24, py, 21, 0, Math.PI * 2); x.fill();
    x.fillStyle = C.accDeep;
    x.textAlign = 'center';
    x.font = font(800, 21);
    x.fillText(String(a.num), px + 24, py + 1);
    x.textAlign = 'left';
    x.fillStyle = C.ink;
    x.font = font(700, 27);
    x.fillText(fitText(x, a.label, colW - 70), px + 58, py + 1);
  });
  return c;
}

/* ---------- Raf etiketi (atlas hücresi) ---------- */

export const LABEL = { w: 384, h: 92 };

/**
 * Raf etiketi, patronun kurallarıyla: ad (yazıldığı gibi) → birim; fiyatta eski fiyat üstte (çizili), yeni fiyat
 * altta; altında "%1 KDV dahil". İndirimde solda turuncu şerit ve oran. Stokta yoksa fiyatın yerinde kırmızı yazı.
 */
export function drawLabel(ctx, ox, oy, info) {
  const { w, h } = LABEL;
  ctx.save();
  ctx.translate(ox, oy);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#ffffff';
  rr(ctx, 2, 2, w - 4, h - 4, 10);
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 2;
  ctx.stroke();
  let left = 16;
  if (info.deal && !info.out) {
    ctx.fillStyle = C.deal;
    rr(ctx, 2, 2, 12, h - 4, 6);
    ctx.fill();
    ctx.fillRect(8, 2, 6, h - 4);
    left = 24;
  }
  const rightW = 150;
  const nameW = w - left - rightW - 14;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = C.ink;
  ctx.font = font(750, 19);
  const lines = wrapText(ctx, info.name, nameW, 2);
  lines.forEach((l, i) => ctx.fillText(l, left, 30 + i * 22));
  ctx.font = font(650, 15);
  ctx.fillStyle = C.mute;
  const unitY = lines.length > 1 ? 80 : 60;
  let ux = left;
  if (info.deal && !info.out) {
    const t = info.deal;
    ctx.font = font(800, 15);
    const tw = ctx.measureText(t).width + 14;
    ctx.fillStyle = C.deal;
    rr(ctx, ux, unitY - 15, tw, 20, 6);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(t, ux + 7, unitY);
    ux += tw + 8;
    ctx.font = font(650, 15);
    ctx.fillStyle = C.mute;
  }
  ctx.fillText(fitText(ctx, info.unit || '', left + nameW - ux), ux, unitY);

  // fiyat bölümü
  const rx = w - 14;
  ctx.textAlign = 'right';
  if (info.out) {
    ctx.fillStyle = C.bad;
    ctx.font = font(800, 21);
    ctx.fillText('Stokta Yok', rx, 54);
  } else {
    if (info.crossed != null) {
      ctx.font = font(650, 15);
      ctx.fillStyle = C.mute2;
      const t = money(info.crossed, info.sym);
      ctx.fillText(t, rx, 22);
      const tw = ctx.measureText(t).width;
      ctx.strokeStyle = C.mute2;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(rx - tw, 17); ctx.lineTo(rx, 17); ctx.stroke();
    }
    ctx.fillStyle = C.ink;
    const priceY = info.crossed != null ? 52 : 46;
    const txt = money(info.price, info.sym);
    let px = 30;
    ctx.font = font(800, px);
    while (px > 18 && ctx.measureText(txt).width > rightW) { px -= 1; ctx.font = font(800, px); }
    ctx.fillText(txt, rx, priceY);
    if (info.kdv) {
      ctx.font = font(650, 13.5);
      ctx.fillStyle = C.mute;
      ctx.fillText(info.kdv, rx, h - 14);
    }
  }
  ctx.restore();
}

/* ---------- Ürün görseli: beyaz zemini kenardan silip ürünü rafa dikme ---------- */

/**
 * Görselde gösterilecek bir şey var mı? Tamamen saydam ya da tek düz renk (yer tutucu, bozuk yükleme,
 * boş çerçeve) olan görsel elde ve rafta düz bir dikdörtgen olarak görünürdü; böyleleri ayıklanır.
 */
function isBlank(d, N) {
  let n = 0;
  let lo = 255;
  let hi = 0;
  let sum = 0;
  let sq = 0;
  const step = Math.max(1, Math.floor(N / 4096));
  for (let i = 0; i < N; i += step) {
    const o = i * 4;
    if (d[o + 3] < 28) continue;
    n++;
    for (let ch = 0; ch < 3; ch++) { const v = d[o + ch]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const l = 0.299 * d[o] + 0.587 * d[o + 1] + 0.114 * d[o + 2];
    sum += l;
    sq += l * l;
  }
  if (n < Math.ceil(N / step) * 0.02) return true;
  const mean = sum / n;
  const sd = Math.sqrt(Math.max(0, sq / n - mean * mean));
  return hi - lo < 24 && sd < 4;
}

/*
 * Ürün fotoğrafının arka planını kaldırır; ürünün kendisine dokunmamak önceliklidir.
 *   1. Kenarlar zaten şeffafsa (kesilmiş PNG): görselin kendi şeffaflığı kullanılır.
 *   2. Arka plan rengi ve gürültüsü kenar şeridinden ölçülür. Arka plan düz ve açık değilse (sahne, renkli zemin)
 *      fotoğraf kesilmez, köşeleri yuvarlatılmış kart olarak kalır.
 *   3. Kenardan içeri doldurma yalnız arka plan rengine çok yakın pikselleri siler ve bir renk geçişine
 *      (ürünün çizgisine) gelince durur; beyaz teneke, şişe, poşet yenmez.
 *   4. Doldurma yine de ürünün içine sızdıysa: satırda ve sütunda ürünün iki yanında kalan silinmiş pikseller geri konur.
 *   5. Sonuç şüpheliyse (ürün neredeyse tamamen silindiyse) fotoğraf kesilmeden kart olarak kalır.
 * Dönen: { canvas, w, h, avg } (avg: ürünün ortalama rengi); görsel boş ya da tek renkse null (raf kolisi kullanılır)
 */
export function cutout(img, maxDim = 256) {
  // Boyutu olmayan görsel (ör. width/height'sız SVG) 8 piksele sıkışmasın: kare çizilir
  const nw = img.naturalWidth || img.width || maxDim;
  const nh = img.naturalHeight || img.height || maxDim;
  const k = Math.min(1, maxDim / Math.max(nw, nh));
  const w = Math.max(8, Math.round(nw * k));
  const h = Math.max(8, Math.round(nh * k));
  const c = makeCanvas(w, h);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, w, h);
  let data;
  try { data = x.getImageData(0, 0, w, h); } catch { return null; }
  const d = data.data;
  const N = w * h;
  if (isBlank(d, N)) return null;

  // Kenar şeridi (2 piksel)
  const ring = [];
  for (let b = 0; b < 2; b++) {
    for (let i = 0; i < w; i++) ring.push(b * w + i, (h - 1 - b) * w + i);
    for (let j = 2; j < h - 2; j++) ring.push(j * w + b, j * w + w - 1 - b);
  }
  const clear = ring.filter(i => d[i * 4 + 3] < 28).length;

  const removed = new Uint8Array(N);
  if (clear / ring.length > 0.6) {
    // 1. Zaten kesilmiş görsel
    for (let i = 0; i < N; i++) if (d[i * 4 + 3] < 28) removed[i] = 1;
    return finish();
  }

  // 2. Arka plan rengi: kenardaki opak piksellerin ortancası
  const solid = ring.filter(i => d[i * 4 + 3] >= 28);
  const mid = (ch) => { const a = solid.map(i => d[i * 4 + ch]).sort((p, q) => p - q); return a[a.length >> 1] ?? 255; };
  const br = mid(0);
  const bgc = mid(1);
  const bb = mid(2);
  const dist = (i) => Math.max(Math.abs(d[i * 4] - br), Math.abs(d[i * 4 + 1] - bgc), Math.abs(d[i * 4 + 2] - bb));
  let near = 0;
  let noise = 0;
  for (const i of solid) { const v = dist(i); if (v <= 16) { near++; noise += v; } }
  const uniform = solid.length ? near / solid.length : 0;
  noise = near ? noise / near : 0;
  const light = 0.299 * br + 0.587 * bgc + 0.114 * bb;
  if (light < 212 || uniform < 0.72) return asCard();

  // 3. Renk geçişi (Sobel, parlaklık üzerinden)
  const L = new Float32Array(N);
  for (let i = 0; i < N; i++) L[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  const grad = new Float32Array(N);
  for (let y = 1; y < h - 1; y++) {
    for (let px = 1; px < w - 1; px++) {
      const i = y * w + px;
      const gx = (L[i - w + 1] + 2 * L[i + 1] + L[i + w + 1]) - (L[i - w - 1] + 2 * L[i - 1] + L[i + w - 1]);
      const gy = (L[i + w - 1] + 2 * L[i + w] + L[i + w + 1]) - (L[i - w - 1] + 2 * L[i - w] + L[i - w + 1]);
      grad[i] = Math.abs(gx) + Math.abs(gy);
    }
  }
  // Zemin ne kadar temizse eşikler o kadar hassas: temiz stüdyo beyazında ürünün en silik çizgisinde bile durulur
  const T = Math.max(5, Math.min(14, noise * 2.5 + 4));
  const G = Math.max(14, Math.min(40, 12 + noise * 9));
  const removable = (i) => d[i * 4 + 3] < 28 || (dist(i) <= T && grad[i] < G);
  const q = new Int32Array(N);
  let qh = 0;
  let qt = 0;
  const seed = (i) => { if (!removed[i] && removable(i)) { removed[i] = 1; q[qt++] = i; } };
  ring.forEach(seed);
  while (qh < qt) {
    const i = q[qh++];
    const px = i % w;
    if (px > 0) seed(i - 1);
    if (px < w - 1) seed(i + 1);
    if (i >= w) seed(i - w);
    if (i < N - w) seed(i + w);
  }

  // 4. Sızıntıyı geri al: satırda ürünün iki yanı arasında kalan ve o sütunda ürünün üst ucunun altındaki silinmiş
  //    pikseller ürüne aittir (şişe boynunun yanı, poşetin çukur üst kenarı, iki ürün arası boşluk geri gelmez)
  const rowA = new Int32Array(h).fill(w);
  const rowB = new Int32Array(h).fill(-1);
  const colA = new Int32Array(w).fill(h);
  let kept = 0;
  for (let i = 0; i < N; i++) {
    if (removed[i]) continue;
    kept++;
    const px = i % w;
    const py = (i - px) / w;
    if (px < rowA[py]) rowA[py] = px;
    if (px > rowB[py]) rowB[py] = px;
    if (py < colA[px]) colA[px] = py;
  }
  // 5. Neredeyse hepsi silindiyse kesim güvenilmez
  if (kept < N * 0.05) return asCard();
  for (let i = 0; i < N; i++) {
    if (!removed[i] || d[i * 4 + 3] < 28) continue;
    const px = i % w;
    const py = (i - px) / w;
    if (px > rowA[py] && px < rowB[py] && py > colA[px]) removed[i] = 0;
  }
  // Kenarda kalan, arka plana çok yakın ince hale (yalnız ölçülen arka plan rengine göre)
  const trim = [];
  for (let i = 0; i < N; i++) {
    if (removed[i]) continue;
    const px = i % w;
    const edge = (px > 0 && removed[i - 1]) || (px < w - 1 && removed[i + 1]) || (i >= w && removed[i - w]) || (i < N - w && removed[i + w]);
    if (edge && dist(i) <= T * 1.6) trim.push(i);
  }
  trim.forEach(i => { removed[i] = 1; });
  return finish();

  function finish() {
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let cnt = 0;
    for (let i = 0; i < N; i++) {
      if (removed[i]) { d[i * 4 + 3] = 0; continue; }
      const px = i % w;
      const py = (i - px) / w;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
      if ((i & 3) === 0) { sr += d[i * 4]; sg += d[i * 4 + 1]; sb += d[i * 4 + 2]; cnt++; }
    }
    if (maxX < minX || maxY < minY) return null;
    x.putImageData(data, 0, 0);
    const tw = maxX - minX + 1;
    const th = maxY - minY + 1;
    const out = makeCanvas(tw, th);
    // işlemci belleğinde: paket şekli (shapeOf) ve baskın renk (dominantColor) piksel okur; ekran kartından geri okuma yavaş
    out.getContext('2d', { willReadFrequently: true }).drawImage(c, minX, minY, tw, th, 0, 0, tw, th);
    const avg = cnt ? [Math.round(sr / cnt), Math.round(sg / cnt), Math.round(sb / cnt)] : [200, 205, 220];
    return { canvas: out, w: tw, h: th, avg };
  }

  // Kesilmeyen fotoğraf: olduğu gibi, köşeleri yuvarlatılmış, ince çerçeveli kart
  function asCard() {
    const out = makeCanvas(w, h);
    const o = out.getContext('2d', { willReadFrequently: true });
    const r = Math.round(Math.min(w, h) * 0.07);
    o.save();
    o.beginPath();
    o.roundRect(0.5, 0.5, w - 1, h - 1, r);
    o.clip();
    o.drawImage(img, 0, 0, w, h);
    o.restore();
    o.strokeStyle = 'rgba(18, 26, 62, 0.16)';
    o.lineWidth = Math.max(1, Math.round(Math.min(w, h) / 120));
    o.beginPath();
    o.roundRect(0.5, 0.5, w - 1, h - 1, r);
    o.stroke();
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let cnt = 0;
    for (let i = 0; i < N; i += 4) { sr += d[i * 4]; sg += d[i * 4 + 1]; sb += d[i * 4 + 2]; cnt++; }
    return { canvas: out, w, h, avg: [Math.round(sr / cnt), Math.round(sg / cnt), Math.round(sb / cnt)] };
  }
}

/** Kesilmiş görseli hücreye oturtur: alta ve ortaya hizalı, oranı korunur */
export function drawFitted(ctx, src, cx, cy, cw, ch, pad = 4) {
  const k = Math.min((cw - pad * 2) / src.width, (ch - pad * 2) / src.height);
  const dw = src.width * k;
  const dh = src.height * k;
  ctx.drawImage(src, cx + (cw - dw) / 2, cy + ch - pad - dh, dw, dh);
}

/** Görseli olmayan ürün: üstünde adı yazan koli (ya da ayara göre elma çizimi) */
export function drawCarton(ctx, cx, cy, cw, ch, name, hue, kind = 'kutu') {
  ctx.save();
  ctx.translate(cx, cy);
  if (kind === 'elma') {
    const r = Math.min(cw, ch) * 0.32;
    const mx = cw / 2;
    const my = ch - r - 6;
    ctx.fillStyle = '#e5484d';
    ctx.beginPath(); ctx.arc(mx - r * 0.42, my, r * 0.8, 0, Math.PI * 2); ctx.arc(mx + r * 0.42, my, r * 0.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.beginPath(); ctx.ellipse(mx - r * 0.55, my - r * 0.3, r * 0.18, r * 0.32, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a4b25'; ctx.lineWidth = Math.max(2, r * 0.12);
    ctx.beginPath(); ctx.moveTo(mx, my - r * 0.6); ctx.lineTo(mx + r * 0.1, my - r * 1.05); ctx.stroke();
    ctx.fillStyle = '#3fa34d';
    ctx.beginPath(); ctx.ellipse(mx + r * 0.38, my - r * 0.98, r * 0.32, r * 0.16, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return [229, 72, 77];
  }
  const bw = cw * 0.86;
  const bh = ch * 0.74;
  const bx = (cw - bw) / 2;
  const by = ch - bh - 4;
  const col = `hsl(${hue}, 46%, 80%)`;
  const dark = `hsl(${hue}, 40%, 62%)`;
  ctx.fillStyle = col;
  rr(ctx, bx, by, bw, bh, 8);
  ctx.fill();
  ctx.fillStyle = dark;
  ctx.fillRect(bx + bw * 0.42, by, bw * 0.16, bh * 0.24);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  rr(ctx, bx + bw * 0.1, by + bh * 0.34, bw * 0.8, bh * 0.52, 6);
  ctx.fill();
  ctx.fillStyle = C.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fs = Math.max(9, Math.round(bw * 0.1));
  ctx.font = font(800, fs);
  const lines = wrapText(ctx, name, bw * 0.72, 3);
  const top = by + bh * 0.6 - ((lines.length - 1) * fs * 1.15) / 2;
  lines.forEach((l, i) => ctx.fillText(l, bx + bw / 2, top + i * fs * 1.15));
  ctx.restore();
  const hsl = (h, s, l) => {
    const a = s * Math.min(l, 1 - l);
    const f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    return [f(0), f(8), f(4)];
  };
  return hsl(hue, 0.46, 0.8);
}

export const nameHue = (name) => [...String(name || '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 360;

/* ---------- Künye: ürünün arka etiketi ---------- */

/**
 * Ürün elde çevrilince arkasında künye: ad, patronun sırasıyla satırlar (kod, barkod, koli çarpanı, gramaj,
 * KDV oranı, hariç, dahil, indirim, net fiyat, stok) ve bilet koçanında barkod çizimi.
 * İndirim turuncu, net fiyat (indirim yoksa KDV dahil) yeşil, stok mavi bantta (kartın künyesiyle aynı).
 */
export function kunyeCanvas({ name, rows, barcode }) {
  const W = 560;
  const rowH = 50;
  const head = 150;
  const stub = barcode ? 190 : 24;
  const H = head + rows.length * rowH + stub + 26;
  const c = makeCanvas(W, H);
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  rr(x, 0, 0, W, H, 34);
  x.fill();
  x.strokeStyle = C.line;
  x.lineWidth = 3;
  rr(x, 1.5, 1.5, W - 3, H - 3, 33);
  x.stroke();
  x.fillStyle = C.ink;
  x.font = font(800, 31);
  x.textBaseline = 'alphabetic';
  const lines = wrapText(x, name, W - 64, 2);
  lines.forEach((l, i) => x.fillText(l, 32, 58 + i * 38));
  x.font = font(700, 18);
  x.fillStyle = C.acc;
  x.fillText('KÜNYE', 33, lines.length > 1 ? 136 : 100);

  rows.forEach((r, i) => {
    const y = head + i * rowH;
    const band = r.deal ? C.deal : r.final ? C.ok : r.stock ? C.acc : null;
    if (band) {
      x.fillStyle = band;
      rr(x, 18, y + 4, W - 36, rowH - 8, 12);
      x.fill();
    } else if (i > 0) {
      x.fillStyle = C.line;
      x.fillRect(32, y, W - 64, 2);
    }
    x.textBaseline = 'middle';
    x.textAlign = 'left';
    x.font = font(650, 21);
    x.fillStyle = band ? 'rgba(255, 255, 255, 0.9)' : C.mute;
    x.fillText(r.label, 34, y + rowH / 2 + 1);
    x.textAlign = 'right';
    x.font = font(800, 23);
    x.fillStyle = band ? '#fff' : C.ink;
    const v = `${r.pct ? `${r.pct}  ` : ''}${r.v}${r.per && r.per !== 'adet' ? ` /${r.per}` : ''}`;
    x.fillText(fitText(x, v, W - 260), W - 34, y + rowH / 2 + 1);
  });
  x.textAlign = 'left';

  if (barcode) {
    const y0 = head + rows.length * rowH + 16;
    // delikli çizgi ve kenar çentikleri (bilet koçanı)
    x.strokeStyle = C.line;
    x.lineWidth = 3;
    x.setLineDash([10, 9]);
    x.beginPath(); x.moveTo(30, y0); x.lineTo(W - 30, y0); x.stroke();
    x.setLineDash([]);
    x.globalCompositeOperation = 'destination-out';
    x.beginPath(); x.arc(0, y0, 16, 0, Math.PI * 2); x.arc(W, y0, 16, 0, Math.PI * 2); x.fill();
    x.globalCompositeOperation = 'source-over';
    drawBarcode(x, barcode, 60, y0 + 26, W - 120, 108);
  }
  return c;
}

/** Barkod çizimi: geçerli EAN-13 ise EAN-13 (rakamlar altta), değilse Code 128 */
export function drawBarcode(x, code, bx, by, bw, bh) {
  const s = String(code || '').trim();
  const ean = isEan13(s);
  const data = ean ? { bars: ean13Bars(s), modules: 95 } : code128Bars(s);
  if (!data) return;
  const unit = bw / (data.modules + 18);
  const left = bx + unit * 9;
  x.fillStyle = C.ink;
  data.bars.forEach(b => x.fillRect(left + b.x * unit, by, Math.max(1, b.w * unit), bh - 30));
  x.font = font(700, 22);
  x.textAlign = 'center';
  x.textBaseline = 'alphabetic';
  x.fillText(s, bx + bw / 2, by + bh);
  x.textAlign = 'left';
}

/* ---------- Dekor (decor.js): mağaza adı, afişler, LED pano, fırsat adası, karşılama ---------- */

/** Rengi beyaza doğru açar: [r, g, b] → css */
const soften = (rgb, k) => `rgb(${rgb.map(v => Math.round(v + (255 - v) * k)).join(', ')})`;

/** Görseli kutunun ortasına oturtur, altına yumuşak gölge düşer */
function drawCentered(ctx, src, bx, by, bw, bh, shadow = true) {
  const k = Math.min(bw / src.width, bh / src.height);
  const dw = src.width * k;
  const dh = src.height * k;
  const dx = bx + (bw - dw) / 2;
  const dy = by + (bh - dh) / 2;
  if (shadow) {
    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, 1);
    g.addColorStop(0, 'rgba(18, 26, 62, 0.22)');
    g.addColorStop(1, 'rgba(18, 26, 62, 0)');
    ctx.save();
    ctx.translate(bx + bw / 2, dy + dh - 2);
    ctx.scale(dw * 0.52, Math.max(6, dh * 0.07));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.drawImage(src, dx, dy, dw, dh);
}

/** Yuvarlak köşeli etiket; dönen genişlik */
function pill(ctx, x, y, text, { bg, fg, px, padX, h, border = null }) {
  ctx.font = font(800, px);
  const w = ctx.measureText(text).width + padX * 2;
  ctx.fillStyle = bg;
  rr(ctx, x, y, w, h, h / 2);
  ctx.fill();
  if (border) { ctx.strokeStyle = border; ctx.lineWidth = Math.max(1, px / 9); ctx.stroke(); }
  ctx.fillStyle = fg;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, x + padX, y + h / 2 + px * 0.04);
  return w;
}

/**
 * Mağaza adı: ışıklı kanal harfler (şeffaf zemin, hafif indigo hale), solda logo karesi.
 * Tuval genişliği yazıya göre; dönen { canvas, letter } (letter: harf yüksekliğinin tuval yüksekliğine oranı).
 */
export function nameSignCanvas(text, { logo = null } = {}) {
  const H = 360;
  const name = String(text || '').trim() || 'Bostan';
  const tile = 232;
  const gap = 64;
  const pad = 72;
  const m = makeCanvas(8, 8).getContext('2d');
  let px = 196;
  m.font = font(800, px);
  const room = 2048 - pad * 2 - tile - gap;
  const tw0 = m.measureText(name).width;
  if (tw0 > room) px = Math.max(80, Math.floor(px * (room / tw0)));
  m.font = font(800, px);
  const tw = m.measureText(name).width;
  const W = Math.min(2048, Math.ceil(pad * 2 + tile + gap + tw));
  const c = makeCanvas(W, H);
  const x = c.getContext('2d');
  const cy = H / 2;

  // Logo karesi: beyaz akrilik, altta indigo kalınlık
  const lx = pad;
  const ly = cy - tile / 2;
  x.save();
  x.shadowColor = 'rgba(79, 99, 224, 0.45)';
  x.shadowBlur = 40;
  x.fillStyle = '#c7cff6';
  rr(x, lx, ly + 10, tile, tile, 54);
  x.fill();
  x.restore();
  x.fillStyle = '#9eabef';
  rr(x, lx, ly + 10, tile, tile, 54);
  x.fill();
  const lg = x.createLinearGradient(0, ly, 0, ly + tile);
  lg.addColorStop(0, '#ffffff');
  lg.addColorStop(1, '#eef1fd');
  x.fillStyle = lg;
  rr(x, lx, ly, tile, tile, 54);
  x.fill();
  if (logo && logo.width) {
    const k = Math.min((tile * 0.7) / logo.width, (tile * 0.7) / logo.height);
    x.drawImage(logo, lx + (tile - logo.width * k) / 2, ly + (tile - logo.height * k) / 2, logo.width * k, logo.height * k);
  } else {
    x.fillStyle = C.acc;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.font = font(800, tile * 0.58);
    x.fillText(name.charAt(0).toLocaleUpperCase('tr-TR'), lx + tile / 2, cy + tile * 0.04);
  }

  // Harfler: hale, kalınlık (aşağıdan bakılınca görünen yan yüz), ışıklı yüz
  const tx = lx + tile + gap;
  const ty = cy + px * 0.02;
  x.textAlign = 'left';
  x.textBaseline = 'middle';
  x.font = font(800, px);
  x.save();
  x.shadowColor = 'rgba(79, 99, 224, 0.6)';
  x.shadowBlur = 44;
  x.fillStyle = C.accDeep;
  x.fillText(name, tx, ty + 6);
  x.restore();
  for (let i = 9; i >= 1; i--) {
    x.fillStyle = i > 5 ? '#1c2678' : '#27339c';
    x.fillText(name, tx + i * 0.25, ty + i * 1.15);
  }
  const g = x.createLinearGradient(0, ty - px * 0.42, 0, ty + px * 0.42);
  g.addColorStop(0, '#8a99f8');
  g.addColorStop(0.55, C.acc);
  g.addColorStop(1, '#4356d6');
  x.fillStyle = g;
  x.fillText(name, tx, ty);
  x.lineWidth = 2.5;
  x.strokeStyle = 'rgba(255, 255, 255, 0.5)';
  x.strokeText(name, tx, ty);
  return { canvas: c, letter: (px * 0.74) / H };
}

export const POSTER = { w: 288, h: 404 };

const BADGE = {
  indirim: (it) => ({ text: `%${it.pct} İndirim`, bg: C.deal, fg: '#fff' }),
  yeni: () => ({ text: 'Yeni', bg: C.acc, fg: '#fff' }),
  fiyat: () => ({ text: 'Fiyatı Güncellendi', bg: '#fff', fg: C.accDeep }),
  az: () => ({ text: 'Stokta Az', bg: C.ink2, fg: '#fff' }),
};

/**
 * Duvar afişi (atlas hücresi): üstte görsel paneli ve rozet; altta marka, ad (verideki gibi), fiyat.
 * it: highlights öğesi { kind, name, brand, price, old, pct, sym, unit } · img: kesilmiş görsel { canvas, avg } ya da tuval ya da null
 */
export function drawPoster(ctx, ox, oy, w, h, it, img) {
  const s = w / POSTER.w;
  ctx.save();
  ctx.translate(ox, oy);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  const pad = 14 * s;
  const ph = h * 0.58;
  const avg = img?.avg || [206, 214, 240];
  const g = ctx.createLinearGradient(0, pad, 0, pad + ph);
  g.addColorStop(0, soften(avg, 0.9));
  g.addColorStop(1, soften(avg, 0.76));
  ctx.fillStyle = g;
  rr(ctx, pad, pad, w - pad * 2, ph, 16 * s);
  ctx.fill();
  const src = img?.canvas || img;
  if (src && src.width) drawCentered(ctx, src, pad + 26 * s, pad + 46 * s, w - pad * 2 - 52 * s, ph - 62 * s);
  else drawCarton(ctx, pad + 40 * s, pad + 40 * s, w - pad * 2 - 80 * s, ph - 60 * s, it.name, nameHue(it.name), 'kutu');
  // Stüdyo'da elle seçilen sıradan ürün (kind 'urun'): rozet yok, uydurma etiket konmaz
  const bf = it.kind === 'urun' ? null : (BADGE[it.kind] || BADGE.yeni);
  if (bf) {
    const b = bf(it);
    pill(ctx, pad + 12 * s, pad + 12 * s, b.text, { bg: b.bg, fg: b.fg, px: 15 * s, padX: 12 * s, h: 30 * s, border: b.bg === '#fff' ? 'rgba(47, 63, 184, 0.25)' : null });
  }

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  let y = pad + ph + 27 * s;
  const tw = w - pad * 2 - 4 * s;
  if (it.brand) {
    ctx.font = font(700, 13 * s);
    ctx.fillStyle = C.mute;
    ctx.fillText(fitText(ctx, it.brand, tw), pad + 2 * s, y);
    y += 21 * s;
  }
  ctx.font = font(800, 18.5 * s);
  ctx.fillStyle = C.ink;
  const lines = wrapText(ctx, it.name, tw, 2);
  lines.forEach((l, i) => ctx.fillText(l, pad + 2 * s, y + i * 23 * s));

  // Fiyat: eski fiyat üstte çizili, yeni fiyat altta büyük
  const by = h - pad - 2 * s;
  const deal = it.kind === 'indirim';
  ctx.font = font(800, 31 * s);
  ctx.fillStyle = deal ? C.deal : C.ink;
  const pt = money(it.price, it.sym);
  ctx.fillText(fitText(ctx, pt, tw), pad + 2 * s, by);
  if (deal && it.old) {
    ctx.font = font(650, 15 * s);
    ctx.fillStyle = C.mute2;
    const ot = money(it.old, it.sym);
    const oy2 = by - 36 * s;
    ctx.fillText(ot, pad + 3 * s, oy2);
    const ow = ctx.measureText(ot).width;
    ctx.strokeStyle = C.mute2;
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath(); ctx.moveTo(pad + 2 * s, oy2 - 5 * s); ctx.lineTo(pad + 4 * s + ow, oy2 - 5 * s); ctx.stroke();
  }
  if (it.unit) {
    ctx.font = font(650, 13 * s);
    ctx.fillStyle = C.mute;
    ctx.textAlign = 'right';
    ctx.fillText(fitText(ctx, it.unit, w * 0.4), w - pad - 2 * s, deal && it.old ? by - 36 * s : by - 38 * s);
  }
  ctx.restore();
}

/** Marka afişi (öne çıkan ürün azsa): logo, marka adı, ürün sayısı, reyon */
export function drawBrandPoster(ctx, ox, oy, w, h, { brand, count, aisle }, logo) {
  const s = w / POSTER.w;
  ctx.save();
  ctx.translate(ox, oy);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  const pad = 14 * s;
  const ph = h * 0.53;
  ctx.fillStyle = C.tint;
  rr(ctx, pad, pad, w - pad * 2, ph, 16 * s);
  ctx.fill();
  const src = logo?.canvas || logo;
  if (src && src.width) drawCentered(ctx, src, pad + 40 * s, pad + 40 * s, w - pad * 2 - 80 * s, ph - 80 * s, false);
  else {
    ctx.fillStyle = C.acc;
    ctx.beginPath(); ctx.arc(w / 2, pad + ph / 2, 62 * s, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = font(800, 64 * s);
    ctx.fillText(String(brand).trim().charAt(0).toLocaleUpperCase('tr-TR'), w / 2, pad + ph / 2 + 3 * s);
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const tw = w - pad * 2 - 4 * s;
  ctx.font = font(700, 13 * s);
  ctx.fillStyle = C.acc;
  ctx.fillText('Marka', pad + 2 * s, pad + ph + 30 * s);
  ctx.font = font(800, 25 * s);
  ctx.fillStyle = C.ink;
  wrapText(ctx, brand, tw, 2).forEach((l, i) => ctx.fillText(l, pad + 2 * s, pad + ph + 60 * s + i * 29 * s));
  ctx.font = font(650, 15 * s);
  ctx.fillStyle = C.mute;
  ctx.fillText(`${count} ürün`, pad + 2 * s, h - pad - 50 * s);
  if (aisle) {
    ctx.font = font(750, 14 * s);
    ctx.fillStyle = C.accDeep;
    ctx.fillText(fitText(ctx, `Reyon ${aisle.num} · ${aisle.label}`, tw), pad + 2 * s, h - pad - 18 * s);
  }
  ctx.restore();
}

/** Reyon afişi (öne çıkan ürün azsa): numara, ad, ürün sayısı, reyondan dört ürün */
export function drawAislePoster(ctx, ox, oy, w, h, { num, label, count }, imgs = []) {
  const s = w / POSTER.w;
  ctx.save();
  ctx.translate(ox, oy);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  const pad = 14 * s;
  const ph = h * 0.53;
  ctx.fillStyle = C.tint;
  rr(ctx, pad, pad, w - pad * 2, ph, 16 * s);
  ctx.fill();
  const list = imgs.filter(Boolean).slice(0, 4);
  const cw = (w - pad * 2 - 36 * s) / 2;
  const ch = (ph - 36 * s) / 2;
  list.forEach((im, i) => {
    const cx = pad + 12 * s + (i % 2) * (cw + 12 * s);
    const cy = pad + 12 * s + Math.floor(i / 2) * (ch + 12 * s);
    ctx.fillStyle = '#fff';
    rr(ctx, cx, cy, cw, ch, 12 * s);
    ctx.fill();
    drawCentered(ctx, im.canvas || im, cx + 10 * s, cy + 10 * s, cw - 20 * s, ch - 20 * s, false);
  });
  ctx.fillStyle = C.acc;
  ctx.beginPath(); ctx.arc(w - pad - 30 * s, pad + 30 * s, 22 * s, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  fitFont(ctx, String(num), 800, Math.round(22 * s), 10, 34 * s);
  ctx.fillText(String(num), w - pad - 30 * s, pad + 31 * s);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const tw = w - pad * 2 - 4 * s;
  ctx.font = font(700, 13 * s);
  ctx.fillStyle = C.acc;
  ctx.fillText(`Reyon ${num}`, pad + 2 * s, pad + ph + 30 * s);
  ctx.font = font(800, 25 * s);
  ctx.fillStyle = C.ink;
  wrapText(ctx, label, tw, 2).forEach((l, i) => ctx.fillText(l, pad + 2 * s, pad + ph + 60 * s + i * 29 * s));
  ctx.font = font(650, 15 * s);
  ctx.fillStyle = C.mute;
  ctx.fillText(`${count} ürün`, pad + 2 * s, h - pad - 50 * s);
  ctx.font = font(750, 14 * s);
  ctx.fillStyle = C.accDeep;
  ctx.fillText('Oraya yürü', pad + 2 * s, h - pad - 18 * s);
  ctx.restore();
}

/** Afişin arkasındaki yumuşak duvar gölgesi */
export function softRectCanvas() {
  const c = makeCanvas(128, 160);
  const x = c.getContext('2d');
  // Şekil tuvalin dışında çizilir, yalnız bulanık gölgesi içeri düşer (filter desteklemeyen tarayıcılarda da çalışır)
  x.shadowColor = 'rgba(18, 26, 62, 0.5)';
  x.shadowBlur = 20;
  x.shadowOffsetX = 1000;
  x.fillStyle = '#000';
  rr(x, 26 - 1000, 26, 76, 108, 6);
  x.fill();
  return c;
}

/** Yerde yuvarlak temas gölgesi */
export function blobCanvas() {
  const c = makeCanvas(128, 128);
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(18, 26, 62, 0.34)');
  g.addColorStop(0.6, 'rgba(18, 26, 62, 0.12)');
  g.addColorStop(1, 'rgba(18, 26, 62, 0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  return c;
}

/** Üstüne gelinen tabela, afiş, ürün: indigo ışıltılı çerçeve (en-boy oranına göre) */
export function glowCanvas(aspect) {
  const H = aspect >= 1 ? 256 : 512;
  const W = Math.round(H * aspect);
  const m = 34;
  const c = makeCanvas(W + m * 2, H + m * 2);
  const x = c.getContext('2d');
  x.shadowColor = 'rgba(79, 99, 224, 0.9)';
  x.shadowBlur = 24;
  x.strokeStyle = C.acc;
  x.lineWidth = 9;
  rr(x, m - 4, m - 4, W + 8, H + 8, Math.min(W, H) * 0.08);
  x.stroke();
  return { canvas: c, margin: m / H };
}

/**
 * LED pano yazısı: tuvalin her pikseli bir LED. Parçalar ({ text, color } ya da { gap }) yan yana yazılır,
 * sonra kenarlar keskinleştirilir (yarım yanan LED olmaz). Dönen: yazının genişliği.
 */
export function drawLedText(ctx, x0, rows, parts, maxW) {
  ctx.font = font(800, Math.round(rows * 0.7));
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const base = Math.round(rows * 0.76);
  let px = x0;
  for (const p of parts) {
    if (p.gap) { px += p.gap; continue; }
    const t = maxW ? fitText(ctx, p.text, Math.max(10, x0 + maxW - px)) : p.text;
    ctx.fillStyle = p.color;
    ctx.fillText(t, px, base);
    px += ctx.measureText(t).width;
    if (maxW && px >= x0 + maxW) break;
  }
  const w = Math.ceil(px - x0);
  if (w > 0) {
    const d = ctx.getImageData(x0, 0, w, rows);
    const a = d.data;
    for (let i = 3; i < a.length; i += 4) a[i] = a[i] > 96 ? 255 : 0;
    ctx.putImageData(d, x0, 0);
  }
  return w;
}

/** Kasadaki yürüyen bant: koyu kauçuk, enine ince kabartılar (v boyunca tekrarlanır) */
export function beltCanvas() {
  const c = makeCanvas(64, 128);
  const x = c.getContext('2d');
  x.fillStyle = '#2a2e3b';
  x.fillRect(0, 0, 64, 128);
  for (let y = 0; y < 128; y += 16) {
    x.fillStyle = 'rgba(255, 255, 255, 0.06)';
    x.fillRect(0, y, 64, 3);
    x.fillStyle = 'rgba(0, 0, 0, 0.25)';
    x.fillRect(0, y + 3, 64, 2);
  }
  return c;
}

/** Plastik market sepeti duvarı: delikli ızgara (şeffaf delikler), üstte dolu kenar */
export function basketCanvas() {
  const c = makeCanvas(128, 128);
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.fillRect(0, 0, 128, 128);
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 4; j++) {
      rr(x, 8 + i * 20, 34 + j * 22, 13, 15, 4);
      x.fill();
    }
  }
  x.globalCompositeOperation = 'source-over';
  return c;
}

/** Fırsat adasının başlığı: turuncu pano, beyaz yazı */
export function dealHeaderCanvas(title, sub) {
  const W = 768;
  const H = 360;
  const c = makeCanvas(W, H);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#f97316');
  g.addColorStop(1, C.dealDeep);
  x.fillStyle = g;
  rr(x, 0, 0, W, H, 56);
  x.fill();
  x.fillStyle = 'rgba(255, 255, 255, 0.12)';
  rr(x, 14, 14, W - 28, H - 28, 44);
  x.fill();
  x.fillStyle = '#fff';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  fitFont(x, title, 800, 112, 50, W - 90);
  x.fillText(fitText(x, title, W - 90), W / 2, sub ? H * 0.42 : H / 2);
  if (sub) {
    x.font = font(700, 50);
    x.fillStyle = 'rgba(255, 255, 255, 0.9)';
    x.fillText(fitText(x, sub, W - 100), W / 2, H * 0.74);
  }
  return c;
}

/** Fırsat adasında ürünün önündeki fiyat kartı: turuncu oran, fiyat */
export function drawDealTag(ctx, ox, oy, w, h, it) {
  ctx.save();
  ctx.translate(ox, oy);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#fff';
  rr(ctx, 2, 2, w - 4, h - 4, 12);
  ctx.fill();
  let left = 14;
  if (it.kind === 'indirim') {
    ctx.fillStyle = C.deal;
    rr(ctx, 2, 2, h * 0.98, h - 4, 12);
    ctx.fill();
    ctx.fillRect(h * 0.6, 2, h * 0.4, h - 4);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    fitFont(ctx, `%${it.pct}`, 800, Math.round(h * 0.4), 14, h * 0.86);
    ctx.fillText(`%${it.pct}`, h * 0.5, h / 2 + 2);
    left = h + 10;
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = C.ink;
  const t = money(it.price, it.sym);
  fitFont(ctx, t, 800, Math.round(h * 0.4), 12, w - left - 10);
  ctx.fillText(t, left, h / 2 + 2);
  ctx.restore();
}

/** Girişte yerdeki karşılama yazısı (zemine yapışık; şeffaf zemin, yazının üstü mağazanın içine bakar) */
export function welcomeCanvas(siteName) {
  const W = 1024;
  const H = 360;
  const c = makeCanvas(W, H);
  const x = c.getContext('2d');
  x.strokeStyle = 'rgba(79, 99, 224, 0.5)';
  x.lineWidth = 6;
  rr(x, 8, 8, W - 16, H - 16, 64);
  x.stroke();
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillStyle = 'rgba(79, 99, 224, 0.86)';
  fitFont(x, 'Hoş geldiniz', 800, 136, 60, W - 160);
  x.fillText('Hoş geldiniz', W / 2, siteName ? H * 0.44 : H / 2);
  if (siteName) {
    x.font = font(700, 50);
    x.fillStyle = 'rgba(47, 63, 184, 0.62)';
    x.fillText(fitText(x, siteName, W - 200), W / 2, H * 0.75);
  }
  return c;
}

/** Duvardaki marka şeridinin karesi: beyaz zemin, ortada logo */
export function drawBrandTile(ctx, ox, oy, w, h, logo, name) {
  ctx.save();
  ctx.translate(ox, oy);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#fff';
  rr(ctx, 2, 2, w - 4, h - 4, 18);
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 3;
  ctx.stroke();
  const src = logo?.canvas || logo;
  if (src && src.width) drawCentered(ctx, src, w * 0.14, h * 0.16, w * 0.72, h * 0.68, false);
  else {
    ctx.fillStyle = C.ink2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    fitFont(ctx, name, 800, Math.round(h * 0.3), 14, w * 0.8);
    ctx.fillText(fitText(ctx, name, w * 0.8), w / 2, h / 2 + 2);
  }
  ctx.restore();
}

/* ---------- Ayarlar > 3D Mağaza: tema zeminleri ve gökyüzü ---------- */

const hexRgb = (h) => { const n = parseInt(String(h || '#eee6da').slice(1), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = (c, a = 1) => `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${a})`;
// k > 0 beyaza açar, k < 0 koyulaştırır
const shade = (c, k) => c.map(v => Math.max(0, Math.min(255, k >= 0 ? v + (255 - v) * k : v * (1 + k))));
const mixRgb = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const seeded = (s) => { let seed = s; return () => (seed = (seed * 16807) % 2147483647) / 2147483647; };
const lum = (c) => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;

/** Kenarlardan taşan yumuşak lekeyi karşı kenarda da çizer (doku dikişsiz tekrarlansın); kenara doğru aynı renkte söner */
function wrapBlob(x, S, cx, cy, r, c, a) {
  for (const ox of [-S, 0, S]) {
    for (const oy of [-S, 0, S]) {
      const px = cx + ox;
      const py = cy + oy;
      if (px + r < 0 || px - r > S || py + r < 0 || py - r > S) continue;
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, rgba(c, a));
      g.addColorStop(1, rgba(c, 0));
      x.fillStyle = g;
      x.fillRect(px - r, py - r, r * 2, r * 2);
    }
  }
}

function grain(x, S, base, n, seed, alpha = 0.05) {
  const rnd = seeded(seed);
  const dk = shade(base, -0.45);
  const lt = shade(base, 0.6);
  for (let k = 0; k < n; k++) {
    x.fillStyle = rgba(rnd() < 0.6 ? dk : lt, rnd() * alpha);
    x.fillRect(rnd() * S, rnd() * S, 2, 2);
  }
}

/** Karo: 1 m'lik iri seramik, ince derz; doku 4 × 4 karo */
function floorKaro(x, S, base) {
  const rnd = seeded(3);
  const T = S / 4;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      x.fillStyle = rgba(shade(base, (rnd() - 0.5) * 0.035));
      x.fillRect(i * T, j * T, T, T);
      // karonun üstünde çok hafif parlaklık geçişi
      const g = x.createLinearGradient(i * T, j * T, (i + 1) * T, (j + 1) * T);
      g.addColorStop(0, 'rgba(255, 255, 255, 0.05)');
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      x.fillStyle = g;
      x.fillRect(i * T, j * T, T, T);
    }
  }
  grain(x, S, base, 9000, 11, 0.05);
  x.fillStyle = rgba(shade(base, -0.09));
  for (let i = 0; i <= 4; i++) {
    x.fillRect(i * T - 2, 0, 4, S);
    x.fillRect(0, i * T - 2, S, 4);
  }
}

/** Ahşap parke: koridor boyunca uzanan 16 cm'lik tahtalar, şaşırtmalı ekler, ince damar */
function floorParke(x, S, base) {
  const rnd = seeded(17);
  const rows = 24;
  const h = S / rows;
  const dark = lum(base) < 0.45;
  const vein = shade(base, dark ? -0.4 : -0.3);
  const joint = shade(base, dark ? -0.45 : -0.32);
  for (let r = 0; r < rows; r++) {
    const y = r * h;
    let at = rnd() * S;
    const end = at + S;
    while (at < end - 1) {
      // sıra sonunda kısacık parça kalmasın: kalan az ise bu tahta sona kadar uzar
      let len = S * (0.3 + rnd() * 0.3);
      if (end - at - len < S * 0.2) len = end - at;
      const tone = shade(mixRgb(base, [196, 142, 92], (rnd() - 0.5) * 0.12), (rnd() - 0.5) * 0.14);
      for (const ox of [0, -S]) {
        const px = at + ox;
        if (px > S || px + len < 0) continue;
        x.fillStyle = rgba(tone);
        x.fillRect(px, y, len, h);
        x.save();
        x.beginPath();
        x.rect(px, y, len, h);
        x.clip();
        const lines = 5 + Math.floor(rnd() * 4);
        for (let k = 0; k < lines; k++) {
          const ly = y + rnd() * h;
          const amp = 0.4 + rnd() * 1.3;
          const wl = 40 + rnd() * 90;
          const ph = rnd() * 6;
          x.strokeStyle = rgba(vein, 0.05 + rnd() * 0.09);
          x.lineWidth = 0.6 + rnd() * 1.2;
          x.beginPath();
          for (let q = 0; q <= len; q += 12) x.lineTo(px + q, ly + Math.sin(q / wl + ph) * amp);
          x.stroke();
        }
        // ara sıra küçük budak
        if (rnd() < 0.25) {
          const kx = px + 20 + rnd() * Math.max(1, len - 40);
          const ky = y + h * (0.3 + rnd() * 0.4);
          x.fillStyle = rgba(vein, 0.16);
          x.beginPath();
          x.ellipse(kx, ky, 5 + rnd() * 5, 1.6 + rnd() * 1.4, 0, 0, Math.PI * 2);
          x.fill();
        }
        x.restore();
        // tahta ucu
        x.fillStyle = rgba(joint, 0.55);
        x.fillRect(px + len - 1, y, 1.5, h);
      }
      at += len;
    }
    // tahtalar arası ince gölge ve üst kenarda parıltı
    x.fillStyle = rgba(joint, 0.5);
    x.fillRect(0, y, S, 1.4);
    x.fillStyle = 'rgba(255, 255, 255, 0.07)';
    x.fillRect(0, y + 1.4, S, 1.2);
  }
  grain(x, S, base, 4000, 23, 0.04);
}

/** Cilalı beton: yumuşak bulut lekeleri, ince agrega, 2 m'de bir kesim derzi */
function floorBeton(x, S, base) {
  const rnd = seeded(29);
  x.fillStyle = rgba(base);
  x.fillRect(0, 0, S, S);
  for (let k = 0; k < 70; k++) {
    const r = 70 + rnd() * 220;
    const c = shade(base, (rnd() - 0.5) * 0.36);
    wrapBlob(x, S, rnd() * S, rnd() * S, r, c, 0.36);
  }
  grain(x, S, base, 16000, 31, 0.1);
  const rnd2 = seeded(37);
  for (let k = 0; k < 900; k++) {
    x.fillStyle = rgba(shade(base, rnd2() < 0.5 ? -0.25 : 0.3), 0.2 + rnd2() * 0.25);
    x.beginPath();
    x.arc(rnd2() * S, rnd2() * S, 0.6 + rnd2() * 1.4, 0, Math.PI * 2);
    x.fill();
  }
  const cut = shade(base, -0.16);
  for (const p of [0, S / 2]) {
    x.fillStyle = rgba(cut, 0.75);
    x.fillRect(p - 1, 0, 2, S);
    x.fillRect(0, p - 1, S, 2);
    x.fillStyle = 'rgba(255, 255, 255, 0.18)';
    x.fillRect(p + 1, 0, 1, S);
    x.fillRect(0, p + 1, S, 1);
  }
}

/** Mozaik (terrazzo) karo: 50 cm'lik karolarda mermer kırıkları; renkler zemin renginden türer */
function floorMozaik(x, S, base) {
  const rnd = seeded(41);
  const n = 8;
  const T = S / n;
  const chips = [
    [shade(base, -0.3), 0.5], [shade(base, -0.17), 0.7], [shade(base, 0.5), 0.85],
    [mixRgb(base, [176, 132, 104], 0.45), 0.55], [mixRgb(base, [128, 134, 146], 0.45), 0.5],
  ];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const x0 = i * T;
      const y0 = j * T;
      x.fillStyle = rgba(shade(base, (rnd() - 0.5) * 0.03));
      x.fillRect(x0, y0, T, T);
      for (let k = 0; k < 85; k++) {
        const [c, a] = chips[Math.floor(rnd() * chips.length)];
        const cx = x0 + 3 + rnd() * (T - 6);
        const cy = y0 + 3 + rnd() * (T - 6);
        const r = 1.2 + rnd() * rnd() * 5.5;
        const sides = 3 + Math.floor(rnd() * 3);
        const rot = rnd() * 6;
        x.fillStyle = rgba(c, a * (0.75 + rnd() * 0.25));
        x.beginPath();
        for (let s = 0; s < sides; s++) {
          const ang = rot + (s / sides) * Math.PI * 2;
          const rr2 = r * (0.65 + rnd() * 0.5);
          x.lineTo(cx + Math.cos(ang) * rr2, cy + Math.sin(ang) * rr2);
        }
        x.closePath();
        x.fill();
      }
    }
  }
  grain(x, S, base, 5000, 43, 0.04);
  x.fillStyle = rgba(shade(base, -0.12));
  for (let i = 0; i <= n; i++) {
    x.fillRect(i * T - 1.5, 0, 3, S);
    x.fillRect(0, i * T - 1.5, S, 3);
  }
}

const FLOOR_DRAW = { karo: floorKaro, parke: floorParke, beton: floorBeton, mozaik: floorMozaik };

/** Tema zemini (doku 4 × 4 m); kind: FLOORS anahtarı, color: '#rrggbb' */
export function themeFloorCanvas(kind, color) {
  const S = 1024;
  const c = makeCanvas(S, S);
  const x = c.getContext('2d');
  (FLOOR_DRAW[kind] || floorKaro)(x, S, hexRgb(color));
  return c;
}

const SKY = {
  gunduz: [[0, '#bcd2fb'], [0.45, '#dfe9fd'], [0.62, '#f7f9ff'], [1, '#f1eee8']],
  sicak: [[0, '#c3d3f2'], [0.45, '#e6ebf8'], [0.6, '#fbf5ec'], [1, '#f3ebe0']],
  aksam: [[0, '#2f3a6b'], [0.3, '#5d5f97'], [0.46, '#b88aa6'], [0.55, '#f0ad86'], [0.61, '#f8d2aa'], [1, '#e8ddd0']],
};

/** Gökyüzü ışık havasına göre: gün ışığı, sıcak öğleden sonra, akşam alacası */
export function themeSkyCanvas(mood) {
  const c = makeCanvas(8, 512);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 512);
  (SKY[mood] || SKY.gunduz).forEach(([t, col]) => g.addColorStop(t, col));
  x.fillStyle = g;
  x.fillRect(0, 0, 8, 512);
  return c;
}

/* ---------- Raflar: etiket, raf dokuları, koli, soğutucu (shelves.js, packages.js) ---------- */

/*
 * Raf etiketi (Mağaza Stüdyosu ayarlı): stil (beyaz, sarı, gece mavisi, kraft karton), vurgu şeridi, boyut ve
 * gösterilecek bilgiler (marka, birim ve koli, ürün kodu, barkod). Patronun kuralları her stilde aynı: ad yazıldığı
 * gibi; eski fiyat üstte çizili, yeni fiyat altta; altında KDV oranı. İndirimli ürün her stilde turuncu etiket;
 * stokta yoksa fiyatın yerinde kırmızı "Stokta Yok".
 */
export const LABEL_SIZES = {
  k: { w: 384, h: 92, qw: 0.24, qh: 0.0575 },
  o: { w: 384, h: 92, qw: 0.288, qh: 0.069 },
  b: { w: 384, h: 120, qw: 0.296, qh: 0.0925 },
};
const LABEL_PAL = {
  beyaz: { bg: ['#ffffff', '#ffffff'], line: C.line, ink: C.ink, mute: C.mute, mute2: C.mute2, out: C.bad },
  sari: { bg: ['#ffe15c', '#ffd23a'], line: 'rgba(120, 90, 0, 0.22)', ink: '#1c1a10', mute: 'rgba(28, 26, 16, 0.74)', mute2: 'rgba(28, 26, 16, 0.56)', out: '#b42318' },
  koyu: { bg: ['#262d5a', '#1a1f40'], line: 'rgba(255, 255, 255, 0.1)', ink: '#ffffff', mute: 'rgba(255, 255, 255, 0.76)', mute2: 'rgba(255, 255, 255, 0.56)', out: '#ff8a7a' },
  karton: { bg: ['#dcc095', '#cdac7a'], line: 'rgba(90, 60, 25, 0.3)', ink: '#33230f', mute: 'rgba(51, 35, 15, 0.76)', mute2: 'rgba(51, 35, 15, 0.56)', out: '#a8281b', grain: true },
  deal: { bg: ['#f26a1b', C.deal], line: null, ink: '#ffffff', mute: 'rgba(255, 255, 255, 0.9)', mute2: 'rgba(255, 255, 255, 0.8)', out: '#fff' },
};

/** Etiketteki küçük barkod (yalnız çizgiler; rakamlar bu boyda okunmaz) */
function labelBarcode(ctx, code, x, y, w, h, color) {
  const s = String(code || '').trim();
  if (!s) return;
  const data = isEan13(s) ? { bars: ean13Bars(s), modules: 95 } : code128Bars(s);
  if (!data) return;
  const unit = w / data.modules;
  ctx.fillStyle = color;
  data.bars.forEach(b => ctx.fillRect(x + b.x * unit, y, Math.max(0.9, b.w * unit), h));
}

/**
 * info: { name, unit, price, crossed, deal, kdv, sym, out, brand, code, barcode } (Store3D describe)
 * opt: { stil, renk, boyut, bilgi: { marka, birim, kod, barkod } } (config.etiket / reyona özel)
 */
export function drawShelfLabel(ctx, ox, oy, info, opt = {}) {
  const { w, h } = LABEL_SIZES[opt.boyut] || LABEL_SIZES.o;
  const bilgi = opt.bilgi || { birim: true };
  const deal = !!info.deal && !info.out;
  const P = deal ? LABEL_PAL.deal : (LABEL_PAL[opt.stil] || LABEL_PAL.beyaz);
  const k = Math.min(1.3, h / 92);
  ctx.save();
  ctx.translate(ox, oy);
  ctx.clearRect(0, 0, w, h);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, P.bg[0]);
  g.addColorStop(1, P.bg[1]);
  ctx.fillStyle = g;
  rr(ctx, 2, 2, w - 4, h - 4, 10);
  ctx.fill();
  if (P.grain) {
    // kraft kartonun lifleri
    ctx.save();
    ctx.clip();
    const rnd = seeded(91);
    for (let i = 0; i < 240; i++) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(90, 60, 25, 0.12)' : 'rgba(255, 245, 225, 0.18)';
      ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 5, 1);
    }
    ctx.restore();
    rr(ctx, 2, 2, w - 4, h - 4, 10);
  }
  if (P.line) { ctx.strokeStyle = P.line; ctx.lineWidth = 2; ctx.stroke(); }
  if (deal) { ctx.fillStyle = 'rgba(255, 255, 255, 0.16)'; ctx.fillRect(4, 4, w - 8, 3); }
  let left = 16;
  const stripe = !deal && !info.out ? opt.renk : null; // vurgu rengi: indirimsiz etiketin solunda şerit
  if (stripe) {
    ctx.fillStyle = stripe;
    rr(ctx, 2, 2, 12, h - 4, 6);
    ctx.fill();
    ctx.fillRect(8, 2, 6, h - 4);
    left = 24;
  }
  const rightW = 150;
  const nameW = w - left - rightW - 14;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  // Sol sütun: marka → ad (1-2 satır) → birim satırı (indirim oranı, birim, kod) → barkod; sığmazsa ad tek satır
  const brand = bilgi.marka && info.brand ? info.brand : '';
  const code = bilgi.kod && info.code ? info.code : '';
  const unit = bilgi.birim !== false ? (info.unit || '') : '';
  const bar = bilgi.barkod && info.barcode ? info.barcode : '';
  const unitRow = deal || unit || code;
  const need = (lines) => 8 + (brand ? 18 : 0) + 19 + (lines - 1) * 22 + (unitRow ? 21 : 0) + (bar ? 20 : 0) + 3;
  let y = 8;
  if (brand) {
    ctx.font = font(750, 12.5);
    ctx.fillStyle = P.mute2;
    ctx.fillText(fitText(ctx, brand.toLocaleUpperCase('tr-TR'), nameW), left, y + 12);
    y += 18;
  }
  ctx.font = font(750, 19);
  ctx.fillStyle = P.ink;
  const lines = wrapText(ctx, info.name, nameW, need(2) <= h ? 2 : 1);
  lines.forEach((l, i) => ctx.fillText(l, left, y + 19 + i * 22));
  y += 19 + (lines.length - 1) * 22;
  if (unitRow) {
    y += 21;
    let ux = left;
    if (deal) {
      ctx.font = font(800, 15);
      const tw = ctx.measureText(info.deal).width + 14;
      ctx.fillStyle = '#fff';
      rr(ctx, ux, y - 15, tw, 20, 6);
      ctx.fill();
      ctx.fillStyle = C.dealDeep;
      ctx.fillText(info.deal, ux + 7, y);
      ux += tw + 8;
    }
    ctx.font = font(650, 15);
    ctx.fillStyle = P.mute;
    const txt = [unit, code].filter(Boolean).join(' · ');
    if (txt) ctx.fillText(fitText(ctx, txt, left + nameW - ux), ux, y);
  }
  if (bar) labelBarcode(ctx, bar, left, Math.min(h - 20, y + 6), Math.min(nameW, 132), 13, P.ink);

  // Sağ sütun: eski fiyat (çizili) → fiyat → KDV
  const rx = w - 14;
  ctx.textAlign = 'right';
  if (info.out) {
    ctx.fillStyle = P.out;
    ctx.font = font(800, 21);
    ctx.fillText('Stokta Yok', rx, 54 * k);
  } else {
    if (info.crossed != null) {
      ctx.font = font(650, 15);
      ctx.fillStyle = P.mute2;
      const t = money(info.crossed, info.sym);
      const oy2 = 22 * k;
      ctx.fillText(t, rx, oy2);
      const tw = ctx.measureText(t).width;
      ctx.strokeStyle = P.mute2;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(rx - tw, oy2 - 5); ctx.lineTo(rx, oy2 - 5); ctx.stroke();
    }
    ctx.fillStyle = P.ink;
    const priceY = (info.crossed != null ? 52 : 46) * k;
    const txt = money(info.price, info.sym);
    let px = Math.round(30 * Math.min(k, 1.15));
    ctx.font = font(800, px);
    while (px > 18 && ctx.measureText(txt).width > rightW) { px -= 1; ctx.font = font(800, px); }
    ctx.fillText(txt, rx, priceY);
    if (info.kdv) {
      ctx.font = font(650, 13.5);
      ctx.fillStyle = P.mute;
      ctx.fillText(info.kdv, rx, h - 14);
    }
  }
  ctx.restore();
}


/** Delikli arka panel (beyaz ya da antrasit metal); 1 karo = 0,25 m */
export function pegboardCanvas(base = '#fbfcfe', hole = 'rgba(18, 26, 62, 0.08)', rim = 'rgba(255, 255, 255, 0.6)') {
  const c = makeCanvas(256, 256);
  const x = c.getContext('2d');
  x.fillStyle = base;
  x.fillRect(0, 0, 256, 256);
  const rnd = seeded(11);
  for (let k = 0; k < 1400; k++) {
    x.fillStyle = `rgba(0, 0, 0, ${rnd() * 0.018})`;
    x.fillRect(rnd() * 256, rnd() * 256, 2, 2);
  }
  for (let i = 16; i < 256; i += 32) {
    for (let j = 16; j < 256; j += 32) {
      x.fillStyle = rim;
      x.beginPath(); x.arc(i + 0.8, j + 1, 3.6, 0, Math.PI * 2); x.fill();
      x.fillStyle = hole;
      x.beginPath(); x.arc(i, j, 3.2, 0, Math.PI * 2); x.fill();
    }
  }
  return c;
}

/** Sıcak meşe: lifler u boyunca (tekrarlanır); dark: koyu ceviz */
export function oakCanvas(dark = false) {
  const c = makeCanvas(1024, 128);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, dark ? '#7a5a40' : '#e2bd8a');
  g.addColorStop(0.5, dark ? '#6c4e37' : '#d9b07a');
  g.addColorStop(1, dark ? '#765640' : '#dfb985');
  x.fillStyle = g;
  x.fillRect(0, 0, 1024, 128);
  const rnd = seeded(dark ? 23 : 17);
  for (let i = 0; i < 90; i++) {
    const y = rnd() * 128;
    x.strokeStyle = dark ? `rgba(40, 24, 12, ${0.06 + rnd() * 0.14})` : `rgba(140, 86, 34, ${0.05 + rnd() * 0.13})`;
    x.lineWidth = 0.5 + rnd() * 1.8;
    x.beginPath();
    const f = 50 + rnd() * 90;
    const a = 1 + rnd() * 3;
    for (let px = 0; px <= 1024; px += 12) x.lineTo(px, y + Math.sin(px / f + i) * a + Math.sin(px / 9 + i * 3) * 0.3);
    x.stroke();
  }
  for (let k = 0; k < 7; k++) {
    const cx = rnd() * 1024;
    const cy = rnd() * 128;
    x.strokeStyle = dark ? 'rgba(30, 18, 8, 0.12)' : 'rgba(130, 78, 30, 0.1)';
    x.lineWidth = 1;
    for (let r = 2; r < 12; r += 2.5) { x.beginPath(); x.ellipse(cx, cy, r * 3, r * 0.7, 0, 0, Math.PI * 2); x.stroke(); }
  }
  return c;
}

/** Ahşap çıtalı arka panel (yatay çıtalar, aralarında gölgeli oluk) */
export function slatCanvas() {
  const c = makeCanvas(512, 256);
  const x = c.getContext('2d');
  x.drawImage(oakCanvas(false), 0, 0, 1024, 128, 0, 0, 512, 256);
  for (let y = 0; y < 256; y += 64) {
    x.fillStyle = 'rgba(70, 40, 16, 0.55)';
    x.fillRect(0, y, 512, 6);
    x.fillStyle = 'rgba(255, 240, 215, 0.35)';
    x.fillRect(0, y + 6, 512, 2);
  }
  return c;
}

/** Raf altı ışığının arka panele vurduğu yumuşak parıltı (üstte parlak, aşağı söner) */
export function ledGlowCanvas() {
  const c = makeCanvas(8, 128);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
  g.addColorStop(0.25, 'rgba(255, 255, 255, 0.35)');
  g.addColorStop(1, 'rgba(255, 255, 255, 0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 8, 128);
  return c;
}

/** Soğutucu iç arka paneli: soğuk beyaz, üstte daha parlak */
export function fridgeBackCanvas() {
  const c = makeCanvas(8, 256);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.5, '#eef6ff');
  g.addColorStop(1, '#dbe9f9');
  x.fillStyle = g;
  x.fillRect(0, 0, 8, 256);
  return c;
}

/** Soğutucu cam kapı: hafif mavi, iki çapraz yansıma, altta buğu */
export function glassCanvas() {
  const W = 256;
  const H = 512;
  const c = makeCanvas(W, H);
  const x = c.getContext('2d');
  x.fillStyle = 'rgba(214, 232, 255, 0.13)';
  x.fillRect(0, 0, W, H);
  const streak = (x0, w, a) => {
    x.save();
    x.translate(x0, 0);
    x.transform(1, 0, -0.42, 1, 0, 0);
    const g = x.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(255, 255, 255, 0)');
    g.addColorStop(0.5, `rgba(255, 255, 255, ${a})`);
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    x.fillStyle = g;
    x.fillRect(0, 0, w, H);
    x.restore();
  };
  streak(150, 70, 0.3);
  streak(250, 26, 0.24);
  streak(390, 110, 0.12);
  const f = x.createLinearGradient(0, H, 0, H * 0.78);
  f.addColorStop(0, 'rgba(235, 245, 255, 0.28)');
  f.addColorStop(1, 'rgba(235, 245, 255, 0)');
  x.fillStyle = f;
  x.fillRect(0, H * 0.78, W, H * 0.22);
  x.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  x.lineWidth = 3;
  x.strokeRect(1.5, 1.5, W - 3, H - 3);
  return c;
}

/** Soğutucu dolabın üst bandı: reyon adı, kar tanesi, buz mavisi ışık çizgisi */
export function canopyCanvas(name, len) {
  const H = 128;
  const W = Math.max(256, Math.min(2048, Math.round((H * len) / 0.36)));
  const c = makeCanvas(W, H);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#2a3446');
  g.addColorStop(1, '#1b2231');
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  x.fillStyle = 'rgba(255, 255, 255, 0.06)';
  x.fillRect(0, 0, W, 3);
  const lg = x.createLinearGradient(0, H - 16, 0, H);
  lg.addColorStop(0, 'rgba(143, 211, 255, 0)');
  lg.addColorStop(1, 'rgba(143, 211, 255, 0.85)');
  x.fillStyle = lg;
  x.fillRect(0, H - 16, W, 16);
  const flake = (cx, cy, r) => {
    x.save();
    x.translate(cx, cy);
    x.strokeStyle = '#9fdcff';
    x.lineWidth = 3.4;
    x.lineCap = 'round';
    for (let k = 0; k < 6; k++) {
      x.rotate(Math.PI / 3);
      x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -r); x.stroke();
      x.beginPath(); x.moveTo(0, -r * 0.55); x.lineTo(r * 0.26, -r * 0.78); x.moveTo(0, -r * 0.55); x.lineTo(-r * 0.26, -r * 0.78); x.stroke();
    }
    x.restore();
  };
  x.textBaseline = 'middle';
  x.textAlign = 'center';
  x.fillStyle = '#fff';
  const label = String(name || '');
  fitFont(x, label, 800, 62, 30, W * 0.6);
  const t = fitText(x, label, W * 0.6);
  const tw = x.measureText(t).width;
  x.fillText(t, W / 2, H / 2 - 2);
  flake(W / 2 - tw / 2 - 52, H / 2 - 2, 24);
  flake(W / 2 + tw / 2 + 52, H / 2 - 2, 24);
  if (W > 1100) {
    x.font = font(700, 24);
    x.fillStyle = 'rgba(190, 228, 255, 0.85)';
    x.textAlign = 'left';
    x.fillText('Soğuk Reyon', 40, H / 2 - 2);
    x.textAlign = 'right';
    x.fillText('Soğuk Reyon', W - 40, H / 2 - 2);
  }
  return c;
}

/**
 * Koli atlası: 0 düz kraft yan, 1 bantlı üst, 2 "TOPTAN" baskısı, 3.. reyon adları.
 * Dönen: { canvas, uv(i) → [u0, v0, u1, v1], count }
 */
export function cartonAtlas(names) {
  const cw = 256;
  const ch = 160;
  const n = 3 + names.length;
  const cols = 8;
  const rows = Math.min(12, Math.ceil(n / cols));
  const c = makeCanvas(cols * cw, rows * ch);
  const x = c.getContext('2d');
  const rnd = seeded(29);
  const count = Math.min(n, cols * rows);
  for (let i = 0; i < count; i++) {
    const ox = (i % cols) * cw;
    const oy = Math.floor(i / cols) * ch;
    x.save();
    x.beginPath(); x.rect(ox, oy, cw, ch); x.clip();
    const tone = 196 + Math.round(rnd() * 14);
    const g = x.createLinearGradient(ox, oy, ox, oy + ch);
    g.addColorStop(0, `rgb(${tone + 8}, ${tone - 34}, ${tone - 92})`);
    g.addColorStop(1, `rgb(${tone - 4}, ${tone - 46}, ${tone - 104})`);
    x.fillStyle = g;
    x.fillRect(ox, oy, cw, ch);
    for (let k = 0; k < 900; k++) {
      x.fillStyle = rnd() < 0.5 ? `rgba(90, 55, 20, ${rnd() * 0.08})` : `rgba(255, 230, 190, ${rnd() * 0.08})`;
      x.fillRect(ox + rnd() * cw, oy + rnd() * ch, 1 + rnd() * 3, 1);
    }
    // oluklu mukavvanın ince çizgileri
    x.strokeStyle = 'rgba(110, 70, 30, 0.05)';
    x.lineWidth = 1;
    for (let k = 4; k < ch; k += 6) { x.beginPath(); x.moveTo(ox, oy + k); x.lineTo(ox + cw, oy + k); x.stroke(); }
    if (i === 1) {
      // üst: ortadan geçen koli bandı
      x.fillStyle = 'rgba(214, 178, 122, 0.9)';
      x.fillRect(ox, oy + ch / 2 - 18, cw, 36);
      x.fillStyle = 'rgba(255, 248, 230, 0.35)';
      x.fillRect(ox, oy + ch / 2 - 18, cw, 6);
      x.fillStyle = 'rgba(90, 55, 20, 0.25)';
      x.fillRect(ox, oy + ch / 2 - 1, cw, 2);
    } else if (i >= 2) {
      // ön: bant ucu, çerçeveli baskı, "bu taraf yukarı" okları
      x.fillStyle = 'rgba(214, 178, 122, 0.85)';
      x.fillRect(ox + cw / 2 - 18, oy, 36, 30);
      const ink = 'rgba(62, 38, 18, 0.82)';
      x.strokeStyle = ink;
      x.lineWidth = 3;
      x.strokeRect(ox + 26, oy + 44, cw - 52, 74);
      x.fillStyle = ink;
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      const label = i === 2 ? 'TOPTAN' : names[i - 3];
      fitFont(x, label, 800, 40, 16, cw - 72);
      x.fillText(fitText(x, label, cw - 72), ox + cw / 2, oy + 82);
      x.lineWidth = 3;
      x.lineCap = 'round';
      [ox + cw - 46, ox + cw - 30].forEach(ax => {
        x.beginPath(); x.moveTo(ax, oy + 150); x.lineTo(ax, oy + 128); x.moveTo(ax - 5, oy + 134); x.lineTo(ax, oy + 128); x.lineTo(ax + 5, oy + 134); x.stroke();
      });
      x.font = font(700, 13);
      x.textAlign = 'left';
      x.fillText(i === 2 ? 'KOLİ' : 'TOPTAN', ox + 26, oy + 140);
    }
    x.restore();
  }
  const uv = (i) => {
    const k = Math.min(i, count - 1);
    const px = (k % cols) * cw;
    const py = Math.floor(k / cols) * ch;
    return [(px + 1) / c.width, 1 - (py + ch - 1) / c.height, (px + cw - 1) / c.width, 1 - (py + 1) / c.height];
  };
  return { canvas: c, uv, count };
}

/** Palet tahtası: açık çam */
export function palletCanvas() {
  const c = makeCanvas(512, 64);
  const x = c.getContext('2d');
  x.fillStyle = '#dcc39a';
  x.fillRect(0, 0, 512, 64);
  const rnd = seeded(41);
  for (let i = 0; i < 40; i++) {
    const y = rnd() * 64;
    x.strokeStyle = `rgba(150, 110, 60, ${0.08 + rnd() * 0.14})`;
    x.lineWidth = 0.6 + rnd() * 1.4;
    x.beginPath();
    for (let px = 0; px <= 512; px += 16) x.lineTo(px, y + Math.sin(px / 40 + i) * 1.4);
    x.stroke();
  }
  return c;
}

/** Streç film: yarı saydam, dikey parlak şeritler */
export function wrapCanvas() {
  const c = makeCanvas(256, 128);
  const x = c.getContext('2d');
  x.fillStyle = 'rgba(255, 255, 255, 0.10)';
  x.fillRect(0, 0, 256, 128);
  const rnd = seeded(53);
  for (let i = 0; i < 18; i++) {
    x.fillStyle = `rgba(255, 255, 255, ${0.05 + rnd() * 0.16})`;
    x.fillRect(rnd() * 256, 0, 2 + rnd() * 10, 128);
  }
  for (let y = 0; y < 128; y += 16) { x.fillStyle = 'rgba(255, 255, 255, 0.08)'; x.fillRect(0, y, 256, 3); }
  return c;
}
