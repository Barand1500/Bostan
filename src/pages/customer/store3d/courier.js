import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as art from './art';
import { BN, buildFigure, poseFigure } from './crowdFigures';
import { canvasTex } from './world';
import { blobCanvas } from './peers';
import { at, tint, box, cyl } from './festKit';
import { VAN } from './layout';

/*
 * Siparişin yolculuğu: kasada sipariş gönderilince mağazanın kurye aracı yükleme yolundan geri geri gelip camın önüne
 * park eder (dörtlüler yanar); kepli kurye iner, mağazaya girer, kasiyerin yanından kese kâğıdını alır, aracın arka
 * kapısından yükler, binip korna çalarak yola çıkar. Kasadan bakınca hepsi kasiyerin ardındaki camdan görünür.
 * Yalnız markette ve yalnız kendi ekranında olur (Canlı Pano'ya gitmez); müşteri kasadan ayrılsa da sürer.
 * Bariyer, yol ve park yeri world.js'te (layout.dock); burada araç, kurye ve zamanlama.
 * engine: StoreEngine. Dönen: { group, ready(), take(bag), update(dt), near(fn), reset(), dispose() }
 */

const { len: L, w: W, h: H } = VAN;
const ZF = L / 2;           // ön tampon (yerel +z ileri)
const ZB = -L / 2;          // arka kapılar
const WR = 0.34;            // teker yarıçapı
const WHEEL_Z = [1.5, -1.55];
const CAB_Z = 1.05;         // kasanın önü: ön cam buradan kaputa iner
const HOOD = { z: 1.78, y: 1.3 };
const DOOR = { z0: 0.2, z1: 1.02, y0: 0.42, y1: H - 0.14 }; // şoför kapısı (yerel +x, mağaza tarafı)
const SLIDE = { z0: -1.0, z1: 0.12, y0: 0.44, y1: H - 0.2, back: 1.02 }; // yük kapısı (sürgülü, şoför kapısının ardında)
const DECAL = { z0: ZB + 0.25, z1: SLIDE.z1, y0: 1.0 };    // yan yazının yeri; mağaza tarafında bir kısmı kapıyla kayar
const WHITE = '#fbfcfe';
const GLASS = '#26304d';
const TRIM = '#3a4258';
const TIRE = '#2a2f44';
const SPEC = {
  key: 'kurye', scale: 1.04, skin: '#d9a27c', hair: 'cap', hairC: '#2b211c', capC: art.C.acc, capBand: '#ffffff',
  top: art.C.accDeep, sleeve: art.C.accDeep, bottom: '#2d3450', shoes: '#1f2433',
};
const WALK = 2.0;           // m/sn: tempolu kurye yürüyüşü
const STRIDE = (Math.PI * 2) / 1.2;
const OPEN_CAB = 1.15;
const BAR_UP = 1.45;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => t * t * (3 - 2 * t);
const easeOut = (t) => 1 - (1 - t) ** 2.4;
const angDiff = (a, b) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

/* ---------- Araç modeli (yerel: ileri +z, zemin y = 0) ---------- */

/** Dik üçgen prizma (ön camın iki yanı): kesit (z, y) noktaları, x boyunca w genişlikte */
function prism(pts, w) {
  const sh = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: false });
  g.translate(0, 0, -w / 2);
  g.rotateY(-Math.PI / 2); // kesitin x'i → aracın z'si, çekim yönü → aracın x'i
  return g;
}

/** Üçgen yüzey (yan cam): x düzleminde, (z, y) köşeleri; out yönüne (+1 / -1) bakar */
function tri(x, pts, out) {
  const g = new THREE.BufferGeometry();
  const [a, b, c] = pts.map(([z, y]) => new THREE.Vector3(x, y, z));
  const n = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
  const v = Math.sign(n.x) === Math.sign(out) ? [a, b, c] : [a, c, b];
  g.setAttribute('position', new THREE.Float32BufferAttribute(v.flatMap(p => [p.x, p.y, p.z]), 3));
  g.computeVertexNormals();
  return g;
}

/** Yan yüzde düz parça (cam, kapı izi): x'te, dışa (sgn) bakar */
function side(sgn, z0, z1, y0, y1, dx = 0.004) {
  const g = new THREE.PlaneGeometry(z1 - z0, y1 - y0);
  g.rotateY(sgn * Math.PI / 2);
  g.translate(sgn * (W / 2 + dx), (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

function buildVan({ siteName, logoImg, aniso }) {
  const group = new THREE.Group();
  group.name = 'courierVan';
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.08 });
  const body = new THREE.Group(); // tekerler hariç: frende hafifçe öne yatar
  group.add(body);
  const parts = [];
  const put = (g, c) => parts.push(tint(g, c));
  const rbox = (w, h, d, r, x, y, z) => at(new RoundedBoxGeometry(w, h, d, 2, r), x, y, z);

  // Kasa ve kaput (beyaz), ön camın iki yanı
  put(rbox(W, H - 0.36, CAB_Z - ZB + 0.06, 0.09, 0, 0.36 + (H - 0.36) / 2, (ZB + CAB_Z + 0.06) / 2), WHITE);
  put(rbox(W - 0.02, HOOD.y - 0.36, ZF - CAB_Z + 0.1, 0.1, 0, 0.36 + (HOOD.y - 0.36) / 2, (CAB_Z - 0.1 + ZF) / 2), WHITE);
  const wedge = [[CAB_Z, HOOD.y - 0.02], [HOOD.z, HOOD.y - 0.02], [CAB_Z, H - 0.1]];
  put(prism(wedge, W - 0.06), WHITE);
  // Ön cam: eğik yüzün üstünde, koyu
  const wl = Math.hypot(HOOD.z - CAB_Z, H - 0.1 - HOOD.y);
  const tilt = Math.atan2(HOOD.z - CAB_Z, H - 0.1 - HOOD.y);
  const ws = new THREE.PlaneGeometry(W - 0.26, wl - 0.14);
  ws.rotateX(-tilt);
  const nz = Math.cos(tilt);
  const ny = Math.sin(tilt);
  ws.translate(0, (HOOD.y + H - 0.1) / 2 + ny * 0.008, (CAB_Z + HOOD.z) / 2 + nz * 0.008);
  put(ws, GLASS);
  for (const s of [1, -1]) {
    const k = 0.08; // üçgen camı kenardan içeri al
    put(tri(s * (W / 2 - 0.025), [[CAB_Z + k, HOOD.y + k * 0.6], [HOOD.z - k * 2.4, HOOD.y + k * 0.6], [CAB_Z + k, H - 0.1 - k * 2.2]], s), GLASS);
    // Ön kapı camı (şoför tarafında kapının üstünde ayrıca çizilir), kapı izi, ayna
    if (s < 0) put(side(s, DOOR.z0 + 0.06, DOOR.z1 - 0.04, 1.36, H - 0.22), GLASS);
    put(at(box(0.12, 0.16, 0.06), s * (W / 2 + 0.07), 1.5, CAB_Z + 0.02), TRIM);
    // Teker yuvaları: tekerin ardında koyu yarım daire
    for (const wz of WHEEL_Z) {
      const a = new THREE.CircleGeometry(0.42, 18, 0, Math.PI);
      a.rotateY(s * Math.PI / 2);
      a.translate(s * (W / 2 + 0.003), WR - 0.02, wz);
      put(a, TIRE);
    }
    // Alt şerit (indigo) ve yan tampon izi
    put(side(s, ZB + 0.12, CAB_Z - 0.06, 0.6, 0.69, 0.005), art.C.acc);
    put(side(s, ZB + 0.1, ZF - 0.12, 0.38, 0.47, 0.006), TRIM);
  }
  // Şoför kapısı açılınca içi koyu görünür
  put(side(1, DOOR.z0 + 0.02, DOOR.z1 - 0.02, DOOR.y0 + 0.04, DOOR.y1 - 0.04, 0.006), GLASS);
  // Ön: ızgara, farlar, tampon; arka: kapı boşluğu (koyu), stoplar, tampon
  put(at(box(W - 0.5, 0.26, 0.04), 0, 0.82, ZF + 0.01), TRIM);
  for (const s of [1, -1]) put(at(box(0.36, 0.14, 0.04), s * (W / 2 - 0.3), 1.04, ZF - 0.01), '#fff6dc');
  put(at(box(W + 0.04, 0.2, 0.14), 0, 0.42, ZF + 0.02), TRIM);
  put(at(box(W + 0.04, 0.2, 0.14), 0, 0.42, ZB - 0.02), TRIM);
  const hole = new THREE.PlaneGeometry(W - 0.16, H - 0.62);
  hole.rotateY(Math.PI);
  hole.translate(0, 0.5 + (H - 0.62) / 2, ZB - 0.004);
  put(hole, '#1a2036');
  for (const s of [1, -1]) put(at(box(0.08, 0.5, 0.04), s * (W / 2 - 0.02), 1.0, ZB - 0.01), '#7a2d36');
  // Arka kapılar (kapalı): iki kanat, üstte cam, ortada ek yeri
  for (const s of [1, -1]) {
    const dw = W / 2 - 0.07;
    put(at(box(dw, H - 0.58, 0.05), s * (dw / 2 + 0.015), 0.47 + (H - 0.58) / 2, ZB - 0.03), WHITE);
    put(at(new THREE.PlaneGeometry(dw - 0.18, 0.42).rotateY(Math.PI), s * (dw / 2 + 0.015), H - 0.52, ZB - 0.057), GLASS);
    put(at(box(0.03, 0.18, 0.03), s * 0.09, 1.2, ZB - 0.07), TRIM);
  }
  // Yük kapısı açılınca içi koyu görünür
  put(side(1, SLIDE.z0, SLIDE.z1, SLIDE.y0 + 0.02, SLIDE.y1 - 0.02, 0.006), '#1a2036');
  // Tavanda ince kızak
  for (const s of [1, -1]) put(at(box(0.04, 0.04, L * 0.6), s * (W / 2 - 0.14), H + 0.02, -0.3), TRIM);
  body.add(new THREE.Mesh(mergeGeometries(parts, false), mat));
  parts.forEach(g => g.dispose());

  // Yan yazı: mağazanın tabelasıyla aynı indigo bant (iki yanda da okunur)
  const tex = canvasTex(art.bandCanvas(siteName || 'Bostan', { sub: 'Teslimat', w: 2048, h: 380, logo: logoImg || null }), { aniso, once: true });
  const decal = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, transparent: true, polygonOffset: true, polygonOffsetFactor: -1 });
  const span = DECAL.z1 - DECAL.z0;
  const dh = span * (380 / 2048);
  /** Yazının [za, zb] parçası; doku yazının o kısmından (iki yanda da önden arkaya okunur) */
  const decalPart = (s, za, zb, dx) => {
    const g = side(s, za, zb, DECAL.y0, DECAL.y0 + dh, dx);
    const uv = g.attributes.uv;
    const u = (z) => (s > 0 ? (DECAL.z1 - z) / span : (z - DECAL.z0) / span);
    const [ua, ub] = s > 0 ? [u(zb), u(za)] : [u(za), u(zb)];
    for (let i = 0; i < uv.count; i++) uv.setX(i, ua + uv.getX(i) * (ub - ua));
    return new THREE.Mesh(g, decal);
  };
  body.add(decalPart(-1, DECAL.z0, DECAL.z1, 0.008));
  body.add(decalPart(1, DECAL.z0, SLIDE.z0, 0.008));

  // Dörtlüler: dört köşede turuncu; yanıp söner
  const blinkMat = new THREE.MeshBasicMaterial({ color: 0x8a5a2e, toneMapped: false });
  const bl = [];
  for (const s of [1, -1]) {
    bl.push(at(box(0.16, 0.08, 0.05), s * (W / 2 - 0.12), 0.9, ZF + 0.005));
    bl.push(at(box(0.08, 0.14, 0.05), s * (W / 2 - 0.02), 1.38, ZB - 0.01));
    bl.push(at(box(0.04, 0.05, 0.12), s * (W / 2 + 0.01), 0.95, CAB_Z + 0.55));
  }
  const blinkers = new THREE.Mesh(mergeGeometries(bl, false), blinkMat);
  bl.forEach(g => g.dispose());
  body.add(blinkers);

  // Kapılar: yük kapısı önce dışa çıkıp geriye kayar; şoför kapısı menteşesinde döner
  const dmat = mat;
  const slide = new THREE.Group();
  {
    const dz = SLIDE.z1 - SLIDE.z0;
    const zc = (SLIDE.z0 + SLIDE.z1) / 2;
    const ps = [
      tint(at(box(0.04, SLIDE.y1 - SLIDE.y0, dz), W / 2 + 0.024, (SLIDE.y0 + SLIDE.y1) / 2, zc), WHITE),
      tint(at(box(0.03, 0.03, 0.16), W / 2 + 0.056, 1.12, SLIDE.z1 - 0.14), TRIM),
      tint(side(1, SLIDE.z0 + 0.01, SLIDE.z1 - 0.01, 0.6, 0.69, 0.046), art.C.acc),
    ];
    slide.add(new THREE.Mesh(mergeGeometries(ps, false), dmat));
    ps.forEach(g => g.dispose());
    slide.add(decalPart(1, SLIDE.z0, SLIDE.z1, 0.047));
  }
  body.add(slide);
  const cab = new THREE.Group();
  cab.position.set(W / 2 + 0.012, 0, DOOR.z1);
  {
    const dz = DOOR.z1 - DOOR.z0;
    const ps = [
      tint(at(box(0.04, DOOR.y1 - DOOR.y0, dz), 0.008, (DOOR.y0 + DOOR.y1) / 2, -dz / 2), WHITE),
      tint(at(new THREE.PlaneGeometry(dz - 0.1, DOOR.y1 - 1.36 - 0.08).rotateY(Math.PI / 2), 0.03, (1.36 + DOOR.y1 - 0.08) / 2, -dz / 2 - 0.01), GLASS),
      tint(at(box(0.03, 0.03, 0.14), 0.04, 1.12, -dz + 0.12), TRIM),
    ];
    cab.add(new THREE.Mesh(mergeGeometries(ps, false), dmat));
    ps.forEach(g => g.dispose());
  }
  body.add(cab);

  // Tekerler
  const wg = mergeGeometries([
    tint(at(cyl(WR, WR, 0.24, 18), 0, 0, 0, [0, 0, Math.PI / 2]), TIRE),
    tint(at(cyl(0.17, 0.17, 0.25, 12), 0, 0, 0, [0, 0, Math.PI / 2]), '#c9ced9'),
    tint(at(box(0.252, 0.05, 0.22), 0, 0, 0), '#9aa1b2'),
  ], false);
  const wheels = [];
  for (const s of [1, -1]) {
    for (const wz of WHEEL_Z) {
      const m = new THREE.Mesh(wg, mat);
      m.position.set(s * (W / 2 - 0.1), WR, wz);
      group.add(m);
      wheels.push(m);
    }
  }

  // Altında yumuşak gölge
  const shTex = canvasTex(blobCanvas(), { mip: false });
  const shMat = new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, toneMapped: false, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.9, L + 0.9).rotateX(-Math.PI / 2), shMat);
  shadow.position.y = 0.008;
  shadow.renderOrder = 1;
  group.add(shadow);

  group.traverse(o => { o.raycast = () => {}; });
  group.visible = false;

  return {
    group, body, slide, cab, wheels, blinkMat,
    dispose() {
      group.traverse(o => { if (o.geometry && o.geometry !== wg) o.geometry.dispose(); });
      wg.dispose();
      [mat, decal, blinkMat, shMat].forEach(m => m.dispose());
      tex.dispose();
      shTex.dispose();
    },
  };
}

/* ---------- Kurye ---------- */

export function buildCourier(engine) {
  const dock = engine.layout.dock;
  const K = engine.layout.checkout;
  const group = new THREE.Group();
  group.name = 'courier';
  const van = buildVan({ siteName: engine.o.siteName, logoImg: engine.o.logoImg, aniso: engine.mobile ? 2 : 4 });
  group.add(van.group);
  const fmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 });
  const f = buildFigure(SPEC, fmat);
  f.mesh.scale.setScalar(SPEC.scale);
  f.mesh.frustumCulled = false;
  f.mesh.raycast = () => {};
  f.mesh.visible = false;
  group.add(f.mesh);
  const fshTex = canvasTex(blobCanvas(), { mip: false });
  const fshMat = new THREE.MeshBasicMaterial({ map: fshTex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const fsh = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.68).rotateX(-Math.PI / 2), fshMat);
  fsh.renderOrder = 1;
  fsh.raycast = () => {};
  fsh.visible = false;
  group.add(fsh);

  const pose = { phase: 0, walk: 0, lean: 0, twist: 0, headYaw: 0, headPitch: 0, headRoll: 0, blink: false, mouth: 0, heldL: 0, heldR: 0, fill: 0, reach: 0, reachSide: 'L', reachA: 1.2, wave: 0, waveSide: 'R', t: 0, sway: 0 };
  const V = { x: 0, z: dock ? dock.park.z : 0, speed: 0, settle: 0, blink: false, solid: null };
  const C = { x: 0, z: 0, r: 0, path: [], walk: 0, phase: 0, carry: 0, wave: 0, blinkIn: 2, blinkT: 0, on: false };
  let step = 'off';
  let t = 0;
  let clock = 0;
  let bag = null;
  let bagFrom = null;
  let bar = 0;
  let barTo = 0;
  let revT = 0;
  const v3 = new THREE.Vector3();

  const park = () => dock.park;
  // Yerel (aracın) nokta → dünya: araç +x'e bakar (yerel +x mağaza tarafı, dünyada -z)
  const vw = (lx, lz) => ({ x: V.x + lz, z: V.z - lx });
  const near = () => Math.hypot(V.x - engine.pos.x, V.z - engine.pos.y) < 22;
  const play = (name) => { if (near()) engine.sound?.play(name); };

  function setSolid(on) {
    const arr = engine.solids;
    if (V.solid) { const i = arr.indexOf(V.solid); if (i >= 0) arr.splice(i, 1); V.solid = null; }
    if (on) {
      V.solid = { x0: V.x - L / 2, x1: V.x + L / 2, z0: V.z - W / 2, z1: V.z + W / 2, kind: 'van' };
      arr.push(V.solid);
    }
  }

  /** Kasada kese kâğıdını alacağı yer: kasiyerin yanında, tezgâhın arkası; yolu olan ilk aday */
  function pickSpot(from) {
    const cands = [[1.3, 0.95], [1.5, 1.2], [1.1, 1.3], [1.75, 0.7], [1.6, -0.85]];
    for (const [dx, dz] of cands) {
      const x = K.x + dx;
      const z = K.z + dz;
      const p = engine.nav?.find(from.x, from.z, x, z);
      if (p && p.length) return { x, z, path: p };
    }
    return null;
  }

  function walkPath(dt) {
    let left = WALK * dt;
    let moved = 0;
    while (left > 0 && C.path.length) {
      const p = C.path[0];
      const dx = p.x - C.x;
      const dz = p.z - C.z;
      const d = Math.hypot(dx, dz);
      if (d < 1e-3) { C.path.shift(); continue; }
      const st = Math.min(left, d);
      C.x += (dx / d) * st;
      C.z += (dz / d) * st;
      C.r += angDiff(C.r, Math.atan2(dx, dz)) * Math.min(1, dt * 10);
      left -= st;
      moved += st;
      if (st >= d) C.path.shift();
    }
    return moved;
  }

  const faceTo = (a, dt, k = 7) => { C.r += angDiff(C.r, a) * Math.min(1, dt * k); };
  const go = (s) => { step = s; t = 0; };

  /** Elindeki torbanın yeri: kucağında, göğsünün önünde */
  function carryAt(out) {
    const s = SPEC.scale;
    return out.set(C.x + Math.sin(C.r) * 0.3 * s, 0.76 * s, C.z + Math.cos(C.r) * 0.3 * s);
  }

  function ready() { return step === 'off' && !!dock && !!engine.world?.barrier && !engine.reduced; }

  /** Kasadaki kese kâğıdını kurye alır (sahneye taşınır, kasa gösterisi bitse de kalır); olmazsa false */
  function take(g) {
    if (!ready() || !g) return false;
    bag = g;
    group.attach(bag);
    const P = park();
    V.x = dock.x1 + 6 + L / 2;
    V.z = P.z;
    V.speed = 0;
    van.group.visible = true;
    van.slideOpen = 0;
    van.cabOpen = 0;
    C.carry = 0;
    barTo = 1;
    revT = 0.2;
    go('arrive');
    return true;
  }

  function hideCourier() {
    C.on = false;
    f.mesh.visible = false;
    fsh.visible = false;
  }

  function finishAll() {
    hideCourier();
    van.group.visible = false;
    setSolid(false);
    barTo = 0;
    if (bag) { engine.disposeTree(bag); bag = null; }
    step = 'off';
  }

  function update(dt) {
    clock += dt;
    // Bariyer: kol yavaşça kalkar, iner
    if (bar !== barTo) {
      bar = barTo > bar ? Math.min(barTo, bar + dt / 1.1) : Math.max(barTo, bar - dt / 1.3);
      const arm = engine.world?.barrier?.arm;
      if (arm) arm.rotation.x = ease(bar) * BAR_UP;
    }
    if (step === 'off') return;
    t += dt;
    const P = park();
    let vMove = 0;

    if (step === 'arrive') {
      // Geri geri gelir (bip bip), park yerinde durur
      const T = 5.4;
      const x0 = dock.x1 + 6 + L / 2;
      const u = clamp((t - 0.35) / T, 0, 1);
      const nx = x0 + (P.x - x0) * easeOut(u);
      vMove = nx - V.x;
      V.x = nx;
      revT -= dt;
      if (revT <= 0 && u < 1) { revT = 0.9; play('reverse'); }
      if (V.x + L / 2 < dock.x0 - 0.4) barTo = 0;
      if (u >= 1) { V.settle = 1; setSolid(true); V.blink = true; go('out'); }
    } else if (step === 'out') {
      // Şoför kapısı açılır, kurye iner ve mağazaya yürür
      van.cabOpen = clamp(t / 0.45, 0, 1) * (t < 1.0 ? 1 : clamp(1 - (t - 1.0) / 0.35, 0, 1));
      if (t >= 0.38 && !C.on) {
        const p = vw(W / 2 + 0.35, 0.62);
        C.x = p.x; C.z = p.z; C.r = Math.PI; C.on = true; C.walk = 0;
        const d = vw(W / 2 + 0.55, 0.5);
        const spot = pickSpot(d);
        if (!spot) { finishAll(); return; }
        C.path = [d, ...spot.path];
      }
      if (t >= 1.35 && !C.thud) { C.thud = true; play('thud'); }
      if (C.on && t >= 0.55) {
        walkPath(dt);
        if (!C.path.length && t > 1.4) { C.thud = false; go('pick'); }
      }
    } else if (step === 'pick') {
      // Kese kâğıdına döner, alır, kucaklar
      const bp = bag ? bag.position : null;
      if (bp) faceTo(Math.atan2(bp.x - C.x, bp.z - C.z), dt);
      if (t >= 0.25 && bag && !bagFrom) { bagFrom = bag.position.clone(); play('pick'); }
      if (bagFrom && bag) {
        const u = clamp((t - 0.25) / 0.55, 0, 1);
        carryAt(v3);
        bag.position.lerpVectors(bagFrom, v3, ease(u));
        bag.position.y += Math.sin(Math.PI * u) * 0.16;
        bag.rotation.y += angDiff(bag.rotation.y, C.r) * Math.min(1, dt * 6);
        C.carry = ease(clamp((t - 0.2) / 0.4, 0, 1));
      }
      if (t >= 1.05) {
        bagFrom = null;
        const R = vw(W / 2 + 0.55, (SLIDE.z0 + SLIDE.z1) / 2);
        const path = engine.nav?.find(C.x, C.z, R.x, R.z);
        C.path = path && path.length ? path.slice() : [R];
        go('back');
      }
    } else if (step === 'back') {
      walkPath(dt);
      if (!C.path.length) go('load');
    } else if (step === 'load') {
      // Yük kapısı kayar, torba içeri, kapı kapanır
      faceTo(0, dt); // aracın yanına (dünyada +z)
      van.slideOpen = t < 2.0 ? clamp((t - 0.15) / 0.7, 0, 1) : clamp(1 - (t - 2.0) / 0.55, 0, 1);
      if (t >= 0.85 && bag && !bagFrom) bagFrom = bag.position.clone();
      if (bagFrom && bag) {
        const u = clamp((t - 0.85) / 0.6, 0, 1);
        const inV = vw(W / 2 - 0.55, (SLIDE.z0 + SLIDE.z1) / 2);
        v3.set(inV.x, 0.72, inV.z);
        bag.position.lerpVectors(bagFrom, v3, ease(u));
        bag.position.y += Math.sin(Math.PI * u) * 0.12;
        C.carry = 1 - ease(u);
        if (u >= 1 && bag.visible) { bag.visible = false; play('drop'); }
      }
      if (t >= 2.45 && !C.thud) { C.thud = true; play('thud'); }
      if (t >= 2.7) {
        C.thud = false;
        bagFrom = null;
        C.path = [vw(W / 2 + 0.55, 0.5)];
        go('toCab');
      }
    } else if (step === 'toCab') {
      walkPath(dt);
      if (!C.path.length) go('board');
    } else if (step === 'board') {
      // Biner, kapı kapanır, korna, yola çıkar
      faceTo(0, dt); // aracın yanına dönük (dünyada +z)
      van.cabOpen = t < 0.9 ? clamp(t / 0.4, 0, 1) : clamp(1 - (t - 0.9) / 0.3, 0, 1);
      if (t >= 0.45 && t < 0.85) {
        const p = vw(W / 2 - 0.1, 0.62);
        const u = (t - 0.45) / 0.4;
        C.x += (p.x - C.x) * Math.min(1, u);
        C.z += (p.z - C.z) * Math.min(1, u);
      }
      if (t >= 0.8 && C.on) hideCourier();
      if (t >= 1.2 && !C.thud) { C.thud = true; play('thud'); }
      if (t >= 1.75 && !C.honk) { C.honk = true; V.blink = false; play('honk'); }
      if (t >= 2.2) { C.thud = false; C.honk = false; setSolid(false); barTo = 1; V.speed = 0; go('leave'); }
    } else if (step === 'leave') {
      if (t > 0.6) V.speed = Math.min(7.5, V.speed + dt * 2.3);
      vMove = V.speed * dt;
      V.x += vMove;
      if (V.x - L / 2 > dock.x1 + 0.6) barTo = 0;
      if (V.x > dock.x1 + 95) { finishAll(); return; }
    }

    // Araç: konum, tekerler, durunca hafif yaylanma, dörtlüler
    van.group.position.set(V.x, 0, V.z);
    van.group.rotation.y = Math.PI / 2;
    van.wheels.forEach(w => { w.rotation.x += vMove / WR; });
    V.settle = Math.max(0, V.settle - dt * 1.8);
    van.body.rotation.x = Math.sin(V.settle * 14) * 0.012 * V.settle;
    const on = V.blink && Math.sin(clock * Math.PI * 2 * 1.4) > 0;
    van.blinkMat.color.set(on ? 0xffb347 : 0x8a5a2e);
    const so = ease(van.slideOpen || 0);
    van.slide.position.x = Math.min(1, so / 0.25) * 0.07;
    van.slide.position.z = -Math.max(0, (so - 0.25) / 0.75) * SLIDE.back;
    van.cab.rotation.y = -ease(van.cabOpen || 0) * OPEN_CAB;

    // Kurye: yürüyüş, kucakta torba
    if (!C.on) return;
    const moving = step === 'out' || step === 'back' || step === 'toCab';
    const speed = moving && C.path.length ? WALK : 0;
    C.walk += (clamp(speed / 1.6, 0, 1) - C.walk) * Math.min(1, dt * 8);
    C.phase += speed * STRIDE * dt;
    C.blinkIn -= dt;
    if (C.blinkIn <= 0) { C.blinkT = 0.14; C.blinkIn = 2.2 + Math.random() * 3; }
    C.blinkT = Math.max(0, C.blinkT - dt);
    f.mesh.visible = true;
    fsh.visible = true;
    f.mesh.position.set(C.x, 0, C.z);
    f.mesh.rotation.y = C.r;
    fsh.position.set(C.x, 0.006, C.z);
    Object.assign(pose, { phase: C.phase, walk: C.walk, blink: C.blinkT > 0, t: clock, lean: C.carry * 0.06 });
    poseFigure(f, pose);
    if (C.carry > 0) {
      // İki kolla kucaklar: kollar öne, biraz içeri
      for (const [bn, sg] of [[BN.armL, 1], [BN.armR, -1]]) {
        const a = f.bones[bn].rotation;
        a.x += (-1.0 - a.x) * C.carry;
        a.z += (-sg * 0.16 - a.z) * C.carry;
      }
    }
    if (bag && C.carry > 0.99 && !bagFrom) {
      carryAt(bag.position);
      bag.position.y += Math.abs(Math.sin(C.phase)) * 0.012 * C.walk;
      bag.rotation.y = C.r;
    }
  }

  /** Kapı açılsın diye: kurye kapıya yakın mı */
  function nearFn(fn) { return C.on && fn(C.x, C.z); }

  function reset() {
    if (step !== 'off') finishAll();
    bar = 0;
    barTo = 0;
  }

  function dispose() {
    reset();
    van.dispose();
    group.remove(f.mesh, fsh);
    f.mesh.geometry.dispose();
    f.mesh.skeleton?.dispose();
    fmat.dispose();
    fsh.geometry.dispose();
    fshMat.dispose();
    fshTex.dispose();
    group.removeFromParent();
  }

  return {
    group, ready, take, update, near: nearFn, reset, dispose,
    get busy() { return step !== 'off'; },
    get state() { return { step, van: V.x, x: C.x, z: C.z, on: C.on }; },
  };
}
