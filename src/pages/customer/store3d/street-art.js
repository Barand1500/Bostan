import { fmtNum } from '../pricing';
import { C, FONT, makeCanvas, fitText, wrapText } from './art';

/*
 * Manav Çarşısı çizimleri (canvas): Arnavut kaldırımı, kaldırım taşı, cephe atlası (pastel sıvalı pencereler),
 * kasa tahtası, kepenk, tezgah tabelası, kemer tabelası, kasa tabelası, karton fiyat etiketi (keçeli kalem),
 * kara tahta (tebeşir), gökyüzü (gündüz, gün batımı, akşam) ve ampul ışıltısı. Yazı tipi dosyası yok: el yazısı
 * havası çizimle (hafif eğim, mürekkep taşması, tebeşir tozu) verilir.
 */

const font = (w, px) => `${w} ${px}px ${FONT}`;
const rng = (seed) => { let s = seed >>> 0 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
export const hashOf = (t) => [...String(t || '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const hex = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = (h, a) => { const [r, g, b] = hex(h); return `rgba(${r}, ${g}, ${b}, ${a})`; };
const shade = (h, k) => {
  const c = hex(h).map(v => Math.round(Math.max(0, Math.min(255, k >= 0 ? v + (255 - v) * k : v * (1 + k)))));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
};

function rr(ctx, x, y, w, h, r) {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

/* ---------- Zemin ---------- */

/** Arnavut kaldırımı: yuvarlak hatlı, sıra sıra dizili taşlar; doku 2 × 2 m, kenarları kesintisiz */
export function cobbleCanvas(size = 512) {
  const c = makeCanvas(size, size);
  const x = c.getContext('2d');
  const k = size / 512;
  x.fillStyle = '#6f675d';
  x.fillRect(0, 0, size, size);
  const rnd = rng(11);
  const rowH = 32 * k;
  for (let r = 0; r < size / rowH; r++) {
    let px = (r % 2) * 18 * k - 20 * k;
    const y0 = r * rowH;
    while (px < size) {
      const w = (30 + rnd() * 20) * k;
      const h = rowH - (3 + rnd() * 3) * k;
      const v = 150 + rnd() * 52;
      const warm = rnd() * 14;
      const col = `rgb(${Math.round(v + warm)}, ${Math.round(v + warm * 0.6)}, ${Math.round(v - 6)})`;
      for (const ox of [0, -size, size]) {
        const sx = px + ox + 1.5 * k;
        const sy = y0 + (rnd() * 2 - 1) * k + 1.5 * k;
        if (sx > size || sx + w < 0) continue;
        x.fillStyle = col;
        rr(x, sx, sy, w - 3 * k, h, 9 * k);
        x.fill();
        const g = x.createLinearGradient(sx, sy, sx, sy + h);
        g.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
        g.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
        g.addColorStop(1, 'rgba(0, 0, 0, 0.18)');
        x.fillStyle = g;
        rr(x, sx, sy, w - 3 * k, h, 9 * k);
        x.fill();
      }
      px += w;
    }
  }
  for (let i = 0; i < 2600 * k * k; i++) {
    x.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '40,32,24'}, ${rnd() * 0.06})`;
    x.fillRect(rnd() * size, rnd() * size, 2 * k, 2 * k);
  }
  return c;
}

/** Kaldırım ve meydan taşı: iri, açık renk kesme taş */
export function flagCanvas(size = 512) {
  const c = makeCanvas(size, size);
  const x = c.getContext('2d');
  const k = size / 512;
  x.fillStyle = '#b9b1a4';
  x.fillRect(0, 0, size, size);
  const rnd = rng(5);
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 3; i++) {
      const off = j % 2 ? 85 * k : 0;
      const v = 206 + rnd() * 20;
      x.fillStyle = `rgb(${Math.round(v)}, ${Math.round(v - 5)}, ${Math.round(v - 14)})`;
      for (const ox of [0, -size]) x.fillRect(i * 171 * k + off + ox + 3 * k, j * 128 * k + 3 * k, 165 * k, 122 * k);
    }
  }
  for (let i = 0; i < 1800 * k * k; i++) {
    x.fillStyle = `rgba(60, 50, 40, ${rnd() * 0.06})`;
    x.fillRect(rnd() * size, rnd() * size, 2 * k, 2 * k);
  }
  return c;
}

/* ---------- Cephe atlası ---------- */

export const WALLS = ['#f1e2c6', '#efc8ab', '#ead391', '#cfdcc1', '#c8dbe5', '#e9d6cf', '#f5f0e6', '#dccbb4'];
const SHUT = ['#3f6b52', '#3c5f86', '#7a4e2d', '#5c6f7a', '#8a3b32', '#3f6b52', '#2f5168', '#6b5a3a'];
export const FACADE = { cols: 16, rows: 2, bayW: 1.6, bayH: 2.9 };

/**
 * Cephe atlası: her renk için dört bölme türü (açık panjur, kapalı panjur, saksılı pencere, balkon kapısı).
 * Bir bölme 1,6 m × 2,9 m (bir kat, bir pencere). Dönen: { canvas, uv(renk, tür) }
 */
export function facadeAtlas(mobile = false) {
  const cw = mobile ? 64 : 128;
  const ch = mobile ? 116 : 232;
  const c = makeCanvas(cw * FACADE.cols, ch * FACADE.rows);
  const x = c.getContext('2d');
  const k = cw / 128;
  const rnd = rng(23);
  for (let i = 0; i < FACADE.cols * FACADE.rows; i++) {
    const col = Math.floor(i / 4) % WALLS.length;
    const kind = i % 4;
    const ox = (i % FACADE.cols) * cw;
    const oy = Math.floor(i / FACADE.cols) * ch;
    x.save();
    x.translate(ox, oy);
    x.scale(k, k);
    const W = 128;
    const H = 232;
    const wall = WALLS[col];
    const sh = SHUT[col];
    x.fillStyle = wall;
    x.fillRect(0, 0, W, H);
    // sıva lekeleri ve alt kenarda hafif kir
    for (let n = 0; n < 220; n++) {
      x.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '90,70,50'}, ${rnd() * 0.05})`;
      x.beginPath(); x.arc(rnd() * W, rnd() * H, 1 + rnd() * 5, 0, Math.PI * 2); x.fill();
    }
    const g = x.createLinearGradient(0, H - 40, 0, H);
    g.addColorStop(0, 'rgba(80, 60, 40, 0)');
    g.addColorStop(1, 'rgba(80, 60, 40, 0.10)');
    x.fillStyle = g;
    x.fillRect(0, H - 40, W, 40);
    // kat silmesi (altta)
    x.fillStyle = shade(wall, 0.35);
    x.fillRect(0, H - 9, W, 6);
    x.fillStyle = 'rgba(60, 40, 20, 0.12)';
    x.fillRect(0, H - 3, W, 3);

    const door = kind === 3;
    const wx = door ? 36 : 32;
    const ww = door ? 56 : 64;
    const wy = door ? 46 : 62;
    const wh = door ? H - 9 - 46 - 2 : 104;
    // söve (pencere çerçevesi taşı) ve lento
    x.fillStyle = shade(wall, 0.45);
    x.fillRect(wx - 7, wy - 12, ww + 14, 10);
    x.fillStyle = 'rgba(70, 50, 30, 0.12)';
    x.fillRect(wx - 7, wy - 3, ww + 14, 2);
    if (!door) { x.fillStyle = shade(wall, 0.4); x.fillRect(wx - 8, wy + wh, ww + 16, 7); }
    // cam: koyu mavi-gri, çapraz yansıma, beyaz kasa ve kayıt
    const gl = x.createLinearGradient(wx, wy, wx + ww, wy + wh);
    gl.addColorStop(0, '#5d6f80');
    gl.addColorStop(0.45, '#33404f');
    gl.addColorStop(1, '#27313d');
    x.fillStyle = gl;
    x.fillRect(wx, wy, ww, wh);
    x.fillStyle = 'rgba(255, 255, 255, 0.10)';
    x.beginPath(); x.moveTo(wx, wy + wh * 0.55); x.lineTo(wx + ww * 0.55, wy); x.lineTo(wx + ww * 0.8, wy); x.lineTo(wx, wy + wh * 0.85); x.closePath(); x.fill();
    if (rnd() > 0.45) {
      // içeride tül perde
      x.fillStyle = 'rgba(244, 238, 226, 0.55)';
      x.fillRect(wx + 3, wy + 3, ww * 0.34, wh - 6);
      x.fillRect(wx + ww - 3 - ww * 0.34, wy + 3, ww * 0.34, wh - 6);
    }
    x.strokeStyle = '#f7f4ee';
    x.lineWidth = 4;
    x.strokeRect(wx + 2, wy + 2, ww - 4, wh - 4);
    x.lineWidth = 3;
    x.beginPath(); x.moveTo(wx + ww / 2, wy + 2); x.lineTo(wx + ww / 2, wy + wh - 2); x.stroke();
    if (!door) { x.beginPath(); x.moveTo(wx + 2, wy + wh * 0.36); x.lineTo(wx + ww - 2, wy + wh * 0.36); x.stroke(); }
    // panjurlar (ahşap, pancur çizgili)
    const louver = (lx, ly, lw, lh) => {
      x.fillStyle = sh;
      x.fillRect(lx, ly, lw, lh);
      x.fillStyle = 'rgba(0, 0, 0, 0.22)';
      for (let yy = ly + 4; yy < ly + lh - 2; yy += 5) x.fillRect(lx + 2, yy, lw - 4, 1.5);
      x.fillStyle = 'rgba(255, 255, 255, 0.10)';
      for (let yy = ly + 5.5; yy < ly + lh - 2; yy += 5) x.fillRect(lx + 2, yy, lw - 4, 1);
      x.strokeStyle = 'rgba(0, 0, 0, 0.25)';
      x.lineWidth = 1.5;
      x.strokeRect(lx + 0.75, ly + 0.75, lw - 1.5, lh - 1.5);
    };
    const sw = ww / 2 - 2;
    if (kind === 1) { louver(wx + 1, wy + 1, sw, wh - 2); louver(wx + ww / 2 + 1, wy + 1, sw, wh - 2); } else {
      louver(wx - sw - 4, wy, sw, wh);
      louver(wx + ww + 4, wy, sw, wh);
    }
    if (kind === 2) {
      // saksılık: pişmiş toprak kutu, sardunyalar
      x.fillStyle = '#b5603e';
      x.fillRect(wx - 4, wy + wh - 6, ww + 8, 14);
      x.fillStyle = 'rgba(0, 0, 0, 0.15)';
      x.fillRect(wx - 4, wy + wh + 5, ww + 8, 3);
      for (let n = 0; n < 26; n++) {
        const fx = wx - 2 + rnd() * (ww + 4);
        const fy = wy + wh - 8 - rnd() * 12;
        x.fillStyle = rnd() > 0.45 ? '#4f8a45' : '#3f7339';
        x.beginPath(); x.arc(fx, fy + 4, 3 + rnd() * 2.5, 0, Math.PI * 2); x.fill();
      }
      const fl = ['#e0473f', '#f06d8f', '#e0473f', '#ffffff'];
      for (let n = 0; n < 14; n++) {
        x.fillStyle = fl[n % fl.length];
        x.beginPath(); x.arc(wx + rnd() * ww, wy + wh - 10 - rnd() * 10, 2.4 + rnd() * 1.6, 0, Math.PI * 2); x.fill();
      }
    }
    if (door) {
      // balkon korkuluğu (dökme demir)
      const ry = H - 9 - 58;
      x.strokeStyle = '#2a2d33';
      x.lineWidth = 2.4;
      x.strokeRect(wx - 14, ry, ww + 28, 52);
      x.lineWidth = 1.6;
      for (let bx = wx - 10; bx < wx + ww + 14; bx += 7) { x.beginPath(); x.moveTo(bx, ry); x.lineTo(bx, ry + 52); x.stroke(); }
      x.lineWidth = 1.4;
      for (let bx = wx - 14; bx < wx + ww + 14; bx += 14) { x.beginPath(); x.arc(bx + 7, ry + 26, 6, 0, Math.PI * 2); x.stroke(); }
      x.fillStyle = 'rgba(0, 0, 0, 0.12)';
      x.fillRect(wx - 14, H - 9, ww + 28, 3);
    }
    x.restore();
  }
  const uv = (col, kind) => {
    const i = ((col % WALLS.length) * 4 + kind) % (FACADE.cols * FACADE.rows);
    const px = (i % FACADE.cols) * cw;
    const py = Math.floor(i / FACADE.cols) * ch;
    return [(px + 0.5) / c.width, 1 - (py + ch - 0.5) / c.height, (px + cw - 0.5) / c.width, 1 - (py + 0.5) / c.height];
  };
  return { canvas: c, uv };
}

/* ---------- Ahşap: kasa çıtası, tezgah tahtası; kepenk ---------- */

/** Meyve kasası çıtaları: üç yatay çıta, aralarında karanlık boşluk; u boyu (0,5 m), v yükseklik */
export function crateCanvas() {
  const c = makeCanvas(256, 128);
  const x = c.getContext('2d');
  x.fillStyle = '#3b2a1c';
  x.fillRect(0, 0, 256, 128);
  const rnd = rng(31);
  [[4, 36], [46, 36], [88, 36]].forEach(([y, h], i) => {
    const v = [0, 10, -6][i];
    const g = x.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, `rgb(${222 + v}, ${186 + v}, ${132 + v})`);
    g.addColorStop(1, `rgb(${196 + v}, ${158 + v}, ${106 + v})`);
    x.fillStyle = g;
    x.fillRect(0, y, 256, h);
    for (let n = 0; n < 9; n++) {
      x.strokeStyle = `rgba(120, 80, 40, ${0.08 + rnd() * 0.12})`;
      x.lineWidth = 0.8 + rnd();
      const yy = y + 3 + rnd() * (h - 6);
      x.beginPath();
      for (let px = 0; px <= 256; px += 16) x.lineTo(px, yy + Math.sin(px / 30 + n) * 1.2);
      x.stroke();
    }
    x.fillStyle = 'rgba(70, 45, 20, 0.5)';
    [10, 246].forEach(nx => { x.beginPath(); x.arc(nx, y + h / 2, 2, 0, Math.PI * 2); x.fill(); });
  });
  // köşe dikmeleri
  x.fillStyle = 'rgba(80, 52, 28, 0.35)';
  x.fillRect(0, 0, 10, 128);
  x.fillRect(246, 0, 10, 128);
  return c;
}

/** Tezgah basamağı ve kasa tahtası: eskimiş sıcak ahşap, boyuna tekrarlanır */
export function plankCanvas() {
  const c = makeCanvas(512, 64);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, '#b98a5a');
  g.addColorStop(1, '#9c7046');
  x.fillStyle = g;
  x.fillRect(0, 0, 512, 64);
  const rnd = rng(9);
  for (let i = 0; i < 40; i++) {
    const y = rnd() * 64;
    x.strokeStyle = `rgba(70, 40, 15, ${0.06 + rnd() * 0.12})`;
    x.lineWidth = 0.6 + rnd() * 1.4;
    x.beginPath();
    for (let px = 0; px <= 512; px += 16) x.lineTo(px, y + Math.sin(px / (50 + rnd() * 40) + i) * 1.6);
    x.stroke();
  }
  x.fillStyle = 'rgba(40, 22, 8, 0.35)';
  x.fillRect(0, 0, 512, 2);
  x.fillRect(0, 31, 512, 2);
  return c;
}

/** Kapalı dükkân kepengi: yatay oluklu metal */
export function shutterCanvas() {
  const c = makeCanvas(128, 256);
  const x = c.getContext('2d');
  for (let y = 0; y < 256; y += 8) {
    const g = x.createLinearGradient(0, y, 0, y + 8);
    g.addColorStop(0, '#c9ccd0');
    g.addColorStop(0.5, '#aeb2b8');
    g.addColorStop(1, '#8f949b');
    x.fillStyle = g;
    x.fillRect(0, y, 128, 8);
  }
  const rnd = rng(3);
  for (let i = 0; i < 260; i++) {
    x.fillStyle = `rgba(90, 70, 50, ${rnd() * 0.08})`;
    x.fillRect(rnd() * 128, 180 + rnd() * 76, 3, 2);
  }
  return c;
}

/* ---------- Tabelalar ---------- */

export const PANEL = { w: 512, h: 112 };

/** Tezgah tabelası (tentenin saçağında): krem pano, solda numara rozeti, reyon adı (verideki gibi) */
export function drawStallPanel(ctx, ox, oy, { num, name, color }) {
  const { w, h } = PANEL;
  ctx.save();
  ctx.translate(ox, oy);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#fbf6ea';
  rr(ctx, 3, 3, w - 6, h - 6, 14);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 5;
  rr(ctx, 9, 9, w - 18, h - 18, 10);
  ctx.stroke();
  const r = 30;
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(14 + r + 6, h / 2, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font(800, String(num).length > 2 ? 24 : 30);
  ctx.fillText(String(num), 14 + r + 6, h / 2 + 1);
  ctx.textAlign = 'left';
  const left = 14 + r * 2 + 22;
  const maxW = w - left - 24;
  let px = 44;
  ctx.font = font(800, px);
  while (px > 24 && ctx.measureText(name).width > maxW) { px -= 2; ctx.font = font(800, px); }
  ctx.fillStyle = '#1f2433';
  ctx.fillText(fitText(ctx, name, maxW), left, h / 2 + 2);
  ctx.restore();
}

/** Kemer tabelası: lacivert pano, sıcak krem harfler, ince altın çerçeve; arka yüzde uğurlama */
export function archCanvas(name, { logo = null, back = false } = {}) {
  const W = 2048;
  const H = 360;
  const c = makeCanvas(W, H);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#2c3876');
  g.addColorStop(1, '#1f285a');
  x.fillStyle = g;
  rr(x, 6, 6, W - 12, H - 12, 40);
  x.fill();
  x.strokeStyle = '#d9b874';
  x.lineWidth = 7;
  rr(x, 26, 26, W - 52, H - 52, 28);
  x.stroke();
  x.lineWidth = 2;
  rr(x, 40, 40, W - 80, H - 80, 22);
  x.stroke();
  // köşe süsleri
  x.fillStyle = '#d9b874';
  [[64, 64], [W - 64, 64], [64, H - 64], [W - 64, H - 64]].forEach(([px, py]) => {
    x.save(); x.translate(px, py); x.rotate(Math.PI / 4); x.fillRect(-9, -9, 18, 18); x.restore();
  });
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  const top = back ? 'İyi alışverişler' : 'Hoş geldiniz';
  x.font = font(600, 46);
  x.fillStyle = 'rgba(244, 228, 190, 0.85)';
  const t1 = top.toLocaleUpperCase('tr-TR').split('').join('\u200a');
  x.fillText(t1, W / 2, 98);
  let lw = 0;
  let lx = W / 2;
  if (logo && !back) {
    const lh = 150;
    lw = Math.min(260, lh * ((logo.naturalWidth || logo.width) / (logo.naturalHeight || logo.height || 1)));
  }
  const nm = name || 'Bostan';
  let px = 150;
  x.font = font(800, px);
  const maxW = W - 220 - (lw ? lw + 40 : 0);
  while (px > 60 && x.measureText(nm).width > maxW) { px -= 4; x.font = font(800, px); }
  const tw = Math.min(maxW, x.measureText(nm).width);
  if (lw) {
    lx = W / 2 + (lw + 40) / 2;
    const bx = lx - tw / 2 - 40 - lw;
    x.fillStyle = 'rgba(255, 255, 255, 0.94)';
    rr(x, bx - 14, 128, lw + 28, 178, 22);
    x.fill();
    try { x.drawImage(logo, bx, 142, lw, 150); } catch { /* çizilemedi */ }
  }
  x.shadowColor = 'rgba(0, 0, 0, 0.35)';
  x.shadowOffsetY = 4;
  x.shadowBlur = 8;
  x.fillStyle = '#f6e7c4';
  x.fillText(fitText(x, nm, maxW), lx, 222);
  x.shadowColor = 'transparent';
  // alt süs çizgisi
  x.strokeStyle = 'rgba(217, 184, 116, 0.8)';
  x.lineWidth = 3;
  x.beginPath(); x.moveTo(W / 2 - 160, 312); x.lineTo(W / 2 - 24, 312); x.moveTo(W / 2 + 24, 312); x.lineTo(W / 2 + 160, 312); x.stroke();
  x.fillStyle = '#d9b874';
  x.save(); x.translate(W / 2, 312); x.rotate(Math.PI / 4); x.fillRect(-7, -7, 14, 14); x.restore();
  return c;
}

/** Kasanın üstünde asılı ahşap tabela */
export function kasaSignCanvas() {
  const W = 768;
  const H = 260;
  const c = makeCanvas(W, H);
  const x = c.getContext('2d');
  // köşeler saydam kalmasın (malzeme saydam değil): ahşap çerçeve
  x.fillStyle = '#6b4a30';
  x.fillRect(0, 0, W, H);
  x.fillStyle = '#fbf6ea';
  rr(x, 10, 10, W - 20, H - 20, 22);
  x.fill();
  x.strokeStyle = '#2f3fb8';
  x.lineWidth = 8;
  rr(x, 18, 18, W - 36, H - 36, 22);
  x.stroke();
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillStyle = '#1f285a';
  x.font = font(800, 104);
  x.fillText('Kasa', W / 2, 108);
  x.fillStyle = C.mute;
  x.font = font(650, 40);
  x.fillText('Siparişi tamamla', W / 2, 190);
  return c;
}

/* ---------- Karton fiyat etiketi (keçeli kalem) ---------- */

export const TAG = { w: 256, h: 176 };
const INK = '#1d2230';

/** Keçeli kalem: hafif eğik, kenarı taşan mürekkep */
function marker(ctx, text, x, y, { px, color = INK, weight = 800, align = 'left', rot = 0, max = 999 } = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.font = font(weight, px);
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  let t = text;
  if (ctx.measureText(t).width > max) {
    let p = px;
    while (p > px * 0.62 && ctx.measureText(t).width > max) { p -= 1; ctx.font = font(weight, p); }
    t = fitText(ctx, t, max);
  }
  ctx.shadowColor = rgba(color.startsWith('#') ? color : '#1d2230', 0.45);
  ctx.shadowBlur = 1.6;
  ctx.fillStyle = color;
  ctx.fillText(t, 0, 0);
  ctx.globalAlpha = 0.35;
  ctx.fillText(t, 0.7, 0.5);
  ctx.restore();
  ctx.font = font(weight, px);
  return ctx.measureText(t).width;
}

/** Karton zemin: kesik kenarlı kraft, lifli */
function kraft(ctx, w, h, seed) {
  const rnd = rng(seed);
  ctx.beginPath();
  const j = () => (rnd() - 0.5) * 3;
  ctx.moveTo(4 + j(), 6 + j());
  ctx.lineTo(w * 0.5, 3 + j());
  ctx.lineTo(w - 5 + j(), 5 + j());
  ctx.lineTo(w - 3 + j(), h * 0.5);
  ctx.lineTo(w - 6 + j(), h - 4 + j());
  ctx.lineTo(w * 0.45, h - 3 + j());
  ctx.lineTo(5 + j(), h - 6 + j());
  ctx.lineTo(3 + j(), h * 0.5);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, 0, w * 0.3, h);
  g.addColorStop(0, '#dcbb8a');
  g.addColorStop(1, '#ccaa76');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  ctx.clip();
  for (let i = 0; i < 90; i++) {
    ctx.strokeStyle = `rgba(${rnd() > 0.5 ? '255,240,215' : '110,78,40'}, ${0.08 + rnd() * 0.1})`;
    ctx.lineWidth = 0.8;
    const fx = rnd() * w;
    const fy = rnd() * h;
    ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx + (rnd() - 0.5) * 18, fy + (rnd() - 0.5) * 5); ctx.stroke();
  }
  const v = ctx.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.7);
  v.addColorStop(0, 'rgba(0, 0, 0, 0)');
  v.addColorStop(1, 'rgba(90, 60, 25, 0.22)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
  ctx.strokeStyle = 'rgba(95, 65, 30, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

const unitOf = (u) => (u ? `/${String(u).toLocaleUpperCase('tr-TR')}` : '');

/**
 * Kasadaki karton etiket (atlas hücresi). info: describe() çıktısı { name, unit, price, crossed, deal, sym, out }
 * Ad verideki gibi; fiyat ve birim ("/KG", "/BAĞ"); indirimde eski fiyat üstte çizili, yeni fiyat altta turuncu.
 * photo: true ise sağ üstte görsel yeri ayrılır (görsel sonradan drawTagPhoto ile konur)
 */
export function drawTag(ctx, ox, oy, info, photo = false) {
  const { w, h } = TAG;
  const seed = hashOf(info.name);
  const tilt = (((seed % 7) - 3) / 3) * 0.022;
  ctx.save();
  ctx.translate(ox, oy);
  ctx.clearRect(0, 0, w, h);
  kraft(ctx, w, h, seed);
  // zımba
  ctx.fillStyle = 'rgba(70, 50, 28, 0.55)';
  ctx.beginPath(); ctx.arc(w / 2, 12, 3.2, 0, Math.PI * 2); ctx.fill();
  const pw = photo ? 68 : 0;
  const nameW = w - 30 - (pw ? pw + 6 : 0);
  ctx.font = font(800, 25);
  const lines = wrapText(ctx, info.name, nameW, 2);
  lines.forEach((l, i) => marker(ctx, l, 15, 42 + i * 27, { px: 25, rot: tilt, max: nameW }));
  if (info.out) {
    marker(ctx, 'Stokta Yok', 15, h - 26, { px: 32, color: C.bad, rot: -0.03, max: w - 30 });
    ctx.restore();
    return;
  }
  const unit = unitOf(info.unit);
  const price = `${fmtNum(info.price)} ${info.sym || '₺'}`;
  const deal = info.crossed != null;
  const by = h - 18;
  let px = 46;
  ctx.font = font(800, px);
  ctx.font = font(700, 19);
  const uw = ctx.measureText(unit).width;
  ctx.font = font(800, px);
  while (px > 26 && ctx.measureText(price).width > w - 34 - uw) { px -= 2; ctx.font = font(800, px); }
  if (deal) {
    const old = `${fmtNum(info.crossed)} ${info.sym || '₺'}`;
    const ow = marker(ctx, old, 16, by - px - 4, { px: 21, color: '#5a4632', weight: 700, rot: tilt });
    // turuncu kalemle üstü çizili
    ctx.strokeStyle = C.deal;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(13, by - px - 8); ctx.lineTo(19 + ow, by - px - 13); ctx.stroke();
    if (info.deal) {
      ctx.font = font(800, 17);
      const dw = ctx.measureText(info.deal).width + 16;
      const dx = w - 14 - dw;
      const dy = by - px - 28;
      ctx.fillStyle = C.deal;
      rr(ctx, dx, dy, dw, 26, 13);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'left';
      ctx.fillText(info.deal, dx + 8, dy + 19);
    }
  }
  const pwid = marker(ctx, price, 15, by, { px, color: deal ? C.deal : INK, rot: tilt * 0.5 });
  marker(ctx, unit, 21 + pwid, by - 2, { px: 19, color: deal ? C.dealDeep : '#4a3a28', weight: 700, rot: tilt * 0.5 });
  ctx.restore();
}

/** Etiketin sağ üstüne küçük ürün görseli: beyaz çıkartma, hafif eğik */
export function drawTagPhoto(ctx, ox, oy, cut, name) {
  const { w } = TAG;
  const s = 66;
  const x0 = ox + w - 14 - s;
  const y0 = oy + 16;
  const rot = ((hashOf(name) % 5) - 2) * 0.025;
  ctx.save();
  ctx.translate(x0 + s / 2, y0 + s / 2);
  ctx.rotate(rot);
  ctx.shadowColor = 'rgba(60, 40, 20, 0.28)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1.5;
  ctx.fillStyle = '#fffdf8';
  rr(ctx, -s / 2, -s / 2, s, s, 7);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  const src = cut.canvas;
  const k = Math.min((s - 10) / src.width, (s - 10) / src.height);
  ctx.drawImage(src, -src.width * k / 2, -src.height * k / 2, src.width * k, src.height * k);
  ctx.restore();
}

/* ---------- Kara tahta (tebeşir) ---------- */

export const CHALK = { w: 256, h: 300 };

/** Tebeşir yazısı: kırık beyaz, tozlu; üstünden silgi geçmiş gibi noktalı */
function chalk(ctx, text, x, y, { px, color = '#f4f1e8', weight = 800, align = 'left', max = 999 } = {}) {
  ctx.font = font(weight, px);
  let t = text;
  let p = px;
  while (p > px * 0.6 && ctx.measureText(t).width > max) { p -= 1; ctx.font = font(weight, p); }
  t = fitText(ctx, t, max);
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = rgba(color, 0.5);
  ctx.shadowBlur = 3;
  ctx.fillStyle = color;
  ctx.fillText(t, x, y);
  ctx.shadowColor = 'transparent';
  return ctx.measureText(t).width;
}

/**
 * Kara tahta (atlas hücresi): başlık (İndirim / Yeni / Fiyatı Güncellendi), ürün adı (verideki gibi),
 * indirimde eski fiyat çizili ve ok, yeni fiyat turuncu tebeşirle; altta birim. it: highlights öğesi.
 */
export function drawChalkboard(ctx, ox, oy, it) {
  const { w, h } = CHALK;
  const rnd = rng(hashOf(it.name) + 3);
  ctx.save();
  ctx.translate(ox, oy);
  ctx.clearRect(0, 0, w, h);
  // ahşap çerçeve
  ctx.fillStyle = '#8a5d36';
  rr(ctx, 0, 0, w, h, 10);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.fillRect(4, 4, w - 8, 3);
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#2f3a35');
  g.addColorStop(1, '#232b28');
  ctx.fillStyle = g;
  ctx.fillRect(14, 14, w - 28, h - 28);
  // eski yazı izleri, tebeşir tozu
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = `rgba(255, 255, 255, ${0.015 + rnd() * 0.03})`;
    ctx.beginPath(); ctx.ellipse(20 + rnd() * (w - 40), 20 + rnd() * (h - 40), 10 + rnd() * 40, 4 + rnd() * 10, rnd() * 3, 0, Math.PI * 2); ctx.fill();
  }
  const head = it.kind === 'indirim' ? 'İndirim' : it.kind === 'yeni' ? 'Yeni' : it.kind === 'az' ? 'Stokta Az' : 'Fiyatı Güncellendi';
  const hw = chalk(ctx, head, w / 2, 58, { px: it.kind === 'fiyat' ? 24 : 34, align: 'center', color: it.kind === 'indirim' ? '#ffb27a' : '#f4f1e8', max: w - 50 });
  ctx.strokeStyle = 'rgba(244, 241, 232, 0.7)';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(w / 2 - hw / 2, 70); ctx.quadraticCurveTo(w / 2, 66, w / 2 + hw / 2 + 6, 72); ctx.stroke();
  ctx.font = font(750, 23);
  const lines = wrapText(ctx, it.name, w - 50, 3);
  lines.forEach((l, i) => chalk(ctx, l, w / 2, 108 + i * 27, { px: 23, weight: 750, align: 'center', max: w - 50 }));
  let y = 108 + lines.length * 27 + 22;
  const money = (n) => `${fmtNum(n)} ${it.sym || '₺'}`;
  if (it.kind === 'indirim' && it.old) {
    const ow = chalk(ctx, money(it.old), w / 2, y, { px: 22, weight: 650, align: 'center', color: 'rgba(244, 241, 232, 0.75)' });
    ctx.strokeStyle = '#ffb27a';
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(w / 2 - ow / 2 - 4, y - 6); ctx.lineTo(w / 2 + ow / 2 + 4, y - 9); ctx.stroke();
    y += 40;
  } else y += 18;
  chalk(ctx, money(it.price), w / 2, y, { px: 40, align: 'center', color: it.kind === 'indirim' ? '#ffb27a' : '#f4f1e8', max: w - 44 });
  if (it.unit) chalk(ctx, unitOf(it.unit), w / 2, y + 26, { px: 18, weight: 700, align: 'center', color: 'rgba(244, 241, 232, 0.8)' });
  // silgi: tozlu doku
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(0, 0, 0, ${0.25 + rnd() * 0.5})`;
    ctx.fillRect(16 + rnd() * (w - 32), 16 + rnd() * (h - 32), 1.2, 1.2);
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.restore();
}

/* ---------- Gökyüzü ve ışıltı ---------- */

const SKIES = {
  gunduz: { stops: [[0, '#6f9fe0'], [0.28, '#9cc0f0'], [0.46, '#d7e6f8'], [0.5, '#eef2f2'], [1, '#d9d3c6']], sun: [0.6, 0.16, 'rgba(255, 252, 235, 1)', 0.05], clouds: 'rgba(255, 255, 255, 0.85)' },
  gunbatimi: { stops: [[0, '#3d4f8c'], [0.22, '#7a6fa6'], [0.36, '#d68a8a'], [0.45, '#f4a86a'], [0.5, '#ffd39a'], [1, '#caa688']], sun: [0.75, 0.455, 'rgba(255, 226, 160, 1)', 0.07], clouds: 'rgba(255, 196, 160, 0.7)' },
  aksam: { stops: [[0, '#0e1430'], [0.25, '#1c2552'], [0.42, '#3a3f74'], [0.49, '#7a5f7e'], [0.5, '#8d6c80'], [1, '#2a2630']], sun: null, clouds: 'rgba(120, 120, 170, 0.22)', stars: true },
};

/** Gökyüzü küresi dokusu: üst yarı gök (v = 0,5 ufuk); u = 0,75 sokağın sonu (-z) */
export function streetSkyCanvas(saat, mobile = false) {
  const W = mobile ? 1024 : 2048;
  const H = mobile ? 512 : 1024;
  const c = makeCanvas(W, H);
  const x = c.getContext('2d');
  const sk = SKIES[saat] || SKIES.gunduz;
  const g = x.createLinearGradient(0, 0, 0, H);
  sk.stops.forEach(([t, col]) => g.addColorStop(t, col));
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  const rnd = rng(77);
  if (sk.stars) {
    for (let i = 0; i < (mobile ? 260 : 700); i++) {
      const sy = Math.pow(rnd(), 1.6) * H * 0.42;
      x.fillStyle = `rgba(255, 255, 255, ${0.35 + rnd() * 0.6})`;
      const r = rnd() < 0.08 ? 1.6 : 0.8;
      x.beginPath(); x.arc(rnd() * W, sy, r * (W / 2048) * 1.4, 0, Math.PI * 2); x.fill();
    }
    // hilal
    const mx = W * 0.62;
    const my = H * 0.2;
    const mr = W * 0.012;
    const mg = x.createRadialGradient(mx, my, mr, mx, my, mr * 5);
    mg.addColorStop(0, 'rgba(255, 244, 214, 0.35)');
    mg.addColorStop(1, 'rgba(255, 244, 214, 0)');
    x.fillStyle = mg;
    x.beginPath(); x.arc(mx, my, mr * 5, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#fff3d2';
    x.beginPath(); x.arc(mx, my, mr, 0, Math.PI * 2); x.fill();
    x.fillStyle = sk.stops[1][1];
    x.beginPath(); x.arc(mx + mr * 0.45, my - mr * 0.2, mr * 0.88, 0, Math.PI * 2); x.fill();
  }
  if (sk.sun) {
    const [u, v, col, rad] = sk.sun;
    const sx = u * W;
    const sy = v * H;
    const r = rad * W;
    const sg = x.createRadialGradient(sx, sy, 0, sx, sy, r * 4);
    sg.addColorStop(0, col);
    sg.addColorStop(0.12, col);
    sg.addColorStop(0.3, col.replace(', 1)', ', 0.35)'));
    sg.addColorStop(1, col.replace(', 1)', ', 0)'));
    x.fillStyle = sg;
    x.beginPath(); x.arc(sx, sy, r * 4, 0, Math.PI * 2); x.fill();
  }
  // yumuşak bulutlar: üst üste binen yarı saydam daireler, ufka yakın yassı
  const clouds = mobile ? 12 : 20;
  for (let i = 0; i < clouds; i++) {
    const cx = rnd() * W;
    const cy = H * (0.18 + rnd() * 0.26);
    const flat = 0.35 + (cy / H - 0.18) * 0.8;
    const n = 6 + Math.floor(rnd() * 6);
    const sz = W * (0.018 + rnd() * 0.02);
    for (let j = 0; j < n; j++) {
      const px = cx + (rnd() - 0.5) * sz * 5;
      const py = cy + (rnd() - 0.5) * sz * flat;
      const r = sz * (0.6 + rnd() * 0.8);
      for (const ox of [0, -W, W]) {
        const cg = x.createRadialGradient(px + ox, py, 0, px + ox, py, r);
        cg.addColorStop(0, sk.clouds);
        cg.addColorStop(1, sk.clouds.replace(/[\d.]+\)$/, '0)'));
        x.fillStyle = cg;
        x.beginPath(); x.ellipse(px + ox, py, r * 1.4, r * flat * 1.1, 0, 0, Math.PI * 2); x.fill();
      }
    }
  }
  return c;
}

/** Ampul ve fener ışıltısı (nokta bulutu) */
export function glowSprite() {
  const c = makeCanvas(64, 64);
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255, 236, 190, 1)');
  g.addColorStop(0.18, 'rgba(255, 214, 140, 0.75)');
  g.addColorStop(0.45, 'rgba(255, 190, 110, 0.2)');
  g.addColorStop(1, 'rgba(255, 180, 100, 0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return c;
}

/** Dükkân içi arka duvar: loş raflar ve sıcak ışık (girilmez, yalnızca görünür) */
export function interiorCanvas() {
  const c = makeCanvas(256, 128);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, '#6b5640');
  g.addColorStop(1, '#3e3125');
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 128);
  const rnd = rng(41);
  [34, 70, 104].forEach(y => {
    x.fillStyle = 'rgba(30, 20, 12, 0.55)';
    x.fillRect(0, y, 256, 4);
    for (let px = 4; px < 250; px += 10 + rnd() * 8) {
      const hh = 10 + rnd() * 16;
      const hue = Math.floor(rnd() * 360);
      x.fillStyle = `hsla(${hue}, 30%, ${38 + rnd() * 16}%, 0.75)`;
      x.fillRect(px, y - hh, 6 + rnd() * 6, hh);
    }
  });
  const v = x.createRadialGradient(128, 30, 10, 128, 60, 170);
  v.addColorStop(0, 'rgba(255, 220, 160, 0.25)');
  v.addColorStop(1, 'rgba(0, 0, 0, 0.35)');
  x.fillStyle = v;
  x.fillRect(0, 0, 256, 128);
  return c;
}

/** Cephe atlasının gece hâli (ışıyan pencereler): aynı hücre düzeni; pencerelerin yarısından fazlası yanar */
export function facadeNight(mobile = false) {
  const cw = mobile ? 64 : 128;
  const ch = mobile ? 116 : 232;
  const c = makeCanvas(cw * FACADE.cols, ch * FACADE.rows);
  const x = c.getContext('2d');
  x.fillStyle = '#000';
  x.fillRect(0, 0, c.width, c.height);
  const k = cw / 128;
  const rnd = rng(23 + 101);
  for (let i = 0; i < FACADE.cols * FACADE.rows; i++) {
    const kind = i % 4;
    const ox = (i % FACADE.cols) * cw;
    const oy = Math.floor(i / FACADE.cols) * ch;
    x.save();
    x.translate(ox, oy);
    x.scale(k, k);
    const door = kind === 3;
    const wx = door ? 36 : 32;
    const ww = door ? 56 : 64;
    const wy = door ? 46 : 62;
    const wh = door ? 232 - 9 - 46 - 2 : 104;
    if (kind === 1) {
      // kapalı panjurun aralıklarından sızan ışık
      if (rnd() < 0.5) {
        x.fillStyle = 'rgba(255, 190, 110, 0.55)';
        for (let yy = wy + 4; yy < wy + wh - 2; yy += 5) x.fillRect(wx + 3, yy, ww - 6, 1.2);
      }
    } else if (rnd() < 0.62) {
      const g = x.createRadialGradient(wx + ww / 2, wy + wh * 0.45, 4, wx + ww / 2, wy + wh * 0.5, wh * 0.8);
      const warm = rnd() < 0.8;
      g.addColorStop(0, warm ? 'rgba(255, 214, 140, 1)' : 'rgba(210, 225, 255, 0.9)');
      g.addColorStop(1, warm ? 'rgba(230, 140, 60, 0.75)' : 'rgba(120, 150, 210, 0.6)');
      x.fillStyle = g;
      x.fillRect(wx + 3, wy + 3, ww - 6, wh - 6);
      // pencere kayıtları ve perde gölgesi
      x.fillStyle = '#000';
      x.fillRect(wx + ww / 2 - 1.5, wy, 3, wh);
      if (!door) x.fillRect(wx, wy + wh * 0.36 - 1.5, ww, 3);
      x.fillStyle = 'rgba(0, 0, 0, 0.35)';
      if (rnd() < 0.5) x.fillRect(wx + 3, wy + 3, ww * 0.3, wh - 6);
    }
    x.restore();
  }
  return c;
}
