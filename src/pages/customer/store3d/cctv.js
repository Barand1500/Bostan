import * as THREE from 'three';
import { DIM } from './layout';
import { C, FONT, makeCanvas, rr } from './art';
import { canvasTex, mergeAll, quad } from './world';

/*
 * Güvenlik kameraları: Canlı Pano'nun kameraları mağazada gerçekten durur, müşteri de görür.
 * Plan (cctvPlan, saf hesap): Canlı Pano'nun dört sabit kamerası (watchCams). Takipteki kişiyi gösteren tavan kubbesi
 * (watch.js) sanaldır, modeli çizilmez: tavan sade kalsın.
 * Model (buildCctv): sabit kamera tavandan sarkan çubukta (dış cephedeki direğin ucunda) dönebilen bir kafa. Örneklenmiş
 * (instanced) çizilir. Pano'da kafalar kameranın baktığı yöne döner; bir görüntü çizilirken o kameranın kendisi gizlenir.
 * Girişte "Bu alan kamera ile izlenmektedir" levhası. Yalnız Canlı Mağaza açıkken kurulur (yönetici gerçekten izleyebilir).
 */

export const H_MARKET = DIM.CEIL - 0.5;   // sabit kameranın merceği: tavanın altı, reyon tabelaları (3,2 m) aşağıda
export const H_OUT = 3.8;                  // dış cephe kamerası (meydandaki direğin ucu)
export const H_STREET = 5.4;
export const FOV = 80;
const PIVOT = 0.075;                       // kafanın dönme noktası merceğin bu kadar üstünde
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const face = (x, z, tx, tz) => Math.atan2(-(tx - x), -(tz - z));

/**
 * Plana göre sabit kameralar: { id, n, label, x, y, z, out, home: { yaw, pitch, fov } }.
 * Yerler denenerek seçildi: kamera tabela ve logoların dibinde kalmaz, kişiler görüntünün ortasında olur.
 */
export function watchCams(layout, plan) {
  const b = layout.bounds;
  const k = layout.checkout;
  const street = !!layout.street;
  const out = [];
  const inX = (x) => clamp(x, b.minX + 0.5, b.maxX - 0.5);
  const inZ = (z) => clamp(z, b.minZ + 0.5, -0.5);
  const add = (id, label, x, z, tx, ty, tz, { y = street ? H_STREET : H_MARKET, fov = FOV, outside = false } = {}) => {
    const yaw = face(x, z, tx, tz);
    const pitch = Math.atan2(ty - y, Math.hypot(tx - x, tz - z));
    out.push({ id, n: out.length + 1, label, x, y, z, out: outside, home: { yaw, pitch, fov }, yaw, pitch, fov });
  };
  const depth = -b.minZ;
  if (street) {
    // Çarşı: giriş kemerinin üstünden sokağa, tezgahların arasından, arka meydandan ve kasadan
    add('giris', 'Giriş', 0, -0.8, 0, 0.4, -Math.min(14, depth * 0.45));
    add('reyon', 'Tezgahlar', b.minX + 1.2, -depth * 0.32, b.maxX * 0.2, 0, -depth * 0.72);
    add('arka', 'Arka Sokak', b.maxX - 1.2, b.minZ + 1.5, b.minX * 0.25, 0, b.minZ + depth * 0.4);
    add('kasa', 'Kasa', k.x - 2.6, k.z + 3.4, k.x, 0.9, k.z);
    return out;
  }
  // Giriş: dış cephede kapının çaprazı; gelenler kapıya yürürken, çıkanlar dışarı çıkarken görünür
  add('giris', 'Giriş', -3.5, 6.5, 0.6, 0.6, -1.5, { y: H_OUT, outside: true });
  // Reyonlar: kapının üstünden mağazanın derinine; koridorlar, kasa ve ada bir arada
  add('reyon', 'Reyonlar', inX(-3), -0.7, 2, 0.6, -10);
  // Fırsat Köşesi (giriş adası); yoksa arka köşeden mağazanın gerisi
  const isl = plan?.island;
  if (isl) add('firsat', 'Fırsat Köşesi', inX(isl.x - 3), inZ(isl.z + 2.5), isl.x, 0.7, isl.z);
  else add('arka', 'Arka Koridor', b.maxX - 0.6, b.minZ + 0.6, 0, 0, Math.max(b.minZ * 0.3, -12));
  // Kasa: kasanın yanından; kasiyer, sıradaki müşteri ve kapı
  add('kasa', 'Kasa', inX(k.x + 3), inZ(k.z - 2.5), k.x - 0.3, 0.9, k.z + 0.3);
  return out;
}

/** Mağazanın kamera planı ve dış kamera direğinin çarpışma kutusu (yürürken direğin içinden geçilmesin) */
export function cctvPlan(layout, plan) {
  const fixed = watchCams(layout, plan);
  const solids = [];
  for (const c of fixed) {
    if (!c.out) continue;
    c.post = { x: c.x + Math.sin(c.home.yaw) * 0.42, z: c.z + Math.cos(c.home.yaw) * 0.42 };
    solids.push({ x0: c.post.x - 0.12, x1: c.post.x + 0.12, z0: c.post.z - 0.12, z1: c.post.z + 0.12, kind: 'post' });
  }
  return { fixed, solids };
}

/* ---------- Model ---------- */

const cylY = (r0, r1, h, y, seg = 20) => new THREE.CylinderGeometry(r0, r1, h, seg).translate(0, y, 0);
const cylZ = (r, len, y, z, seg = 20) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2).translate(0, y, z);
const ball = (r, x, y, z) => new THREE.SphereGeometry(r, 10, 8).translate(x, y, z);

/** Sabit kameranın kafası (dönme noktası başlangıçta, mercek -z yönünde): gövde, güneşlik, cam, ışık */
function headParts() {
  const y = -PIVOT;
  return {
    white: mergeAll([
      ball(0.026, 0, 0, 0),
      cylY(0.011, 0.011, 0.04, -0.02, 8),
      cylZ(0.052, 0.3, y, -0.04),
      new THREE.BoxGeometry(0.128, 0.008, 0.34).translate(0, y + 0.058, -0.075),
      cylZ(0.055, 0.016, y, -0.19),
    ]),
    glass: cylZ(0.045, 0.006, y, -0.2),
    led: ball(0.0055, 0.035, y - 0.035, -0.199).scale(1, 1, 0.6),
  };
}

/** Sabit kameranın askısı: içeride tavandan inen çubuk, dışarıda meydandaki direk ve kolu */
function mountOf(c) {
  const top = c.y + PIVOT;
  if (!c.post) {
    return [
      cylY(0.07, 0.07, 0.022, DIM.CEIL - 0.011, 20).translate(c.x, 0, c.z),
      cylY(0.014, 0.014, DIM.CEIL - top, (DIM.CEIL + top) / 2, 10).translate(c.x, 0, c.z),
    ];
  }
  const { x, z } = c.post;
  const ph = top + 0.16;
  const arm = Math.hypot(c.x - x, c.z - z);
  const armG = new THREE.CylinderGeometry(0.022, 0.022, arm, 10).rotateZ(Math.PI / 2)
    .rotateY(-Math.atan2(c.z - z, c.x - x)).translate((x + c.x) / 2, ph, (z + c.z) / 2);
  return [
    cylY(0.16, 0.18, 0.08, 0.04, 20).translate(x, 0, z),
    cylY(0.045, 0.055, ph, ph / 2, 14).translate(x, 0, z),
    ball(0.05, x, ph, z),
    armG,
    cylY(0.016, 0.016, 0.16, top + 0.08, 10).translate(c.x, 0, c.z),
  ];
}

/** "Bu alan kamera ile izlenmektedir" levhası (girişte, kapının sağ ayağında) */
function signCanvas() {
  const W = 380;
  const H = 500;
  const c = makeCanvas(W, H);
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  rr(x, 0, 0, W, H, 26);
  x.fill();
  x.strokeStyle = C.line;
  x.lineWidth = 4;
  rr(x, 2, 2, W - 4, H - 4, 24);
  x.stroke();
  // Simge: indigo kare içinde beyaz kamera
  const s = 150;
  const sx = (W - s) / 2;
  const sy = 44;
  x.fillStyle = C.acc;
  rr(x, sx, sy, s, s, 30);
  x.fill();
  x.save();
  x.translate(W / 2 + 4, sy + s / 2 + 4);
  x.fillStyle = '#fff';
  x.strokeStyle = '#fff';
  x.lineCap = 'round';
  x.lineWidth = 9;
  x.beginPath(); x.moveTo(26, -8); x.lineTo(44, 22); x.lineTo(44, 40); x.stroke();          // askı
  x.rotate(-0.32);
  rr(x, -50, -32, 84, 42, 12); x.fill();                                                    // gövde
  rr(x, -62, -38, 70, 10, 5); x.fill();                                                     // güneşlik
  x.fillStyle = C.acc;
  x.beginPath(); x.arc(-34, -11, 8, 0, Math.PI * 2); x.fill();                              // mercek
  x.restore();
  x.fillStyle = C.ink;
  x.textAlign = 'center';
  x.textBaseline = 'alphabetic';
  x.font = `800 44px ${FONT}`;
  ['Bu alan', 'kamera ile', 'izlenmektedir'].forEach((t, i) => x.fillText(t, W / 2, 262 + i * 54));
  x.fillStyle = C.mute;
  x.font = `600 25px ${FONT}`;
  x.fillText('Güvenliğiniz için', W / 2, 456);
  return c;
}

/**
 * Kameraları sahneye kurar. Dönen: { group, aim(i, yaw, pitch), view(f), dispose() }.
 * view(f): f sıradaki sabit kameranın kafası gizlenir (-1: hiçbiri); Pano her görüntüden önce çağırır.
 */
export function buildCctv(camPlan, { mobile = false } = {}) {
  const { fixed } = camPlan;
  const group = new THREE.Group();
  group.name = 'cctv';
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f4f9, roughness: 0.42, metalness: 0.05 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x131826, roughness: 0.06, metalness: 0.35, envMapIntensity: 1.5 });
  const led = new THREE.MeshBasicMaterial({ color: 0x3cc48f, toneMapped: false });
  const mats = { white, glass, led };
  const inst = [];
  const make = (parts, n) => Object.entries(parts).map(([k, g]) => {
    const m = new THREE.InstancedMesh(g, mats[k], Math.max(1, n));
    m.count = n;
    m.raycast = () => {};
    group.add(m);
    inst.push(m);
    return m;
  });
  const heads = make(headParts(), fixed.length);
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler(0, 0, 0, 'YXZ');
  const _p = new THREE.Vector3();
  const ONE = new THREE.Vector3(1, 1, 1);
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const headMat = fixed.map(() => new THREE.Matrix4());
  const aims = fixed.map(() => [NaN, NaN]);

  function aim(i, yaw, pitch) {
    const a = aims[i];
    if (!a || (Math.abs(a[0] - yaw) < 1e-4 && Math.abs(a[1] - pitch) < 1e-4)) return;
    a[0] = yaw;
    a[1] = pitch;
    const c = fixed[i];
    _e.set(pitch, yaw, 0);
    _q.setFromEuler(_e);
    headMat[i].compose(_p.set(c.x, c.y + PIVOT, c.z), _q, ONE);
    if (hf !== i) heads.forEach(m => { m.setMatrixAt(i, headMat[i]); m.instanceMatrix.needsUpdate = true; });
  }

  let hf = -1;
  fixed.forEach((c, i) => aim(i, c.home.yaw, c.home.pitch));

  function view(f = -1) {
    if (f === hf) return;
    if (hf >= 0) heads.forEach(m => m.setMatrixAt(hf, headMat[hf]));
    if (f >= 0 && f < fixed.length) heads.forEach(m => m.setMatrixAt(f, ZERO));
    hf = f;
    heads.forEach(m => { m.instanceMatrix.needsUpdate = true; });
  }

  // Askılar ve direk duruktur: tek parça
  const mounts = fixed.flatMap(mountOf);
  if (mounts.length) group.add(new THREE.Mesh(mergeAll(mounts), white));
  // Kafaların yeri mağazaya dağılır; görünürlük denetimi örneklerin toplamına göre
  inst.forEach(m => { m.computeBoundingSphere(); });

  // Girişte levha: kapının sağ ayağının dış yüzünde, göz hizasında; kapı kenarındaki süslerden (girland) uzakta
  const px = DIM.DOOR_W / 2 + 0.42;
  const sign = new THREE.Group();
  const sw = 0.32;
  const sh = sw * (500 / 380);
  const tex = canvasTex(signCanvas(), { aniso: mobile ? 2 : 8, once: true });
  sign.add(new THREE.Mesh(new THREE.BoxGeometry(sw + 0.02, sh + 0.02, 0.012).translate(px, 1.52, 0.306), new THREE.MeshStandardMaterial({ color: 0xdfe3ee, roughness: 0.6 })));
  sign.add(new THREE.Mesh(quad(px, 1.52, 0.313, 0, 1, sw, sh), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })));
  group.add(sign);

  return {
    group,
    aim,
    view,
    dispose() { inst.forEach(m => m.dispose()); },
  };
}
