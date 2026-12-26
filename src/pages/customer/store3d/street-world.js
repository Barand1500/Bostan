import * as THREE from 'three';
import { DIM } from './layout';
import { rayFree } from './nav';
import * as art from './art';
import * as sa from './street-art';
import { SD } from './street';
import { tagPose } from './crates';
import { canvasTex, quad, mergeAll, buildAtlas } from './world';
import { buildCashier } from './person';
import { money } from './highlights';
import { DEFAULT_MAGAZA3D } from '../../../utils/magaza3d';

/*
 * Manav Çarşısı sahnesi (Ayarlar > 3D Mağaza: tip = manav). Plan street.js'ten gelir.
 *   Gökyüzü, Arnavut kaldırımı, iki üç katlı pastel binalar (pencere atlası), her tezgahın üstünde çizgili tente ve
 *   saçağında reyon adı, sokağa dik asılı tabela, basamaklı ahşap kasalar, arkada loş dükkân ve rafı;
 *   girişte mağaza adlı kemer, sokak boyu ampul dizileri ve flamalar, fenerler, saksılar, pazar arabası;
 *   sokağın sonunda tartılı ahşap kasa tezgahı ve kasiyer.
 * Aynı malzemeli parçalar tek geometride birleşir (bütün çarşı birkaç çizim). Saat (gündüz, gün batımı, akşam)
 * sahne kurulmadan değişir: gökyüzü, ışıklar, yanan pencereler, dükkân içleri, ampuller (setSaat).
 */

const GF = 3.2;                               // zemin kat yüksekliği
const BH = sa.FACADE.bayH;                    // üst kat
const CREAM = '#f7f0e2';
const STONE = '#e3d7c3';
const STONE_D = '#cdbfa8';
const IRON = '#2b2f36';
const WOOD_D = '#6b472c';
const TERRA = '#b65b3c';
const GREEN_D = '#2f4a3a';
const TENTE_PAL = {
  klasik: ['#cf3f3a'],
  yesil: ['#2f8a57'],
  renkli: ['#cf3f3a', '#2f8a57', '#e0832b', '#3a74bf', '#d9a92e', '#8a55a6', '#23938a', '#c9445e'],
};

/** Saate göre ışık: yarımküre, güneş (akşam: sokak lambalarının sıcak ışığı), sis, pozlama; night: gece payı */
export const STREET_MOODS = {
  gunduz: { hemi: [0xe6f0ff, 0xcdbfa8, 1.02], sun: [0xfff2da, 1.3, [-9, 16, 7]], fog: 0xdfe7ee, near: 34, far: 120, env: 0.55, exposure: 1.0, night: 0 },
  gunbatimi: { hemi: [0xffdcc2, 0x8f746a, 0.88], sun: [0xffa65a, 1.2, [-3, 4.5, -16]], fog: 0xf0c098, near: 30, far: 110, env: 0.42, exposure: 1.03, night: 0.45 },
  aksam: { hemi: [0x6170b0, 0x46363c, 0.66], sun: [0xffc583, 0.8, [2, 12, 3]], fog: 0x262b4d, near: 26, far: 92, env: 0.24, exposure: 1.08, night: 1 },
};

const rng = (seed) => { let s = seed % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

/* ---------- Geometri yardımcıları ---------- */

function tint(g, c, ks = null) {
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const k = ks ? ks[i % ks.length] : 1;
    a[i * 3] = c.r * k; a[i * 3 + 1] = c.g * k; a[i * 3 + 2] = c.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const box = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
const boxAt = (x0, x1, y0, y1, z0, z1) => box(Math.abs(x1 - x0), y1 - y0, Math.abs(z1 - z0), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
const cyl = (r0, r1, h, x, y, z, seg = 8) => { const g = new THREE.CylinderGeometry(r0, r1, h, seg); g.translate(x, y, z); return g; };
const ico = (r, x, y, z, d = 0) => { const g = new THREE.IcosahedronGeometry(r, d); g.translate(x, y, z); return g; };

/** Dört köşeli yüz (a sol alt, b sağ alt, c sağ üst, d sol üst; önden bakınca) */
function quad4(p, uv = [0, 0, 1, 1]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p.flat(), 3));
  const [u0, v0, u1, v1] = uv;
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}
function tri(p) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p.flat(), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
  g.setIndex([0, 1, 2]);
  g.computeVertexNormals();
  return g;
}
/** Dikey yüz: yerdeki iki nokta (p, q), (nx, nz) yönüne bakar; her noktanın alt ve üst yüksekliği ayrı */
function vq(nx, nz, px, pz, qx, qz, pa, pb, qa, qb, uv) {
  if (px * nz - pz * nx > qx * nz - qz * nx) return quad4([[qx, qa, qz], [px, pa, pz], [px, pb, pz], [qx, qb, qz]], uv);
  return quad4([[px, pa, pz], [qx, qa, qz], [qx, qb, qz], [px, pb, pz]], uv);
}
/** Yukarı bakan yatay yüz */
const hq = (x0, x1, z0, z1, y, uv) => {
  const a = Math.min(x0, x1); const b = Math.max(x0, x1); const c = Math.min(z0, z1); const d = Math.max(z0, z1);
  return quad4([[a, y, d], [b, y, d], [b, y, c], [a, y, c]], uv);
};
/** Aşağı bakan yatay yüz (tavan) */
const dq = (x0, x1, z0, z1, y) => {
  const a = Math.min(x0, x1); const b = Math.max(x0, x1); const c = Math.min(z0, z1); const d = Math.max(z0, z1);
  return quad4([[a, y, c], [b, y, c], [b, y, d], [a, y, d]]);
};
/** Konuma göre doku koordinatı (uzun tahtalarda doku tekrarlansın) */
function worldUV(g, su, sv) {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    if (ay >= ax && ay >= az) uv.setXY(i, (p.getX(i) + p.getZ(i)) * su, (p.getX(i) - p.getZ(i)) * sv * 0.25);
    else if (ax >= az) uv.setXY(i, p.getZ(i) * su, p.getY(i) * sv);
    else uv.setXY(i, p.getX(i) * su, p.getY(i) * sv);
  }
  return g;
}

/**
 * Sahne. Dönen yapı buildWorld ile aynıdır (motor değişmeden kullanır):
 * { root, doors, checkout, cashier, floor, sky, materials, signs, shelves, setSaat(saat) }
 */
export function buildStreetWorld(layout, { siteName = '', logoImg = null, mobile = false, config = DEFAULT_MAGAZA3D } = {}) {
  const S = SD;
  const { aisles, checkout, plaza, street, bounds } = layout;
  const { zEnd, zBack, alley, streets } = street;
  const half = S.SP / 2;
  const root = new THREE.Group();
  const aniso = mobile ? 2 : 8;
  const tente = config.manav?.tente || 'klasik';
  const pal = TENTE_PAL[tente] || TENTE_PAL.klasik;
  const stripeOf = (i) => pal[(i * 3) % pal.length];
  const atlas = sa.facadeAtlas(mobile);

  const tex = {
    cobble: canvasTex(sa.cobbleCanvas(mobile ? 256 : 512), { repeat: true, aniso }),
    flag: canvasTex(sa.flagCanvas(mobile ? 256 : 512), { repeat: true, aniso }),
    crate: canvasTex(sa.crateCanvas(), { aniso }),
    plank: canvasTex(sa.plankCanvas(), { repeat: true, aniso }),
    facade: canvasTex(atlas.canvas, { aniso }),
    interior: canvasTex(sa.interiorCanvas(), { repeat: true, aniso: 2 }),
  };
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const M = {
    paint: std({ vertexColors: true, roughness: 0.86, flatShading: true }),
    crate: std({ map: tex.crate, vertexColors: true, roughness: 0.82 }),
    plank: std({ map: tex.plank, vertexColors: true, roughness: 0.8 }),
    facade: std({ map: tex.facade, roughness: 0.95, emissive: 0x000000 }),
    // Tente kumaşı ışığı geçirir: önceden aydınlatılmış renk, saate göre çarpan (setSaat)
    awning: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, color: 0xf2f2f2 }),
    inner: new THREE.MeshBasicMaterial({ vertexColors: true, color: 0x9a8c7e }),
    interior: new THREE.MeshBasicMaterial({ map: tex.interior, color: 0xa39585 }),
    bulb: new THREE.MeshBasicMaterial({ vertexColors: true, color: 0xe8e0cf, toneMapped: false }),
    glass: std({ color: 0xdfeaf4, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false }),
  };
  const G = Object.fromEntries(Object.keys(M).map(k => [k, []]));
  const cols = new Map();
  const col = (hex) => { let c = cols.get(hex); if (!c) { c = new THREE.Color(hex); cols.set(hex, c); } return c; };
  const add = (key, g, hex = '#ffffff', ks = null) => { G[key].push(tint(g, col(hex), ks)); return g; };
  const glowPts = [];
  // mobilde ampuller sekiz yüzlü (üçgen bütçesi)
  const bulb = (x, y, z, r = 0.035) => {
    const g = mobile ? new THREE.OctahedronGeometry(r).translate(x, y, z) : ico(r, x, y, z);
    add('bulb', g);
    glowPts.push(x, y, z);
  };
  const bay = (cx, cy, cz, nx, nz, w, h, ci, kind) => G.facade.push(quad(cx, cy, cz, nx, nz, w, h, atlas.uv(ci, kind)));
  const wallOf = (ci) => sa.WALLS[ci % sa.WALLS.length];

  /* ---------- Binalar ---------- */

  /**
   * Bina: cephe a → b çizgisinde, (nx, nz) yönüne bakar; floors kat (zemin dahil). shop: zemin kat dükkân ağzı
   * (pencere yok). depth: çatı mahyasına uzaklık. ends: iki yan duvar (komşudan yüksekse görünür)
   */
  function building({ ax, az, bx, bz, nx, nz, floors, ci, seed, shop = false, depth = 2.9, ends = true, roof = true }) {
    const len = Math.hypot(bx - ax, bz - az);
    const dx = (bx - ax) / len;
    const dz = (bz - az) / len;
    const n = Math.max(1, Math.round(len / sa.FACADE.bayW));
    const bw = len / n;
    const rnd = rng(seed);
    const top = GF + (floors - 1) * BH;
    for (let f = shop ? 1 : 0; f < floors; f++) {
      const y0 = f ? GF + (f - 1) * BH : 0;
      const h = f ? BH : GF;
      for (let i = 0; i < n; i++) {
        const kind = f === 0 ? (rnd() < 0.6 ? 1 : 2) : f === 1 ? [0, 2, 3, 0, 1][Math.floor(rnd() * 5)] : [0, 1, 2, 0][Math.floor(rnd() * 4)];
        const t = (i + 0.5) * bw;
        bay(ax + dx * t + nx * 0.006, y0 + h / 2, az + dz * t + nz * 0.006, nx, nz, bw, h, ci, kind);
      }
    }
    const wall = wallOf(ci);
    const x0 = Math.min(ax, bx);
    const x1 = Math.max(ax, bx);
    const z0 = Math.min(az, bz);
    const z1 = Math.max(az, bz);
    // kat silmesi ve saçak (pervaz)
    const strip = (y0, y1, out, hex) => {
      const g = Math.abs(nx) > 0.5
        ? boxAt(ax, ax + nx * out, y0, y1, z0, z1)
        : boxAt(x0, x1, y0, y1, az, az + nz * out);
      add('paint', g, hex);
    };
    strip(GF - 0.06, GF + 0.04, 0.08, STONE);
    strip(top, top + 0.18, 0.3, CREAM);
    if (roof) {
      // çatı: saçaktan mahyaya, kiremit sıraları
      const yE = top + 0.18;
      const yR = top + 1.5;
      const rows = 5;
      for (let r = 0; r < rows; r++) {
        const t0 = r / rows;
        const t1 = (r + 1) / rows;
        const off = (t) => 0.32 - t * (depth + 0.32);
        const P = (px, pz, t, y) => [px + nx * off(t), y, pz + nz * off(t)];
        const ya = yE + (yR - yE) * t0;
        const yb = yE + (yR - yE) * t1;
        const pa0 = P(ax, az, t0, ya);
        const pb0 = P(bx, bz, t0, ya);
        const pb1 = P(bx, bz, t1, yb);
        const pa1 = P(ax, az, t1, yb);
        const right = (p) => p[0] * nz - p[2] * nx;
        const g = right(pa0) < right(pb0) ? quad4([pa0, pb0, pb1, pa1]) : quad4([pb0, pa0, pa1, pb1]);
        add('paint', g, r % 2 ? '#a95236' : TERRA);
      }
    }
    if (ends) {
      // iki yan duvar (çatı eğimiyle): komşu bina alçaksa görünür
      const y0 = shop ? GF : 0;
      [[ax, az, -1], [bx, bz, 1]].forEach(([px, pz, s]) => {
        const ex = dx * s;
        const ez = dz * s;
        const qx = px - nx * depth;
        const qz = pz - nz * depth;
        add('paint', vq(ex, ez, px + nx * 0.3, pz + nz * 0.3, qx, qz, y0, top + 0.18, y0, roof ? top + 1.5 : top + 0.18), wall, [0.9]);
      });
    }
    return top;
  }

  /** Şeridin ucu (meydana, ara sokağa ya da arka sokağa bakan bina yüzü): kalkan duvarı çatı eğimiyle */
  function stripEnd(sx, sg, z, nz, floors, ci, seed) {
    const xa = sx + sg * S.FAC;
    const xb = sx + sg * half;
    const top = building({ ax: xa, az: z, bx: xb, bz: z, nx: 0, nz, floors, ci, seed, depth: 0.3, ends: false, roof: false });
    add('paint', vq(0, nz, sx + sg * (S.FAC - 0.32), z + nz * 0.004, xb, z + nz * 0.004, top + 0.18, top + 0.18, top + 0.18, top + 1.5), wallOf(ci), [0.92]);
  }

  /* ---------- Tezgahlar ---------- */

  const signAt = buildAtlas(Math.max(1, aisles.length), sa.PANEL.w, sa.PANEL.h);
  const signQ = [];
  const glowOf = [];
  const PANEL_R = sa.PANEL.h / sa.PANEL.w;

  function stallUnit(a, zA, zB, floors, ci, seed) {
    const { sx, sg, zf, zb } = a;
    const nx = -sg;
    const X = (d) => sx + sg * d;
    const rnd = rng(seed + 5);
    const stripe = stripeOf(a.idx);
    building({ ax: X(S.FAC), az: zB, bx: X(S.FAC), bz: zA, nx, nz: 0, floors, ci, seed, shop: true });
    const wall = wallOf(ci);
    // dükkân ağzının üstü (lento), iki yanda taş ayak, ağızda koyu kiriş
    add('paint', quad(X(S.FAC) + nx * 0.004, (2.7 + GF) / 2, (zA + zB) / 2, nx, 0, zA - zB, GF - 2.7), wall);
    [[zf, zA], [zB, zb]].forEach(([p, q]) => {
      if (Math.abs(q - p) > 0.02) add('paint', boxAt(X(S.FAC - 0.08), X(S.FAC + 0.25), 0, 2.72, Math.min(p, q), Math.max(p, q)), STONE);
    });
    add('paint', boxAt(X(S.FAC - 0.03), X(S.FAC + 0.08), 2.6, 2.72, zb, zf), WOOD_D);

    // dükkânın içi: loş zemin, tavan, yan duvarlar, raflı arka duvar, sarkıt lamba
    const D1 = S.FAC + 1.8;
    const zbi = zb + 0.02;
    const zfi = zf - 0.02;
    add('inner', hq(X(S.FAC), X(D1), zb, zf, 0.004), '#4e4136');
    add('inner', dq(X(S.FAC), X(D1), zb, zf, 2.7), '#5c4c3e');
    add('inner', vq(0, 1, X(S.FAC), zbi, X(D1), zbi, 0, 2.7, 0, 2.7), '#6b5846');
    add('inner', vq(0, -1, X(S.FAC), zfi, X(D1), zfi, 0, 2.7, 0, 2.7), '#6b5846');
    G.interior.push(quad(X(D1), 1.35, (zf + zb) / 2, nx, 0, zf - zb, 2.7, [0, 0, (zf - zb) / 2.2, 1]));
    const lz = (zf + zb) / 2;
    add('paint', boxAt(X(S.FAC + 0.84), X(S.FAC + 0.86), 2.46, 2.7, lz - 0.01, lz + 0.01), IRON);
    add('paint', cyl(0.05, 0.16, 0.12, X(S.FAC + 0.85), 2.42, lz, 8), GREEN_D);
    bulb(X(S.FAC + 0.85), 2.35, lz, 0.04);

    // iç tezgah dolabı ve paketliler için iki katlı raf
    const u0 = S.SHELF_U;
    const u1 = S.SHELF_U + S.SHELF_D;
    const zs0 = zb + 0.08;
    const zs1 = zf - 0.08;
    G.plank.push(tint(quad(X(u0) + nx * 0.002, 0.6, (zs0 + zs1) / 2, nx, 0, zs1 - zs0, 1.2, [0, 0, zs1 - zs0, 1.2 / 0.24]), col('#a88563')));
    G.plank.push(tint(hq(X(u0), X(u1), zs0, zs1, 1.2, [0, 0, zs1 - zs0, S.SHELF_D / 0.24]), col('#c49c72')));
    if (a.shelf) {
      const sz0 = a.shelfZ[1] - S.SW / 2 - 0.05;
      const sz1 = a.shelfZ[0] + S.SW / 2 + 0.05;
      S.SHELF_Y.forEach(y => G.plank.push(worldUV(tint(boxAt(X(u0 - 0.02), X(u1), y - 0.03, y, sz0, sz1), col('#d7b184')), 1, 1 / 0.24)));
      G.plank.push(tint(quad(X(u1) + nx * 0.003, 1.65, (sz0 + sz1) / 2, nx, 0, sz1 - sz0, 0.9, [0, 0, sz1 - sz0, 0.9 / 0.24]), col('#8f6c4c')));
      [sz0, sz1].forEach(z => add('paint', boxAt(X(u0 - 0.026), X(u1), 1.2, 2.1, z - 0.02, z + 0.02), WOOD_D)); // dikme raf tahtalarından 6 mm önde
    }

    // basamaklı ahşap sergi
    const zt0 = zb + S.PAD - 0.05;
    const zt1 = zf - S.PAD + 0.05;
    const backD = S.EDGE + 3 * S.CD + 0.02;
    const wood = a.cold ? '#e9eef2' : '#d9b48a';
    for (let t = 0; t < 3; t++) {
      const d0 = S.EDGE + t * S.CD - 0.012;
      const d1 = t < 2 ? S.EDGE + (t + 1) * S.CD - 0.012 : backD;
      const yb = t ? S.TIER_Y[t - 1] : 0;
      const yt = S.TIER_Y[t];
      G.plank.push(tint(quad(X(d0), (yb + yt) / 2, (zt0 + zt1) / 2, nx, 0, zt1 - zt0, yt - yb, [0, yb / 0.24, zt1 - zt0, yt / 0.24]), col(wood), [t === 0 ? 0.9 : 0.96]));
      G.plank.push(tint(hq(X(d0), X(d1), zt0, zt1, yt, [0, 0, zt1 - zt0, (d1 - d0) / 0.24]), col(wood), [0.8]));
      G.plank.push(tint(vq(0, 1, X(d0), zt1, X(d1), zt1, 0, yt, 0, yt, [0, 0, (d1 - d0), yt / 0.24]), col(wood), [0.78]));
      G.plank.push(tint(vq(0, -1, X(d0), zt0, X(d1), zt0, 0, yt, 0, yt, [0, 0, (d1 - d0), yt / 0.24]), col(wood), [0.78]));
    }
    // kasalar
    const crates = a.slots.filter(s => s.kind === 'crate');
    const key = (lv, z) => `${lv}|${Math.round(z * 50)}`;
    const has = new Set(crates.map(s => key(s.lv, s.z)));
    crates.forEach(s => crate(s, a.cold, rnd, has.has(key(s.lv, s.z + S.CW)), has.has(key(s.lv, s.z - S.CW))));
    // etiket çubukları (her ürünün ilk kasasında)
    a.products.forEach(pr => {
      const s = a.slots[pr.slots[0]];
      if (!s || s.kind !== 'crate') return;
      const st = tagPose(s).stick;
      add('paint', boxAt(st[0] - 0.005, st[0] + 0.005, st[2], st[3], st[1] - 0.005, st[1] + 0.005), '#e2c9a0');
    });
    // soğuk tezgah: kasaların üstünde eğik cam siper
    if (a.cold) {
      add('glass', vq(nx, 0, X(S.EDGE - 0.05), zt0, X(S.EDGE - 0.05), zt1, 0.62, 1.02, 0.62, 1.02));
      add('glass', quad4(nx > 0
        ? [[X(S.EDGE - 0.05), 1.02, zt1], [X(S.EDGE - 0.05), 1.02, zt0], [X(S.EDGE + 0.6), 1.46, zt0], [X(S.EDGE + 0.6), 1.46, zt1]]
        : [[X(S.EDGE - 0.05), 1.02, zt0], [X(S.EDGE - 0.05), 1.02, zt1], [X(S.EDGE + 0.6), 1.46, zt1], [X(S.EDGE + 0.6), 1.46, zt0]]));
      add('paint', boxAt(X(S.EDGE + 0.57), X(S.EDGE + 0.63), 1.44, 1.48, zt0, zt1), '#c9d2da');
    }

    // tente: çizgili eğim, dişli saçak, köşe direkleri
    const aw0 = S.FAC - 0.02;
    const aw1 = 1.9;
    const ya0 = 2.8;
    const ya1 = 2.34;
    const yv = 0.2;
    const zs = zB + 0.05;
    const ze = zA - 0.05;
    const n = Math.max(4, Math.round((ze - zs) / 0.27));
    const sw = (ze - zs) / n;
    const dm = (aw0 + aw1) / 2;
    const ym = (ya0 + ya1) / 2 + 0.04;
    for (let j = 0; j < n; j++) {
      const z0 = zs + j * sw;
      const z1 = z0 + sw;
      const c = j % 2 ? CREAM : stripe;
      add('awning', vqSlope(X(aw0), ya0, X(dm), ym, z0, z1, nx), c, [0.94, 0.94, 0.8, 0.8]);
      add('awning', vqSlope(X(dm), ym, X(aw1), ya1, z0, z1, nx), c, [1.04, 1.04, 0.94, 0.94]);
      add('awning', vq(nx, 0, X(aw1), z0, X(aw1), z1, ya1 - yv, ya1, ya1 - yv, ya1), c, [0.98]);
      add('awning', tri([[X(aw1), ya1 - yv, z0], [X(aw1), ya1 - yv, z1], [X(aw1), ya1 - yv - 0.07, (z0 + z1) / 2]]), c, [0.98]);
    }
    [zs, ze].forEach(z => add('paint', cyl(0.022, 0.026, ya1, X(1.95), ya1 / 2, z, 6), GREEN_D));
    add('paint', boxAt(X(aw1 - 0.02), X(aw1 + 0.02), ya1 - 0.02, ya1 + 0.02, zs, ze), GREEN_D);

    // saçaktaki tabela (reyon adı) ve sokağa dik asılı tabela: ikisi de tıklanır
    const r = signAt.rect(a.idx);
    sa.drawStallPanel(signAt.ctx, r.x, r.y, { num: a.num, name: a.label, color: stripe });
    const uv = signAt.uv(a.idx);
    const pw = Math.min(1.6, ze - zs - 0.3);
    const ph = pw * PANEL_R;
    const py = ya1 - yv / 2 + 0.01;
    signQ.push(quad(X(aw1) + nx * 0.036, py, (zs + ze) / 2, nx, 0, pw, ph, uv));
    add('paint', boxAt(X(aw1) + nx * 0.004, X(aw1) + nx * 0.026, py - ph / 2 - 0.02, py + ph / 2 + 0.02, (zs + ze) / 2 - pw / 2 - 0.02, (zs + ze) / 2 + pw / 2 + 0.02), WOOD_D);
    const bwid = 1.15;
    const bh = bwid * PANEL_R;
    const bz = Math.abs(zA - zf) > 0.12 ? (zA + zf) / 2 : zA - 0.06;
    const bxc = X(S.FAC - 0.68);
    const by = 3.24;
    signQ.push(quad(bxc, by, bz + 0.016, 0, 1, bwid, bh, uv));
    signQ.push(quad(bxc, by, bz - 0.016, 0, -1, bwid, bh, uv));
    add('paint', boxAt(bxc - bwid / 2 - 0.02, bxc + bwid / 2 + 0.02, by - bh / 2 - 0.02, by + bh / 2 + 0.02, bz - 0.006, bz + 0.006), WOOD_D);
    add('paint', boxAt(X(S.FAC + 0.02), X(S.FAC - 1.32), by + bh / 2 + 0.06, by + bh / 2 + 0.09, bz - 0.015, bz + 0.015), IRON);
    [-0.45, 0.45].forEach(o => add('paint', boxAt(bxc + o - 0.006, bxc + o + 0.006, by + bh / 2, by + bh / 2 + 0.07, bz - 0.006, bz + 0.006), IRON));
    glowOf[a.idx] = [
      { x: X(aw1) + nx * 0.06, y: py, z: (zs + ze) / 2, nx, nz: 0, w: pw, h: ph, aspect: 'panel', high: true },
      { x: bxc, y: by, z: bz, nx: 0, nz: 1, w: bwid, h: bh, aspect: 'blade', both: true, high: true },
    ];
    // duvar feneri (iki tezgahta bir), arka uçtaki taş ayakta
    if (a.idx % 2 === 0 && Math.abs(zb - zB) > 0.08) {
      const lx = X(S.FAC - 0.38);
      const lzz = (zB + zb) / 2;
      add('paint', boxAt(X(S.FAC + 0.02), lx, 3.02, 3.05, lzz - 0.012, lzz + 0.012), IRON);
      add('paint', boxAt(lx - 0.06, lx + 0.06, 2.82, 2.98, lzz - 0.06, lzz + 0.06), IRON);
      add('paint', cyl(0.001, 0.09, 0.08, lx, 3.02, lzz, 4), IRON);
      bulb(lx, 2.9, lzz, 0.045);
    }
  }

  /** Tentenin eğimli şeridi (yukarı ve sokağa bakar) */
  function vqSlope(xa, ya, xb, yb, z0, z1, nx) {
    return nx > 0 ? quad4([[xb, yb, z1], [xb, yb, z0], [xa, ya, z0], [xa, ya, z1]]) : quad4([[xb, yb, z0], [xb, yb, z1], [xa, ya, z1], [xa, ya, z0]]);
  }

  /** Meyve kasası: ön, iç yüzler, taban, ön kenarın üstü; sıranın ucundaysa dış yan */
  function crate(s, cold, rnd, nbPlus, nbMinus) {
    const nx = s.nx;
    const xf = s.faceX;
    const xb = s.faceX - nx * S.CD;
    const za = s.z - S.CW / 2 + 0.008;
    const zc = s.z + S.CW / 2 - 0.008;
    const y0 = s.y;
    const y1 = s.y + s.ch;
    const vb = s.ch >= 0.15 ? 0 : 1 - s.ch / 0.2;
    const key = cold ? 'paint' : 'crate';
    const hex = cold ? '#eef3f6' : (rnd() < 0.14 ? '#a9c3b2' : rnd() < 0.2 ? '#f0d9b0' : '#ffffff');
    const k = cold ? 1 : 0.86 + rnd() * 0.22;
    add(key, quad(xf + nx * 0.001, (y0 + y1) / 2, s.z, nx, 0, zc - za, s.ch, [0, vb, 1, 1]), hex, [k]);
    add(key, quad(xb + nx * 0.016, (y0 + y1) / 2, s.z, nx, 0, zc - za, s.ch, [0, vb, 1, 1]), hex, [k * 0.7]);
    add(key, vq(0, 1, xf, za + 0.016, xb, za + 0.016, y0, y1, y0, y1, [0, vb, 0.84, 1]), hex, [k * 0.8]);
    add(key, vq(0, -1, xf, zc - 0.016, xb, zc - 0.016, y0, y1, y0, y1, [0, vb, 0.84, 1]), hex, [k * 0.8]);
    add(key, hq(xf, xb, za, zc, y0 + 0.012, [0, 0.03, 1, 0.31]), cold ? '#d9eaf3' : hex, [k * 0.62]);
    add(key, hq(xf, xf - nx * 0.016, za, zc, y1, [0, 0.9, 1, 0.97]), hex, [k * 1.08]);
    if (!nbPlus) add(key, vq(0, 1, xf, zc, xb, zc, y0, y1, y0, y1, [0, vb, 0.84, 1]), hex, [k * 0.92]);
    if (!nbMinus) add(key, vq(0, -1, xf, za, xb, za, y0, y1, y0, y1, [0, vb, 0.84, 1]), hex, [k * 0.92]);
  }

  /* ---------- Sokakların iki yanı: tezgah binaları, aralarda düz binalar, şerit uçları ---------- */

  let seedN = 1;
  streets.forEach(st => [-1, 1].forEach(sg => {
    const side = sg < 0 ? 'L' : 'R';
    const list = aisles.filter(a => a.street === st.idx && a.side === side).sort((p, q) => q.zf - p.zf);
    const segs = alley ? [[0.3, alley.z1], [alley.z0, zEnd]] : [[0.3, zEnd]];
    segs.forEach(([top, bot], si) => {
      const inSeg = list.filter(a => a.zf <= top + 0.01 && a.zb >= bot - 0.01);
      let first = null;
      let last = null;
      const note = (floors, ci) => { if (!first) first = { floors, ci }; last = { floors, ci }; };
      const plain = (zA, zB) => {
        let z = zA;
        while (z - zB > 0.3) {
          const rnd = rng(seedN * 97);
          const w = Math.min(z - zB, 4 + rnd() * 3);
          const zN = z - w < zB + 2 ? zB : z - w;
          const ci = (seedN * 5 + 3) % sa.WALLS.length;
          const floors = 2 + (rnd() < 0.5 ? 1 : 0);
          building({ ax: st.x + sg * S.FAC, az: zN, bx: st.x + sg * S.FAC, bz: z, nx: -sg, nz: 0, floors, ci, seed: seedN++ * 31 });
          note(floors, ci);
          z = zN;
        }
      };
      if (!inSeg.length) {
        plain(top, bot);
        // tezgahsız sokak kenarı: boydan saksı
        if (top - bot > 0.7) planter(st.x + sg * (S.HS + 0.1), st.x + sg * (S.FAC - 0.15), bot + 0.15, top - (si === 0 ? 0.35 : 0.15));
      }
      let z = top;
      inSeg.forEach((a, k) => {
        const next = inSeg[k + 1];
        const zA = k === 0 ? top : z;
        let zB = next ? (a.zb + next.zf) / 2 : bot;
        if (!next && a.zb - bot > 2.4) zB = a.zb - S.GAP / 2;
        const rnd = rng(seedN * 13);
        const floors = 2 + (rnd() < 0.55 ? 1 : 0);
        const ci = (a.idx * 3 + st.idx) % sa.WALLS.length;
        stallUnit(a, zA, zB, floors, ci, seedN++ * 17);
        note(floors, ci);
        z = zB;
        if (!next && zB > bot + 0.3) plain(zB, bot);
      });
      const rnd = rng(seedN++ * 7);
      const fa = first || { floors: 2 + (rnd() < 0.5 ? 1 : 0), ci: (seedN * 5) % sa.WALLS.length };
      const fb = last || fa;
      // şerit uçları: üstte meydana ya da ara sokağa, altta ara sokağa ya da arka sokağa bakar
      stripEnd(st.x, sg, top, 1, fa.floors, fa.ci, seedN++ * 3);
      stripEnd(st.x, sg, bot, -1, fb.floors, fb.ci, seedN++ * 3);
      // tezgah alanının uçları: meydan tarafında taş duvar, öbür uçlarda saksı
      if (si === 0 && top > 0.2) {
        const x0 = st.idx === 0 ? sg * (S.GATE / 2 + 0.55) : st.x + sg * S.HS;
        const x1 = st.x + sg * S.FAC;
        add('paint', boxAt(x0, x1, 0, 3.4, 0, 0.3), STONE);
        add('paint', boxAt(x0, x1, 3.4, 3.55, -0.04, 0.34), CREAM);
      } else if (inSeg.length && top - inSeg[0].zf > 0.7) {
        planter(st.x + sg * (S.HS + 0.1), st.x + sg * (S.FAC - 0.15), inSeg[0].zf + 0.2, top - 0.15);
      }
      if (inSeg.length && inSeg[inSeg.length - 1].zb - bot > 0.7) {
        planter(st.x + sg * (S.HS + 0.1), st.x + sg * (S.FAC - 0.15), bot + 0.15, inSeg[inSeg.length - 1].zb - 0.2);
      }
    });
    // yan sokağın kemer tarafı: alçak duvar, ferforje korkuluk, arkasında saksılar
    if (st.idx > 0 && sg > 0) {
      const x0 = st.x - S.HS;
      const x1 = st.x + S.HS;
      add('paint', boxAt(x0, x1, 0, 0.9, 0.04, 0.28), STONE);
      add('paint', boxAt(x0 - 0.02, x1 + 0.02, 0.9, 0.96, 0.02, 0.3), CREAM);
      for (let x = x0 + 0.1; x < x1; x += 0.16) add('paint', boxAt(x - 0.01, x + 0.01, 0.96, 1.72, 0.15, 0.17), IRON);
      add('paint', boxAt(x0, x1, 1.7, 1.74, 0.13, 0.19), IRON);
      planter(x0 + 0.1, x1 - 0.1, -0.68, -0.08);
    }
  }));

  /* ---------- Arka cephe, dış duvarlar, meydanın yanları ---------- */
  {
    const sq = street.sq;
    const bx0 = sq ? -sq : bounds.minX;
    const bx1 = sq ? sq : bounds.maxX;
    let x = bx0;
    let i = 0;
    while (x < bx1 - 0.3) {
      const rnd = rng(400 + i * 37);
      const w = Math.min(bx1 - x, 4.6 + rnd() * 1.8);
      const xN = bx1 - (x + w) < 2 ? bx1 : x + w;
      building({ ax: x, az: zBack, bx: xN, bz: zBack, nx: 0, nz: 1, floors: 3, ci: (i * 3 + 1) % sa.WALLS.length, seed: 500 + i * 7, depth: 3 });
      x = xN;
      i++;
    }
    if (sq) {
      // tek sokak: sondaki meydanın yan binaları
      building({ ax: -sq, az: zBack, bx: -sq, bz: zEnd, nx: 1, nz: 0, floors: 3, ci: 6, seed: 611, depth: 2.3 });
      building({ ax: sq, az: zBack, bx: sq, bz: zEnd, nx: -1, nz: 0, floors: 2, ci: 2, seed: 612, depth: 2.3 });
    } else {
      // dış duvarlar: ara sokaktan ve arka sokaktan görünen kısımlar
      const spans = [[zBack, zEnd]];
      if (alley) spans.push([alley.z0, alley.z1]);
      spans.forEach(([z0, z1], k) => {
        building({ ax: bounds.minX, az: z0, bx: bounds.minX, bz: z1, nx: 1, nz: 0, floors: 3, ci: (k * 2 + 4) % sa.WALLS.length, seed: 700 + k, depth: 2 });
        building({ ax: bounds.maxX, az: z0, bx: bounds.maxX, bz: z1, nx: -1, nz: 0, floors: 2, ci: (k * 2 + 1) % sa.WALLS.length, seed: 720 + k, depth: 2 });
      });
    }
  }

  /* ---------- Giriş kemeri ---------- */
  const gw = S.GATE / 2;
  const pwid = 0.55;
  {
    [-1, 1].forEach(sg => {
      add('paint', boxAt(sg * gw, sg * (gw + pwid), 0, 4.45, -0.25, 0.35), STONE);
      add('paint', boxAt(sg * (gw - 0.04), sg * (gw + pwid + 0.04), 0, 0.42, -0.29, 0.39), STONE_D);
      add('paint', boxAt(sg * (gw - 0.03), sg * (gw + pwid + 0.03), 3.5, 3.64, -0.28, 0.38), CREAM);
      // kemer ayağında fener
      const lx = sg * (gw + pwid / 2);
      add('paint', boxAt(lx - 0.012, lx + 0.012, 2.92, 3.08, 0.35, 0.62), IRON);
      add('paint', boxAt(lx - 0.07, lx + 0.07, 2.6, 2.84, 0.5, 0.64), IRON);
      add('paint', cyl(0.001, 0.1, 0.09, lx, 2.89, 0.57, 4), IRON);
      bulb(lx, 2.72, 0.57, 0.05);
    });
    const seg = 14;
    for (let i = 0; i < seg; i++) {
      const t0 = (Math.PI * i) / seg;
      const t1 = (Math.PI * (i + 1)) / seg;
      const p0 = [Math.cos(t0) * gw, 3.6 + Math.sin(t0) * 0.62];
      const p1 = [Math.cos(t1) * gw, 3.6 + Math.sin(t1) * 0.62];
      add('paint', vq(0, 1, p0[0], 0.35, p1[0], 0.35, p0[1], 4.45, p1[1], 4.45), STONE);
      add('paint', vq(0, -1, p0[0], -0.25, p1[0], -0.25, p0[1], 4.45, p1[1], 4.45), STONE);
      add('paint', quad4([[p0[0], p0[1], 0.35], [p1[0], p1[1], 0.35], [p1[0], p1[1], -0.25], [p0[0], p0[1], -0.25]]), STONE_D);
    }
    add('paint', boxAt(-(gw + pwid + 0.1), gw + pwid + 0.1, 4.45, 5.35, -0.3, 0.4), '#2a356f');
    add('paint', boxAt(-(gw + pwid + 0.2), gw + pwid + 0.2, 5.35, 5.5, -0.36, 0.46), CREAM);
    add('paint', boxAt(-0.5, 0.5, 5.5, 5.62, -0.2, 0.3), CREAM);
  }
  const archC = art.makeCanvas(2048, 720);
  {
    const x = archC.getContext('2d');
    x.drawImage(sa.archCanvas(siteName, { logo: logoImg }), 0, 0);
    x.drawImage(sa.archCanvas(siteName, { back: true }), 0, 360);
  }
  const archMat = new THREE.MeshBasicMaterial({ map: canvasTex(archC, { aniso }), toneMapped: false });
  root.add(new THREE.Mesh(mergeAll([
    quad(0, 4.9, 0.405, 0, 1, 4.6, 0.81, [0, 0.5, 1, 1]),
    quad(0, 4.9, -0.305, 0, -1, 4.6, 0.81, [0, 0, 1, 0.5]),
  ]), archMat));

  /* ---------- Saksılar, ağaçlar, fenerler, kasa yığınları, pazar arabası ---------- */
  function planter(xa, xb, za, zb) {
    const x0 = Math.min(xa, xb);
    const x1 = Math.max(xa, xb);
    const z0 = Math.min(za, zb);
    const z1 = Math.max(za, zb);
    if (x1 - x0 < 0.2 || z1 - z0 < 0.2) return;
    add('paint', boxAt(x0, x1, 0, 0.42, z0, z1), TERRA);
    add('paint', boxAt(x0 + 0.04, x1 - 0.04, 0.42, 0.44, z0 + 0.04, z1 - 0.04), '#5a4232');
    const along = x1 - x0 > z1 - z0;
    const len = along ? x1 - x0 : z1 - z0;
    const rnd = rng(Math.round((x0 * 7 + z0 * 13) * 100));
    for (let t = 0.22; t < len - 0.1; t += mobile ? 0.48 : 0.34) {
      const px = along ? x0 + t : (x0 + x1) / 2 + (rnd() - 0.5) * 0.1;
      const pz = along ? (z0 + z1) / 2 + (rnd() - 0.5) * 0.1 : z0 + t;
      add('paint', ico(0.2 + rnd() * 0.06, px, 0.56, pz), rnd() < 0.5 ? '#4f8a45' : '#3f7339');
      if (rnd() < 0.6) add('paint', ico(0.045, px + (rnd() - 0.5) * 0.2, 0.74, pz + (rnd() - 0.5) * 0.2), ['#e0473f', '#f06d8f', '#f5f0e6', '#f2b733'][Math.floor(rnd() * 4)]);
    }
  }
  layout.solids.filter(s => s.kind === 'planter' && s.z0 > 0.2).forEach(s => {
    planter(s.x0, s.x1, s.z0, s.z1);
    const along = s.x1 - s.x0 > s.z1 - s.z0;
    const len = along ? s.x1 - s.x0 : s.z1 - s.z0;
    for (let t = 1.6; t < len - 0.8; t += 3.2) tree(along ? s.x0 + t : (s.x0 + s.x1) / 2, along ? (s.z0 + s.z1) / 2 : s.z0 + t, 0.42);
  });
  function tree(x, z, base = 0) {
    add('paint', cyl(0.05, 0.07, 1.5, x, base + 0.75, z, 6), '#7a5a3e');
    const d = mobile ? 0 : 1;
    add('paint', ico(0.62, x, base + 1.95, z, d), '#5f9a4e');
    add('paint', ico(0.42, x + 0.3, base + 2.3, z - 0.15, d), '#79b05f');
    add('paint', ico(0.38, x - 0.28, base + 1.7, z + 0.2, d), '#4d8742');
  }
  street.props.forEach(p => {
    if (p.kind === 'tree') {
      add('paint', boxAt(p.x - 0.4, p.x + 0.4, 0, 0.48, p.z - 0.4, p.z + 0.4), TERRA);
      add('paint', boxAt(p.x - 0.36, p.x + 0.36, 0.48, 0.5, p.z - 0.36, p.z + 0.36), '#5a4232');
      tree(p.x, p.z, 0.45);
    } else if (p.kind === 'stack') {
      const rnd = rng(Math.round(p.x * 100) + 9);
      for (let i = 0; i < p.n; i++) {
        const g = new THREE.BoxGeometry(0.5, 0.26, 0.4);
        g.rotateY((rnd() - 0.5) * 0.3);
        g.translate(p.x + (rnd() - 0.5) * 0.05, 0.13 + i * 0.265, p.z + (rnd() - 0.5) * 0.05);
        add('crate', g, '#ffffff', [0.85 + rnd() * 0.2]);
      }
    } else if (p.kind === 'lamp') {
      add('paint', cyl(0.12, 0.16, 0.3, p.x, 0.15, p.z, 8), GREEN_D);
      add('paint', cyl(0.035, 0.05, 3.1, p.x, 1.85, p.z, 8), GREEN_D);
      add('paint', boxAt(p.x - 0.13, p.x + 0.13, 3.38, 3.42, p.z - 0.13, p.z + 0.13), GREEN_D);
      add('paint', cyl(0.02, 0.18, 0.16, p.x, 3.66, p.z, 4), GREEN_D);
      add('glass', boxAt(p.x - 0.1, p.x + 0.1, 3.42, 3.6, p.z - 0.1, p.z + 0.1));
      bulb(p.x, 3.5, p.z, 0.06);
    } else if (p.kind === 'cart') {
      cart(p.x, p.z);
    }
  });
  /** Yüklü pazar arabası (süs): iki tekerlek, tahta kasa, kasalarda yığın */
  function cart(x, z) {
    const y = 0.62;
    G.plank.push(worldUV(tint(boxAt(x - 0.72, x + 0.72, y - 0.06, y, z - 0.4, z + 0.4), col('#c99a68')), 1, 1 / 0.24));
    [-1, 1].forEach(s => {
      G.plank.push(worldUV(tint(boxAt(x - 0.72, x + 0.72, y, y + 0.16, z + s * 0.4 - 0.02, z + s * 0.4 + 0.02), col('#b88a5a')), 1, 1 / 0.24));
      const wh = new THREE.CylinderGeometry(0.3, 0.3, 0.05, 14);
      wh.rotateX(Math.PI / 2);
      wh.translate(x + 0.1, 0.3, z + s * 0.47);
      add('paint', wh, '#5b3d27');
      add('paint', boxAt(x + 0.72, x + 1.3, y + 0.02, y + 0.06, z + s * 0.3 - 0.02, z + s * 0.3 + 0.02), WOOD_D);
    });
    add('paint', boxAt(x - 0.66, x - 0.62, 0, y - 0.06, z - 0.04, z + 0.04), WOOD_D);
    const loads = [['#f08a1c', 0.04], ['#d63a2f', 0.04], ['#6aa33a', 0.05]];
    loads.forEach(([hex, r], i) => {
      const cx = x - 0.44 + i * 0.46;
      const g = new THREE.BoxGeometry(0.44, 0.2, 0.36);
      g.translate(cx, y + 0.1, z);
      add('crate', g, '#ffffff', [0.95]);
      const rnd = rng(i * 19 + 3);
      add('paint', (() => { const m = new THREE.SphereGeometry(1, 8, 5); m.scale(0.2, 0.06, 0.16); m.translate(cx, y + 0.2, z); return m; })(), hex, [0.7]);
      for (let k = 0; k < 9; k++) add('paint', ico(r, cx + (rnd() - 0.5) * 0.32, y + 0.22 + rnd() * 0.04, z + (rnd() - 0.5) * 0.24, 1), hex, [0.9 + rnd() * 0.2]);
    });
  }

  /* ---------- Ampul dizileri ve flamalar ---------- */
  const wire = [];
  const catenary = (x0, y0, z0, x1, y1, z1, sag, nb, flags, fi) => {
    const N = 14;
    const P = (t) => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - sag * 4 * t * (1 - t), z0 + (z1 - z0) * t];
    for (let i = 0; i < N; i++) wire.push(...P(i / N), ...P((i + 1) / N));
    for (let j = 0; j < nb; j++) { const p = P((j + 0.5) / nb); bulb(p[0], p[1] - 0.05, p[2]); }
    if (!flags) return;
    const nf = nb * 2;
    for (let j = 0; j < nf; j++) {
      const ta = (j + 0.15) / nf;
      const tb = (j + 0.85) / nf;
      const a = P(ta);
      const b = P(tb);
      const m = P((ta + tb) / 2);
      add('awning', tri([a, b, [m[0], m[1] - 0.26, m[2]]]), pal.length > 1 ? pal[(j + fi) % pal.length] : j % 2 ? CREAM : pal[0], [0.96]);
    }
  };
  streets.forEach(st => {
    let k = 0;
    for (let z = -1.6; z > zEnd + 1; z -= 4.2, k++) {
      if (alley && z < alley.z1 + 0.5 && z > alley.z0 - 0.5) continue;
      const dz = k % 2 ? 0.9 : -0.9;
      catenary(st.x - S.FAC + 0.2, 4.4, z, st.x + S.FAC - 0.2, 4.4, z + dz, 0.55, 6, k % 2 === 0, k + st.idx);
    }
  });
  [-1, 1].forEach(sg => catenary(sg * (gw + 0.3), 4.3, 0.42, sg * 3.3, 3.62, 3.2, 0.3, 4, true, sg > 0 ? 1 : 0));
  if (wire.length) {
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
    root.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x34302c })));
  }

  /* ---------- Zemin, meydan, gökyüzü ---------- */
  const fx0 = bounds.minX - 1;
  const fx1 = bounds.maxX + 1;
  const fz0 = zBack - 1;
  const fz1 = plaza.z1 + 0.6;
  const planeXZ = (x0, x1, z0, z1, y, tile) => {
    const g = hq(x0, x1, z0, z1, y);
    const p = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / tile, p.getZ(i) / tile);
    return g;
  };
  const floor = new THREE.Mesh(planeXZ(fx0, fx1, fz0, fz1, 0, 2), std({ map: tex.cobble, roughness: 0.9 }));
  floor.userData.kind = 'floor';
  root.add(floor);
  root.add(new THREE.Mesh(planeXZ(plaza.x0 - 0.6, plaza.x1 + 0.6, 0.36, fz1, 0.003, 2.6), std({ map: tex.flag, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })));
  const ground = new THREE.Mesh(planeXZ(-200, 200, -200, 200, -0.02, 1), std({ color: 0xb9b1a4, roughness: 1 }));
  root.add(ground);
  // sokak ortasında taş oluk
  streets.forEach(st => add('paint', hq(st.x - 0.13, st.x + 0.13, zEnd, 0.3, 0.004), '#8f877c'));

  const skyMat = new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(190, 32, 16), skyMat);
  sky.renderOrder = -1;
  root.add(sky);

  /* ---------- Kasa: ahşap tezgah, tartı, kese kâğıtları, tente, kasiyer ---------- */
  const k = new THREE.Group();
  k.userData.kind = 'checkout';
  {
    const KP = [];
    const KW = [];
    const KA = [];
    const kp = (g, hex, ks) => KP.push(tint(g, col(hex), ks));
    KW.push(worldUV(tint(boxAt(-1.2, 1.2, 0, 0.9, -0.36, 0.36), col('#b98b5c')), 1, 1 / 0.24));
    KW.push(worldUV(tint(boxAt(-1.26, 1.26, 0.9, 0.95, -0.42, 0.42), col('#d9b184')), 1, 1 / 0.24));
    // tartı
    kp(boxAt(-0.95, -0.55, 0.95, 1.02, -0.2, 0.12), '#eef0f2');
    kp(boxAt(-0.93, -0.57, 1.04, 1.055, -0.18, 0.1), '#c3c9d1');
    kp(cyl(0.012, 0.012, 0.03, -0.75, 1.03, -0.04, 6), '#9aa1ab');
    const disp = new THREE.BoxGeometry(0.26, 0.12, 0.03);
    disp.rotateX(-0.3);
    disp.translate(-0.75, 1.14, -0.2);
    kp(disp, IRON);
    // kese kâğıtları
    [[0.62, 0.3], [0.8, 0.24], [0.97, 0.27]].forEach(([x, h], i) => {
      kp(boxAt(x - 0.07, x + 0.07, 0.95, 0.95 + h, -0.05 - i * 0.03, 0.05 - i * 0.03), '#c8a272', [0.95 + i * 0.04]);
      kp(boxAt(x - 0.076, x + 0.076, 0.95 + h - 0.03, 0.95 + h, -0.056 - i * 0.03, 0.056 - i * 0.03), '#b38c5c');
    });
    // sepet: limon
    kp(cyl(0.16, 0.12, 0.1, 0.2, 1.0, 0.12, 10), '#a87a4a');
    const lr = rng(77);
    for (let i = 0; i < 7; i++) kp(ico(0.035, 0.2 + (lr() - 0.5) * 0.18, 1.07 + lr() * 0.03, 0.12 + (lr() - 0.5) * 0.18, 1), '#f2d43a', [0.9 + lr() * 0.2]);
    // tente (lacivert çizgili): arka cepheden sokağa
    const kz0 = zBack + 0.02 - checkout.z;
    const kz1 = 0.75;
    const n = 12;
    const sw = 3.2 / n;
    for (let j = 0; j < n; j++) {
      const x0 = -1.6 + j * sw;
      const x1 = x0 + sw;
      const c = col(j % 2 ? CREAM : art.C.accDeep);
      KA.push(tint(quad4([[x0, 2.36, kz1], [x1, 2.36, kz1], [x1, 2.82, kz0], [x0, 2.82, kz0]]), c, [1.02, 1.02, 0.82, 0.82]));
      KA.push(tint(vq(0, 1, x0, kz1, x1, kz1, 2.16, 2.36, 2.16, 2.36), c, [0.98]));
      KA.push(tint(tri([[x0, 2.16, kz1], [x1, 2.16, kz1], [(x0 + x1) / 2, 2.09, kz1]]), c, [0.98]));
    }
    [-1.55, 1.55].forEach(x => kp(cyl(0.022, 0.026, 2.36, x, 1.18, kz1 - 0.02, 6), GREEN_D));
    k.add(new THREE.Mesh(mergeAll(KP), M.paint));
    k.add(new THREE.Mesh(mergeAll(KW), M.plank));
    k.add(new THREE.Mesh(mergeAll(KA), M.awning));
    const kc = sa.kasaSignCanvas();
    const kt = canvasTex(kc, { aniso });
    const kh = 1.2 * (kc.height / kc.width);
    k.add(new THREE.Mesh(quad(0, 2.26 - kh / 2 + 0.1, kz1 + 0.03, 0, 1, 1.2, kh), new THREE.MeshBasicMaterial({ map: kt, toneMapped: false })));
  }
  const kc0 = config.goster?.kasiyer === false ? null : buildCashier({ name: siteName || 'Bostan', aniso });
  // Kasiyer çok ayrıntılı (yaklaşık 20 bin üçgen): sokağın öbür ucundan bakılırken çizilmez
  const nearK = mobile ? 16 : 24;
  const cashier = kc0 && {
    ...kc0,
    update(dt, o) {
      const on = Math.hypot(o.x - checkout.x, o.z - checkout.z) < nearK;
      kc0.root.visible = on;
      if (on) kc0.update(dt, o);
    },
  };
  if (cashier) {
    cashier.root.position.set(-0.55, 0, -0.62);
    k.add(cashier.root);
  }
  k.position.set(checkout.x, 0, checkout.z);
  root.add(k);

  /* ---------- Birleştir ---------- */
  const signTex = canvasTex(signAt.canvas, { aniso });
  const signMat = new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false });
  let signs = null;
  if (signQ.length) {
    signs = new THREE.Mesh(mergeAll(signQ), signMat);
    // tezgah başına üç yüz (saçak, asılı tabelanın iki yüzü), yüz başına iki üçgen
    signs.userData = { kind: 'sign', aisleOf: (fi) => Math.floor(fi / 6), glowOf: (fi) => glowOf[Math.floor(fi / 6)]?.[Math.floor(fi / 2) % 3 ? 1 : 0] };
    root.add(signs);
  }
  Object.entries(G).forEach(([key, list]) => {
    if (!list.length) return;
    const m = new THREE.Mesh(mergeAll(list), M[key]);
    if (key === 'glass') m.renderOrder = 2;
    root.add(m);
  });
  let glow = null;
  if (glowPts.length) {
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(glowPts, 3));
    glow = new THREE.Points(gg, new THREE.PointsMaterial({
      map: canvasTex(sa.glowSprite(), { mip: false }), size: 0.62, sizeAttenuation: true, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false,
    }));
    glow.visible = false;
    glow.renderOrder = 4;
    root.add(glow);
  }

  /* ---------- Saat ---------- */
  let skyKey = null;
  const setSaat = (saat) => {
    const m = STREET_MOODS[saat] || STREET_MOODS.gunduz;
    const key = STREET_MOODS[saat] ? saat : 'gunduz';
    const n = m.night;
    if (skyKey !== key) {
      const old = skyMat.map;
      skyMat.map = canvasTex(sa.streetSkyCanvas(key, mobile), { mip: false });
      skyMat.needsUpdate = true;
      old?.dispose();
      skyKey = key;
    }
    if (n > 0 && !M.facade.emissiveMap) {
      M.facade.emissiveMap = canvasTex(sa.facadeNight(mobile), { aniso });
      M.facade.needsUpdate = true;
    }
    M.facade.emissive.setHex(n > 0 ? 0xffffff : 0x000000);
    M.facade.emissiveIntensity = key === 'aksam' ? 1 : 0.3;
    M.awning.color.setHex(key === 'aksam' ? 0x8e88a8 : key === 'gunbatimi' ? 0xf4d6bf : 0xf2f2f2);
    signMat.color.setHex(key === 'aksam' ? 0xded4c2 : 0xffffff);
    archMat.color.setHex(key === 'aksam' ? 0xe6dccb : 0xffffff);
    M.inner.color.setHex(key === 'aksam' ? 0xffd9a8 : key === 'gunbatimi' ? 0xc9b097 : 0x9a8c7e);
    M.interior.color.setHex(key === 'aksam' ? 0xffe2b8 : key === 'gunbatimi' ? 0xd2bca4 : 0xa39585);
    M.bulb.color.setHex(n > 0.5 ? 0xffd58a : n > 0 ? 0xffe4b0 : 0xe8e0cf);
    if (glow) { glow.material.opacity = n; glow.visible = n > 0.01; }
  };
  setSaat(config.manav?.saat || 'gunduz');

  const shelves = { topClear: () => 0, openDoor() {}, closeDoor() {}, update() {} };
  return { root, doors: [], checkout: k, cashier, floor, sky, materials: M, signs, shelves, setSaat };
}

/** Saatin ışığı (engine.js): yarımküre ve yönlü ışık, sis, arka plan, yansıma, pozlama; sahnenin saat ayrıntıları */
export function applyStreetMood(eng, saat) {
  const m = STREET_MOODS[saat] || STREET_MOODS.gunduz;
  if (eng.hemi) {
    eng.hemi.color.setHex(m.hemi[0]);
    eng.hemi.groundColor.setHex(m.hemi[1]);
    eng.hemi.intensity = m.hemi[2];
  }
  if (eng.sun) {
    eng.sun.color.setHex(m.sun[0]);
    eng.sun.intensity = m.sun[1];
    eng.sun.position.set(...m.sun[2]);
  }
  const s = eng.scene;
  if (s.background?.isColor) s.background.setHex(m.fog); else s.background = new THREE.Color(m.fog);
  if (s.fog) {
    s.fog.color.setHex(m.fog);
    const k = eng.mobile ? 0.8 : 1;
    s.fog.near = m.near * k;
    s.fog.far = m.far * k;
  }
  s.environmentIntensity = m.env;
  eng.renderer.toneMappingExposure = m.exposure;
  eng.world?.setSaat?.(saat);
}

/* ================= Canlı süs: cephe afişleri, kara tahtalar, uyuyan kedi; tıklama ve ipucu ================= */

/**
 * o: { highlights, config, mobile, reduced, dv, cut(url, max), signs (tezgah tabelaları) }
 * Dönen: { group, pickables, hit, hover, pick, update, dispose } (decor.js ile aynı)
 */
export function buildStreetDecor(layout, o = {}) {
  const { highlights = [], mobile = false, reduced = false, dv = {}, cut } = o;
  const show = o.config?.goster || {};
  const S = SD;
  const { aisles, street, where } = layout;
  const group = new THREE.Group();
  const aniso = mobile ? 2 : 8;
  const live = { alive: true };
  const pickables = [];
  const extraTex = [];
  const jobs = [];
  const atlases = [];
  const EYE = DIM.EYE;

  const load = (url, max) => new Promise(res => { if (!url || !cut) { res(null); return; } jobs.push({ url, max, res }); });
  const dvImg = dv?.url ? load(dv.url, 256) : null;
  const imageOf = (p, max) => (p?.image ? load(p.image, max) : (dvImg || Promise.resolve(null)));
  const tipOfAisle = (a) => ({ title: `${a.num}. Tezgah · ${a.label}`, sub: 'Oraya yürü' });
  const tipOfProd = (h) => ({ title: h.name, old: h.kind === 'indirim' && h.old ? money(h.old, h.sym) : null, price: money(h.price, h.sym), sub: 'Tıkla: yol tarifi' });
  const basic = (map, extra = {}) => new THREE.MeshBasicMaterial({ map, toneMapped: false, ...extra });
  const P = [];
  const cols = new Map();
  const col = (hex) => { let c = cols.get(hex); if (!c) { c = new THREE.Color(hex); cols.set(hex, c); } return c; };
  const paint = (g, hex, ks) => P.push(tint(g, col(hex), ks));

  const on = highlights.filter(h => where.has(h.id));
  const ordered = [...on.filter(h => h.kind === 'indirim'), ...on.filter(h => h.kind !== 'indirim')];
  const withImg = [...ordered.filter(h => h.p?.image), ...ordered.filter(h => !h.p?.image)];

  /* ---------- 1) Afişler: meydana bakan cephelerde, sokağın sonundaki binada ve ilk binalarda ---------- */
  if (show.afis !== false && withImg.length) {
    const slots = [];
    street.streets.forEach(st => [-1, 1].forEach(sg => {
      const x = st.x + sg * (S.FAC + 1.25);
      if (Math.abs(x - st.x) + 0.6 < S.SP / 2) slots.push({ x, y: 1.72, z: 0.36, nx: 0, nz: 1, w: 1.0, h: 1.4, stand: true });
    }));
    slots.push({ x: -2.4, y: GF + 1.45, z: street.zBack + 0.05, nx: 0, nz: 1, w: 1.25, h: 1.75, high: true });
    slots.push({ x: 2.4, y: GF + 1.45, z: street.zBack + 0.05, nx: 0, nz: 1, w: 1.25, h: 1.75, high: true });
    aisles.filter(a => a.street === 0 && a.idx % 3 === 1).slice(0, mobile ? 2 : 6).forEach(a => {
      slots.push({ x: a.sx + a.sg * (S.FAC - 0.05), y: GF + 1.45, z: (a.zf + a.zb) / 2, nx: -a.sg, nz: 0, w: 1.1, h: 1.54, high: true });
    });
    const use = slots.slice(0, Math.min(withImg.length, mobile ? 5 : 10));
    const PA = art.POSTER;
    const cw = mobile ? 208 : PA.w;
    const ch = Math.round(cw * (PA.h / PA.w));
    const at = buildAtlas(use.length, cw, ch, mobile ? 1024 : 2048);
    const tex = canvasTex(at.canvas, { aniso });
    const atl = { tex, dirty: true, last: -1 };
    atlases.push(atl);
    const qs = [];
    const items = [];
    use.forEach((sl, i) => {
      const h = withImg[i];
      const { x, y } = at.rect(i);
      art.drawPoster(at.ctx, x, y, cw, ch, h, null);
      imageOf(h.p, 256).then(img => { if (live.alive && img) { art.drawPoster(at.ctx, x, y, cw, ch, h, img); atl.dirty = true; } });
      qs.push(quad(sl.x + sl.nx * 0.03, sl.y, sl.z + sl.nz * 0.03, sl.nx, sl.nz, sl.w, sl.h, at.uv(i)));
      items.push({ act: { type: 'route', pid: h.id }, tip: tipOfProd(h), glow: { x: sl.x + sl.nx * 0.03, y: sl.y, z: sl.z + sl.nz * 0.03, nx: sl.nx, nz: sl.nz, w: sl.w, h: sl.h, aspect: 'poster', high: !!sl.high } });
      // çerçeve; meydandakiler iki ayaklı pano
      const fx0 = sl.x - (sl.nz ? sl.w / 2 + 0.04 : 0);
      const fx1 = sl.x + (sl.nz ? sl.w / 2 + 0.04 : sl.nx * 0.025);
      const fz0 = sl.z - (sl.nx ? sl.w / 2 + 0.04 : 0);
      const fz1 = sl.z + (sl.nx ? sl.w / 2 + 0.04 : sl.nz * 0.025);
      paint(boxAt(fx0, fx1, sl.y - sl.h / 2 - 0.04, sl.y + sl.h / 2 + 0.04, fz0, fz1), WOOD_D);
      if (sl.stand) [-1, 1].forEach(s => paint(boxAt(sl.x + s * (sl.w / 2 - 0.08) - 0.025, sl.x + s * (sl.w / 2 - 0.08) + 0.025, 0, sl.y - sl.h / 2, sl.z - 0.02, sl.z + 0.02), WOOD_D));
    });
    if (qs.length) {
      const m = new THREE.Mesh(mergeAll(qs), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 }));
      m.userData = { kind: 'decor', items, maxD: 30 };
      group.add(m);
      pickables.push(m);
    }
  }

  /* ---------- 2) Kara tahtalar: indirimli ürünün tezgahının önünde, iki tezgah arasında ---------- */
  if (show.ledYazi !== false && ordered.length) {
    const max = mobile ? 4 : 8;
    const seen = new Set();
    const list = [];
    for (const h of ordered) {
      const w = where.get(h.id);
      if (!w || seen.has(w.a)) continue;
      seen.add(w.a);
      list.push({ h, a: aisles[w.a] });
      if (list.length >= max) break;
    }
    if (list.length) {
      const CH = sa.CHALK;
      const at = buildAtlas(list.length, CH.w, CH.h, mobile ? 1024 : 2048);
      const tex = canvasTex(at.canvas, { aniso });
      atlases.push({ tex, dirty: true, last: -1 });
      const qs = [];
      const items = [];
      list.forEach(({ h, a }, i) => {
        const r = at.rect(i);
        sa.drawChalkboard(at.ctx, r.x, r.y, h);
        const nx = -a.sg;
        const ang = 0.6;
        const fnx = nx * Math.cos(ang);
        const fnz = Math.sin(ang);
        const x = a.sx + a.sg * 2.3;
        const z = a.zf + S.GAP / 2;
        const w = 0.4;
        const hh = w * (CH.h / CH.w);
        const y = 0.2 + hh / 2;
        qs.push(quad(x, y, z, fnx, fnz, w, hh, at.uv(i)));
        items.push({ act: { type: 'route', pid: h.id }, tip: tipOfProd(h), glow: { x: x + fnx * 0.01, y, z: z + fnz * 0.01, nx: fnx, nz: fnz, w, h: hh, aspect: 'chalk' } });
        // şövale ayakları
        [-1, 1].forEach(s => {
          const lx = x + fnz * s * (w / 2 - 0.04) - fnx * 0.03;
          const lz = z - fnx * s * (w / 2 - 0.04) - fnz * 0.03;
          paint(boxAt(lx - 0.014, lx + 0.014, 0, y + hh / 2 + 0.03, lz - 0.014, lz + 0.014), WOOD_D);
        });
        paint(boxAt(x - fnx * 0.25 - 0.015, x - fnx * 0.25 + 0.015, 0, y + 0.1, z - fnz * 0.25 - 0.015, z - fnz * 0.25 + 0.015), WOOD_D);
      });
      const m = new THREE.Mesh(mergeAll(qs), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
      m.userData = { kind: 'decor', items, maxD: 16 };
      group.add(m);
      pickables.push(m);
    }
  }

  /* ---------- 3) Uyuyan kedi: kasanın yanındaki kasa yığınında (yoksa tezgahın önünde) ---------- */
  const cat = new THREE.Group();
  {
    const stack = street.props.find(p => p.kind === 'stack');
    const tree = street.props.find(p => p.kind === 'tree');
    const cx = stack ? stack.x : tree.x + 0.12;
    const cz = stack ? stack.z : tree.z + 0.22;
    const cy = stack ? stack.n * 0.265 : 0.5;
    const C = [];
    const fur = '#e8913a';
    const furD = '#c96f24';
    const sph = (sx, sy, sz, x, y, z, hex, ks) => { const g = new THREE.SphereGeometry(1, 10, 7); g.scale(sx, sy, sz); g.translate(x, y, z); C.push(tint(g, col(hex), ks)); };
    sph(0.15, 0.075, 0.1, 0, 0.07, 0, fur);
    sph(0.07, 0.04, 0.085, -0.02, 0.1, 0, furD);
    sph(0.07, 0.062, 0.066, 0.13, 0.08, 0.02, fur);
    sph(0.03, 0.02, 0.028, 0.18, 0.068, 0.02, '#f6e6d2');
    [-1, 1].forEach(s => {
      const e = new THREE.ConeGeometry(0.025, 0.05, 4);
      e.rotateZ(-0.3);
      e.translate(0.12, 0.15, 0.02 + s * 0.035);
      C.push(tint(e, col(furD)));
    });
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      sph(0.025, 0.022, 0.025, -0.14 + Math.sin(t * 2.6) * 0.06, 0.03, -0.08 + t * 0.15, i % 2 ? furD : fur);
    }
    const body = new THREE.Mesh(mergeAll(C), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
    cat.add(body);
    cat.position.set(cx, cy, cz);
    cat.rotation.y = 0.4;
    group.add(cat);
  }

  if (P.length) group.add(new THREE.Mesh(mergeAll(P), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true })));

  /* ---------- Üstüne gelme: ışıltılı çerçeve ve ipucu (decor.js ile aynı) ---------- */
  const glows = {};
  const glowFor = (aspect, ratio) => {
    if (!glows[aspect]) {
      const { canvas, margin } = art.glowCanvas(ratio);
      glows[aspect] = { t: canvasTex(canvas, { mip: false }), margin };
    }
    return glows[aspect];
  };
  const glowMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), basic(null, { transparent: true, depthWrite: false }));
  glowMesh.visible = false;
  glowMesh.renderOrder = 3;
  group.add(glowMesh);
  const placeGlow = (gl, engine) => {
    if (!gl) { glowMesh.visible = false; return; }
    const gf = glowFor(gl.aspect, gl.w / gl.h);
    if (glowMesh.material.map !== gf.t) { glowMesh.material.map = gf.t; glowMesh.material.needsUpdate = true; }
    let { nx, nz } = gl;
    if (gl.both && engine) { const s = Math.sign(engine.pos.y - gl.z) || 1; nz = s; nx = 0; }
    glowMesh.position.set(gl.x + nx * 0.03, gl.y, gl.z + nz * 0.03);
    glowMesh.rotation.set(0, Math.atan2(nx, nz), 0);
    glowMesh.scale.set(gl.w + 2 * gf.margin * gl.h, gl.h * (1 + 2 * gf.margin), 1);
    glowMesh.visible = true;
  };
  let tipEl = null;
  let tipFor = null;
  const hover = (hit, x, y, engine) => {
    if (!hit) {
      if (tipEl) tipEl.classList.remove('is-on');
      tipFor = null;
      glowMesh.visible = false;
      return;
    }
    placeGlow(hit.glow, engine);
    if (!tipEl) {
      const host = engine?.o?.tipEl?.parentElement;
      if (!host) return;
      tipEl = document.createElement('div');
      tipEl.className = 's3-tip';
      tipEl.setAttribute('aria-hidden', 'true');
      host.appendChild(tipEl);
    }
    if (tipFor !== hit.tip) {
      tipFor = hit.tip;
      const t = hit.tip;
      tipEl.replaceChildren();
      const b = document.createElement('b');
      b.textContent = t.title;
      const row = document.createElement('span');
      row.className = 's3-tip-price';
      if (t.old) { const s = document.createElement('s'); s.textContent = t.old; row.append(s); }
      if (t.price) { const e = document.createElement('em'); e.textContent = t.price; row.append(e); }
      if (t.sub) { const sm = document.createElement('small'); sm.textContent = t.sub; row.append(sm); }
      tipEl.append(b, row);
    }
    tipEl.style.transform = `translate(${Math.round(x + 16)}px, ${Math.round(y + 18)}px)`;
    tipEl.classList.add('is-on');
  };
  /** Binaların ardında kalan öğe tıklanmasın (tezgah şeridine biraz gömülü kara tahta sayılmaz) */
  const hidden = (engine, gl) => {
    if (!engine || gl.high) return false;
    const dx = gl.x - engine.pos.x;
    const dz = gl.z - engine.pos.y;
    const L = Math.hypot(dx, dz);
    if (L < 0.6) return false;
    return rayFree(layout.solids, engine.pos.x, engine.pos.y, dx / L, dz / L, L) < L - 1.2 && EYE < 3;
  };
  const hit = (h, kind, engine) => {
    if (kind === 'sign') {
      const ud = h.object.userData;
      const a = aisles[ud.aisleOf?.(h.faceIndex)];
      if (!a || h.distance > 40) return null;
      const gl = ud.glowOf?.(h.faceIndex);
      return { kind: 'decor', act: { type: 'aisle', i: a.idx }, tip: tipOfAisle(a), glow: gl };
    }
    const ud = h.object.userData;
    const it = ud.items?.[Math.floor(h.faceIndex / 2)];
    if (!it || h.distance > (ud.maxD || 20) || hidden(engine, it.glow)) return null;
    return { kind: 'decor', act: it.act, tip: it.tip, glow: it.glow };
  };
  const pick = (hit2, engine) => {
    hover(null);
    const a = hit2.act;
    engine.sound?.play('ui');
    if (a.type === 'aisle') engine.walkToAisle(a.i);
    else if (a.type === 'route') engine.routeTo(a.pid);
  };
  if (o.signs) pickables.push(o.signs);

  const update = (dt, t) => {
    for (let n = 0; n < 2 && jobs.length; n++) {
      const j = jobs.shift();
      cut(j.url, j.max).then(j.res, () => j.res(null));
    }
    for (const a of atlases) {
      if (a.dirty && t - a.last > 0.4) { a.tex.needsUpdate = true; a.dirty = false; a.last = t; }
    }
    if (!reduced) cat.scale.set(1, 1 + Math.sin(t * 1.7) * 0.035, 1);
  };
  const dispose = () => {
    live.alive = false;
    jobs.length = 0;
    tipEl?.remove();
    tipEl = null;
    Object.values(glows).forEach(g => g.t.dispose());
    extraTex.forEach(tx => tx.dispose());
  };
  return { group, pickables, hit, hover, pick, update, dispose };
}
