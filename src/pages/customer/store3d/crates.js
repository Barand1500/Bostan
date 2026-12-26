import * as THREE from 'three';
import { SD } from './street';
import { DIM } from './layout';
import { PAR, ROW_SHADE, instanced, packMaterial, ringGeo } from './packages';
import { TAG, drawTag, drawTagPhoto, hashOf } from './street-art';

/*
 * Manav tezgahının ürünleri (packages.js createRack ile aynı arayüz; motor değişmeden yükler, seçer, gizler).
 *   - Kilo ya da bağ ile satılan ürün kasada dökme yığındır: alçak tepecik ve üstünde düşük çokgenli parçalar.
 *     Biçim addan gelir (uzun: salatalık, patlıcan, havuç…; demet: maydanoz, dereotu…; baş: marul, lahana…;
 *     yoksa yuvarlak); boy da addan. Renk ürün fotoğrafının beyaz olmayan baskın renginden; görsel yoksa addan.
 *   - Paketli ürün kasada dizili (önde fotoğraf yüzü, arkada ikinci sıra) ya da dükkân rafındadır.
 * Bir tezgahın bütün yığın parçaları tek InstancedMesh (ince / kaba geometri), paketler iki InstancedMesh.
 * Seçme vekili: göz başına iki dörtgen (kasanın önü ve üstü) = 4 üçgen.
 */

const IN = 0.03;                              // kasa duvarı payı
const IW = SD.CW - 2 * IN;                    // kasanın içi: sokak boyunca
const ID = SD.CD - 2 * IN;                    // kasanın içi: derinlik
const PK = SD.PK;
const PGAP = 0.012;

const fold = (s) => String(s || '').toLocaleUpperCase('tr-TR')
  .replace(/Ş/g, 'S').replace(/İ/g, 'I').replace(/Ğ/g, 'G').replace(/Ü/g, 'U').replace(/Ö/g, 'O').replace(/Ç/g, 'C');
const rng = (seed) => { let s = seed % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

/* ---------- Ürün türü: addan biçim, boy ve yedek renk ---------- */

// [ad kalıbı, biçim, yarıçap (m), renk, { sx, sy, sz: en-boy, len: uzun parçanın boyu, cap: sap / çanak rengi }]
const PRODUCE = [
  [/\b(MARUL|LAHANA|KARNABAHAR|BROKOLI|AYSBERG|KIVIRCIK|GOBEK)\b/, 'head', 0.085, '#8cc05a'],
  [/\b(MAYDANOZ|DEREOTU|ROKA|NANE|TERE|REYHAN|FESLEGEN|SEMIZOTU|PAZI|ISPANAK|KISNIS|TAZE SOGAN|YESIL SOGAN)\b/, 'bunch', 0.045, '#3f8a35'],
  [/\bKARPUZ\b/, 'round', 0.12, '#3d6e34', { sx: 1.25 }],
  [/\bKAVUN\b/, 'round', 0.085, '#d8c06a', { sx: 1.2 }],
  [/\bPIRASA\b/, 'long', 0.028, '#b8d08a', { len: 0.34 }],
  [/\b(SALATALIK|HIYAR)\b/, 'long', 0.024, '#4f7d2f', { len: 0.17 }],
  [/\bPATLICAN\b/, 'long', 0.034, '#3f2347', { len: 0.2, cap: '#3f6a2a' }],
  [/\bKABAK\b/, 'long', 0.03, '#8db255', { len: 0.2 }],
  [/\bHAVUC\b/, 'long', 0.019, '#e5731f', { len: 0.16, cap: '#5a9a3a' }],
  [/\bMUZ\b/, 'long', 0.022, '#f1cf3a', { len: 0.17 }],
  [/\bKAPYA\b/, 'long', 0.026, '#c9302c', { len: 0.15 }],
  [/\bBIBER\b/, 'long', 0.018, '#4e8f2c', { len: 0.13 }],
  [/\b(FASULYE|BORULCE)\b/, 'long', 0.01, '#5e9a3a', { len: 0.14 }],
  [/\bBAMYA\b/, 'long', 0.012, '#5f8f3a', { len: 0.07 }],
  [/\bNAR\b/, 'round', 0.05, '#a8202e', { cap: '#7a1a22' }],
  [/\bAYVA\b/, 'round', 0.05, '#e3c13c', { sy: 1.1 }],
  [/\bGREYFURT\b/, 'round', 0.05, '#f3a14f'],
  [/\bPORTAKAL\b/, 'round', 0.043, '#f08a1c'],
  [/\bMANDALINA\b/, 'round', 0.034, '#f39a2b', { sy: 0.84 }],
  [/\bLIMON\b/, 'round', 0.033, '#f2d43a', { sx: 1.28 }],
  [/\bKIVI\b/, 'round', 0.03, '#8a6a3a', { sx: 1.22 }],
  [/\bGRANNY\b/, 'round', 0.04, '#9cc44f'],
  [/\bELMA\b/, 'round', 0.04, '#c0303a', { sy: 0.92 }],
  [/\bARMUT\b/, 'round', 0.038, '#c4c34a', { sy: 1.28 }],
  [/\bDOMATES\b/, 'round', 0.04, '#e0412b', { sy: 0.86, cap: '#3f7a2a' }],
  [/\bCILEK\b/, 'round', 0.02, '#d7263d', { sy: 1.15 }],
  [/\b(KIRAZ|VISNE)\b/, 'round', 0.016, '#8e1b2b'],
  [/\bUZUM\b/, 'round', 0.014, '#5b2a5e'],
  [/\b(ERIK|KAYISI|SEFTALI|NEKTARIN|INCIR)\b/, 'round', 0.03, '#d98a3a'],
  [/\bPATATES\b/, 'round', 0.04, '#c9a26b', { sx: 1.3, sy: 0.8 }],
  [/\bSARIMSAK\b/, 'round', 0.026, '#efe6d6'],
  [/\bSOGAN\b/, 'round', 0.037, '#b5793f'],
  [/\bMANTAR\b/, 'round', 0.026, '#d9c7a6', { sy: 0.7 }],
  [/\b(TURP|PANCAR)\b/, 'round', 0.035, '#9c2346'],
  [/\bENGINAR\b/, 'round', 0.045, '#5f7d3f'],
  [/\b(CEVIZ|FINDIK|BADEM|FISTIK|KESTANE)\b/, 'round', 0.015, '#8a5a32'],
];
const BUNCH_UNIT = /^(BAG|DEMET|DESTE)$/;

/** Dökme ürünün yığın türü: { mode, r, color (THREE.Color, yedek), sx, sy, sz, len, cap } */
export function produceOf(p) {
  const name = ` ${fold(p?.name).replace(/[^A-Z0-9]+/g, ' ')} `;
  const units = [p?.unit, ...(Array.isArray(p?.fiyatlar) ? p.fiyatlar.map(f => f.birim_adi) : [])].map(u => fold(u).replace(/[^A-Z]/g, ''));
  let row = PRODUCE.find(r => r[0].test(name));
  if (!row && units.some(u => BUNCH_UNIT.test(u))) row = [null, 'bunch', 0.045, '#3f8a35'];
  const [, mode, r, hex, o = {}] = row || [null, 'round', 0.04, '#b9a27a'];
  return {
    mode, r, color: new THREE.Color(hex), known: !!row,
    sx: o.sx || 1, sy: o.sy || 1, sz: o.sz || 1, len: o.len || 0.16, cap: o.cap ? new THREE.Color(o.cap) : null,
  };
}

/** Fotoğrafın beyaz olmayan baskın rengi (kesimde saklanır): ton kutularında en kalabalık olanın ortalaması */
export function dominantColor(cut) {
  if (!cut) return null;
  if (cut.dom !== undefined) return cut.dom;
  let out = null;
  try {
    const c = cut.canvas;
    const w = c.width;
    const h = c.height;
    const d = c.getContext('2d').getImageData(0, 0, w, h).data;
    const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 5000)));
    const bins = new Map();
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const i = (y * w + x) * 4;
        if (d[i + 3] < 200) continue;
        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];
        const mx = Math.max(r, g, b);
        const mn = Math.min(r, g, b);
        const v = mx / 255;
        const s = mx ? (mx - mn) / mx : 0;
        if ((v > 0.88 && s < 0.14) || v < 0.12) continue;   // beyaz zemin, parlama, siyah çizgi
        let hue = 0;
        if (mx !== mn) {
          if (mx === r) hue = ((g - b) / (mx - mn) + 6) % 6;
          else if (mx === g) hue = (b - r) / (mx - mn) + 2;
          else hue = (r - g) / (mx - mn) + 4;
        }
        const key = s < 0.16 ? 200 + Math.floor(v * 3) : Math.floor(hue * 3) * 3 + Math.min(2, Math.floor(v * 3));
        const wgt = s < 0.16 ? 0.45 : 0.6 + s;
        const e = bins.get(key) || { n: 0, r: 0, g: 0, b: 0 };
        e.n += wgt; e.r += r * wgt; e.g += g * wgt; e.b += b * wgt;
        bins.set(key, e);
      }
    }
    let best = null;
    for (const e of bins.values()) if (!best || e.n > best.n) best = e;
    if (best && best.n > 4) out = [best.r / best.n, best.g / best.n, best.b / best.n];
  } catch { out = null; }
  cut.dom = out;
  return out;
}

/* ---------- Yığın parçaları (kasanın yerel ekseninde: u derinlik, w sokak boyunca, y kasa tabanından) ---------- */

const F = 12; // parça kaydı: u, y, w, yaw, tilt, roll, sx, sy, sz, gölge, renk (0 ürün, 1 sap, 2 açık), sahibi

function pusher(list) {
  return (u, y, w, yaw, tilt, roll, sx, sy, sz, shade, col = 0, owner = -1) => {
    const i = list.length / F;
    list.push(u, y, w, yaw, tilt, roll, sx, sy, sz, shade, col, owner < 0 ? i : owner);
    return i;
  };
}

function genRound(K, ch, rnd, put, fine) {
  const r0 = K.r;
  const ext = Math.max(K.sx, K.sz, 1);
  const sp = 2 * r0 * ext * 0.9;
  const nz = Math.max(1, Math.round(IW / sp));
  const nd = Math.max(1, Math.round(ID / sp));
  const dome = Math.min(0.1, ch * 0.4 + r0 * 0.25);
  const H = (u, w) => { const a = (u - SD.CD / 2) / (ID / 2); const b = w / (IW / 2); return Math.max(0, 1 - 0.6 * (a * a + b * b)); };
  const one = (u, w, lift, sh) => {
    const rr = r0 * (0.86 + rnd() * 0.26);
    const y = ch - r0 * 0.3 + dome * H(u, w) + lift;
    const i = put(u, y, w, rnd() * 6.28, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5, rr * K.sx, rr * K.sy, rr * K.sz, sh * (0.84 + 0.16 * H(u, w)));
    if (fine && K.cap && lift > 0) put(u, y + rr * K.sy * 0.92, w, rnd() * 6.28, 0, 0, rr * 0.42, rr * 0.16, rr * 0.42, 1, 1, i);
  };
  for (let i = 0; i < nd; i++) {
    const odd = i % 2 && nz > 1;
    const n = nz - (odd ? 1 : 0);
    if (!fine && i % 2) continue;
    for (let k = 0; k < n; k++) {
      if (!fine && k % 2) continue;
      const u = IN + ((i + 0.5) * ID) / nd + (rnd() - 0.5) * r0 * 0.3;
      const w = -IW / 2 + ((k + 0.5 + (odd ? 0.5 : 0)) * IW) / nz + (rnd() - 0.5) * r0 * 0.3;
      one(u, w, 0, 1);
    }
  }
  // tepe: ortada ikinci kat
  const tz = Math.max(1, nz - 2);
  const td = Math.max(1, nd - 2);
  if (nz > 2 || nd > 2) {
    for (let i = 0; i < td; i++) {
      for (let k = 0; k < tz; k++) {
        if (!fine && (i + k) % 2) continue;
        const u = SD.CD / 2 + (i - (td - 1) / 2) * sp * 0.95 + (rnd() - 0.5) * r0 * 0.3;
        const w = (k - (tz - 1) / 2) * sp * 0.95 + (rnd() - 0.5) * r0 * 0.3;
        one(u, w, r0 * 0.95, 1.04);
      }
    }
  }
  return ch - r0 * 0.3 + dome;
}

function genLong(K, ch, rnd, put, fine, nx) {
  const r0 = K.r;
  const L = Math.min(K.len, ID * 0.96);
  const nA = Math.max(1, Math.floor(ID / (L * 0.98)));
  const step = 2 * r0 * 1.12;
  const n = Math.max(1, Math.floor(IW / step));
  const layers = fine ? 2 : 1;
  for (let ly = 0; ly < layers; ly++) {
    const m = n - ly;
    for (let a = 0; a < nA; a++) {
      const u = IN + ((a + 0.5) * ID) / nA;
      for (let k = 0; k < m; k++) {
        const w = -IW / 2 + (k + 0.5 + ly * 0.5) * (IW / n) + (rnd() - 0.5) * r0 * 0.4;
        const len = L * (0.88 + rnd() * 0.2);
        const rr = r0 * (0.88 + rnd() * 0.24);
        const y = ch - r0 * 0.4 + ly * r0 * 1.55 + (rnd() - 0.5) * r0 * 0.3;
        const yaw = (rnd() - 0.5) * 0.36;
        const i = put(u, y, w, yaw, 0, (rnd() - 0.5) * 0.16, len / 2, rr, rr, ly ? 1.04 : 0.9);
        if (fine && K.cap) {
          const e = (len / 2) * 0.94 * (rnd() > 0.5 ? 1 : -1);
          put(u - nx * Math.cos(yaw) * e, y, w - Math.sin(yaw) * e, yaw, 0, 0, rr * 0.7, rr * 0.8, rr * 0.8, 1, 1, i);
        }
      }
    }
  }
  return ch - r0 * 0.4 + (layers - 1) * r0 * 1.55 + r0;
}

function genBunch(K, ch, rnd, put, fine, nx) {
  const nz = 4;
  const nd = 2;
  const lean = 0.38;
  for (let i = 0; i < nd; i++) {
    for (let k = 0; k < nz; k++) {
      if (!fine && (i + k) % 2) continue;
      const u = IN + ((i + 0.5) * ID) / nd;
      const w = -IW / 2 + ((k + 0.5) * IW) / nz + (rnd() - 0.5) * 0.02;
      const roll = -nx * (lean + (rnd() - 0.5) * 0.2);
      const stem = put(u, ch - 0.035, w, 0, (rnd() - 0.5) * 0.2, roll, 0.022, 0.085, 0.022, 1, 2);
      const tu = u - Math.sin(lean) * 0.09;
      const ty = ch + 0.045 + i * 0.03;
      const leaves = fine ? 3 : 1;
      for (let l = 0; l < leaves; l++) {
        const a = (l / leaves) * 6.28 + rnd();
        const rr = K.r * (0.85 + rnd() * 0.3) * (fine ? 1 : 1.35);
        put(tu + Math.cos(a) * 0.025, ty + (rnd() - 0.5) * 0.02, w + Math.sin(a) * 0.028, rnd() * 6.28, (rnd() - 0.5) * 0.4, roll * 0.5, rr, rr * 0.72, rr, 0.92 + rnd() * 0.16, 0, stem);
      }
    }
  }
  return ch + 0.09;
}

function genHead(K, ch, rnd, put, fine) {
  const r0 = K.r;
  const nz = Math.max(1, Math.round(IW / (2 * r0)));
  const nd = Math.max(1, Math.round(ID / (2 * r0)));
  const head = (u, w, lift) => {
    const rr = r0 * (0.9 + rnd() * 0.18);
    const y = ch - rr * 0.15 + lift;
    const i = put(u, y, w, rnd() * 6.28, (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.3, rr, rr * 0.86, rr, 1);
    if (!fine) return;
    for (let l = 0; l < 3; l++) {
      const a = (l / 3) * 6.28 + rnd();
      put(u + Math.cos(a) * rr * 0.32, y - rr * 0.34, w + Math.sin(a) * rr * 0.32, a, (rnd() - 0.5) * 0.3, 0, rr * 0.98, rr * 0.48, rr * 0.98, 1.08, 2, i);
    }
  };
  for (let i = 0; i < nd; i++) {
    for (let k = 0; k < nz; k++) {
      head(IN + ((i + 0.5) * ID) / nd, -IW / 2 + ((k + 0.5) * IW) / nz, 0);
    }
  }
  if (nz * nd >= 4) head(SD.CD / 2, 0, r0 * 0.75);
  return ch + r0 * 1.4;
}

/** Bir kasanın yığını: { fine, coarse, pick (elde tutulunca gizlenecek parça), top (en yüksek nokta) } */
function heapOf(K, s, seed) {
  const out = {};
  for (const fine of [true, false]) {
    const list = [];
    const put = pusher(list);
    const rnd = rng(seed);
    const ch = s.ch;
    // tepecik: parçaların altındaki boşluğu doldurur (koyu)
    const mound = put(SD.CD / 2, 0.02, 0, 0, 0, 0, ID / 2, 0.1, IW / 2, fine ? 0.6 : 0.78);
    let top;
    if (K.mode === 'long') top = genLong(K, ch, rnd, put, fine, s.nx);
    else if (K.mode === 'bunch') top = genBunch(K, ch, rnd, put, fine, s.nx);
    else if (K.mode === 'head') top = genHead(K, ch, rnd, put, fine);
    else top = genRound(K, ch, rnd, put, fine);
    list[mound * F + 7] = Math.max(0.04, (K.mode === 'bunch' ? ch * 0.8 : top - K.r * (fine ? 0.9 : 0.4)) - 0.02);
    out[fine ? 'fine' : 'coarse'] = new Float32Array(list);
    out.top = Math.max(out.top || 0, top);
  }
  // elde tutulunca gizlenecek parça: önde ve yüksekte olan
  let best = -1;
  let bv = -Infinity;
  const L = out.fine;
  for (let i = 1; i < L.length / F; i++) {
    if (L[i * F + 11] !== i) continue;
    const v = L[i * F + 1] - L[i * F] * 0.4;
    if (v > bv) { bv = v; best = i; }
  }
  out.pick = best;
  return out;
}

/* ---------- Fiyat etiketi: kasada çubuğa takılı karton, rafta tahtanın altında asılı ---------- */

const TAG_W = 0.22;
const TAG_H = TAG_W * (TAG.h / TAG.w);
const TAG_TILT = 0.2;

/** Etiketin yeri: { x, y, z, w, h, nx, tilt, stick: [x, z, y0, y1] | null } (y: merkez) */
export function tagPose(s) {
  if (s.kind === 'shelf') {
    const w = 0.15;
    const h = w * (TAG.h / TAG.w);
    return { x: s.faceX + s.nx * 0.03, y: s.y - 0.035 - h / 2, z: s.z, w, h, nx: s.nx, tilt: 0, stick: null };
  }
  const right = -s.nx;                                  // tezgaha bakanın sağı (z ekseninde)
  const z = s.z + right * (SD.CW / 2 - TAG_W / 2 - 0.02);
  const u = 0.05;
  const x = s.faceX - s.nx * u;
  // dökme yığında kasanın ağzında; paketlide paketlerin (en çok ITEM_H × PK) üstünde, çubuğa takılı
  const y0 = s.y + (s.heap ? s.ch - 0.035 : Math.max(s.ch, DIM.ITEM_H * PK) + 0.012);
  const yc = y0 + (TAG_H / 2) * Math.cos(TAG_TILT);
  return { x: x - s.nx * Math.sin(TAG_TILT) * (TAG_H / 2), y: yc, z, w: TAG_W, h: TAG_H, nx: s.nx, tilt: TAG_TILT, stick: [x - s.nx * 0.012, z, s.y + 0.02, y0 + 0.02] };
}

/** Etiket dörtgeni (2 üçgen): sokağa bakar, arkaya hafif yatık */
export function tagQuad(s, uv) {
  const t = tagPose(s);
  const hw = t.w / 2;
  const hh = t.h / 2;
  const ct = Math.cos(t.tilt);
  const st = Math.sin(t.tilt);
  // yukarı yön: arkaya yatık (sokağın tersine)
  const ux = -t.nx * st;
  const uy = ct;
  const rz = -t.nx;                                     // bakana göre sağ
  const P = (a, b) => [t.x + ux * b * hh, t.y + uy * b * hh, t.z + rz * a * hw];
  const pos = [...P(-1, -1), ...P(1, -1), ...P(1, 1), ...P(-1, 1)];
  const nxv = t.nx * ct;
  const nyv = st;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([nxv, nyv, 0, nxv, nyv, 0, nxv, nyv, 0, nxv, nyv, 0], 3));
  const [u0, v0, u1, v1] = uv;
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

/** Etiket atlas hücresini çiz; görsel sonradan küçük çıkartma olarak eklenir. lb: motorun etiket kaydı */
export function paintTag(lb, pi, info, p, cut) {
  const { x, y } = lb.cellRect(pi);
  drawTag(lb.ctx, x, y, info, !!p.image && !info.out);
  if (!p.image || info.out || !cut) return;
  cut(p.image, 160).then(c => {
    if (!c || !lb.alive) return;
    drawTagPhoto(lb.ctx, x, y, c, p.name);
    lb.dirty = true;
  });
}

/* ---------- Tezgah ---------- */

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _c = new THREE.Color();
const Q_L = new THREE.Quaternion();
const Q_R = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
const PALE = new THREE.Color(0xf2f0d8);

/**
 * o: { a: tezgah, tex, cellXY(pi), size, items, mobile, cold } (createRack ile aynı)
 * setItem(pi, it, cut): cut verilirse dökme ürünün rengi fotoğraftan alınır
 */
export function createStall({ a, tex, cellXY, size, items, mobile = false, cold = false }) {
  const quadSlot = [];
  const slotQuad = [];
  a.slots.forEach((s, si) => {
    if (a.products[s.pi].p.inStock === false) { slotQuad.push(-1); return; }
    slotQuad.push(quadSlot.length);
    quadSlot.push(si);
  });

  const group = new THREE.Group();
  const box = a.box;
  const sphere = new THREE.Sphere(new THREE.Vector3((box.x0 + box.x1) / 2, 0.9, (box.z0 + box.z1) / 2), Math.hypot((box.x1 - box.x0) / 2 + 0.5, 1.2, (box.z1 - box.z0) / 2) + 0.3);

  // Dökme ürünler: kasa başına parça listesi (addan, bir kez); renk fotoğraf gelince değişir
  const kinds = a.products.map(pr => (pr.heap ? produceOf(pr.p) : null));
  const colors = kinds.map(k => (k ? k.color.clone() : null));
  const heaps = new Map();
  let capH = 0;
  a.slots.forEach((s, si) => {
    if (!s.heap || slotQuad[si] < 0) return;
    const h = heapOf(kinds[s.pi], s, hashOf(`${s.pid}|${si}`) + 11);
    heaps.set(si, h);
    capH += Math.max(h.fine.length, h.coarse.length) / F;
  });
  const heapMat = new THREE.MeshStandardMaterial({ roughness: 0.52, metalness: 0 });
  const geoFine = mobile ? new THREE.SphereGeometry(1, 5, 4) : new THREE.SphereGeometry(1, 7, 5);
  const geoCoarse = new THREE.SphereGeometry(1, 5, 3);
  let heapMesh = null;
  if (capH) {
    heapMesh = new THREE.InstancedMesh(geoFine, heapMat, capH);
    heapMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capH * 3), 3);
    heapMesh.count = 0;
    heapMesh.boundingSphere = sphere;
    heapMesh.frustumCulled = true;
    group.add(heapMesh);
  }

  // Paketliler: kasada en çok 3 yan yana × 2 sıra, rafta 2 sıra
  const packSlots = a.slots.map((s, si) => (!s.heap && slotQuad[si] >= 0 ? si : -1)).filter(si => si >= 0);
  const capP = packSlots.reduce((n, si) => n + (a.slots[si].kind === 'shelf' ? 2 : 6), 0);
  let mat = null;
  let fine = null;
  let coarse = null;
  if (capP) {
    mat = packMaterial(tex, cold ? 0xe4eeff : 0xffffff);
    fine = instanced(ringGeo(10, mobile ? 6 : 8), mat, capP); // mobilde gövde eğrisi biraz kaba (üçgen bütçesi)
    coarse = instanced(ringGeo(14, 1), mat, capP);
    [fine, coarse].forEach(m => { m.boundingSphere = sphere; m.frustumCulled = true; group.add(m); });
  }

  // Seçme vekili: kasanın önü (dikey) ve üstü (yatay); rafta ön yüz ve orta kanat
  const nq = quadSlot.length;
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Math.max(1, nq) * 8 * 3), 3));
  const pidx = [];
  for (let q = 0; q < nq; q++) { const b = q * 8; pidx.push(b, b + 1, b + 2, b, b + 2, b + 3, b + 4, b + 5, b + 6, b + 4, b + 6, b + 7); }
  pg.setIndex(pidx);
  const pick = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  pick.visible = false;
  group.add(pick);

  const hidden = new Set();
  let dirty = true;
  let lod = 0;

  function writeHeap(M, s, h, si, far) {
    const L = far ? h.coarse : h.fine;
    const base = colors[s.pi];
    const K = kinds[s.pi];
    const hide = hidden.has(si) ? h.pick : -2;
    const n = L.length / F;
    for (let i = 0; i < n; i++) {
      const o = i * F;
      if (L[o + 11] === hide) continue;
      const u = L[o];
      _p.set(s.faceX - s.nx * u, s.y + L[o + 1], s.z + L[o + 2]);
      _e.set(L[o + 4], L[o + 3], L[o + 5]);
      _q.setFromEuler(_e);
      _s.set(L[o + 6], L[o + 7], L[o + 8]);
      _m.compose(_p, _q, _s);
      const k = M.n++;
      heapMesh.setMatrixAt(k, _m);
      const col = L[o + 10];
      if (col === 1 && K.cap) _c.copy(K.cap);
      else if (col === 2) _c.copy(base).lerp(PALE, 0.4);
      else _c.copy(base);
      // parça başına küçük ton farkı (aynı kasada hepsi birebir aynı olmasın)
      const j = Math.sin((i + 1) * 12.9898 + si * 78.233) * 43758.5453;
      const jit = 0.92 + (j - Math.floor(j)) * 0.16;
      _c.multiplyScalar(L[o + 9] * jit);
      heapMesh.instanceColor.setXYZ(k, _c.r, _c.g, _c.b);
    }
  }

  function writePack(M, it, s, x, z, r, farMesh) {
    const i = M.n++;
    const g = M.mesh.geometry;
    const sc = PK;
    _p.set(x, s.y + 0.012, z);
    _q.copy(s.nx > 0 ? Q_L : Q_R);
    _s.set(it.d * sc, it.h * sc, it.w * sc);
    _m.compose(_p, _q, _s);
    M.mesh.setMatrixAt(i, _m);
    M.mesh.instanceColor.setXYZ(i, it.color.r, it.color.g, it.color.b);
    const [cx, cy] = cellXY(s.pi);
    const [W, H] = size;
    g.attributes.pkCell.setXYZW(i, (cx + it.rect[0]) / W, 1 - (cy + it.rect[3]) / H, (cx + it.rect[2]) / W, 1 - (cy + it.rect[1]) / H);
    const p = farMesh ? it.flat : it.prof;
    g.attributes.pkP0.setXYZW(i, p[0], p[1], p[2], p[3]);
    g.attributes.pkP1.setXYZW(i, p[4], p[5], p[6], p[7]);
    g.attributes.pkP2.setXYZW(i, p[8], p[9], p[10], p[11]);
    const par = PAR[it.form] || PAR.box;
    g.attributes.pkPar.setXYZW(i, par[0], ROW_SHADE[Math.min(2, r)], par[1], lod && !it.coarse ? 1 : 0);
  }

  function rebuild() {
    dirty = false;
    const HM = { n: 0 };
    const Fm = fine ? { mesh: fine, n: 0 } : null;
    const Cm = coarse ? { mesh: coarse, n: 0 } : null;
    const pp = pg.attributes.position.array;
    quadSlot.forEach((si, q) => {
      const s = a.slots[si];
      const o = q * 24;
      let v;
      if (s.heap) {
        const h = heaps.get(si);
        writeHeap(HM, s, h, si, lod > 0);
        const xf = s.faceX;
        const xb = s.faceX - s.nx * SD.CD;
        const y0 = s.y;
        const yt = s.y + Math.max(s.ch, h.top) + 0.02;
        const hw = SD.CW / 2;
        v = [xf, y0, s.z - hw, xf, y0, s.z + hw, xf, yt, s.z + hw, xf, yt, s.z - hw,
          xf, yt, s.z - hw, xf, yt, s.z + hw, xb, yt, s.z + hw, xb, yt, s.z - hw];
      } else {
        const it = items[s.pi];
        const w = it.w * PK;
        const d = it.d * PK;
        const M = it.coarse || lod ? Cm : Fm;
        const front = s.kind === 'shelf' ? 0.04 : IN + 0.006;
        const room = s.kind === 'shelf' ? SD.SHELF_D - 0.06 : ID - 0.01;
        const rows = lod ? 1 : Math.max(1, Math.min(2, Math.floor((room + PGAP) / (d + PGAP))));
        const across = s.kind === 'shelf' ? 1 : Math.max(1, Math.min(3, Math.floor((IW + PGAP) / (w + PGAP))));
        const span = across * w + (across - 1) * PGAP;
        for (let r = 0; r < rows; r++) {
          for (let k = 0; k < across; k++) {
            if (r === 0 && hidden.has(si) && k === (across >> 1)) continue;
            const x = s.faceX - s.nx * (front + d / 2 + r * (d + PGAP));
            const z = s.z - span / 2 + w / 2 + k * (w + PGAP);
            writePack(M, it, s, x, z, r, M === Cm);
          }
        }
        const xf = s.faceX - s.nx * front;
        const xb = s.faceX - s.nx * (front + rows * (d + PGAP));
        const y0 = s.y;
        const y1 = s.y + Math.max(it.h * PK, s.kind === 'shelf' ? 0.05 : s.ch + 0.04);
        const hw = s.kind === 'shelf' ? SD.SW / 2 : SD.CW / 2;
        if (s.kind === 'shelf') {
          v = [xf, y0, s.z - hw, xf, y0, s.z + hw, xf, y1, s.z + hw, xf, y1, s.z - hw,
            xb, y0, s.z, xf, y0, s.z, xf, y1, s.z, xb, y1, s.z];
        } else {
          const xr = s.faceX;
          const xe = s.faceX - s.nx * SD.CD;
          v = [xr, y0, s.z - hw, xr, y0, s.z + hw, xr, y1, s.z + hw, xr, y1, s.z - hw,
            xr, y1, s.z - hw, xr, y1, s.z + hw, xe, y1, s.z + hw, xe, y1, s.z - hw];
        }
      }
      for (let k = 0; k < 24; k++) pp[o + k] = v[k];
    });
    if (heapMesh) {
      heapMesh.count = HM.n;
      heapMesh.instanceMatrix.needsUpdate = true;
      heapMesh.instanceColor.needsUpdate = true;
    }
    for (const M of [Fm, Cm]) {
      if (!M) continue;
      M.mesh.count = M.n;
      const g = M.mesh.geometry;
      M.mesh.instanceMatrix.needsUpdate = true;
      M.mesh.instanceColor.needsUpdate = true;
      ['pkCell', 'pkP0', 'pkP1', 'pkP2', 'pkPar'].forEach(k => { g.attributes[k].needsUpdate = true; });
    }
    pg.attributes.position.needsUpdate = true;
    pg.computeBoundingSphere();
  }
  rebuild();

  return {
    group, pick, quadSlot, slotQuad,
    setItem(pi, it, cut) {
      items[pi] = it;
      if (kinds[pi]) {
        const rgb = dominantColor(cut);
        if (rgb) colors[pi].setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
      }
      dirty = true;
    },
    setHidden(si, v) { if (v) hidden.add(si); else hidden.delete(si); rebuild(); },
    setLod(v) {
      if (v === lod) return false;
      lod = v;
      if (heapMesh) heapMesh.geometry = v ? geoCoarse : geoFine;
      dirty = true;
      return true;
    },
    update() { if (dirty) rebuild(); },
    dispose() {
      group.removeFromParent();
      geoFine.dispose();
      geoCoarse.dispose();
      heapMesh?.dispose();
      heapMat.dispose();
      if (fine) { fine.geometry.dispose(); coarse.geometry.dispose(); fine.dispose(); coarse.dispose(); mat.dispose(); }
      pg.dispose();
      pick.material.dispose();
    },
  };
}
