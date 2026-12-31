import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DIM, glassEnd } from './layout';
import * as art from './art';
import { buildCashier } from './person';
import { DEFAULT_MAGAZA3D, resolveTheme } from '../../../utils/magaza3d';
import { FLOOR_LOOK, MOODS, themeTextures } from './theme';
import { buildShelves } from './shelves';
import { aisleMatrix, toAisle } from './xf';
import { aisleBrands } from './highlights';

/*
 * Mağazanın durağan kısmı: zemin, tavan, duvarlar, cephe (camlar, kapılar, tabela), meydan, raflar,
 * reyon tabelaları, raf uçları, raf başlıkları, kasa ve alışveriş arabası (giriş panosu Stüdyo'da taşındığı için decor.js'te).
 * Aynı malzemeli parçalar tek geometride birleştirilir (yüzlerce raf birkaç çizimde çizilir). Reyona ait parçalar
 * reyonun kanonik çerçevesinde kurulup döndürülür (Stüdyo'da döndürülmüş reyon, xf.js).
 */

export function canvasTex(c, { repeat = false, srgb = true, aniso = 4, mip = true, once = false } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = aniso;
  if (!mip) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
  // once: tuval bir kez çizilmiş, sonra değişmez (tabela, pano). Ekran kartına yüklenince RAM'deki kopyası bırakılır.
  // Ekran kartı sıfırlanırsa motor sahneyi baştan kurar (engine.js, webglcontextrestored).
  if (once) t.onUpdate = () => { t.onUpdate = null; t.userData.size = [c.width, c.height]; c.width = 1; c.height = 1; };
  return t;
}

const box = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
const cyl = (r, h, x, y, z, seg = 10) => { const g = new THREE.CylinderGeometry(r, r, h, seg); g.translate(x, y, z); return g; };

/** Dikey dörtgen: merkez, bakış yönü (nx, nz), boyut, atlas dikdörtgeni [u0, v0, u1, v1] */
export function quad(cx, cy, cz, nx, nz, w, h, uv = [0, 0, 1, 1]) {
  const rx = nz;
  const rz = -nx;
  const hw = w / 2;
  const hh = h / 2;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    cx - rx * hw, cy - hh, cz - rz * hw,
    cx + rx * hw, cy - hh, cz + rz * hw,
    cx + rx * hw, cy + hh, cz + rz * hw,
    cx - rx * hw, cy + hh, cz - rz * hw,
  ], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz], 3));
  const [u0, v0, u1, v1] = uv;
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

/** Yere paralel dörtgen (yukarı bakar); along: uzun kenarın yönü (ax, az) */
export function flatQuad(cx, y, cz, ax, az, len, wid, uv = [0, 0, 1, 1]) {
  const px = -az;
  const pz = ax;
  const hl = len / 2;
  const hw = wid / 2;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    cx - px * hw - ax * hl, y, cz - pz * hw - az * hl,
    cx + px * hw - ax * hl, y, cz + pz * hw - az * hl,
    cx + px * hw + ax * hl, y, cz + pz * hw + az * hl,
    cx - px * hw + ax * hl, y, cz - pz * hw + az * hl,
  ], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  const [u0, v0, u1, v1] = uv;
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v1], 2));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  return g;
}

/** Konuma göre doku koordinatı (raf tahtası, zemin, panel uzun yüzeylerde tekrarlansın) */
function worldUV(g, su, sv) {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    if (ay >= ax && ay >= az) uv.setXY(i, p.getZ(i) * su, p.getX(i) * sv);
    else if (ax >= az) uv.setXY(i, p.getZ(i) * su, p.getY(i) * sv);
    else uv.setXY(i, p.getX(i) * su, p.getY(i) * sv);
  }
  uv.needsUpdate = true;
}

// Birleştirilecek geometrilerin hepsi ya dizinli ya dizinsiz olmalı
export const mergeAll = (list) => mergeGeometries(list.every(g => g.index) ? list : list.map(g => (g.index ? g.toNonIndexed() : g)), false);

/** Hücreli doku (tabela, raf ucu, raf başlığı): hepsi tek dokuda */
export function buildAtlas(count, cw, ch, maxW = 2048) {
  const cols = Math.max(1, Math.min(count, Math.floor(maxW / cw)));
  const rows = Math.max(1, Math.ceil(count / cols));
  const canvas = art.makeCanvas(cols * cw, rows * ch);
  const ctx = canvas.getContext('2d');
  const rect = (i) => ({ x: (i % cols) * cw, y: Math.floor(i / cols) * ch });
  const uv = (i) => {
    const { x, y } = rect(i);
    return [(x + 0.5) / canvas.width, 1 - (y + ch - 0.5) / canvas.height, (x + cw - 0.5) / canvas.width, 1 - (y + 0.5) / canvas.height];
  };
  return { canvas, ctx, rect, uv, cw, ch };
}

export function buildWorld(layout, { siteName = '', logoImg = null, mobile = false, config = DEFAULT_MAGAZA3D } = {}) {
  const D = DIM;
  const { aisles, bounds, plaza, checkout } = layout;
  const root = new THREE.Group();
  const aniso = mobile ? 2 : 8;
  const th = resolveTheme(config); // Ayarlar > 3D Mağaza: duvar, tavan, zemin, ışık havası (theme.js)
  const thTex = themeTextures(th, aniso);

  const tex = {
    wood: canvasTex(art.woodCanvas(), { repeat: true, aniso }),
    floor: thTex.floor,
    stone: canvasTex(art.stoneCanvas(), { repeat: true, aniso }),
    panel: canvasTex(art.panelCanvas(), { repeat: true, aniso }),
    sky: thTex.sky,
  };

  const std = (o) => new THREE.MeshStandardMaterial(o);
  const M = {
    white: std({ color: 0xfbfcfe, roughness: 0.55, metalness: 0.04 }),
    metal: std({ color: 0xe3e7f0, roughness: 0.32, metalness: 0.45 }),
    wood: std({ map: tex.wood, roughness: 0.6 }),
    panel: std({ map: tex.panel, roughness: 0.85 }),
    rail: std({ color: 0xf2f4f9, roughness: 0.3, metalness: 0.15 }),
    accent: std({ color: art.C.acc, roughness: 0.45 }),
    accentDeep: std({ color: art.C.accDeep, roughness: 0.5 }),
    wall: std({ color: th.wall, roughness: 0.92 }),
    ceiling: std({ color: th.ceiling, roughness: 1 }),
    light: new THREE.MeshBasicMaterial({ color: (MOODS[th.light] || MOODS.gunduz).lamp, toneMapped: false }),
    dark: std({ color: 0x2c3560, roughness: 0.42, metalness: 0.3 }),
    plant: std({ color: 0x8fb98a, roughness: 0.85, flatShading: true }),
    pot: std({ color: 0xf1ece3, roughness: 0.8 }),
    trunk: std({ color: 0x9a7b5c, roughness: 0.9 }),
  };
  const G = Object.fromEntries(Object.keys(M).map(k => [k, []]));
  const add = (k, g) => G[k].push(g);

  /* ---------- Raflar ---------- */
  // Temalı gondollar, soğutucu dolaplar, koliler ve paletler (shelves.js)
  const shelves = buildShelves(layout, { config, aniso, mobile });
  root.add(shelves.root);

  /* ---------- Tabelalar, raf uçları, raf başlıkları (atlaslı) ---------- */
  const signAt = buildAtlas(aisles.length, 512, 150);
  const capAt = buildAtlas(aisles.length, 128, 512);
  const marks = aisles.flatMap(a => a.subMarks.map(m => ({ a, m })));
  const topAt = buildAtlas(Math.max(1, marks.length), 512, 56);
  const signQ = [];
  const capQ = [];
  const topQ = [];
  // Raf ucunda marka logosu varsa (decor.js çizer) reyon adı panelin üst yarısına sığar
  const capLogos = config.markaLogo?.uc !== false;
  aisles.forEach((a, i) => {
    const T = ((m) => (g) => toAisle(g, a, m))(aisleMatrix(a));
    let r = signAt.rect(i);
    signAt.ctx.drawImage(art.signCanvas({ num: a.num, name: a.label, count: a.products.length }), r.x, r.y, 512, 150);
    r = capAt.rect(i);
    capAt.ctx.drawImage(art.endcapCanvas({ num: a.num, name: a.label, short: capLogos && aisleBrands(a).length > 0 }), r.x, r.y, 128, 512);
    const sw = 1.9;
    const sh = sw * (150 / 512);
    const sz = a.zf - 0.45;
    signQ.push(T(quad(a.xc, 3.2, sz + 0.023, 0, 1, sw, sh, signAt.uv(i))));
    signQ.push(T(quad(a.xc, 3.2, sz - 0.023, 0, -1, sw, sh, signAt.uv(i))));
    add('accentDeep', T(box(sw + 0.04, sh + 0.04, 0.04, a.xc, 3.2, sz)));
    add('metal', T(cyl(0.006, D.CEIL - 3.2 - sh / 2, a.xc - 0.72, (D.CEIL + 3.2 + sh / 2) / 2, sz, 6)));
    add('metal', T(cyl(0.006, D.CEIL - 3.2 - sh / 2, a.xc + 0.72, (D.CEIL + 3.2 + sh / 2) / 2, sz, 6)));
    for (const side of ['L', 'R']) {
      const nx = side === 'L' ? 1 : -1;
      const fx = side === 'L' ? a.xc - D.AISLE_W / 2 : a.xc + D.AISLE_W / 2;
      capQ.push(T(quad(fx - nx * 0.25, 1.06, a.zf + 0.033, 0, 1, 0.44, 1.76, capAt.uv(i))));
      capQ.push(T(quad(fx - nx * 0.25, 1.06, a.zb - 0.033, 0, -1, 0.44, 1.76, capAt.uv(i))));
    }
  });
  marks.forEach(({ a, m }, i) => {
    const r = topAt.rect(i);
    topAt.ctx.drawImage(art.topperCanvas(m.name), r.x, r.y, 512, 56);
    const nx = m.side === 'L' ? 1 : -1;
    const fx = m.side === 'L' ? a.xc - D.AISLE_W / 2 : a.xc + D.AISLE_W / 2;
    const zc = m.side === 'L' ? a.zf - (m.s + 0.5) * D.SEC_W : a.zb + (m.s + 0.5) * D.SEC_W;
    topQ.push(toAisle(quad(fx - nx * 0.02, D.GON_H + 0.14, zc, nx, 0, 1.12, 0.123, topAt.uv(i)), a));
    add('white', toAisle(box(0.025, 0.15, 1.15, fx - nx * 0.036, D.GON_H + 0.14, zc), a));
  });
  const atlasMesh = (list, at) => {
    if (!list.length) return;
    const t = canvasTex(at.canvas, { aniso, once: true });
    const m = new THREE.Mesh(mergeAll(list), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
    root.add(m);
    return m;
  };
  // Reyon tabelası tıklanır (decor.js): her reyonun iki yüzü, yüz başına iki üçgen → üçgen / 4 = reyon sırası
  const signs = atlasMesh(signQ, signAt);
  if (signs) signs.userData = { kind: 'sign', aisleOf: (fi) => Math.floor(fi / 4) };
  atlasMesh(capQ, capAt);
  atlasMesh(topQ, topAt);

  /* ---------- Kabuk: zemin, tavan, ışıklar, duvarlar ---------- */
  const W = bounds.maxX - bounds.minX;
  const Dp = bounds.maxZ - bounds.minZ;
  const floorG = new THREE.PlaneGeometry(W, Dp + 0.3);
  floorG.rotateX(-Math.PI / 2);
  floorG.translate((bounds.minX + bounds.maxX) / 2, 0, (bounds.minZ + bounds.maxZ + 0.3) / 2);
  worldUV(floorG, 0.25, 0.25);
  // Parlaklık kısık: tavan ışığını beyaz yansıtıp göze batmasın
  const fLook = FLOOR_LOOK[th.floor] || FLOOR_LOOK.karo;
  const floor = new THREE.Mesh(floorG, std({ map: tex.floor, roughness: fLook.roughness, metalness: 0, envMapIntensity: fLook.env }));
  floor.userData.kind = 'floor';
  root.add(floor);

  const ceilG = new THREE.PlaneGeometry(W, Dp);
  ceilG.rotateX(Math.PI / 2);
  ceilG.translate((bounds.minX + bounds.maxX) / 2, D.CEIL, (bounds.minZ + bounds.maxZ) / 2);
  add('ceiling', ceilG);
  aisles.forEach(a => {
    const g = new THREE.PlaneGeometry(0.34, a.zf - a.zb + 1.2);
    g.rotateX(Math.PI / 2);
    g.translate(a.xc, D.CEIL - 0.02, (a.zf + a.zb) / 2);
    add('light', toAisle(g, a));
  });
  [-2.4, -5.4].forEach(z => {
    const g = new THREE.PlaneGeometry(W - 3, 0.34);
    g.rotateX(Math.PI / 2);
    g.translate((bounds.minX + bounds.maxX) / 2, D.CEIL - 0.02, z);
    add('light', g);
  });
  layout.solids.filter(s => s.kind === 'wall' && s.z0 < -0.01).forEach(s => {
    add('wall', box(s.x1 - s.x0, D.CEIL, s.z1 - s.z0, (s.x0 + s.x1) / 2, D.CEIL / 2, (s.z0 + s.z1) / 2));
  });
  // Duvarlarda ince indigo bant
  add('accent', box(0.02, 0.22, Dp, bounds.minX + 0.01, 2.85, (bounds.minZ + bounds.maxZ) / 2));
  add('accent', box(0.02, 0.22, Dp, bounds.maxX - 0.01, 2.85, (bounds.minZ + bounds.maxZ) / 2));
  add('accent', box(W, 0.22, 0.02, (bounds.minX + bounds.maxX) / 2, 2.85, bounds.minZ + 0.01));

  // Arka duvarda büyük firma tabelası
  const backT = canvasTex(art.bandCanvas(siteName || 'Bostan', { logo: logoImg || null }), { aniso, once: true });
  const bw = Math.min(9, W * 0.5);
  const back = new THREE.Mesh(quad(0, 3.35, bounds.minZ + 0.03, 0, 1, bw, bw * (320 / 2048)), new THREE.MeshBasicMaterial({ map: backT, toneMapped: false }));
  root.add(back);

  /* ---------- Cephe: camlar, kapı boşluğu, sayvan, tabela ---------- */
  const FH = 5.2;
  const hw = D.DOOR_W / 2;
  const wx = glassEnd(bounds);
  const fz = 0.15;
  const seg = (x0, x1, y0, y1) => add('white', box(x1 - x0, y1 - y0, 0.3, (x0 + x1) / 2, (y0 + y1) / 2, fz));
  for (const sgn of [-1, 1]) {
    const a0 = hw;
    const a1 = hw + 0.6;
    const w0 = a1;
    const w1 = wx;
    const pick = (u, v) => (sgn < 0 ? [-v, -u] : [u, v]);
    seg(...pick(a0, a1), 0, FH);                    // kapı yanı ayak
    seg(...pick(w0, w1), 0, 0.42);                  // cam altı
    seg(...pick(w0, w1), 3.05, FH);                 // cam üstü
    seg(...pick(w1, bounds.maxX + 0.3), 0, FH);     // kalan duvar
    for (let mx = w0; mx <= w1 + 0.01; mx += (w1 - w0) / Math.max(1, Math.round((w1 - w0) / 1.6))) {
      add('dark', box(0.06, 2.63, 0.08, sgn * mx, 1.735, fz));
    }
    const gl = quad(sgn * ((w0 + w1) / 2), 1.735, fz, 0, 1, w1 - w0, 2.63);
    root.add(new THREE.Mesh(gl, new THREE.MeshStandardMaterial({ color: 0xd6e2f6, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false })));
  }
  seg(-hw, hw, 2.75, FH);                            // kapı üstü
  add('accent', box(2 * wx + 0.6, 0.18, 1.7, 0, 3.12, 0.3 + 0.85));   // sayvan
  add('accentDeep', box(2 * wx + 0.62, 0.06, 1.72, 0, 3.02, 0.3 + 0.86));
  const signT = canvasTex(art.bandCanvas(siteName || 'Bostan', { logo: logoImg || null }), { aniso, once: true });
  const fw = Math.min(7.2, 2 * wx - 1);
  root.add(new THREE.Mesh(quad(0, 4.15, 0.32, 0, 1, fw, fw * (320 / 2048)), new THREE.MeshBasicMaterial({ map: signT, toneMapped: false })));

  // Kayar cam kapılar (motor açıp kapatır)
  const doorMat = new THREE.MeshStandardMaterial({ color: 0xe2ebfa, roughness: 0.04, metalness: 0.25, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false });
  const doors = [-1, 1].map(sgn => {
    const g = new THREE.Group();
    const fr = mergeAll([box(1.6, 0.07, 0.06, 0, 2.7, 0), box(1.6, 0.07, 0.06, 0, 0.035, 0), box(0.07, 2.7, 0.06, -0.765, 1.35, 0), box(0.07, 2.7, 0.06, 0.765, 1.35, 0), box(0.03, 0.5, 0.07, -sgn * 0.62, 1.15, 0)]);
    g.add(new THREE.Mesh(fr, M.dark));
    g.add(new THREE.Mesh(quad(0, 1.36, 0, 0, 1, 1.5, 2.6), doorMat));
    g.position.set(sgn * 0.8, 0, -0.04); // cephenin iç yüzünde: açılınca sabit camla aynı düzleme girip titremesin
    g.userData.sgn = sgn;
    root.add(g);
    return g;
  });

  /* ---------- Meydan ---------- */
  const st = new THREE.PlaneGeometry(plaza.x1 - plaza.x0 + 1.2, plaza.z1 - plaza.z0 + 0.6);
  st.rotateX(-Math.PI / 2);
  st.translate((plaza.x0 + plaza.x1) / 2, 0.002, (plaza.z0 + plaza.z1 + 0.6) / 2);
  worldUV(st, 0.5, 0.5);
  root.add(new THREE.Mesh(st, std({ map: tex.stone, roughness: 0.8 })));
  const lawn = new THREE.PlaneGeometry(400, 400);
  lawn.rotateX(-Math.PI / 2);
  lawn.translate(0, -0.01, 0);
  const lawnMesh = new THREE.Mesh(lawn, std({ color: 0xe4ebdf, roughness: 1 }));
  root.add(lawnMesh);
  layout.solids.filter(s => s.kind === 'planter').forEach(s => {
    add('pot', box(s.x1 - s.x0, 0.46, s.z1 - s.z0, (s.x0 + s.x1) / 2, 0.23, (s.z0 + s.z1) / 2));
    const len = Math.max(s.x1 - s.x0, s.z1 - s.z0);
    const along = (s.x1 - s.x0) > (s.z1 - s.z0);
    for (let t = 1.2; t < len - 0.6; t += 2.4) {
      const px = along ? s.x0 + t : (s.x0 + s.x1) / 2;
      const pz = along ? (s.z0 + s.z1) / 2 : s.z0 + t;
      add('trunk', cyl(0.05, 1.1, px, 0.98, pz, 6));
      const fol = new THREE.IcosahedronGeometry(0.62, 0);
      fol.translate(px, 1.95, pz);
      add('plant', fol);
    }
  });
  // Kapı önünde paspas
  add('dark', box(2.6, 0.012, 1.4, 0, 0.006, 1.2));

  // Yükleme yolu (layout.dock): saksının açık ucundan dışarı uzanan yol, yayaya kapalı bariyer, camın önünde park yeri.
  // Bariyerin kolunu kurye aracı geçerken courier.js kaldırır.
  let barrier = null;
  const dk = layout.dock;
  if (dk) {
    // Yere yatık, yukarı bakan dikdörtgen
    const lay = (x0, x1, z0, z1, y) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, y, (z0 + z1) / 2); return g; };
    const roadL = 190;
    const zc = (dk.z0 + dk.z1) / 2;
    const xe = dk.x1 + roadL;
    const road = new THREE.Mesh(lay(dk.x1, xe, dk.z0, dk.z1, 0.004), std({ color: 0xa9b0bc, roughness: 0.95 }));
    road.raycast = () => {};
    root.add(road);
    add('white', lay(dk.x1, xe, dk.z0 + 0.1, dk.z0 + 0.17, 0.007));
    add('white', lay(dk.x1, xe, dk.z1 - 0.17, dk.z1 - 0.1, 0.007));
    for (let x = dk.x1 + 1.4; x < xe - 2; x += 3.2) add('white', lay(x, x + 1.6, zc - 0.045, zc + 0.045, 0.007));
    // Park yeri: ince indigo çerçeve, araçtan biraz geniş
    const P = dk.park;
    const [px0, px1, pz0, pz1, t] = [P.x - P.len / 2 - 0.3, P.x + P.len / 2 + 0.3, P.z - P.w / 2 - 0.25, P.z + P.w / 2 + 0.25, 0.07];
    add('accent', lay(px0, px1, pz0, pz0 + t, 0.006));
    add('accent', lay(px0, px1, pz1 - t, pz1, 0.006));
    add('accent', lay(px0, px0 + t, pz0, pz1, 0.006));
    add('accent', lay(px1 - t, px1, pz0, pz1, 0.006));
    // Bariyer: direk saksının ucunda; kol kapalıyken yolun üstünde, cepheye doğru uzanır (indigo-beyaz şeritli)
    const bx = (dk.x0 + dk.x1) / 2;
    const bz = dk.z1 + 0.2;
    add('dark', box(0.26, 1.08, 0.26, bx, 0.54, bz));
    add('accent', box(0.28, 0.06, 0.28, bx, 1.1, bz));
    const arm = new THREE.Group();
    arm.position.set(bx, 0.96, bz - 0.15);
    const len = bz - 0.15 - dk.z0 - 0.12;
    const n = Math.max(4, Math.round(len / 0.42));
    const stripe = { white: [], accent: [] };
    for (let i = 0; i < n; i++) stripe[i % 2 ? 'white' : 'accent'].push(box(0.07, 0.08, len / n, 0, 0, -(i + 0.5) * (len / n)));
    Object.entries(stripe).forEach(([m, list]) => arm.add(new THREE.Mesh(mergeAll(list), M[m])));
    arm.traverse(o => { o.raycast = () => {}; });
    root.add(arm);
    barrier = { arm };
  }

  /* ---------- Kasa ---------- */
  const k = new THREE.Group();
  k.userData.kind = 'checkout';
  const kG = { white: [], accent: [], dark: [], metal: [] };
  kG.white.push(box(checkout.w, 0.9, checkout.d, 0, 0.45, 0));
  kG.accent.push(box(checkout.w + 0.02, 0.16, checkout.d + 0.02, 0, 0.72, 0));
  kG.dark.push(box(1.5, 0.05, 0.5, -0.32, 0.925, 0));
  // İnce, kasiyere dönük yatık kasa ekranı: kasiyerin önünü kapatmaz
  const scr = new THREE.BoxGeometry(0.32, 0.2, 0.02);
  scr.rotateX(-0.35);
  scr.translate(1.0, 1.12, 0.12);
  kG.dark.push(scr);
  kG.metal.push(cyl(0.015, 0.16, 1.0, 1.0, 0.1));
  // Barkod okuyucu: kasiyerin önünde tezgâha gömülü cam ve dik pencere; okutunca ışığı parlar (kasa.js)
  const SC = { x: 0.6, z: 0.27 };
  kG.dark.push(box(0.25, 0.05, 0.19, SC.x, 0.926, SC.z));
  kG.dark.push(box(0.25, 0.15, 0.035, SC.x, 1.0, SC.z + 0.11));
  kG.metal.push(box(0.27, 0.012, 0.21, SC.x, 0.9, SC.z));
  Object.entries(kG).forEach(([m, list]) => { if (list.length) k.add(new THREE.Mesh(mergeAll(list), M[m])); });
  const glowM = new THREE.MeshBasicMaterial({ color: 0x8fa0ff, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const glowG = mergeAll([flatQuad(SC.x, 0.9525, SC.z - 0.005, 0, 1, 0.15, 0.2), quad(SC.x, 1.0, SC.z + 0.0915, 0, -1, 0.2, 0.1)]);
  const scanGlow = new THREE.Mesh(glowG, glowM);
  scanGlow.raycast = () => {};
  k.add(scanGlow);
  const kT = canvasTex(art.bandCanvas('Kasa', { sub: 'Siparişi tamamla', w: 1024, h: 300, logo: false }), { aniso, once: true });
  const kMat = new THREE.MeshBasicMaterial({ map: kT, toneMapped: false });
  k.add(new THREE.Mesh(quad(0, 2.55, 0.025, 0, 1, 2.0, 0.586), kMat));
  k.add(new THREE.Mesh(quad(0, 2.55, -0.025, 0, -1, 2.0, 0.586), kMat));
  k.add(new THREE.Mesh(box(2.04, 0.626, 0.04, 0, 2.55, 0), M.accentDeep));
  k.add(new THREE.Mesh(mergeAll([cyl(0.006, 1.75, -0.8, 3.72, 0, 6), cyl(0.006, 1.75, 0.8, 3.72, 0, 6)]), M.metal));
  // Kasiyer: tezgâhın arkasında, mağazanın içine bakar; şapkasında mağaza adı
  const cashier = config.goster?.kasiyer === false ? null : buildCashier({ name: siteName || 'Bostan', aniso });
  if (cashier) {
    cashier.root.position.set(0.55, 0, 0.62);
    cashier.root.rotation.y = Math.PI;
    k.add(cashier.root);
  }
  k.position.set(checkout.x, 0, checkout.z);
  root.add(k);

  /* ---------- Gökyüzü ---------- */
  const sky = new THREE.Mesh(new THREE.SphereGeometry(190, 32, 16), new THREE.MeshBasicMaterial({ map: tex.sky, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -1;
  root.add(sky);

  /* ---------- Birleştir ---------- */
  const parts = {}; // malzemeye göre birleşik parçalar (Stüdyo kuşbakışında tavan ve ışık şeritleri gizlenir)
  Object.entries(G).forEach(([key, list]) => {
    if (!list.length) return;
    const g = mergeAll(list);
    if (key === 'wood') worldUV(g, 1 / 1.2, 1 / 0.46);
    if (key === 'panel') worldUV(g, 2, 2);
    parts[key] = new THREE.Mesh(g, M[key]);
    root.add(parts[key]);
  });

  return { root, doors, checkout: k, cashier, scanGlow, barrier, floor, sky, lawn: lawnMesh, materials: M, signs, shelves, parts, floorKey: `${th.floor}|${th.floorColor}`, skyKey: th.light };
}

/**
 * Birinci kişi alışveriş arabası (kulpu ve teli). Yerel eksen: kulp z = 0'da, araba -z yönüne uzanır.
 * slots: sepete konan ürünlerin yerleri (önce arka uçtan, görünür olsun diye).
 */
export function buildCart() {
  const g = new THREE.Group();
  const chrome = new THREE.MeshStandardMaterial({ color: 0xdfe4ee, roughness: 0.22, metalness: 0.92 });
  const grip = new THREE.MeshStandardMaterial({ color: art.C.acc, roughness: 0.38, metalness: 0.05 });
  const wire = new THREE.MeshStandardMaterial({ color: 0xdfe4ee, roughness: 0.25, metalness: 0.85, map: canvasTex(art.wireCanvas(), { repeat: true, srgb: true }), alphaTest: 0.5, transparent: false, side: THREE.DoubleSide });
  wire.map.repeat.set(2, 2);
  const x0 = -0.28;
  const x1 = 0.28;
  const zN = -0.12;
  const zF = -0.92;
  const yB = 0.55;
  const yT = 0.97;
  const parts = [];
  const rod = (ax, ay, az, bx, by, bz, r = 0.011) => {
    const len = Math.hypot(bx - ax, by - ay, bz - az);
    const c = new THREE.CylinderGeometry(r, r, len, 8);
    const dirV = new THREE.Vector3(bx - ax, by - ay, bz - az).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirV);
    c.applyQuaternion(q);
    c.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    parts.push(c);
  };
  // üst ve alt çerçeve
  [[yT, 0.012], [yB, 0.01]].forEach(([y, r]) => {
    rod(x0, y, zN, x1, y, zN, r); rod(x0, y, zF, x1, y, zF, r);
    rod(x0, y, zN, x0, y, zF, r); rod(x1, y, zN, x1, y, zF, r);
  });
  [[x0, zN], [x1, zN], [x0, zF], [x1, zF]].forEach(([x, z]) => rod(x, yB, z, x, yT, z, 0.01));
  // şasi ve tekerlekler
  rod(x0 + 0.04, 0.12, zN + 0.05, x0 + 0.04, 0.12, zF + 0.02, 0.012);
  rod(x1 - 0.04, 0.12, zN + 0.05, x1 - 0.04, 0.12, zF + 0.02, 0.012);
  rod(x0 + 0.04, 0.12, zN + 0.05, x0 + 0.02, yB, zN, 0.012);
  rod(x1 - 0.04, 0.12, zN + 0.05, x1 - 0.02, yB, zN, 0.012);
  rod(x0 + 0.04, 0.12, zF + 0.02, x0 + 0.02, yB, zF + 0.04, 0.012);
  rod(x1 - 0.04, 0.12, zF + 0.02, x1 - 0.02, yB, zF + 0.04, 0.012);
  // kulp bağlantıları
  rod(x0, yT, zN, x0 + 0.02, 1.02, 0.02, 0.012);
  rod(x1, yT, zN, x1 - 0.02, 1.02, 0.02, 0.012);
  g.add(new THREE.Mesh(mergeAll(parts), chrome));

  const handle = new THREE.CylinderGeometry(0.022, 0.022, 0.6, 14);
  handle.rotateZ(Math.PI / 2);
  handle.translate(0, 1.02, 0.02);
  g.add(new THREE.Mesh(handle, grip));

  const wq = [
    quad(0, (yB + yT) / 2, zF, 0, 1, x1 - x0, yT - yB),
    quad(0, (yB + yT) / 2, zN, 0, 1, x1 - x0, yT - yB),
    quad(x0, (yB + yT) / 2, (zN + zF) / 2, 1, 0, zN - zF, yT - yB),
    quad(x1, (yB + yT) / 2, (zN + zF) / 2, 1, 0, zN - zF, yT - yB),
    flatQuad(0, yB + 0.004, (zN + zF) / 2, 0, 1, zN - zF, x1 - x0),
    flatQuad(0, 0.2, (zN + zF) / 2, 0, 1, zN - zF - 0.1, x1 - x0 - 0.08),
  ];
  g.add(new THREE.Mesh(mergeAll(wq), wire));

  const wheels = [];
  [[x0 + 0.04, zN + 0.05], [x1 - 0.04, zN + 0.05], [x0 + 0.04, zF + 0.02], [x1 - 0.04, zF + 0.02]].forEach(([x, z]) => {
    const w = new THREE.CylinderGeometry(0.05, 0.05, 0.035, 14);
    w.rotateZ(Math.PI / 2);
    w.translate(x, 0.05, z);
    wheels.push(w);
  });
  g.add(new THREE.Mesh(mergeAll(wheels), new THREE.MeshStandardMaterial({ color: 0x2c3560, roughness: 0.6 })));

  const slots = [];
  for (let layer = 0; layer < 3; layer++) {
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 3; col++) {
        slots.push(new THREE.Vector3(-0.17 + col * 0.17 + (layer % 2) * 0.03, yB + 0.075 + layer * 0.12, zF + 0.1 + row * 0.15));
      }
    }
  }
  g.traverse(o => { o.userData.kind = 'cart'; });
  return { group: g, slots };
}
