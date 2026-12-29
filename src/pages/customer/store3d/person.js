import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import * as art from './art';

/*
 * Kasiyer: sevimli, büyük kafalı bir karakter; model dosyası yok, kodla kurulur.
 * Tezgâhın arkasındaki alçak basamakta durur, kasketinde mağazanın adı yazar.
 * Yaklaşınca başını ve gövdesini müşteriye çevirir, göz kırpar, el sallar, konuşurken ağzı oynar;
 * arabada ürün varken arada bir ekrana bakıp ürün okutur.
 * Renkler köşe rengi olarak işlenir: her hareketli grup, malzeme başına tek çizim.
 * Yerel eksen: zemin y = 0, yüz +z yönüne bakar.
 */

const SKIN = '#efc19d';
const SKIN_D = '#e6ad8c'; // burun ucu, kulak içi
const BLUSH = '#f4a08f';
const HAIR = '#3b2a21';
const SHIRT = '#f7f8fb';
const SHIRT_D = '#e6e9f1'; // pat, düğme
const PANTS = '#2d3450';
const SHOE = '#353a52';
const SOLE = '#f3f3f5';
const EYE = '#1d1f31';
const MOUTH = '#7a2d36';
const TONGUE = '#ec8b8f';
const STEP = '#e4e6ed';
const RUBBER = '#4a5068';
const LINE = '#bcc3d8';

const FOOT = 0.23;   // basamağın üstü
const TY = 0.66;     // gövde ekseni (nefeste buradan esner)
const SH_X = 0.19;
const SH_Y = 1.085;  // omuz eklemi
const NECK_Y = 1.17; // baş ekseni
const HC = 0.222;    // baş merkezi, boyun ekseninden yukarı
const HR = 0.205;
const HS = [1, 0.94, 0.96];
const EYE_DY = -0.024;
const EYE_Y = NECK_Y + HC + EYE_DY; // bakış yüksekliği
const BROW_DY = 0.033;
const MOUTH_DY = -0.088;
const L1 = 0.17;     // omuz → dirsek
const L2 = 0.17;     // dirsek → avuç ortası
const CR = 0.224;    // kasket kubbesi
const CAP_SY = 0.84;
const TZ = 0.74;     // gövde kesiti: derinlik / genişlik
const WAVE = 2.4;
const SCAN = 3.0;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const ease = (x) => x * x * (3 - 2 * x);

/** Köşe rengi ekler; uv atılır, dizinsiz yapılır (birleştirmede öznitelikler aynı olsun) */
function paint(g, color) {
  if (g.index) g = g.toNonIndexed();
  g.deleteAttribute('uv');
  _c.set(color);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

/** Ölçek → dönüş → konum, sonra boya */
function part(g, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  _m.compose(_p.set(...p), _q.setFromEuler(_e.set(...r)), _s.set(...s));
  g.applyMatrix4(_m);
  return paint(g, color);
}

const merge = (list) => mergeGeometries(list, false);
const mixHex = (a, b, t) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
const sph = (r, w = 18, h = 12) => new THREE.SphereGeometry(r, w, h);
const capsule = (r, len, w = 12) => new THREE.CapsuleGeometry(r, len, 4, w);
const lathe = (pts, seg = 20) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

/** Parçayı bir yüzey noktasına dik oturtur: +z normale, +y yukarıya bakar */
function stick(g, color, p, n, rz = 0) {
  g.rotateZ(rz);
  const x = new THREE.Vector3().crossVectors(UP, n).normalize();
  const y = new THREE.Vector3().crossVectors(n, x);
  _m.makeBasis(x, y, n).setPosition(p);
  g.applyMatrix4(_m);
  return paint(g, color);
}

/** Başın yüzeyine oturan parça: (x, y) baş merkezine göre */
function onFace(g, color, x, y, { lift = 0, s = [1, 1, 1], rz = 0 } = {}) {
  const [sx, sy, sz] = HS;
  const z = sz * Math.sqrt(Math.max(0, HR * HR - (x / sx) ** 2 - (y / sy) ** 2));
  const n = new THREE.Vector3(x / (sx * sx), y / (sy * sy), z / (sz * sz)).normalize();
  g.scale(...s);
  return stick(g, color, new THREE.Vector3(x, HC + y, z).addScaledVector(n, lift), n, rz);
}

/* ---------- Gövde biçimi: döndürülmüş profil, eliptik kesit ---------- */
const TORSO = [[0.001, 0.612], [0.17, 0.616], [0.2, 0.64], [0.211, 0.7], [0.214, 0.8], [0.209, 0.9], [0.199, 0.98],
  [0.19, 1.04], [0.177, 1.09], [0.15, 1.135], [0.112, 1.165], [0.07, 1.182], [0.045, 1.188]];
const BELLY = 0.214;
let torsoPts = null;
/** Gövde profilinin örnekleri (bir kez hesaplanır) */
const torsoProfile = () => (torsoPts ??= new THREE.SplineCurve(TORSO.map(([r, h]) => new THREE.Vector2(r, h))).getPoints(30));
function torsoR(y) {
  const pts = torsoProfile();
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (y <= b.y) return a.x + (b.x - a.x) * clamp((y - a.y) / Math.max(1e-6, b.y - a.y), 0, 1);
  }
  return pts[pts.length - 1].x;
}
/** Önlük göbekten aşağı düz sarkar */
const apronR = (y) => (y < 0.8 ? BELLY : torsoR(y));

/** Gövde (ya da önlük) yüzeyinde nokta ve normal: phi = 0 önde, +π/2 sol yanda (+x) */
function onTorso(phi, y, off = 0, hang = false) {
  const R = hang ? apronR : torsoR;
  const r = R(y);
  const dr = (R(y + 0.006) - R(y - 0.006)) / 0.012;
  return {
    p: new THREE.Vector3(Math.sin(phi) * (r + off), y, Math.cos(phi) * (r * TZ + off)),
    n: new THREE.Vector3(Math.sin(phi), -dr, Math.cos(phi) / TZ).normalize(),
  };
}
const onBody = (g, color, phi, y, off, { hang = false, rz = 0 } = {}) => {
  const { p, n } = onTorso(phi, y, off, hang);
  return stick(g, color, p, n, rz);
};

/** Önlük: etek geniş, göğüs (bib) dar; arası yumuşak kavisle daralır */
function apronGeo() {
  const NU = 22;
  const NV = 32;
  const Y0 = 0.42;
  const Y1 = 1.03;
  const pos = [];
  const idx = [];
  for (let j = 0; j <= NV; j++) {
    const y = Y0 + (Y1 - Y0) * (j / NV);
    const ha = lerp(1.2, 0.6, smoothstep(y, 0.84, 0.96));
    const r = apronR(y);
    for (let i = 0; i <= NU; i++) {
      const phi = ha * ((i / NU) * 2 - 1);
      pos.push(Math.sin(phi) * (r + 0.008), y, Math.cos(phi) * (r * TZ + 0.008));
    }
  }
  for (let j = 0; j < NV; j++) {
    for (let i = 0; i < NU; i++) {
      const a = j * (NU + 1) + i;
      idx.push(a, a + 1, a + NU + 2, a, a + NU + 2, a + NU + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Gövde yüzeyini izleyen şerit (askı, bel bağı); path: [[phi, y], ...] */
function ribbon(path, w, off, hang = false) {
  const pts = new THREE.SplineCurve(path.map(([a, b]) => new THREE.Vector2(a, b))).getPoints(path.length * 6);
  const P = pts.map(q => onTorso(q.x, q.y, off, hang));
  const pos = [];
  const nor = [];
  const idx = [];
  const t = new THREE.Vector3();
  const b = new THREE.Vector3();
  P.forEach((q, i) => {
    if (i < P.length - 1) t.subVectors(P[i + 1].p, q.p); else t.subVectors(q.p, P[i - 1].p);
    b.crossVectors(t.normalize(), q.n).normalize().multiplyScalar(w / 2);
    pos.push(q.p.x - b.x, q.p.y - b.y, q.p.z - b.z, q.p.x + b.x, q.p.y + b.y, q.p.z + b.z);
    nor.push(q.n.x, q.n.y, q.n.z, q.n.x, q.n.y, q.n.z);
  });
  for (let i = 0; i < P.length - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/**
 * Saç: başı saran ince kabuk; ızgara saç çizgisinden tepeye uzanır. Çizgi açıya göre çizilir: alında kasketin
 * altında, sağ yanda sivri bir perçem, kulağın önünde favori, kulağın üstünden arkaya inip ensede biter.
 */
function hairGeo() {
  const D2R = Math.PI / 180;
  // [yatay açı (önden, derece), saçın başladığı yükseklik (derece)]
  const LINE = [[0, 21], [36, 20], [50, 8], [62, -2], [70, 2], [80, 14], [98, 15], [110, 0], [120, -18], [145, -32], [180, -37]];
  const thr = (az) => {
    for (let i = 1; i < LINE.length; i++) {
      if (az <= LINE[i][0]) { const [a0, e0] = LINE[i - 1]; const [a1, e1] = LINE[i]; return lerp(e0, e1, (az - a0) / (a1 - a0)); }
    }
    return LINE[LINE.length - 1][1];
  };
  const NU = 80;
  const NV = 20;
  const [sx, sy, sz] = HS;
  // perçem: alnın sağ yanında kasketin altından sarkar; çizgi köşesiz olsun diye örnekler birkaç kez yumuşatılır
  const lock = (az) => 15 * Math.max(0, 1 - Math.abs(az + 24) / 16) ** 1.6 + 6 * Math.max(0, 1 - Math.abs(az + 3) / 11) ** 1.6;
  let edge = Array.from({ length: NU + 1 }, (_, i) => { const az = -180 + (360 * i) / NU; return thr(Math.abs(az)) - lock(az); });
  for (let pass = 0; pass < 3; pass++) {
    edge = edge.map((e, i) => (edge[(i + NU - 1) % NU] + 2 * e + edge[(i + 1) % NU]) / 4);
  }
  const pos = [];
  const idx = [];
  for (let j = 0; j <= NV; j++) {
    for (let i = 0; i <= NU; i++) {
      const azd = -180 + (360 * i) / NU;
      const e0 = edge[i];
      const el = e0 + (90 - e0) * Math.pow(j / NV, 1.8); // sıralar saç çizgisine yakın sıklaşır
      const az = azd * D2R;
      const e = el * D2R;
      const dx = Math.sin(az) * Math.cos(e);
      const dy = Math.sin(e);
      const dz = Math.cos(az) * Math.cos(e);
      const thick = lerp(0.05, 0.085, smoothstep(Math.abs(azd), 90, 160)) * (1 - 0.35 * smoothstep(el, 20, 70));
      // kenarda küçük bir basamak: çizgi derinin yüzey pürüzüne değil saç kabuğuna göre net çıkar
      const k = j ? lerp(0.028, thick, smoothstep(el - e0, 0, 7)) : -0.015;
      const r = (HR / Math.sqrt((dx / sx) ** 2 + (dy / sy) ** 2 + (dz / sz) ** 2)) * (1 + k);
      pos.push(dx * r, HC + dy * r, dz * r);
    }
  }
  for (let j = 0; j < NV; j++) {
    for (let i = 0; i < NU; i++) {
      const a = j * (NU + 1) + i;
      idx.push(a, a + 1, a + NU + 2, a, a + NU + 2, a + NU + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const m = mergeVertices(g);
  m.computeVertexNormals();
  return m;
}

/** Kıvrık siperlik: kubbe ağzından öne uzanır, yanlara doğru aşağı kıvrılır, ucu hafifçe eğik */
function visorGeo() {
  const IN = CR * 0.9;
  const A = CR * 1.0;
  const B = CR + 0.138;
  const N = 32;
  const s = new THREE.Shape();
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI;
    if (i) s.lineTo(A * Math.cos(a), B * Math.sin(a)); else s.moveTo(A * Math.cos(a), B * Math.sin(a));
  }
  for (let i = N; i >= 0; i--) { const a = (i / N) * Math.PI; s.lineTo(IN * Math.cos(a), IN * Math.sin(a)); }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.007, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2, curveSegments: 4 });
  g.rotateX(Math.PI / 2); // şekil yere yatar: ileri +z, kalınlık aşağı
  const R0 = CR * 0.985;
  const LB = B - R0;
  const K = 1.7;
  const D = 0.03;
  const p = g.attributes.position;
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const rho = Math.max(1e-5, Math.hypot(x, z));
    const raw = (rho - R0) / LB;
    const w = clamp(raw, 0, 1);
    const inside = raw > 0 && raw < 1;
    const h = D + K * x * x;
    const fx = (inside ? (x / (rho * LB)) * h : 0) + w * 2 * K * x;
    const fz = inside ? (z / (rho * LB)) * h : 0;
    p.setY(i, p.getY(i) - w * h);
    const ny = n.getY(i);
    _p.set(n.getX(i) + fx * ny, ny, n.getZ(i) + fz * ny).normalize();
    n.setXYZ(i, _p.x, _p.y, _p.z);
  }
  return g;
}

/** Şapka önündeki yazı: zemin şapka renginde, yazı beyaz; uzun adlar iki satıra bölünür */
function capText(name) {
  const W = 512;
  const H = 256;
  const c = art.makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = art.C.acc;
  ctx.fillRect(0, 0, W, H);
  const text = String(name || 'Bostan').trim();
  const fit = (s, max) => {
    let px = max;
    ctx.font = `800 ${px}px ${art.FONT}`;
    while (px > 30 && ctx.measureText(s).width > W * 0.72) { px -= 2; ctx.font = `800 ${px}px ${art.FONT}`; }
    return px;
  };
  let lines = [text];
  let px = fit(text, 100);
  if (px < 72 && text.includes(' ')) {
    const words = text.split(/\s+/);
    let best = null;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(' ');
      const b = words.slice(i).join(' ');
      const d = Math.abs(a.length - b.length);
      if (!best || d < best.d) best = { a, b, d };
    }
    lines = [best.a, best.b];
    px = Math.min(fit(best.a, 84), fit(best.b, 84));
  }
  ctx.font = `800 ${px}px ${art.FONT}`;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lh = px * 1.0;
  lines.forEach((s, i) => ctx.fillText(s, W / 2, H * 0.5 + (i - (lines.length - 1) / 2) * lh));
  return c;
}

/** Konuşma balonu: beyaz, ince çerçeveli, altta kuyruk */
function bubbleCanvas(text) {
  const W = 640;
  const H = 200;
  const c = art.makeCanvas(W, H);
  const ctx = c.getContext('2d');
  let px = 66;
  ctx.font = `800 ${px}px ${art.FONT}`;
  while (px > 34 && ctx.measureText(text).width > W - 120) { px -= 2; ctx.font = `800 ${px}px ${art.FONT}`; }
  const tw = Math.min(W - 24, ctx.measureText(text).width + 96);
  const x = (W - tw) / 2;
  const y = 10;
  const h = 140;
  const r = 52;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + tw, y, x + tw, y + h, r);
  ctx.arcTo(x + tw, y + h, x, y + h, r);
  ctx.lineTo(W / 2 + 24, y + h);
  ctx.lineTo(W / 2, y + h + 38);
  ctx.lineTo(W / 2 - 24, y + h);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + tw, y, r);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = art.C.line;
  ctx.stroke();
  ctx.fillStyle = art.C.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, W / 2, y + h / 2 + 3);
  return c;
}

/** Ayak altı yumuşak gölge */
function shadowCanvas() {
  const c = art.makeCanvas(128, 128);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(22,26,52,0.46)');
  g.addColorStop(0.5, 'rgba(22,26,52,0.22)');
  g.addColorStop(1, 'rgba(22,26,52,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return c;
}

/* İki kemikli kol: omuza göre hedef (avuç ortası) ve dirseğin gideceği yön → omuz ve dirsek dönüşleri */
const _t = new THREE.Vector3();
const _u = new THREE.Vector3();
const _n = new THREE.Vector3();
const _f = new THREE.Vector3();
const _qi = new THREE.Quaternion();
function reach(target, pole, qSh, qEl) {
  const d = clamp(target.length(), 0.08, L1 + L2 - 0.002);
  _t.copy(target).normalize();
  const a = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
  _n.crossVectors(_t, pole).normalize();
  _u.copy(_t).applyAxisAngle(_n, a);
  qSh.setFromUnitVectors(DOWN, _u);
  _f.copy(_t).multiplyScalar(d).addScaledVector(_u, -L1).normalize();
  _f.applyQuaternion(_qi.copy(qSh).invert());
  qEl.setFromUnitVectors(DOWN, _f);
}

export function buildCashier({ name = 'Bostan', aniso = 4 } = {}) {
  const M = {
    cloth: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 }),
    skin: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.56, metalness: 0 }),
    gloss: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0 }),
  };
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const add = (parent, geo, mat) => { const m = new THREE.Mesh(geo, mat); parent.add(m); return m; };

  /* ---------- Basamak ve gölge (durağan) ---------- */
  const HP = FOOT - 0.01;
  add(root, merge([
    part(new RoundedBoxGeometry(0.62, HP, 0.5, 2, 0.022), STEP, [0, HP / 2, -0.05]),
    part(new RoundedBoxGeometry(0.54, 0.014, 0.42, 2, 0.006), RUBBER, [0, HP + 0.005, -0.05]),
  ]), M.cloth);
  const shTex = new THREE.CanvasTexture(shadowCanvas());
  shTex.colorSpace = THREE.SRGBColorSpace;
  const shadowG = mergeGeometries([
    new THREE.PlaneGeometry(0.5, 0.42).rotateX(-Math.PI / 2).translate(0, FOOT + 0.002, 0.02),
    new THREE.PlaneGeometry(0.98, 0.82).rotateX(-Math.PI / 2).translate(0, 0.003, -0.05),
  ], false);
  const shadow = add(root, shadowG, new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }));
  shadow.raycast = () => {};

  /* ---------- Bacaklar, kalça, spor ayakkabılar ---------- */
  const legTop = 0.57;
  const legBot = FOOT + 0.05;
  add(body, merge([
    part(lathe([[0.001, 0.5], [0.15, 0.5], [0.184, 0.53], [0.19, 0.58], [0.186, 0.635], [0.17, 0.662], [0.001, 0.664]], 28), PANTS, [0, 0, 0], [0, 0, 0], [1, 1, TZ]),
    ...[-1, 1].flatMap(s => [
      part(capsule(0.08, legTop - legBot - 0.16, 16), PANTS, [s * 0.09, (legTop + legBot) / 2, -0.005]),
      part(sph(0.074, 18, 12), SHOE, [s * 0.092, FOOT + 0.046, 0.032], [0, 0, 0], [1, 0.7, 1.48]),
      part(sph(0.078, 18, 8), SOLE, [s * 0.092, FOOT + 0.018, 0.034], [0, 0, 0], [1.02, 0.27, 1.5]),
    ]),
  ]), M.cloth);

  /* ---------- Gövde: beyaz polo, önlük, askılar, cep, kalem, isim kartı ---------- */
  const torso = new THREE.Group();
  torso.position.y = TY;
  body.add(torso);
  const acc = art.C.acc;
  const deep = art.C.accDeep;
  const torsoParts = [
    part(new THREE.LatheGeometry(torsoProfile(), 32), SHIRT, [0, 0, 0], [0, 0, 0], [1, 1, TZ]),
    paint(apronGeo(), deep),
    // askılar omuzdan arkaya geçer, belde bağ ve fiyonk
    ...[-1, 1].map(s => paint(ribbon([[0.56, 0.99], [0.6, 1.05], [0.74, 1.115], [1.08, 1.158], [1.57, 1.17], [2.1, 1.15], [2.55, 1.08], [3.0, 0.98], [3.4, 0.88], [3.62, 0.81]].map(([a, y]) => [a * s, y]), 0.032, s > 0 ? 0.012 : 0.0135), deep)),
    paint(ribbon([[1.1, 0.8], [1.8, 0.8], [2.6, 0.8], [Math.PI, 0.8], [2 * Math.PI - 2.6, 0.8], [2 * Math.PI - 1.8, 0.8], [2 * Math.PI - 1.1, 0.8]], 0.03, 0.01, true), deep),
    ...[-1, 1].map(s => {
      const { p, n } = onTorso(Math.PI, 0.8, 0.02, true);
      return stick(new THREE.TorusGeometry(0.024, 0.009, 6, 14).scale(1, 0.7, 0.6), deep, p.clone().add(new THREE.Vector3(s * 0.026, 0, 0)), n, s * 0.35);
    }),
    (() => { const { p, n } = onTorso(Math.PI, 0.8, 0.022, true); return stick(sph(0.013, 10, 8).scale(1, 0.9, 0.6), deep, p, n); })(),
    // göğüs cebi, şeridi ve kalem
    onBody(new RoundedBoxGeometry(0.074, 0.068, 0.01, 2, 0.004), deep, 0.29, 0.952, 0.011),
    onBody(new THREE.BoxGeometry(0.074, 0.008, 0.012), acc, 0.29, 0.984, 0.011),
    onBody(new THREE.CylinderGeometry(0.0058, 0.0058, 0.062, 8), '#ffffff', 0.245, 0.985, 0.011),
    onBody(new THREE.CylinderGeometry(0.0064, 0.0064, 0.016, 8), acc, 0.245, 1.012, 0.011),
    // isim kartı: beyaz, üstte marka şeridi, iki satır
    onBody(new RoundedBoxGeometry(0.078, 0.038, 0.006, 2, 0.003), '#ffffff', -0.3, 0.972, 0.012),
    onBody(new THREE.BoxGeometry(0.078, 0.009, 0.007), acc, -0.3, 0.986, 0.0125),
    onBody(new THREE.BoxGeometry(0.05, 0.0038, 0.007), LINE, -0.32, 0.971, 0.0126),
    onBody(new THREE.BoxGeometry(0.034, 0.0038, 0.007), LINE, -0.36, 0.962, 0.0126),
    // alt cep (tezgâhın altında kalır; yandan görünür)
    onBody(new RoundedBoxGeometry(0.22, 0.1, 0.01, 2, 0.005), deep, 0, 0.7, 0.012, { hang: true }),
    onBody(new THREE.BoxGeometry(0.22, 0.008, 0.012), acc, 0, 0.746, 0.012, { hang: true }),
    onBody(new THREE.BoxGeometry(0.004, 0.09, 0.012), acc, 0, 0.7, 0.013, { hang: true }),
    // polo yakası, pat ve düğmeler
    part(new THREE.TorusGeometry(0.066, 0.016, 8, 28), SHIRT, [0, 1.18, 0.006], [Math.PI / 2, 0, 0], [1, 0.86, 1]),
    ...[-1, 1].map(s => part(sph(0.03, 14, 10), SHIRT, [s * 0.03, 1.16, 0.072], [-0.65, 0, s * 0.62], [0.78, 1.3, 0.26])),
    onBody(new THREE.BoxGeometry(0.022, 0.07, 0.004), SHIRT_D, 0, 1.075, 0.002),
    onBody(sph(0.0065, 10, 8).scale(1, 1, 0.5), '#cfd4e2', 0, 1.093, 0.005),
    onBody(sph(0.0065, 10, 8).scale(1, 1, 0.5), '#cfd4e2', 0, 1.058, 0.005),
  ];
  torsoParts.forEach(g => g.translate(0, -TY, 0));
  add(torso, merge(torsoParts), M.cloth);

  /* ---------- Kollar: yuvarlak omuz, manşetli kısa kol, başparmaklı eldiven gibi el ---------- */
  const arms = [-1, 1].map(s => {
    const sh = new THREE.Group();
    sh.position.set(SH_X * s, SH_Y - TY, 0);
    torso.add(sh);
    add(sh, merge([
      part(sph(0.074, 20, 14), SHIRT),
      part(lathe([[0.07, -0.1], [0.0715, -0.05], [0.0705, 0], [0.06, 0.03]]), SHIRT),
      part(lathe([[0.044, -0.119], [0.066, -0.121], [0.0745, -0.116], [0.0758, -0.104], [0.0722, -0.095]]), acc),
    ]), M.cloth);
    add(sh, part(capsule(0.042, 0.07), SKIN, [0, -0.125, 0]), M.skin);
    const el = new THREE.Group();
    el.position.y = -L1;
    sh.add(el);
    const tw = new THREE.Group();
    el.add(tw);
    add(tw, merge([
      part(capsule(0.039, 0.085), SKIN, [0, -0.06, 0]),
      part(sph(0.05, 18, 14), SKIN, [0, -0.158, 0], [0, 0, 0], [0.6, 1.0, 1.0]),
      part(capsule(0.042, 0.03, 14), SKIN, [0, -0.19, 0.002], [0, 0, 0], [0.58, 1, 1.04]),
      part(capsule(0.017, 0.03, 10), SKIN, [-s * 0.004, -0.152, 0.058], [-1.0, 0, 0]),
    ]), M.skin);
    const Q = () => new THREE.Quaternion();
    return { s, sh, el, tw, restSh: Q(), restEl: Q(), restTw: -s * 1.25, relaxSh: Q(), relaxEl: Q(), baseSh: Q(), baseEl: Q(), baseTw: 0 };
  });
  // Okutulan ürün: sağ elin avucunda, yalnızca okuturken görünür (karton kutu, beyaz etiket)
  const item = add(arms[0].tw, merge([
    part(new RoundedBoxGeometry(0.048, 0.076, 0.066, 2, 0.006), '#cda57c', [0.05, -0.172, 0.004]),
    part(new THREE.BoxGeometry(0.0505, 0.03, 0.0685), '#ffffff', [0.05, -0.176, 0.004]),
    part(new THREE.BoxGeometry(0.051, 0.007, 0.069), acc, [0.05, -0.157, 0.004]),
  ]), M.cloth);
  item.visible = false;

  // Dinlenme: eller tezgâhın üstünde; gövde tezgâhtan çok dönünce kollar yanlara iner
  arms.forEach(a => {
    reach(new THREE.Vector3(-a.s * 0.05, -0.13, 0.27), new THREE.Vector3(a.s * 0.6, -0.3, -0.7).normalize(), a.restSh, a.restEl);
    reach(new THREE.Vector3(a.s * 0.035, -0.315, 0.04), new THREE.Vector3(a.s * 0.2, 0, -1).normalize(), a.relaxSh, a.relaxEl);
    a.sh.quaternion.copy(a.restSh);
    a.el.quaternion.copy(a.restEl);
    a.tw.rotation.y = a.restTw;
  });

  /* ---------- Baş ---------- */
  const head = new THREE.Group();
  head.position.y = NECK_Y - TY;
  head.rotation.order = 'YXZ';
  torso.add(head);
  add(head, merge([
    part(sph(HR, 36, 26), SKIN, [0, HC, 0], [0, 0, 0], HS),
    part(new THREE.CylinderGeometry(0.05, 0.055, 0.13, 16), SKIN, [0, 0.005, -0.008]),
    ...[-1, 1].flatMap(s => [
      part(sph(0.046, 16, 12), SKIN, [s * 0.197, HC - 0.03, 0.002], [0, -s * 0.3, 0], [0.42, 0.86, 0.62]),
      part(sph(0.028, 12, 8), SKIN_D, [s * 0.211, HC - 0.03, 0.006], [0, -s * 0.3, 0], [0.24, 0.66, 0.42]),
      onFace(sph(0.032, 16, 8), BLUSH, s * 0.112, -0.07, { s: [1, 0.62, 0.14], lift: -0.0005 }),
    ]),
    onFace(sph(0.018, 14, 10), SKIN_D, 0, -0.058, { s: [1.2, 0.85, 0.75], lift: -0.006 }),
  ]), M.skin);

  // Saç (arkası ve yanları) + perçem, kasket: aynı malzeme, tek çizim
  const capM = new THREE.Matrix4().compose(new THREE.Vector3(0, HC + 0.08, 0.008), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.2, 0, 0)), new THREE.Vector3(1, 1, 1));
  const seam = mixHex(acc, deep, 0.55);
  const capParts = [
    part(new THREE.SphereGeometry(CR, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2 + 0.06), acc, [0, 0, 0], [0, 0, 0], [1, CAP_SY, 1]),
    part(sph(0.017, 12, 8), deep, [0, CR * CAP_SY - 0.002, 0], [0, 0, 0], [1, 0.55, 1]),
    ...[1, 2, 3, 4, 5].map(i => {
      const g = new THREE.TorusGeometry(CR + 0.0004, 0.0026, 4, 12, Math.PI / 2 + 0.06);
      g.rotateZ(-0.06);
      g.scale(1, CAP_SY, 1);
      g.rotateY((i * Math.PI) / 3 - Math.PI / 2);
      return paint(g, seam);
    }),
    paint(visorGeo(), deep),
  ];
  capParts.forEach(g => g.applyMatrix4(capM));
  add(head, merge([
    paint(hairGeo(), HAIR),
    ...capParts,
  ]), M.cloth);

  // Kasket önündeki ad
  const tex = new THREE.CanvasTexture(capText(name));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  const front = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const frontG = new THREE.SphereGeometry(CR + 0.0016, 36, 12, Math.PI / 2 - 0.82, 1.64, 0.52, 0.98);
  frontG.scale(1, CAP_SY, 1);
  frontG.applyMatrix4(capM);
  add(head, frontG, front);

  // Gözler (kırpılır): koyu oval, iki beyaz parıltı
  const eyeG = merge([-1, 1].flatMap(s => [
    onFace(sph(0.03, 16, 12), EYE, s * 0.077, EYE_DY, { s: [0.8, 1.22, 0.36], lift: -0.002 }),
    onFace(sph(0.0095, 10, 8), '#ffffff', s * 0.077 - 0.01, EYE_DY + 0.017, { s: [1, 1, 0.4], lift: 0.0072 }),
    onFace(sph(0.0048, 8, 6), '#ffffff', s * 0.077 + 0.009, EYE_DY - 0.015, { s: [1, 1, 0.4], lift: 0.0062 }),
  ]));
  eyeG.translate(0, -(HC + EYE_DY), 0);
  const eyes = add(head, eyeG, M.gloss);
  eyes.position.y = HC + EYE_DY;

  // Kaşlar (konuşurken hafif kalkar)
  const browG = merge([-1, 1].map(s => {
    const g = new THREE.TorusGeometry(0.025, 0.0074, 6, 14, 1.45);
    g.rotateZ(Math.PI / 2 - 0.75);
    return onFace(g, HAIR, s * 0.08, BROW_DY, { rz: -s * 0.14, lift: 0.002, s: [1, 0.8, 0.5] });
  }));
  browG.translate(0, -(HC + BROW_DY), 0);
  const brows = add(head, browG, M.skin);
  brows.position.y = HC + BROW_DY;

  // Ağız: kapalıyken gülümseme, konuşurken açılıp kapanan "D"
  const smileG = new THREE.TorusGeometry(0.026, 0.0062, 6, 18, 2.1);
  smileG.rotateZ(-Math.PI / 2 - 1.05);
  const smile = add(head, onFace(smileG, MOUTH, 0, MOUTH_DY + 0.004, { lift: 0.0005, s: [1, 1, 0.6] }), M.gloss);
  const ms = new THREE.Shape();
  ms.moveTo(-0.025, 0.003);
  ms.quadraticCurveTo(0, -0.004, 0.025, 0.003);
  ms.bezierCurveTo(0.023, -0.036, -0.023, -0.036, -0.025, 0.003);
  const ts = new THREE.Shape();
  ts.absellipse(0, -0.021, 0.013, 0.0075, 0, Math.PI * 2, false, 0);
  const bend = (g, z0) => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, z0 - (p.getX(i) ** 2 + p.getY(i) ** 2) / (2 * HR));
    return g;
  };
  const openG = merge([
    onFace(bend(new THREE.ShapeGeometry(ms, 12), 0), MOUTH, 0, MOUTH_DY, { lift: 0.0018 }),
    onFace(bend(new THREE.ShapeGeometry(ts, 12), 0.0006), TONGUE, 0, MOUTH_DY, { lift: 0.0018 }),
  ]);
  openG.translate(0, -(HC + MOUTH_DY), 0);
  const mouth = add(head, openG, M.gloss);
  mouth.position.y = HC + MOUTH_DY;
  mouth.visible = false;

  /* ---------- Konuşma balonu: kameraya döner, açılıp kapanır; tıklamayı yakalamaz ---------- */
  const bubbleMat = new THREE.SpriteMaterial({ transparent: true, opacity: 0, toneMapped: false, depthWrite: false });
  const bubble = new THREE.Sprite(bubbleMat);
  bubble.scale.set(0.82, 0.256, 1);
  bubble.position.set(0, 1.98, 0);
  bubble.visible = false;
  bubble.raycast = () => {};
  root.add(bubble);
  const bubbles = new Map();
  const bubbleTex = (text) => {
    if (!bubbles.has(text)) {
      const t = new THREE.CanvasTexture(bubbleCanvas(text));
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = aniso;
      bubbles.set(text, t);
    }
    return bubbles.get(text);
  };

  const st = {
    t: Math.random() * 10, bodyYaw: 0, headYaw: 0, headPitch: 0, blinkIn: 2.5, blink: 0, brow: 0, relax: 0,
    wave: 0, waveCd: 0, waveNew: false, waveArm: 1, say: 0, talk: 0, hello: false, prevD: Infinity, scan: 0, scanCd: 4,
    lean: 0, handW: 0,
  };
  // Kasa gösterisi (kasa.js): sağ el verilen noktaya uzanır, baş bakılan şeye döner, gövde tezgâha eğilir
  const show = { on: false, hand: null, w: 0, look: null };
  const _hw = new THREE.Vector3();
  const v = new THREE.Vector3();
  const qA = new THREE.Quaternion();
  const qB = new THREE.Quaternion();
  const eA = new THREE.Euler();
  const tgt = new THREE.Vector3();
  const pole = new THREE.Vector3(-0.6, -0.4, -0.7).normalize();

  /** Konuşma balonu + el sallama */
  const greet = (text, { wave = true } = {}) => {
    if (text) {
      bubbleMat.map = bubbleTex(text);
      bubbleMat.needsUpdate = true;
      st.say = 3.2;
      st.talk = clamp(text.length * 0.075, 0.8, 1.9);
      bubble.visible = true;
    }
    if (wave) { st.wave = WAVE; st.waveCd = 18; st.waveNew = true; }
  };

  /**
   * Her kare: oyuncuya dön, göz kırp, nefes al; yaklaşınca selamla, arabada ürün varken arada bir ürün okut.
   * p: { x, z, eye, reduced, items } (oyuncunun dünya konumu)
   */
  const update = (dt, p) => {
    st.t += dt;
    const calm = p.reduced;
    root.updateWorldMatrix(true, false);
    v.set(p.x, p.eye, p.z);
    root.worldToLocal(v);
    const d = Math.hypot(v.x, v.z);
    const seen = d < 11;
    const total = seen ? clamp(Math.atan2(v.x, v.z), -2.2, 2.2) : 0;
    const bodyTo = clamp(total * 0.55, -1.3, 1.3);
    let headTo = seen ? clamp(total - st.bodyYaw, -0.75, 0.75) : (calm ? 0 : Math.sin(st.t * 0.31) * 0.25);
    let pitchTo = seen ? clamp(-Math.atan2(v.y - EYE_Y, Math.max(0.6, d)) * 0.7, -0.2, 0.12) : 0.05;

    // Selam: ilk yaklaşmada "Hoş geldiniz", sonra arada bir el sallama (kasa gösterisinde sözler ekranda yazılır)
    st.waveCd = Math.max(0, st.waveCd - dt);
    if (show.on) st.hello = true;
    else if (d < 6.5 && st.prevD >= 6.5) {
      if (!st.hello) { st.hello = true; greet('Hoş geldiniz!'); }
      else if (!st.waveCd) greet(p.items > 0 ? 'Kasa burada, buyurun' : '', { wave: true });
    }
    st.prevD = d;

    // Ürün okutma: arabada ürün varken, müşteri yakındayken arada bir; selam gelirse yarıda bırakır
    st.scanCd = Math.max(0, st.scanCd - dt);
    if (!calm && !show.on && p.items > 0 && d < 4.2 && !st.scan && !st.scanCd && !st.say && !st.wave) {
      st.scan = SCAN;
      st.scanCd = 7 + Math.random() * 5;
    }
    if (st.scan && (st.wave || st.say)) st.scan = Math.min(st.scan, 0.3);
    st.scan = Math.max(0, st.scan - dt);
    const k = SCAN - st.scan;
    const ws = st.scan ? ease(Math.min(1, k / 0.4, st.scan / 0.4)) : 0;
    if (ws) {
      const glance = smoothstep(k, 2.0, 2.25) * (1 - smoothstep(k, 2.6, 2.85));
      headTo = lerp(headTo, lerp(-0.12, -0.42, glance), ws);
      pitchTo = lerp(pitchTo, lerp(0.4, 0.06, glance), ws);
    }
    if (show.on && show.look) {
      _hw.copy(show.look);
      root.worldToLocal(_hw);
      headTo = clamp(Math.atan2(_hw.x, _hw.z) - st.bodyYaw, -0.8, 0.8);
      pitchTo = clamp(-Math.atan2(_hw.y - EYE_Y, Math.max(0.3, Math.hypot(_hw.x, _hw.z))) * 0.6, -0.2, 0.26); // yüzü görünsün
    }

    st.bodyYaw += ((show.on ? clamp(bodyTo, -0.35, 0.35) : bodyTo) - st.bodyYaw) * Math.min(1, dt * 1.6);
    st.headYaw += (headTo - st.headYaw) * Math.min(1, dt * (calm ? 3 : show.on ? 8 : 4.5));
    st.headPitch += (pitchTo - st.headPitch) * Math.min(1, dt * (show.on ? 7 : 4));
    body.rotation.y = st.bodyYaw;
    // Okuturken tezgâha doğru hafifçe eğilir (kol uzanabilsin)
    st.lean += ((show.on && show.w > 0 ? 0.13 * show.w : 0) - st.lean) * Math.min(1, dt * 5);
    body.rotation.x = st.lean;

    // El sallama: müşteriye yakın taraftaki üst kol yana açılır, ön kol dik kalkıp sallanır; baş o yana eğilir
    if (st.waveNew) { st.waveNew = false; st.waveArm = total < -0.35 ? 0 : 1; }
    st.wave = Math.max(0, st.wave - dt);
    const w = calm ? 0 : ease(clamp(Math.min(st.wave * 3.2, (WAVE - st.wave) * 4), 0, 1));
    const W = arms[st.waveArm];
    head.rotation.set(st.headPitch, st.headYaw, (calm ? 0 : Math.sin(st.t * 0.9) * 0.03) + w * W.s * 0.09);
    body.rotation.z = calm ? 0 : Math.sin(st.t * 0.6) * 0.008 - w * W.s * 0.015;

    st.relax += (smoothstep(Math.abs(st.bodyYaw), 0.45, 1.0) - st.relax) * Math.min(1, dt * 3);
    arms.forEach(a => {
      a.baseSh.slerpQuaternions(a.restSh, a.relaxSh, st.relax);
      a.baseEl.slerpQuaternions(a.restEl, a.relaxEl, st.relax);
      a.baseTw = lerp(a.restTw, 0, st.relax);
      a.sh.quaternion.copy(a.baseSh);
      a.el.quaternion.copy(a.baseEl);
      a.tw.rotation.y = a.baseTw;
    });
    if (w) {
      qA.setFromEuler(eA.set(-0.3, 0, W.s * 1.98));
      qB.setFromEuler(eA.set(0, 0, W.s * (1.16 + Math.sin(st.t * 9.5) * 0.42)));
      W.sh.quaternion.slerpQuaternions(W.baseSh, qA, w);
      W.el.quaternion.slerpQuaternions(W.baseEl, qB, w);
      W.tw.rotation.y = lerp(W.baseTw, (W.s * Math.PI) / 2, w);
    }

    // Okutma: sağ el ürünü tezgâhın üstünde, gövdenin önünden iki kez geçirir
    const Rt = arms[0];
    if (ws && !(w && W === Rt)) {
      const sweep = 0.5 - 0.5 * Math.cos(Math.PI * 2 * clamp((k - 0.4) / 0.85, 0, 2));
      tgt.set(0.05 + sweep * 0.13, -0.072 + Math.sin(sweep * Math.PI) * 0.02, 0.31);
      reach(tgt, pole, qA, qB);
      Rt.sh.quaternion.slerpQuaternions(Rt.baseSh, qA, ws);
      Rt.el.quaternion.slerpQuaternions(Rt.baseEl, qB, ws);
    }
    item.visible = ws > 0.05 && !(w && W === Rt);
    item.scale.setScalar(Math.max(0.01, ws));
    // Kasa gösterisi: sağ el ürüne uzanır, onu okuyucunun üstünden geçirir
    st.handW += ((show.on && show.hand ? show.w : 0) - st.handW) * Math.min(1, dt * 12);
    if (st.handW > 0.002 && !(w && W === Rt)) {
      if (show.hand) {
        body.updateMatrixWorld(true);
        _hw.copy(show.hand);
        torso.worldToLocal(_hw);
        tgt.copy(_hw).sub(Rt.sh.position);
      }
      reach(tgt, pole, qA, qB);
      Rt.sh.quaternion.slerpQuaternions(Rt.baseSh, qA, st.handW);
      Rt.el.quaternion.slerpQuaternions(Rt.baseEl, qB, st.handW);
    }

    // Nefes ve göz kırpma
    torso.scale.set(1, 1 + (calm ? 0 : Math.sin(st.t * 1.7) * 0.009), 1);
    st.blinkIn -= dt;
    if (st.blinkIn <= 0) { st.blink = 0.15; st.blinkIn = 2.2 + Math.random() * 3.2; }
    st.blink = Math.max(0, st.blink - dt);
    eyes.scale.y = st.blink > 0 ? 0.12 : 1;

    // Konuşurken ağız açılıp kapanır, kaşlar hafif kalkar
    st.talk = Math.max(0, st.talk - dt);
    const open = st.talk > 0 ? (calm ? 0.6 : 0.35 + 0.65 * Math.abs(Math.sin(st.t * 12)) * (0.7 + 0.3 * Math.sin(st.t * 4.7))) : 0;
    mouth.visible = open > 0;
    smile.visible = !mouth.visible;
    mouth.scale.y = Math.max(0.3, open);
    st.brow += ((st.say > 0 || w > 0 || (show.on && st.talk > 0) ? 1 : 0) - st.brow) * Math.min(1, dt * 6);
    brows.position.y = HC + BROW_DY + st.brow * 0.008;

    // Konuşma balonu: hafif büyüyerek açılır, süresi bitince söner
    if (st.say > 0 || bubbleMat.opacity > 0) {
      st.say = Math.max(0, st.say - dt);
      const to = st.say > 0 ? 1 : 0;
      bubbleMat.opacity += (to - bubbleMat.opacity) * Math.min(1, dt * 8);
      if (bubbleMat.opacity < 0.02 && !to) { bubbleMat.opacity = 0; bubble.visible = false; }
      const s = 0.9 + bubbleMat.opacity * 0.1;
      bubble.scale.set(0.82 * s, 0.256 * s, 1);
      bubble.position.y = 1.98 + (calm ? 0 : Math.sin(st.t * 2.4) * 0.01);
    }
  };

  const dispose = () => { bubbles.forEach(t => t.dispose()); bubbles.clear(); };

  /** Kasa gösterisini aç/kapa: balon söner, rastgele okutma durur */
  const setShow = (on) => {
    show.on = on;
    show.hand = null;
    show.look = null;
    show.w = 0;
    if (on) { st.scan = 0; st.say = Math.min(st.say, 0.2); }
  };
  /** Sağ el bu noktaya uzansın (dünya konumu; null: dinlenir), w: ağırlık 0-1 */
  const reachTo = (pos, wgt = 1) => { show.hand = pos; show.w = pos ? wgt : 0; };
  /** Baş bu noktaya baksın (dünya konumu; null: müşteriye) */
  const lookAt = (pos) => { show.look = pos; };
  /** Balonsuz konuşma: ağız sec saniye oynar (söz ekranda yazılı) */
  const speak = (sec) => { st.talk = clamp(sec, 0.5, 2.4); };
  /** Başın üstü (dünya): ekrandaki konuşma balonu buraya bağlanır */
  const headTop = (out) => head.localToWorld(out.set(0, HC + HR + 0.12, 0));

  return { root, update, greet, dispose, setShow, reachTo, lookAt, speak, headTop };
}
