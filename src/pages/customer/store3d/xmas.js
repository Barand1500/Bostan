import * as THREE from 'three';
import { DIM } from './layout';
import { canvasTex, mergeAll, quad } from './world';
import { FONT, makeCanvas } from './art';
import { ARM, BN, buildFigure, poseFigure } from './crowdFigures';

/*
 * Yılbaşı süsü (Ayarlar > 3D Mağaza > Sahne > Yılbaşı Süsü; utils/magaza3d.js isYilbasi).
 * - Fırsat adasının yerinde süslü Noel ağacı; fırsat ürünleri ağacın çevresinde dizili (decor.js buildTree'yi çağırır).
 * - Kapının yanında elindeki "Hoş geldiniz" kartonunu sallayan Noel Baba; yaklaşınca selam verir, el sallar.
 * - Dışarıda kar yağışı, karlı çimen, sayvanda, saksılarda ve pencere altlarında kar; sayvanda renkli ampuller,
 *   kapının çevresinde çam girlandı ve fiyonk, camlarda kar spreyi, kar taneleri ve "Mutlu Yıllar".
 * - Müşterilerin şapkaları, boynuzları, atkıları ve çocuğun kaynana zırlatanı crowdFigures.js'te (XMAS_WEAR).
 * Az çizim çağrısı: köşe renkli birleşik gövdeler, örnekli ampuller, tek parçacık bulutu.
 */

const XRED = '#c8323a';
const FUR = '#fbfaf6';
const GOLD = '#e7b24a';
const ACC = '#4f63e0';
const ACC_D = '#2f3fb8';
const PINE = ['#2f7a55', '#3a8a5f', '#28694a'];

/** Müşterilerin Yılbaşı giysisi (crowd.js, peers.js); teyze olduğu gibi kalır */
export const XMAS_WEAR = { abi: 'noel', genc: 'elf', esnaf: 'atki', anne: 'boynuz', dede: 'noel', cocuk: 'noel' };
export const peerWear = (hair, g) => (hair === 'flatcap' ? 'atki' : hair === 'bun' ? 'boynuz' : (Number(g) >>> 0) % 2 ? 'noel' : 'elf');

/** Noel Baba: kapının solunda, sayvanın altında; çuvalı dış yanında */
export const SANTA = { x: -(DIM.DOOR_W / 2 + 1.35), z: 1.3 };
export const santaSolid = () => ({ x0: SANTA.x - 0.95, x1: SANTA.x + 0.36, z0: SANTA.z - 0.4, z1: SANTA.z + 0.38, kind: 'person' });

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _v = new THREE.Vector3();
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const angDiff = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Ölçek → dönüş → konum */
function at(g, x = 0, y = 0, z = 0, r = [0, 0, 0], s = [1, 1, 1]) {
  _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(r[0], r[1], r[2])), _s.set(s[0], s[1], s[2]));
  return g.applyMatrix4(_m);
}

/** Köşe rengi: yalnız konum, normal, renk kalır (birleştirmede öznitelikler aynı olsun) */
function tint(g, color) {
  const geo = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const n = geo.attributes.position.count;
  _c.set(color);
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

const cyl = (r0, r1, h, seg = 12) => new THREE.CylinderGeometry(r0, r1, h, seg);
const sph = (r, w = 10, h = 8) => new THREE.SphereGeometry(r, w, h);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const vmat = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0, ...o });

function seeded(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Hale dokusu (ampullerin ışıltısı) */
function haloTex() {
  const c = makeCanvas(64, 64);
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return canvasTex(c, { mip: false, once: true });
}

/**
 * Yanıp sönen ampuller: örnekli küçük küreler ve çevrelerinde ışıltı (tek parçacık bulutu).
 * list: [{ x, y, z, c }]; dönen: { group, update(dt, t) }
 */
function bulbs(list, { r = 0.026, halo = 0.2, reduced = false, chase = false } = {}) {
  const group = new THREE.Group();
  if (!list.length) return { group, update() {} };
  const geo = sph(r, 8, 6);
  geo.scale(1, 1.25, 1);
  const inst = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ toneMapped: false }), list.length);
  const pos = new Float32Array(list.length * 3);
  const col = new Float32Array(list.length * 3);
  const base = list.map((b, i) => {
    inst.setMatrixAt(i, _m.makeTranslation(b.x, b.y, b.z));
    inst.setColorAt(i, _c.set(b.c));
    pos.set([b.x, b.y, b.z], i * 3);
    const c = new THREE.Color(b.c);
    col.set([c.r, c.g, c.b], i * 3);
    return c;
  });
  inst.instanceMatrix.needsUpdate = true;
  inst.computeBoundingSphere();
  inst.raycast = () => {};
  group.add(inst);
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  pg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pts = new THREE.Points(pg, new THREE.PointsMaterial({ size: halo, map: haloTex(), vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  pts.raycast = () => {};
  group.add(pts);
  let acc = 1;
  const update = (dt, t) => {
    if (reduced) return;
    acc += dt;
    if (acc < 0.08) return;
    acc = 0;
    for (let i = 0; i < base.length; i++) {
      const k = chase
        ? 0.5 + 0.5 * Math.max(0, Math.sin(t * 2.2 - i * 0.55))
        : 0.6 + 0.4 * (0.5 + 0.5 * Math.sin(t * (1.1 + (i % 5) * 0.33) + i * 2.17));
      _c.copy(base[i]).multiplyScalar(k);
      inst.setColorAt(i, _c);
      col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
    }
    inst.instanceColor.needsUpdate = true;
    pg.attributes.color.needsUpdate = true;
  };
  return { group, update };
}

/** Kurdele ve fiyonklu hediye paketi (merkez x, z; zemin y) */
function gift(list, x, y, z, w, h, d, ry, body, ribbon, bow = true) {
  const put = (g, c) => list.push(tint(at(g, 0, 0, 0, [0, ry, 0]).translate(x, y, z), c));
  put(at(box(w, h, d), 0, h / 2, 0), body);
  put(at(box(w + 0.006, h + 0.006, Math.min(0.03, d * 0.18)), 0, h / 2, 0), ribbon);
  put(at(box(Math.min(0.03, w * 0.18), h + 0.006, d + 0.006), 0, h / 2, 0), ribbon);
  if (bow) {
    const s = Math.min(w, d) * 0.22;
    for (const sg of [1, -1]) put(at(new THREE.TorusGeometry(s, s * 0.32, 5, 10), sg * s * 0.9, h + s * 0.55, 0, [0, 0, sg * 0.5], [1, 0.75, 0.6]), ribbon);
    put(at(sph(s * 0.38, 8, 6), 0, h + s * 0.25, 0), ribbon);
  }
}

/* =========================== Noel ağacı (fırsat adasının yerinde) =========================== */

// Kat katı çam: [taban y, boy, yarıçap]
const TIERS = [[0.86, 0.78, 0.68], [1.3, 0.68, 0.55], [1.7, 0.58, 0.43], [2.06, 0.5, 0.31], [2.38, 0.46, 0.2]];
export const TREE = { base: 0.34, step: 0.64, ring: 0.72, top: 2.84 };
const envR = (y) => Math.max(0, 0.6 * (1 - (y - 0.95) / 1.95));

/**
 * Ağaç: iki basamaklı beyaz kaide (turuncu şeritli), kat kat çam, toplar, altın sim, yanıp sönen ışıklar, dönen yıldız,
 * altında ve köşelerde hediye paketleri. Ürünler alt basamakta (decor.js).
 */
export function buildTree({ x, z, reduced = false, mobile = false }) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  const xv = [];
  const orn = [];
  const needle = [];
  // Kaide
  xv.push(tint(at(cyl(0.88, 0.88, TREE.base, 48), 0, TREE.base / 2, 0), '#fbfcfe'));
  xv.push(tint(at(cyl(0.886, 0.886, 0.035, 48), 0, TREE.base - 0.0205, 0), '#ea580c'));
  xv.push(tint(at(cyl(0.56, 0.56, TREE.step - TREE.base, 40), 0, (TREE.base + TREE.step) / 2, 0), '#fbfcfe'));
  xv.push(tint(at(cyl(0.566, 0.566, 0.035, 40), 0, TREE.step - 0.0205, 0), '#ea580c'));
  xv.push(tint(at(cyl(0.055, 0.07, 0.3, 10), 0, TREE.step + 0.15, 0), '#7a5236'));
  // Çam katları: tabanın kenarı dişli ve hafif sarkık (dallar)
  TIERS.forEach(([y0, h, r], i) => {
    const c = new THREE.ConeGeometry(r, h, 14, 1);
    const p = c.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const px = p.getX(j);
      const pz = p.getZ(j);
      if (Math.abs(p.getY(j) + h / 2) > 1e-4 || Math.hypot(px, pz) < 1e-4) continue;
      const seg = Math.round(Math.atan2(pz, px) / (Math.PI * 2 / 14));
      const out = (seg + i) % 2 === 0;
      const f = out ? 1.1 : 0.93;
      p.setXYZ(j, px * f, p.getY(j) - (out ? 0.06 : 0), pz * f);
    }
    c.rotateY(i * 0.37);
    c.translate(0, y0 + h / 2, 0);
    needle.push(tint(c, PINE[i % 2]));
  });
  // Toplar: her katın alt kenarında; indigo, kırmızı, altın, inci
  const cols = [ACC, XRED, GOLD, '#f4f1ea'];
  let n = 0;
  TIERS.forEach(([y0, h, r], i) => {
    const cnt = [8, 7, 6, 4, 3][i];
    const y = y0 + 0.13;
    const rr = r * (1 - 0.13 / h) + 0.035;
    for (let j = 0; j < cnt; j++) {
      const a = (j / cnt) * Math.PI * 2 + i * 0.9;
      const bx = Math.cos(a) * rr;
      const bz = Math.sin(a) * rr;
      const s = i < 2 ? 0.046 : 0.038;
      orn.push(tint(at(sph(s, 12, 9), bx, y - s * 0.4, bz), cols[n++ % cols.length]));
      orn.push(tint(at(cyl(0.011, 0.011, 0.016, 6), bx, y + s * 0.55, bz), GOLD));
    }
  });
  // Altın sim: ağacın çevresinde dolanan helis
  const helix = (turns, phase, off, y0, y1, steps) => {
    const out = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const y = y0 + (y1 - y0) * u;
      const a = u * turns * Math.PI * 2 + phase;
      const rr = envR(y) + off;
      out.push(new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr));
    }
    return out;
  };
  orn.push(tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helix(3.2, 0, 0.03, 0.98, 2.72, 120)), 260, 0.011, 5), '#e9c15a'));
  // Işıklar: ikinci helis
  const lights = helix(3.6, Math.PI, 0.045, 1.0, 2.76, mobile ? 30 : 46).map((v, i) => ({ x: v.x, y: v.y, z: v.z, c: i % 3 === 2 ? '#ffd27a' : '#fff1c9' }));
  const L = bulbs(lights, { r: 0.02, halo: 0.16, reduced });
  group.add(L.group);
  // Hediyeler: alt dalların altında ve kaidenin köşelerinde
  const pairs = [[ACC, GOLD], [XRED, FUR], [FUR, XRED], [GOLD, ACC], ['#2f8a5a', GOLD], [ACC_D, FUR]];
  pairs.forEach(([b, rb], i) => {
    const a = (i / pairs.length) * Math.PI * 2 + 0.3;
    const s = 0.13 + (i % 3) * 0.025;
    gift(xv, Math.cos(a) * 0.34, TREE.step, Math.sin(a) * 0.34, s, 0.1 + (i % 2) * 0.06, s * 0.9, a, b, rb, i % 2 === 0);
  });
  [[1, 1, 0.24, 0.2, ACC, GOLD], [-1, 1, 0.2, 0.26, XRED, FUR], [1, -1, 0.22, 0.16, GOLD, ACC], [-1, -1, 0.24, 0.22, FUR, XRED]].forEach(([sx, sz, s, h, b, rb], i) => {
    const ry = Math.PI / 4 + (i - 1.5) * 0.12;
    gift(xv, sx * 0.72, 0, sz * 0.72, s, h, s, ry, b, rb);
    if (i === 0) gift(xv, sx * 0.72, h, sz * 0.72, 0.13, 0.1, 0.13, ry + 0.5, XRED, FUR);
  });
  group.add(new THREE.Mesh(mergeAll(xv), vmat({ roughness: 0.55 })));
  group.add(new THREE.Mesh(mergeAll(needle), vmat({ roughness: 0.85, flatShading: true })));
  group.add(new THREE.Mesh(mergeAll(orn), vmat({ roughness: 0.22, metalness: 0.45 })));
  // Yıldız
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const rr = i % 2 ? 0.072 : 0.165;
    if (i) sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  const sg = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 1 });
  sg.translate(0, 0, -0.015);
  const star = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: 0xf3c64b, emissive: 0xf0a500, emissiveIntensity: 0.6, metalness: 0.35, roughness: 0.3 }));
  star.position.set(0, TREE.top + 0.15, 0);
  group.add(star);
  group.traverse(o => { if (o.isMesh && !o.isInstancedMesh) o.raycast = () => {}; });
  const update = (dt, t) => {
    L.update(dt, t);
    if (!reduced) star.rotation.y += dt * 0.8;
  };
  return { group, update };
}

/** Ağacın üstünde asılı başlık: indigo zemin, beyaz yazı, altın alt satır ve yıldızlar */
export function xmasHeaderCanvas(title, sub) {
  const W = 768;
  const H = 360;
  const c = makeCanvas(W, H);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, ACC);
  g.addColorStop(1, ACC_D);
  x.fillStyle = g;
  x.beginPath();
  x.roundRect(0, 0, W, H, 56);
  x.fill();
  x.strokeStyle = 'rgba(255, 214, 122, 0.85)';
  x.lineWidth = 6;
  x.beginPath();
  x.roundRect(18, 18, W - 36, H - 36, 42);
  x.stroke();
  const rnd = seeded(7);
  x.fillStyle = 'rgba(255, 255, 255, 0.16)';
  for (let i = 0; i < 46; i++) { x.beginPath(); x.arc(30 + rnd() * (W - 60), 30 + rnd() * (H - 60), 2 + rnd() * 4, 0, Math.PI * 2); x.fill(); }
  const starAt = (cx, cy, r) => {
    x.beginPath();
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2; const rr = i % 2 ? r * 0.44 : r; x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
    x.closePath();
    x.fill();
  };
  x.fillStyle = '#ffd67a';
  starAt(W / 2, 62, 22);
  x.fillStyle = '#fff';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  let px = 104;
  x.font = `800 ${px}px ${FONT}`;
  while (px > 44 && x.measureText(title).width > W - 110) { px -= 4; x.font = `800 ${px}px ${FONT}`; }
  x.fillText(title, W / 2, sub ? H * 0.47 : H * 0.55);
  if (sub) {
    x.font = `700 46px ${FONT}`;
    x.fillStyle = '#ffd67a';
    x.fillText(sub, W / 2, H * 0.76);
  }
  return c;
}

/* =========================== Dışarısı: Noel Baba, kar, ışıklar, girland, cam süsleri =========================== */

/** Karton: ön yüzde "Hoş geldiniz!", arka yüzde "İyi yıllar!"; sol yarı ön, sağ yarı arka */
function signCanvas() {
  const W = 1024;
  const H = 360;
  const c = makeCanvas(W, H);
  const x = c.getContext('2d');
  const rnd = seeded(31);
  const face = (ox, big, small) => {
    x.fillStyle = '#c99e70';
    x.fillRect(ox, 0, 512, H);
    // Oluklu karton dokusu ve kenarlarda koyu bant
    x.fillStyle = 'rgba(120, 80, 40, 0.08)';
    for (let i = 0; i < 40; i++) x.fillRect(ox + rnd() * 512, rnd() * H, 2 + rnd() * 30, 1 + rnd() * 2);
    x.strokeStyle = 'rgba(110, 72, 36, 0.35)';
    x.lineWidth = 10;
    x.strokeRect(ox + 5, 5, 502, H - 10);
    // Bant parçaları
    x.fillStyle = 'rgba(255, 248, 225, 0.55)';
    x.save(); x.translate(ox + 40, 20); x.rotate(-0.5); x.fillRect(-36, -12, 72, 24); x.restore();
    x.save(); x.translate(ox + 472, 20); x.rotate(0.5); x.fillRect(-36, -12, 72, 24); x.restore();
    x.save();
    x.translate(ox + 256, H * 0.44);
    x.rotate(-0.045);
    x.fillStyle = '#26201c';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    let px = 104;
    x.font = `800 ${px}px ${FONT}`;
    while (px > 40 && x.measureText(big).width > 452) { px -= 3; x.font = `800 ${px}px ${FONT}`; }
    x.fillText(big, 0, 0);
    x.font = `800 50px ${FONT}`;
    x.fillStyle = XRED;
    x.fillText(small, 0, px * 0.82);
    const w = x.measureText(small).width;
    x.strokeStyle = XRED;
    x.lineWidth = 6;
    x.lineCap = 'round';
    x.beginPath();
    x.moveTo(-w / 2, px * 0.82 + 34);
    x.quadraticCurveTo(0, px * 0.82 + 44, w / 2, px * 0.82 + 30);
    x.stroke();
    x.restore();
  };
  face(0, 'Hoş geldiniz!', 'Mutlu yıllar');
  face(512, 'İyi yıllar!', 'Yine bekleriz');
  return c;
}

/** Cam süsü atlası: üstte kar spreyi şeridi, ortada "Mutlu Yıllar", altta dört kar tanesi */
function frostCanvas() {
  const W = 1024;
  const c = makeCanvas(W, 768);
  const x = c.getContext('2d');
  const rnd = seeded(97);
  // 1) Kar spreyi: alt kenarda yoğun, yukarı doğru yumuşak bulutlar
  for (let i = 0; i < 90; i++) {
    const cx = rnd() * W;
    const cy = 256 * (0.45 + rnd() * 0.4);
    const r = 26 + rnd() * 60;
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, 'rgba(255,255,255,0.85)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  const lg = x.createLinearGradient(0, 150, 0, 256);
  lg.addColorStop(0, 'rgba(255,255,255,0)');
  lg.addColorStop(1, 'rgba(255,255,255,0.95)');
  x.fillStyle = lg;
  x.fillRect(0, 150, W, 106);
  x.fillStyle = 'rgba(255,255,255,0.9)';
  for (let i = 0; i < 160; i++) { x.beginPath(); x.arc(rnd() * W, 40 + rnd() * 150, 1 + rnd() * 2.4, 0, Math.PI * 2); x.fill(); }
  // 2) Mutlu Yıllar: beyaz yazı, koyu kırmızı kontur (içerisi aydınlık, yalnız beyaz okunmaz)
  x.save();
  x.translate(W / 2, 384);
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = `800 150px ${FONT}`;
  x.lineJoin = 'round';
  x.strokeStyle = '#a3262e';
  x.lineWidth = 22;
  x.strokeText('Mutlu Yıllar', 0, 0);
  x.fillStyle = '#ffffff';
  x.fillText('Mutlu Yıllar', 0, 0);
  x.restore();
  // 3) Kar taneleri
  for (let k = 0; k < 4; k++) {
    x.save();
    x.translate(k * 256 + 128, 640);
    const R = 104;
    const arm = () => {
      x.beginPath();
      x.moveTo(0, 0); x.lineTo(0, -R);
      const b = [[0.42, 0.3], [0.68, 0.22], [0.86, 0.12]].slice(0, 2 + (k % 2));
      b.forEach(([t, l]) => {
        x.moveTo(0, -R * t); x.lineTo(R * l, -R * t - R * l * 0.9);
        x.moveTo(0, -R * t); x.lineTo(-R * l, -R * t - R * l * 0.9);
      });
      x.stroke();
    };
    for (const [lw, st] of [[20, 'rgba(120, 146, 205, 0.55)'], [10, '#ffffff']]) {
      x.lineWidth = lw;
      x.lineCap = 'round';
      x.strokeStyle = st;
      for (let i = 0; i < 6; i++) { x.save(); x.rotate((i / 6) * Math.PI * 2 + k * 0.2); arm(); x.restore(); }
    }
    x.fillStyle = '#ffffff';
    x.beginPath();
    x.arc(0, 0, 14, 0, Math.PI * 2);
    x.fill();
    x.restore();
  }
  return c;
}

/**
 * Dış süsler ve Noel Baba. e: StoreEngine (layout, canvas, camera, renderer, pos, mode, sound, mobile, reduced, edit, world).
 * Dönen: { group, update(dt, t), dispose }
 */
export function buildXmas(e) {
  const { layout, mobile, reduced } = e;
  const { bounds } = layout;
  const hw = DIM.DOOR_W / 2;
  const wx = Math.max(hw + 1.4, Math.min(8, bounds.maxX - 0.8)); // world.js cephe ile aynı
  const w0 = hw + 0.6;
  const group = new THREE.Group();
  const snowG = [];
  const xv = [];
  const orn = [];
  const rnd = seeded(53);
  const updates = [];
  const texs = [];

  /* ---------- Kar: çimen beyazlar; sayvan, saksılar, pencere altları ---------- */
  e.world.lawn?.material.color.set(0xf1f4f8);
  const CW = 2 * wx + 0.5;
  snowG.push(at(box(CW, 0.07, 1.6), 0, 3.245, 1.16));
  snowG.push(at(cyl(0.05, 0.05, CW, 10), 0, 3.235, 1.98, [0, 0, Math.PI / 2]));
  for (let i = 0; i < Math.round(CW * 1.4); i++) {
    snowG.push(at(new THREE.IcosahedronGeometry(0.16 + rnd() * 0.12, 1), -CW / 2 + 0.2 + rnd() * (CW - 0.4), 3.26, 0.5 + rnd() * 1.4, [0, rnd() * 3, 0], [1.2, 0.3, 1]));
  }
  layout.solids.filter(s => s.kind === 'planter').forEach(s => {
    const w = s.x1 - s.x0;
    const d = s.z1 - s.z0;
    snowG.push(at(box(w + 0.02, 0.05, d + 0.02), (s.x0 + s.x1) / 2, 0.485, (s.z0 + s.z1) / 2));
    const len = Math.max(w, d);
    const along = w > d;
    for (let t = 1.2; t < len - 0.6; t += 2.4) {
      const px = along ? s.x0 + t : (s.x0 + s.x1) / 2;
      const pz = along ? (s.z0 + s.z1) / 2 : s.z0 + t;
      snowG.push(at(new THREE.IcosahedronGeometry(0.5, 0), px, 2.33, pz, [0, rnd() * 3, 0], [1, 0.42, 1]));
    }
  });
  for (const sg of [-1, 1]) {
    snowG.push(at(box(wx - w0, 0.035, 0.13), sg * (w0 + wx) / 2, 0.437, 0.235));
    // Cephe dibinde kar yığını
    for (let x0 = w0 + 0.1; x0 < wx + 0.2; x0 += 0.45) {
      snowG.push(at(new THREE.SphereGeometry(0.28, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), sg * (x0 + rnd() * 0.2), 0, 0.42, [0, 0, 0], [1, 0.32 + rnd() * 0.12, 0.55]));
    }
  }
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xfbfcff, roughness: 0.95 });
  group.add(new THREE.Mesh(mergeAll(snowG.map(g => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k); return n; })), snowMat));

  /* ---------- Kar yağışı: tek parçacık bulutu, gölgelendiricide düşer ve savrulur ---------- */
  let snowU = null;
  if (!reduced) {
    const N = mobile ? 650 : 1700;
    const pos = new Float32Array(N * 3);
    const seed = new Float32Array(N);
    const r2 = seeded(11);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (r2() * 2 - 1) * 17;
      pos[i * 3 + 1] = r2() * 9;
      pos[i * 3 + 2] = 2.3 + r2() * 32;
      seed[i] = r2();
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    pg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    snowU = { uT: { value: 0 }, uScale: { value: 300 } };
    const sm = new THREE.ShaderMaterial({
      uniforms: snowU,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        uniform float uT; uniform float uScale;
        attribute float aSeed;
        varying float vA;
        void main() {
          vec3 p = position;
          float sp = 0.45 + aSeed * 0.5;
          p.y = mod(p.y - uT * sp, 9.0);
          p.x += sin(uT * 0.6 + aSeed * 31.0) * 0.4 + sin(uT * 1.7 + aSeed * 12.0) * 0.08;
          p.z += cos(uT * 0.45 + aSeed * 17.0) * 0.3;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float d = -mv.z;
          gl_PointSize = clamp(uScale * (0.03 + aSeed * 0.03) / max(d, 0.1), 1.0, 22.0);
          vA = smoothstep(0.5, 1.6, d) * (1.0 - smoothstep(24.0, 36.0, d)) * smoothstep(0.0, 0.5, p.y);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying float vA;
        void main() {
          float r = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.15, r) * vA;
          if (a < 0.02) discard;
          gl_FragColor = vec4(1.0, 1.0, 1.0, a * 0.92);
        }`,
    });
    const pts = new THREE.Points(pg, sm);
    pts.frustumCulled = false;
    pts.raycast = () => {};
    group.add(pts);
  }

  /* ---------- Sayvanın ön kenarında sarkık renkli ampuller ---------- */
  const lightList = [];
  const span = wx + 0.2;
  const nSw = Math.max(2, Math.round((2 * span) / 1.4));
  const swW = (2 * span) / nSw;
  const palette = ['#ff5a4f', '#ffd27a', '#5fd68a', '#7f95ff', '#fff1c9'];
  let li = 0;
  for (let k = 0; k < nSw; k++) {
    const xa = -span + k * swW;
    const path = [];
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      path.push(new THREE.Vector3(xa + u * swW, 2.975 - 0.2 * 4 * u * (1 - u), 2.05));
    }
    xv.push(tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 24, 0.006, 4), '#24402f'));
    const nb = Math.max(4, Math.round(swW / (mobile ? 0.24 : 0.17)));
    for (let i = 1; i < nb; i++) {
      const u = i / nb;
      lightList.push({ x: xa + u * swW, y: 2.975 - 0.2 * 4 * u * (1 - u) - 0.035, z: 2.05, c: palette[li++ % palette.length] });
    }
  }

  /* ---------- Kapının çevresinde çam girlandı: toplar, ışıklar, tepede kırmızı fiyonk ---------- */
  const gx = hw + 0.12;
  const gy = 2.84;
  const gz = 0.38;
  const segs = [[[-gx, 0.12], [-gx, gy]], [[-gx, gy], [gx, gy]], [[gx, gy], [gx, 0.12]]];
  let dist = 0;
  segs.forEach(([[ax, ay], [bx, by]]) => {
    const len = Math.hypot(bx - ax, by - ay);
    for (let s = 0; s < len; s += 0.055) {
      const u = s / len;
      const px = ax + (bx - ax) * u + (rnd() - 0.5) * 0.05;
      const py = ay + (by - ay) * u + (rnd() - 0.5) * 0.05;
      const r = 0.07 + rnd() * 0.03;
      xv.push(tint(at(new THREE.IcosahedronGeometry(r, 0), px, py, gz + (rnd() - 0.5) * 0.04, [rnd() * 3, rnd() * 3, rnd() * 3]), PINE[Math.floor(rnd() * 3)]));
      dist += 0.055;
      if (dist % 0.38 < 0.055) orn.push(tint(at(sph(0.042, 12, 9), px + (rnd() - 0.5) * 0.06, py - 0.04, gz + 0.07), [XRED, GOLD, ACC, FUR][Math.floor(dist / 0.38) % 4]));
      if (dist % 0.22 < 0.055) lightList.push({ x: px + (rnd() - 0.5) * 0.08, y: py + 0.03, z: gz + 0.085, c: '#fff1c9' });
    }
  });
  for (const sg of [1, -1]) {
    xv.push(tint(at(new THREE.TorusGeometry(0.075, 0.026, 6, 14), sg * 0.09, gy + 0.02, gz + 0.11, [0, 0, sg * 0.35], [1.3, 0.8, 0.5]), XRED));
    xv.push(tint(at(box(0.05, 0.22, 0.015), sg * 0.06, gy - 0.12, gz + 0.11, [0, 0, sg * 0.32]), XRED));
  }
  xv.push(tint(at(sph(0.04, 10, 8), 0, gy + 0.01, gz + 0.13), '#a3262e'));
  const lights = bulbs(lightList, { r: 0.028, halo: 0.24, reduced, chase: false });
  group.add(lights.group);
  updates.push(lights.update);

  /* ---------- Camlar: kar spreyi, kar taneleri, sağ camda "Mutlu Yıllar" ---------- */
  {
    const fc = frostCanvas();
    const ft = canvasTex(fc, { aniso: mobile ? 2 : 8, once: true });
    texs.push(ft);
    const H = 768;
    const uvRow = (y0, y1, u0 = 0, u1 = 1) => [u0, 1 - y1 / H, u1, 1 - y0 / H];
    const twoSided = [];
    const front = [];
    const z = 0.2;
    for (const sg of [-1, 1]) {
      const cx = sg * (w0 + wx) / 2;
      const ww = wx - w0;
      twoSided.push(quad(cx, 0.42 + 0.16, z, 0, 1, ww, 0.32, uvRow(0, 256)));
      const textOn = sg > 0 && ww > 1.2;
      const tw = Math.min(2.5, ww - 0.3);
      if (textOn) front.push(quad(cx, 2.25, z + 0.002, 0, 1, tw, tw * 0.25, uvRow(256, 512)));
      const cnt = Math.max(2, Math.round(ww * 1.3));
      for (let i = 0; i < cnt; i++) {
        const s = 0.14 + rnd() * 0.22;
        const fx = sg * (w0 + 0.2 + rnd() * (ww - 0.4));
        let fy = 1.0 + rnd() * 1.85;
        if (textOn && Math.abs(fy - 2.25) < tw * 0.18 + s / 2) fy = fy < 2.25 ? 1.2 + rnd() * 0.5 : 2.75;
        const k = Math.floor(rnd() * 4);
        twoSided.push(quad(fx, fy, z, 0, 1, s, s, uvRow(512, 768, k / 4, (k + 1) / 4)));
      }
    }
    const fm = new THREE.MeshBasicMaterial({ map: ft, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const m1 = new THREE.Mesh(mergeAll(twoSided), fm);
    m1.raycast = () => {};
    group.add(m1);
    if (front.length) {
      const m2 = new THREE.Mesh(mergeAll(front), new THREE.MeshBasicMaterial({ map: ft, transparent: true, depthWrite: false, toneMapped: false }));
      m2.raycast = () => {};
      group.add(m2);
    }
  }

  /* ---------- Noel Baba, çuvalı ve kartonu ---------- */
  const SPEC = {
    key: 'noel', santa: true, wear: 'noel', scale: 1.12, belly: 1.22, skin: '#f2c4a6', hair: 'bald', hairC: FUR, top: XRED, bottom: XRED,
    collar: FUR, shoes: '#2a2730', hand: '#f3f0ea', mustache: FUR, brows: FUR,
  };
  const fmat = vmat({ roughness: 0.72 });
  const f = buildFigure(SPEC, fmat);
  f.mesh.scale.setScalar(SPEC.scale);
  f.mesh.position.set(SANTA.x, 0, SANTA.z);
  f.mesh.frustumCulled = false;
  group.add(f.mesh);
  const baseYaw = Math.atan2(0 - SANTA.x, 7 - SANTA.z);
  // Karton: sağ elde, kolun dönüşünün tersiyle dik tutulur
  const st = canvasTex(signCanvas(), { aniso: mobile ? 2 : 8, once: true });
  texs.push(st);
  const sgeo = box(0.6, 0.42, 0.012);
  const uv = sgeo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const fi = Math.floor(i / 4);
    if (fi === 4) uv.setX(i, uv.getX(i) * 0.5);
    else if (fi === 5) uv.setX(i, 0.5 + uv.getX(i) * 0.5);
    else uv.setXY(i, 0.25, 0.04);
  }
  const sign = new THREE.Mesh(sgeo, new THREE.MeshStandardMaterial({ map: st, roughness: 0.92 }));
  sign.position.set(0, 0.2, 0.05);
  sign.raycast = () => {};
  const holder = new THREE.Object3D();
  holder.rotation.order = 'ZYX';
  holder.position.set(0, -ARM - 0.015, 0.02);
  holder.add(sign);
  f.bones[BN.armR].add(holder);
  // Çuval: kalın kumaş, ağzı altın iple bağlı, içinden paketler görünür
  const sack = [];
  sack.push(tint(at(sph(0.27, 16, 12), 0, 0.3, 0, [0, 0, 0], [1, 1.12, 0.9]), '#8c5a3c'));
  sack.push(tint(at(cyl(0.09, 0.13, 0.12, 12), 0, 0.62, 0), '#8c5a3c'));
  sack.push(tint(at(new THREE.TorusGeometry(0.095, 0.018, 6, 14), 0, 0.6, 0, [Math.PI / 2, 0, 0]), GOLD));
  gift(sack, -0.03, 0.62, 0.01, 0.15, 0.14, 0.13, 0.4, ACC, GOLD, false);
  gift(sack, 0.06, 0.6, -0.04, 0.11, 0.17, 0.1, -0.3, XRED, FUR, false);
  const sackM = new THREE.Mesh(mergeAll(sack), fmat);
  sackM.position.set(SANTA.x - 0.62, 0, SANTA.z - 0.08);
  sackM.rotation.y = 0.6;
  sackM.raycast = () => {};
  group.add(sackM);

  // Selam balonu (müşteri balonlarıyla aynı görünüm)
  const host = e.canvas.parentElement;
  const layer = host && !e.edit ? document.createElement('div') : null;
  let bub = null;
  if (layer) {
    layer.className = 's3-crowd';
    layer.setAttribute('aria-hidden', 'true');
    const el = document.createElement('div');
    el.className = 's3-say';
    const inn = document.createElement('div');
    inn.className = 's3-say-in';
    el.appendChild(inn);
    layer.appendChild(el);
    host.appendChild(layer);
    bub = { el, inn, until: 0, w: 0, h: 0 };
  }
  const S = { yaw: baseYaw, head: 0, pitch: 0, wave: 0, laugh: 0, talk: 0, cool: 1.2, blink: 0, blinkIn: 2, greeted: 0 };
  const pose = { phase: 0, walk: 0, lean: 0, twist: 0, headYaw: 0, headPitch: 0, headRoll: 0, blink: false, mouth: 0, heldL: 0, heldR: 0, fill: 0, reach: 0, reachSide: 'L', reachA: 1.2, wave: 0, waveSide: 'L', t: 0, sway: 0 };
  const greet = (t) => {
    const leaving = Math.cos(e.yaw) < -0.2; // dışarı bakıyor: mağazadan çıkıyor
    S.greeted++;
    S.wave = 2.2;
    S.laugh = leaving ? 0 : 1.3;
    S.talk = 1.5;
    e.sound?.play('bells');
    if (!bub) return;
    const b = document.createElement('b');
    if (leaving) { b.textContent = 'Mutlu yıllar!'; bub.inn.replaceChildren(b, ' Yine bekleriz.'); }
    else { b.textContent = 'Ho ho ho!'; bub.inn.replaceChildren(b, S.greeted > 1 ? ' Yine hoş geldiniz!' : ' Hoş geldiniz!'); }
    bub.until = t + 4.2;
    bub.w = 0;
  };
  const place = (t, d) => {
    if (!bub) return;
    const busy = e.mode === 'kasa' || e.paused || e.mode === 'edit';
    if (busy || t > bub.until || d > 16) { bub.el.classList.remove('is-on'); return; }
    const W = e.canvas.clientWidth;
    const H = e.canvas.clientHeight;
    _v.set(SANTA.x, f.top * SPEC.scale + 0.1, SANTA.z).project(e.camera);
    if (_v.z > 1 || _v.z < -1) { bub.el.classList.remove('is-on'); return; }
    if (!bub.w) { bub.w = bub.inn.offsetWidth; bub.h = bub.inn.offsetHeight + 8; }
    const x = clamp((_v.x * 0.5 + 0.5) * W, bub.w / 2 + 8, W - bub.w / 2 - 8);
    const y = clamp((-_v.y * 0.5 + 0.5) * H, (mobile ? 126 : 76) + bub.h, H - 40);
    bub.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    bub.el.classList.add('is-on');
  };
  const santa = (dt, t) => {
    const px = e.pos.x;
    const pz = e.pos.y;
    const dx = px - SANTA.x;
    const dz = pz - SANTA.z;
    const d = Math.hypot(dx, dz);
    const near = !e.edit && d < 10 && pz > 0.2;
    if (d > 40 && !near) { if (bub) bub.el.classList.remove('is-on'); return; }
    const want = near ? Math.atan2(dx, dz) : baseYaw;
    const tgt = baseYaw + clamp(angDiff(want - baseYaw), -0.6, 0.6);
    S.yaw += angDiff(tgt - S.yaw) * Math.min(1, dt * 2);
    const hd = near ? clamp(angDiff(want - S.yaw), -0.85, 0.85) : (reduced ? 0 : Math.sin(t * 0.45) * 0.3);
    S.head += (hd - S.head) * Math.min(1, dt * 4);
    const hp = near ? clamp(-Math.atan2(DIM.EYE - 1.6, Math.max(1, d)), -0.2, 0.25) : 0.05;
    S.pitch += (hp - S.pitch) * Math.min(1, dt * 3);
    S.cool -= dt;
    if (near && d < 7.5 && S.cool <= 0 && e.mode !== 'kasa') { greet(t); S.cool = 24; }
    S.wave = Math.max(0, S.wave - dt);
    S.laugh = Math.max(0, S.laugh - dt);
    S.talk = Math.max(0, S.talk - dt);
    S.blinkIn -= dt;
    if (S.blinkIn <= 0) { S.blink = 0.14; S.blinkIn = 2.4 + Math.random() * 3; }
    S.blink = Math.max(0, S.blink - dt);
    const lk = reduced ? 0 : Math.min(1, S.laugh * 3);
    const wk = S.wave > 0 ? Math.min(1, Math.min(S.wave * 3, (2.2 - S.wave) * 4)) : 0;
    Object.assign(pose, {
      lean: -0.05 * lk, headYaw: S.head, headPitch: S.pitch - 0.14 * lk, headRoll: reduced ? 0 : Math.sin(t * 0.9) * 0.04,
      blink: S.blink > 0, mouth: S.talk > 0 ? 0.35 + 0.35 * Math.sin(t * 17) : 0, wave: reduced ? 0 : wk, t,
      sway: reduced ? 0 : Math.sin(t * 1.2) * 0.03,
    });
    poseFigure(f, pose);
    f.bones[BN.hips].position.y += Math.abs(Math.sin(t * 11)) * 0.022 * lk;
    // Kartonu tutan kol yukarıda, yavaşça sağa sola sallanır
    const sw = reduced ? 0 : Math.sin(t * 2.4);
    const rx = 0.3;
    const rz = -2.2 + sw * 0.2;
    f.bones[BN.armR].rotation.set(rx, 0, rz);
    holder.rotation.set(-rx, 0, -rz + sw * 0.18);
    f.mesh.rotation.y = S.yaw;
    place(t, d);
  };
  updates.push(santa);

  group.add(new THREE.Mesh(mergeAll(xv), vmat({ roughness: 0.75 })));
  if (orn.length) group.add(new THREE.Mesh(mergeAll(orn), vmat({ roughness: 0.22, metalness: 0.45 })));
  group.traverse(o => { if (o.isMesh && !o.isSkinnedMesh) o.raycast = () => {}; });

  const update = (dt, t) => {
    if (snowU) {
      snowU.uT.value = t;
      const cam = e.camera;
      snowU.uScale.value = e.renderer.domElement.height / (2 * Math.tan((cam.fov * Math.PI) / 360));
    }
    for (const u of updates) u(dt, t);
  };
  const dispose = () => {
    layer?.remove();
    texs.forEach(t => t.dispose());
  };
  return { group, update, dispose };
}
