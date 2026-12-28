import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DIM, toWorld, yawOf } from './layout';
import * as art from './art';
import { aisleMatrix, toAisle } from './xf';
import { DEFAULT_MAGAZA3D, resolveTheme } from '../../../utils/magaza3d';

/*
 * Raflar (world.js çağırır):
 *   - Gondol: temaya göre malzeme (beyaz metal, sıcak meşe, antrasit + meşe raf), her katın önünde sürekli renkli
 *     fiyat rayı, raf altlarında LED çizgisi ve arka panelde yumuşak parıltı.
 *   - Soğuk reyon (layout: a.cold): camlı, içi ışıklı soğutucu dolap; çerçeveler, yansımalı cam kapılar,
 *     soğuk beyaz LED, üstte reyon adı. Ürün alınırken önündeki kapı açılır (openDoor / closeDoor).
 *   - Toptan havası (goster.koli): rafların üstünde bantlı kraft koliler, sıra uçlarında palet üstünde koli kümeleri.
 * Aynı malzemeli parçalar tek geometride birleşir; koridor sayısı arttıkça çizim sayısı artmaz.
 * Reyon Stüdyo'da döndürülmüşse (a.rot) parçalar kanonik çerçevede kurulup birleşmeden önce döndürülür (xf.js).
 */

const D = DIM;
const SEC = D.SEC_W;
const DW = SEC / 2;              // soğutucu kapı genişliği (bölümde iki kapı)
const PL = 0.14;                 // raf tabanı (süpürgelik) yüksekliği
const CAN_H = 0.36;              // soğutucu üst bandı
const DOOR_Y0 = 0.125;
const DOOR_Y1 = 2.05;
const OPEN = 1.6;                // kapının açılma açısı (radyan)

const box = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
const merge = (list) => mergeGeometries(list.every(g => g.index) ? list : list.map(g => (g.index ? g.toNonIndexed() : g)), false);

function tex(c, { repeat = false, aniso = 4, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = aniso;
  return t;
}

/** Dikey dörtgen: x yönüne (nx) bakar, z boyunca w, y boyunca h */
function xQuad(cx, cy, cz, nx, w, h, uv = [0, 0, 1, 1]) {
  const g = new THREE.PlaneGeometry(w, h);
  g.rotateY(nx > 0 ? Math.PI / 2 : -Math.PI / 2);
  g.translate(cx, cy, cz);
  const a = g.attributes.uv;
  for (let i = 0; i < a.count; i++) a.setXY(i, uv[0] + a.getX(i) * (uv[2] - uv[0]), uv[1] + a.getY(i) * (uv[3] - uv[1]));
  return g;
}

/** Konuma göre doku koordinatı; vertical: lifler dikey (dikmeler) */
function worldUV(g, su, sv, vertical = false) {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    let u;
    let v;
    if (ay >= ax && ay >= az) { u = p.getZ(i); v = p.getX(i); } else if (ax >= az) {
      u = vertical ? p.getY(i) : p.getZ(i); v = vertical ? p.getZ(i) : p.getY(i);
    } else { u = vertical ? p.getY(i) : p.getX(i); v = vertical ? p.getX(i) : p.getY(i); }
    uv.setXY(i, u * su, v * sv);
  }
  uv.needsUpdate = true;
}

const faceOf = (a, side) => ({ nx: side === 'L' ? 1 : -1, fx: side === 'L' ? a.xc - D.AISLE_W / 2 : a.xc + D.AISLE_W / 2 });

/* ---------- Tema malzemeleri ---------- */

function themeMats(shelf, aniso) {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const oak = (dark) => tex(art.oakCanvas(dark), { repeat: true, aniso });
  if (shelf === 'ahsap') {
    return {
      frame: std({ map: oak(false), roughness: 0.56 }), frameUV: [1 / 2.1, 1 / 0.5, true],
      back: std({ map: tex(art.slatCanvas(), { repeat: true, aniso }), roughness: 0.7 }), backUV: [1 / 0.96, 1 / 0.48],
      board: std({ map: oak(false), roughness: 0.5 }), boardUV: [1 / 1.2, 1 / 0.45],
      plinth: std({ map: oak(true), roughness: 0.6 }), plinthUV: [1 / 1.2, 1 / 0.3],
      rail: 0x2f3fb8, led: 0xfff0d8, glow: 0xffd8a6, glowA: 0.3,
    };
  }
  if (shelf === 'antrasit') {
    return {
      frame: std({ color: 0x343943, roughness: 0.62, metalness: 0.35 }),
      back: std({ map: tex(art.pegboardCanvas('#3b414c', 'rgba(8, 10, 14, 0.55)', 'rgba(255, 255, 255, 0.05)'), { repeat: true, aniso }), roughness: 0.72, metalness: 0.2 }),
      backUV: [1 / 0.4, 1 / 0.4],
      board: std({ map: oak(false), roughness: 0.5 }), boardUV: [1 / 1.2, 1 / 0.45],
      plinth: std({ color: 0x23272e, roughness: 0.5, metalness: 0.3 }),
      rail: 0x4f63e0, led: 0xf2f7ff, glow: 0xdce8ff, glowA: 0.26,
    };
  }
  return {
    frame: std({ color: 0xf6f7fa, roughness: 0.3, metalness: 0.16 }),
    back: std({ map: tex(art.pegboardCanvas(), { repeat: true, aniso }), roughness: 0.78 }), backUV: [1 / 0.4, 1 / 0.4],
    board: std({ color: 0xf0f2f6, roughness: 0.34, metalness: 0.2 }),
    plinth: std({ color: 0xdfe3ea, roughness: 0.42, metalness: 0.24 }),
    rail: 0x4f63e0, led: 0xf6faff, glow: 0xffffff, glowA: 0,
  };
}

/* ---------- Koli: kraft kutu, ön yüzünde baskı ---------- */

/** Kutu (x: derinlik, y: boy, z: en); front: ön yüzün atlas hücresi. Dönen geometri yerel (0,0,0) tabanda */
function cartonGeo(w, h, d, front, uvAt) {
  const g = new THREE.BoxGeometry(d, h, w);
  g.translate(0, h / 2, 0);
  const uv = g.attributes.uv;
  const cells = [front, 0, 1, 0, 0, 0];   // +x ön, -x arka, +y üst, -y alt, +z, -z yan
  for (let f = 0; f < 6; f++) {
    const [u0, v0, u1, v1] = uvAt(cells[f]);
    for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  }
  return g;
}

function place(g, x, y, z, yaw) {
  g.rotateY(yaw);
  g.translate(x, y, z);
  return g;
}

/* ---------- Soğutucu kapı kalıbı ---------- */

/** a: menteşe x = 0, kapı +x yönüne uzanır; b: -x yönüne. Ön yüz +z. */
function doorTemplate(dir) {
  const W = DW;
  const t = 0.024;
  const mx = (v) => v * dir;
  const frame = [
    box(W, 0.035, t, mx(W / 2), DOOR_Y0 + 0.0175, 0), box(W, 0.035, t, mx(W / 2), DOOR_Y1 - 0.0175, 0),
    box(0.03, DOOR_Y1 - DOOR_Y0, t, mx(0.015), (DOOR_Y0 + DOOR_Y1) / 2, 0), box(0.03, DOOR_Y1 - DOOR_Y0, t, mx(W - 0.015), (DOOR_Y0 + DOOR_Y1) / 2, 0),
  ];
  const hx = mx(W - 0.075);
  const handle = [box(0.016, 0.78, 0.018, hx, 1.12, 0.048), box(0.012, 0.014, 0.04, hx, 1.47, 0.028), box(0.012, 0.014, 0.04, hx, 0.77, 0.028)];
  const gl = new THREE.PlaneGeometry(W - 0.05, DOOR_Y1 - DOOR_Y0 - 0.06);
  gl.translate(mx(W / 2), (DOOR_Y0 + DOOR_Y1) / 2, 0.002);
  return { frame: merge(frame), handle: merge(handle), glass: gl };
}

/**
 * layout: buildLayout() çıktısı; o: { config, aniso, mobile }
 * Dönen: { root, update(dt), openDoor(aisleIdx, slot), closeDoor(), topClear(aisleIdx, side) }
 */
export function buildShelves(layout, { config = DEFAULT_MAGAZA3D, aniso = 4 } = {}) {
  const { aisles } = layout;
  const root = new THREE.Group();
  const koli = config.goster?.koli !== false;
  const basic = (o) => new THREE.MeshBasicMaterial({ toneMapped: false, ...o });
  const std = (o) => new THREE.MeshStandardMaterial(o);
  // Raf stili temadan gelir; Mağaza Stüdyosu'nda tek bir reyona başka stil verilebilir (layout: a.shelf).
  // Her stilin malzemesi yalnız kullanılıyorsa kurulur; parçalar "malzeme:stil" anahtarıyla birleşir.
  const baseStyle = resolveTheme(config).shelf;
  const TH = {};
  const M = {
    lip: std({ color: 0xffffff, roughness: 0.25, metalness: 0.05 }),
    fcase: std({ color: 0x262b33, roughness: 0.42, metalness: 0.5 }),
    fshelf: std({ color: 0xdbe3ed, roughness: 0.28, metalness: 0.45 }),
    fback: basic({ map: tex(art.fridgeBackCanvas()) }),
    fled: basic({ color: 0xf0f8ff }),
    chrome: std({ color: 0xe4e9f1, roughness: 0.16, metalness: 0.92 }),
    glass: basic({ map: tex(art.glassCanvas(), { aniso }), transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    spill: basic({ map: tex(art.ledGlowCanvas()), color: 0xcde6ff, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending }),
    pallet: std({ map: tex(art.palletCanvas(), { repeat: true, aniso }), roughness: 0.85 }),
    wrap: basic({ map: tex(art.wrapCanvas(), { repeat: true }), transparent: true, depthWrite: false, side: THREE.DoubleSide }),
  };
  const G = Object.fromEntries(Object.keys(M).map(k => [k, []]));
  let curM = null; // kurulmakta olan reyonun dönüşü (dönmemişse null)
  const add = (k, g) => G[k].push(curM ? g.applyMatrix4(curM) : g);
  const glowTex = tex(art.ledGlowCanvas());
  /** Stilin malzemeleri (ilk kullanımda kurulur); dönen k(ad) → "ad:stil" anahtarı */
  const styleOf = (a) => {
    const st = a.shelf || baseStyle;
    if (!TH[st]) {
      const th = themeMats(st, aniso);
      TH[st] = th;
      const set = (k, m) => { M[`${k}:${st}`] = m; G[`${k}:${st}`] = []; };
      set('frame', th.frame); set('back', th.back); set('board', th.board); set('plinth', th.plinth);
      set('rail', std({ color: th.rail, roughness: 0.4, metalness: 0.06 }));
      set('led', basic({ color: th.led }));
      set('glow', basic({ map: glowTex, color: th.glow, transparent: true, opacity: th.glowA, depthWrite: false, blending: THREE.AdditiveBlending }));
    }
    return { th: TH[st], k: (name) => `${name}:${st}` };
  };
  const clear = new Map();   // `${koridor}|${yan}` → üstteki en yüksek nokta (yol iğnesi bunun üstünde durur)
  const lift = (ai, side, y) => { const k = `${ai}|${side}`; clear.set(k, Math.max(clear.get(k) || 0, y)); };

  /* ---------- Gondol ---------- */
  function gondola(a, side) {
    const { nx, fx } = faceOf(a, side);
    const L = a.zf - a.zb;
    const zc = (a.zf + a.zb) / 2;
    const { th, k: K } = styleOf(a);
    const add = (name, g) => (G[K(name)] || G[name]).push(curM ? g.applyMatrix4(curM) : g); // stilsiz parçalar (kenar çıtası) ortak
    add('back', box(0.02, D.GON_H - PL, L, fx - nx * 0.485, PL + (D.GON_H - PL) / 2, zc));
    add('plinth', box(0.46, PL, L, fx - nx * 0.25, PL / 2, zc));
    add('frame', box(0.5, 0.035, L, fx - nx * 0.25, D.GON_H + 0.0175, zc));
    for (let s = 1; s < a.S; s++) add('frame', box(0.45, D.GON_H - PL, 0.024, fx - nx * 0.255, PL + (D.GON_H - PL) / 2, a.zf - s * SEC));
    add('frame', box(0.5, D.GON_H + 0.04, 0.03, fx - nx * 0.25, (D.GON_H + 0.04) / 2, a.zf + 0.015));
    add('frame', box(0.5, D.GON_H + 0.04, 0.03, fx - nx * 0.25, (D.GON_H + 0.04) / 2, a.zb - 0.015));
    D.LEVELS.forEach((y, lv) => {
      add('board', box(0.45, 0.024, L, fx - nx * 0.25, y - 0.012, zc));
      add('rail', box(0.014, 0.072, L, fx - nx * 0.006, y - 0.042, zc));
      add('lip', box(0.017, 0.007, L, fx - nx * 0.006, y - 0.0025, zc));
      if (lv > 0) add('led', box(0.014, 0.005, L, fx - nx * 0.045, y - 0.0265, zc));
      const top = lv < D.LEVELS.length - 1 ? D.LEVELS[lv + 1] - 0.024 : D.GON_H;
      if (th.glowA > 0) add('glow', xQuad(fx - nx * 0.472, top - 0.16, zc, nx, L, 0.32));
    });
    add('led', box(0.014, 0.005, L, fx - nx * 0.045, D.GON_H - 0.0025, zc));
  }

  /* ---------- Soğutucu dolap ---------- */
  const doorList = [];          // statik kapılar (birleşik geometride sırayla)
  const doorsOf = new Map();    // `${koridor}|${yan}` → kapılar
  const tpl = { a: doorTemplate(1), b: doorTemplate(-1) };
  const canopies = [];

  function fridge(a, side) {
    const { nx, fx } = faceOf(a, side);
    const L = a.zf - a.zb;
    const zc = (a.zf + a.zb) / 2;
    const H = D.GON_H;
    const rail = styleOf(a).k('rail');
    add('fcase', box(0.5, 0.13, L, fx - nx * 0.25, 0.065, zc));
    add('fcase', box(0.45, CAN_H, L, fx - nx * 0.275, H + CAN_H / 2, zc));
    add('fcase', box(0.5, H + CAN_H, 0.03, fx - nx * 0.25, (H + CAN_H) / 2, a.zf + 0.015));
    add('fcase', box(0.5, H + CAN_H, 0.03, fx - nx * 0.25, (H + CAN_H) / 2, a.zb - 0.015));
    add('fcase', box(0.05, 0.06, L, fx + nx * 0.004, H - 0.03, zc));
    add('fback', xQuad(fx - nx * 0.47, 0.13 + (H - 0.13) / 2, zc, nx, L, H - 0.13));
    add('fled', box(0.3, 0.01, L, fx - nx * 0.24, H - 0.065, zc));
    add('fshelf', box(0.46, 0.03, L, fx - nx * 0.25, 0.145, zc));
    D.LEVELS.forEach((y, lv) => {
      if (lv > 0) add('fshelf', box(0.44, 0.012, L, fx - nx * 0.25, y - 0.006, zc));
      add(rail, box(0.014, 0.072, L, fx - nx * 0.006, y - 0.042, zc));
    });
    const n = a.S * 2;
    const list = [];
    for (let k = 0; k <= n; k++) {
      const z = a.zf - k * DW;
      add('fcase', box(0.05, H - 0.13, 0.044, fx + nx * 0.004, 0.13 + (H - 0.13) / 2, z));
      if (k > 0) add('fled', box(0.008, H - 0.42, 0.008, fx - nx * 0.034, 0.13 + (H - 0.13) / 2, z + 0.03));
      if (k < n) add('fled', box(0.008, H - 0.42, 0.008, fx - nx * 0.034, 0.13 + (H - 0.13) / 2, z - 0.03));
      if (k === n) break;
      // kapı: çiftler ortada buluşur (çift sıradaki menteşe önde, tek sıradaki arkada)
      const even = k % 2 === 0;
      const hz = even ? z : z - DW;
      const useA = even === nx > 0;
      const d = { a: a.idx, side, k, nx, hx: fx + nx * 0.026, hz, useA, i: doorList.length };
      [d.wx, d.wz] = toWorld(a, d.hx, hz); // açılan kapı dünyada
      d.wy = yawOf(a);
      const m = new THREE.Matrix4().makeRotationY((nx * Math.PI) / 2).setPosition(d.hx, 0, hz);
      const t = useA ? tpl.a : tpl.b;
      add('dframe', t.frame.clone().applyMatrix4(m));
      add('dhandle', t.handle.clone().applyMatrix4(m));
      add('dglass', t.glass.clone().applyMatrix4(m));
      doorList.push(d);
      list.push(d);
    }
    doorsOf.set(`${a.idx}|${side}`, list);
    // ışık zemine vurur
    const sp = new THREE.PlaneGeometry(0.9, L);
    sp.rotateX(-Math.PI / 2);
    const su = sp.attributes.uv;
    for (let i = 0; i < su.count; i++) su.setXY(i, 0.5, nx > 0 ? 1 - su.getX(i) : su.getX(i));
    sp.translate(fx + nx * 0.5, 0.004, zc);
    add('spill', sp);
    canopies.push({ a, side, nx, fx, L, zc });
    lift(a.idx, side, H + CAN_H);
  }
  G.dframe = [];
  G.dhandle = [];
  G.dglass = [];
  M.dframe = M.fcase;
  M.dhandle = M.chrome;
  M.dglass = M.glass;

  aisles.forEach(a => { curM = aisleMatrix(a); ['L', 'R'].forEach(side => (a.cold ? fridge(a, side) : gondola(a, side))); });
  curM = null;

  // Soğutucu üst bandı: reyon adı (soğuk reyon başına bir doku, iki yüzde aynı)
  const canTex = new Map();
  canopies.forEach(c => {
    let t = canTex.get(c.a.idx);
    if (!t) {
      t = new THREE.MeshBasicMaterial({ map: tex(art.canopyCanvas(c.a.label, c.L), { aniso }), toneMapped: false });
      canTex.set(c.a.idx, t);
    }
    root.add(new THREE.Mesh(toAisle(xQuad(c.fx - c.nx * 0.049, D.GON_H + CAN_H / 2, c.zc, c.nx, c.L, CAN_H - 0.02), c.a), t));
  });

  /* ---------- Koliler ---------- */
  let rnd = 1234567;
  const rand = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
  const names = [...new Set(aisles.filter(a => a.catId != null).map(a => a.name))];
  const atlas = koli ? art.cartonAtlas(names) : null;
  const cellOf = (name) => { const i = names.indexOf(name); return i >= 0 && i + 3 < atlas.count ? i + 3 : 2; };
  const cartons = [];
  if (koli) {
    // Raf üstü: her bölümde 1-3 koli, bazen üstüne küçük bir tane daha; sırtları arka panele dayalı
    aisles.forEach(a => {
      if (a.cold) return;
      const m = aisleMatrix(a);
      const mine = a.catId != null ? cellOf(a.name) : 2;
      ['L', 'R'].forEach(side => {
        const { nx, fx } = faceOf(a, side);
        for (let s = 0; s < a.S; s++) {
          if (rand() < 0.1) continue;
          const n = rand() < 0.38 ? 3 : 2;
          const ws = Array.from({ length: n }, () => 0.3 + rand() * 0.2);
          const k = Math.min(1, 1.08 / (ws.reduce((p, q) => p + q, 0) + 0.04 * (n - 1)));
          let z = a.zf - s * SEC - 0.06;
          ws.forEach(w0 => {
            const w = w0 * k;
            const h = 0.22 + rand() * 0.16;
            const d = 0.3 + rand() * 0.12;
            const x = fx - nx * (0.47 - d / 2 - rand() * 0.03);
            const zc = z - w / 2;
            const yaw = (nx > 0 ? 0 : Math.PI) + (rand() - 0.5) * 0.07;
            const r = rand();
            const front = r < 0.55 ? mine : r < 0.75 ? 2 : 0;
            cartons.push(toAisle(place(cartonGeo(w, h, d, front, atlas.uv), x, D.GON_H + 0.035, zc, yaw), a, m));
            let top = D.GON_H + 0.035 + h;
            if (rand() < 0.28) {
              const h2 = 0.18 + rand() * 0.1;
              cartons.push(toAisle(place(cartonGeo(w * (0.7 + rand() * 0.2), h2, d * 0.88, rand() < 0.5 ? mine : 0, atlas.uv), x - nx * 0.01, top, zc + (rand() - 0.5) * 0.06, yaw + (rand() - 0.5) * 0.14), a, m));
              top += h2;
            }
            lift(a.idx, side, top);
            z -= w + 0.04;
          });
        }
      });
    });

    // Palet: ahşap palet, üstünde 2-4 kat düzenli koli; bazılarında streç film
    const pal = [];
    const slab = (w, h, d, x, y, z) => pal.push(box(w, h, d, x, y, z));
    (layout.pallets || []).forEach(p => {
      // dönmüş reyonun paleti: yerelde (0, 0) kurulur, sonra döndürülüp yerine taşınır
      const pm = p.yaw ? new THREE.Matrix4().makeRotationY(p.yaw).setPosition(p.x, 0, p.z) : null;
      const x = pm ? 0 : p.x;
      const z = pm ? 0 : p.z;
      const n0 = [pal.length, cartons.length, G.wrap.length];
      for (let i = 0; i < 5; i++) slab(0.12, 0.022, 1.2, x - 0.34 + i * 0.17, 0.133, z);
      [-0.525, 0, 0.525].forEach(dz => slab(0.8, 0.022, 0.145, x, 0.111, z + dz));
      [-0.35, 0, 0.35].forEach(dx => [-0.525, 0, 0.525].forEach(dz => slab(0.1, 0.078, 0.145, x + dx, 0.061, z + dz)));
      [-0.35, 0, 0.35].forEach(dx => slab(0.1, 0.022, 1.2, x + dx, 0.011, z));
      const a = aisles[p.a];
      const mine = a && a.catId != null ? cellOf(a.name) : 2;
      const layers = 2 + Math.floor(rand() * 3);
      const h = 0.27 + rand() * 0.06;
      const cw = 0.385;
      const cd = 0.375;
      const yaw0 = p.side > 0 ? 0 : Math.PI;
      for (let l = 0; l < layers; l++) {
        for (let i = 0; i < 2; i++) {
          for (let j = 0; j < 3; j++) {
            if (l === layers - 1 && layers > 2 && rand() < 0.22) continue;
            const outer = (p.side > 0 ? i === 1 : i === 0);
            const cx = x + (i - 0.5) * (cd + 0.01) + (rand() - 0.5) * 0.012;
            const cz = z + (j - 1) * (cw + 0.012) + (rand() - 0.5) * 0.012;
            cartons.push(place(cartonGeo(cw, h, cd, outer ? (rand() < 0.6 ? mine : 2) : 0, atlas.uv), cx, 0.144 + l * h, cz, yaw0 + (rand() - 0.5) * 0.03));
          }
        }
      }
      if (rand() < 0.55) {
        const wh = layers * h - 0.04;
        const y = 0.16 + wh / 2;
        const wx = 0.8;
        const wz = 1.2;
        const film = [
          xQuad(x + wx / 2, y, z, 1, wz, wh), xQuad(x - wx / 2, y, z, -1, wz, wh),
        ];
        const fz = new THREE.PlaneGeometry(wx, wh);
        film.push(fz.clone().translate(x, y, z + wz / 2), fz.clone().rotateY(Math.PI).translate(x, y, z - wz / 2));
        film.forEach(g => add('wrap', g));
      }
      if (pm) [[pal, n0[0]], [cartons, n0[1]], [G.wrap, n0[2]]].forEach(([list, from]) => { for (let i = from; i < list.length; i++) list[i].applyMatrix4(pm); });
    });
    if (pal.length) {
      const g = merge(pal);
      worldUV(g, 1 / 1.2, 1 / 0.15);
      root.add(new THREE.Mesh(g, M.pallet));
    }
    if (cartons.length) {
      root.add(new THREE.Mesh(merge(cartons), std({ map: tex(atlas.canvas, { aniso }), roughness: 0.9 })));
    }
  }

  /* ---------- Birleştir ---------- */
  const meshes = {};
  Object.entries(G).forEach(([k, list]) => {
    if (!list.length) return;
    const g = merge(list);
    const [base, st] = k.split(':');
    const th = st ? TH[st] : null;
    if (th?.[`${base}UV`] && ['frame', 'back', 'board', 'plinth'].includes(base)) worldUV(g, ...th[`${base}UV`]);
    if (k === 'wrap') worldUV(g, 1.4, 1.4);
    const m = new THREE.Mesh(g, M[k]);
    if (k === 'glass') m.renderOrder = 4;
    if (k === 'dglass') m.renderOrder = 4;
    root.add(m);
    meshes[k] = m;
  });

  /* ---------- Kapı açma ---------- */
  const parts = ['dframe', 'dhandle', 'dglass'].map(k => meshes[k]).filter(Boolean);
  const orig = parts.map(m => m.geometry.attributes.position.array.slice());
  const vPer = parts.map(m => m.geometry.attributes.position.count / Math.max(1, doorList.length));
  const showStatic = (d, show) => {
    parts.forEach((m, j) => {
      const arr = m.geometry.attributes.position.array;
      const o = orig[j];
      const s = d.i * vPer[j] * 3;
      const e = s + vPer[j] * 3;
      for (let q = s; q < e; q++) arr[q] = show ? o[q] : o[s + (q % 3)];
      m.geometry.attributes.position.needsUpdate = true;
    });
  };
  const anim = {};
  if (doorList.length) {
    ['a', 'b'].forEach(k => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(tpl[k].frame, M.fcase), new THREE.Mesh(tpl[k].handle, M.chrome));
      const gl = new THREE.Mesh(tpl[k].glass, M.glass);
      gl.renderOrder = 4;
      g.add(gl);
      g.visible = false;
      root.add(g);
      anim[k] = g;
    });
  }
  // Sahneye girmeyen malzeme ve kalıplar burada bırakılır (motor yalnız sahnedekileri temizler)
  const used = new Set();
  root.traverse(o => { if (o.material) used.add(o.material); });
  new Set(Object.values(M)).forEach(m => { if (!used.has(m)) { if (m.map !== glowTex) m.map?.dispose(); m.dispose(); } });
  if (![...used].some(m => m.map === glowTex)) glowTex.dispose();
  if (!doorList.length) Object.values(tpl).forEach(t => Object.values(t).forEach(g => g.dispose()));

  let cur = null;
  let open = 0;
  let target = 0;
  const pose = () => {
    const d = cur;
    const g = anim[d.useA ? 'a' : 'b'];
    const e = 1 - (1 - open) ** 3;
    g.position.set(d.wx, 0, d.wz);
    g.rotation.y = d.wy + (d.nx * Math.PI) / 2 + (d.useA ? -1 : 1) * e * OPEN;
  };
  const finish = () => {
    if (!cur) return;
    anim[cur.useA ? 'a' : 'b'].visible = false;
    showStatic(cur, true);
    cur = null;
    open = 0;
  };

  return {
    root,
    /** Ürün alınırken önündeki soğutucu kapısı açılır */
    openDoor(ai, slot) {
      const list = doorsOf.get(`${ai}|${slot.side}`);
      if (!list) return;
      const a = aisles[ai];
      const d = list[Math.max(0, Math.min(list.length - 1, Math.floor((a.zf - slot.z) / DW)))];
      if (cur && cur !== d) finish();
      if (!cur) { cur = d; showStatic(d, false); anim[d.useA ? 'a' : 'b'].visible = true; }
      target = 1;
      pose();
    },
    closeDoor() { target = 0; },
    update(dt) {
      if (!cur) return;
      open = target > open ? Math.min(1, open + dt / 0.35) : Math.max(0, open - dt / 0.5);
      pose();
      if (target === 0 && open <= 0) finish();
    },
    /** Yol iğnesi rafın üstündeki kolilerin / soğutucu bandının üstünde dursun */
    topClear(ai, side) { return Math.max(0, (clear.get(`${ai}|${side}`) || 0) - (D.GON_H + 0.42) + 0.12); },
  };
}
