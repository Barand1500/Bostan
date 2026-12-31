import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/*
 * Gezen müşterilerin bedenleri: kasiyerle aynı aileden (büyük kafalı, yumuşak renkli), model dosyası yok.
 * Her müşteri tek SkinnedMesh: parçalar köşe rengiyle tek geometride; her köşe tek bir kemiğe bağlı (katı deri),
 * böylece kişi başına tek çizim çağrısı. Malzeme bütün müşterilerde ortak.
 * Kemikler: kök, kalça, gövde, baş, iki kol, iki bacak; gözler (kırpma), ağız ve gülüş (konuşma),
 * iki elde raftan alınan ürün, sepet/araba dolusu.
 * Yerel eksen: zemin y = 0, yüz +z yönüne bakar; +x kişinin sol yanı.
 * Yılbaşı (xmas.js): spec.wear ile Noel şapkası, cüce şapkası, geyik boynuzu ya da atkı; spec.horn ile çocuğun
 * ağzında kaynana zırlatan (iki ek kemik: açılan kâğıt ve kıvrık hali); spec.santa ile Noel Baba (sakal, göbek, kemer).
 */

export const BN = { root: 0, hips: 1, torso: 2, head: 3, armL: 4, armR: 5, legL: 6, legR: 7, eyes: 8, mouth: 9, smile: 10, heldL: 11, heldR: 12, fill: 13, horn: 14, curl: 15 };

const HIP = 0.58;
const LEG_X = 0.082;
const WAIST = 0.6;
const NECK = 1.1;
export const SH_Y = 1.04;
const SH_X = 0.205;
export const ARM = 0.38;
const TZ = 0.8;          // gövde kesiti: derinlik / genişlik
const EYE_DY = -0.02;
const MOUTH_DY = -0.098;
const INK = '#1d1f31';
const MOUTH = '#7a2d36';
const BLUSH = '#f4a08f';
const KRAFT = '#c9a27a';
const METAL = '#dfe4ee';
const ACC = '#4f63e0';
const ACC_D = '#2f3fb8';
const XRED = '#c8323a';
const FUR = '#fbfaf6';
const GOLD = '#e7b24a';

// Gövde, kalça, etek profilleri: [yarıçap, yükseklik]
// Üst giysinin ucu kalçanın üstüne biner (yürürken dişli kesişme görünmesin)
const TORSO = [[0.001, 0.548], [0.17, 0.55], [0.202, 0.572], [0.2, 0.62], [0.196, 0.7], [0.192, 0.82], [0.182, 0.92], [0.165, 0.99], [0.14, 1.05], [0.1, 1.09], [0.055, 1.11]];
const OVER = [[0.222, 0.5], [0.215, 0.56], [0.211, 0.62], [0.204, 0.7], [0.198, 0.82], [0.188, 0.92], [0.171, 0.99], [0.146, 1.05], [0.107, 1.09], [0.07, 1.107]];
const HIPS = [[0.001, 0.5], [0.16, 0.5], [0.186, 0.54], [0.19, 0.6], [0.175, 0.64], [0.001, 0.645]];
const SKIRT = [[0.18, 0.66], [0.2, 0.56], [0.235, 0.42], [0.255, 0.3], [0.001, 0.3]];
const SKIRT_LONG = [[0.18, 0.66], [0.2, 0.56], [0.235, 0.42], [0.26, 0.26], [0.275, 0.14], [0.001, 0.14]];
const DRAPE = [[0.06, 1.2], [0.1, 1.15], [0.16, 1.09], [0.212, 1.03], [0.236, 0.97], [0.242, 0.925], [0.2, 0.915]];

/*
 * Kadro: masaüstünde altı müşteri (biri çocuğuyla), telefonda üçü.
 * item: elde taşınan (sepet, kese kâğıdı, baston) ya da önde itilen (araba, el arabası)
 */
export const CAST = [
  { key: 'teyze', scale: 1.0, skin: '#efc6a6', hair: 'scarf', hairC: '#d9a3a8', top: '#f3ead8', over: '#9fb8a0', skirt: true, long: true, skirtC: '#46527e', legs: '#46527e', shoes: '#6b4a34', item: 'basket', side: 'R', itemC: ACC, vmax: 0.95 },
  { key: 'abi', scale: 1.07, skin: '#d9a27c', hair: 'short', hairC: '#2b211c', top: '#7f97c4', short: true, collar: '#f7f8fb', bottom: '#4a4e5c', shoes: '#f3f3f5', item: 'cart', vmax: 1.0 },
  { key: 'genc', scale: 0.98, skin: '#f2cdb0', hair: 'pony', hairC: '#8a5a35', tieC: '#e58f84', top: '#e3b75e', short: true, bottom: '#5a6f9e', shoes: '#f3f3f5', item: 'bag', side: 'L', vmax: 1.12 },
  { key: 'esnaf', scale: 1.05, skin: '#e1ab86', hair: 'flatcap', hairC: '#3b2a21', capC: '#6f6252', top: '#f1e6d2', over: '#7c7f5a', sleeve: '#f1e6d2', bottom: '#2f3a5c', shoes: '#5a4030', mustache: '#3b2a21', item: 'dolly', vmax: 0.92 },
  { key: 'anne', scale: 1.0, skin: '#e8b896', hair: 'bun', hairC: '#5a3a28', top: '#cf8a6a', bottom: '#c9b28f', shoes: '#f3f3f5', item: 'bag', side: 'R', hold: 'L', withKid: true, vmax: 0.8 },
  { key: 'dede', scale: 0.98, skin: '#eec4a4', hair: 'bald', hairC: '#dddbd5', top: '#f1e6d2', over: '#46527e', bottom: '#4a4e5c', shoes: '#6b4a34', glasses: true, mustache: '#ecebe8', brows: '#ecebe8', item: 'cane', side: 'R', hunch: 0.12, vmax: 0.6 },
];
export const KID = { key: 'cocuk', kid: true, scale: 0.7, skin: '#f0c8a8', hair: 'pigtails', hairC: '#3b2a21', tieC: '#e58f84', top: '#b9a8dc', short: true, skirt: true, skirtC: '#b9a8dc', legs: '#f3ead8', shoes: '#e58f84', hold: 'R' };

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

/** Ölçek → dönüş → konum */
function T(g, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  _m.compose(_p.set(p[0], p[1], p[2]), _q.setFromEuler(_e.set(r[0], r[1], r[2])), _s.set(s[0], s[1], s[2]));
  return g.applyMatrix4(_m);
}
const sph = (r, w = 10, h = 7) => new THREE.SphereGeometry(r, w, h);
const caps = (r, len, rad = 8) => new THREE.CapsuleGeometry(r, len, 2, rad);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r0, r1, h, seg = 8) => new THREE.CylinderGeometry(r0, r1, h, seg);
const disc = (r, seg = 10, a0 = 0, len = Math.PI * 2) => new THREE.CircleGeometry(r, seg, a0, len);
const lathe = (pts, seg = 12, a0 = 0, len = Math.PI * 2) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg, a0, len);
const mix = (a, b, t) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();

/** Köşe rengi ve kemik bağı ekler (dizinsiz, yalnız konum + normal kalır: birleştirmede öznitelikler aynı olsun) */
function prep(g, color, bone) {
  const geo = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const n = geo.attributes.position.count;
  _c.set(color);
  const col = new Float32Array(n * 3);
  const si = new Uint16Array(n * 4);
  const sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
    si[i * 4] = bone; sw[i * 4] = 1;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return geo;
}

/** Kolların duruşu (x: öne/arkaya, z: yana; sol kolda + dışarı, sağda − dışarı) */
function restOf(spec) {
  const r = { L: [0.03, 0.1], R: [0.03, -0.1] };
  const out = (s, x, o) => { r[s] = [x, s === 'L' ? o : -o]; };
  if (spec.item === 'basket' || spec.item === 'bag') out(spec.side, 0.04, spec.item === 'basket' ? 0.2 : 0.17);
  if (spec.item === 'cane') out(spec.side, -0.2, 0.08);
  if (spec.item === 'cart') { r.L = [-1.0, 0]; r.R = [-1.0, 0]; }
  if (spec.item === 'dolly') { r.L = [-0.85, 0]; r.R = [-0.85, 0]; }
  if (spec.hold && !spec.kid) out(spec.hold, 0.0, 0.32);
  if (spec.hold && spec.kid) out(spec.hold, 0.1, 1.2);
  if (spec.santa) { r.L = [0.08, 0.34]; r.R = [0.08, -0.34]; } // göbek: kollar yanda
  return r;
}

/** Kol sallanışı: elde eşya ya da el ele tutuşan kol az sallanır */
function swingOf(spec) {
  const s = { L: 0.42, R: 0.42 };
  if (spec.item === 'cart' || spec.item === 'dolly') { s.L = 0; s.R = 0; }
  if (spec.item === 'basket' || spec.item === 'bag') s[spec.side] = 0.12;
  if (spec.item === 'cane') s[spec.side] = 0.26;
  if (spec.hold) s[spec.hold] = 0.04;
  return s;
}

/**
 * Bir müşteri bedeni. Dönen: { mesh, bones, spec, rest, swing, top (baş üstü), reach ('L' | 'R' | null), front }
 */
export function buildFigure(spec, mat) {
  const kid = !!spec.kid;
  const hr = kid ? 0.243 : 0.215;
  const k = hr / 0.215;
  const HY = NECK + hr;                 // baş merkezi
  const parts = [];
  const add = (g, color, bone) => { parts.push(prep(g, color, bone)); };
  const rest = restOf(spec);
  const skinD = mix(spec.skin, '#b5715a', 0.22);

  /** Başın yüzeyine dik oturan parça: (x, y) baş merkezine göre */
  const face = (g, x, y, lift = 0) => {
    const z = Math.sqrt(Math.max(0, hr * hr - x * x - y * y));
    const n = new THREE.Vector3(x, y, z).normalize();
    const ax = new THREE.Vector3().crossVectors(UP, n).normalize();
    const ay = new THREE.Vector3().crossVectors(n, ax);
    _m.makeBasis(ax, ay, n).setPosition(n.x * (hr + lift), HY + n.y * (hr + lift), n.z * (hr + lift));
    return g.applyMatrix4(_m);
  };
  const dome = (r, th, tilt, w = 14, h = 6) => T(new THREE.SphereGeometry(r, w, h, 0, Math.PI * 2, 0, th), [0, HY, 0], [tilt, 0, 0]);
  const shell = (r, gap, th, tilt, w = 14, h = 7) => T(new THREE.SphereGeometry(r, w, h, Math.PI / 2 + gap / 2, Math.PI * 2 - gap, 0, th), [0, HY, 0], [tilt, 0, 0]);

  /* ---------- Bacaklar, ayakkabılar, kalça, etek ---------- */
  for (const s of [1, -1]) {
    const b = s > 0 ? BN.legL : BN.legR;
    add(T(caps(0.07, 0.34, 7), [s * LEG_X, HIP - 0.24, 0]), spec.skirt ? spec.legs : spec.bottom, b);
    add(T(sph(0.068, 9, 6), [s * LEG_X, 0.042, 0.035], [0, 0, 0], [1.02, 0.6, 1.5]), spec.shoes, b);
  }
  const bw = spec.belly || 1; // Noel Baba'nın göbeği
  add(T(lathe(HIPS, 12), [0, 0, 0], [0, 0, 0], [bw, 1, TZ * bw]), spec.skirt ? spec.skirtC : spec.bottom, BN.hips);
  if (spec.skirt) add(T(lathe(spec.long ? SKIRT_LONG : SKIRT, 14), [0, 0, 0], [0, 0, 0], [1, 1, 0.86]), spec.skirtC, BN.hips);

  /* ---------- Gövde: tişört ya da gömlek; üstünde hırka/yelek (önü açık) ---------- */
  add(T(lathe(TORSO, 14), [0, 0, 0], [0, 0, 0], [bw, 1, TZ * bw]), spec.top, BN.torso);
  if (spec.over) add(T(lathe(OVER, 12, 0.3, Math.PI * 2 - 0.6), [0, 0, 0], [0, 0, 0], [1, 1, TZ * 1.04]), spec.over, BN.torso);
  if (spec.hair === 'scarf') add(T(lathe(DRAPE, 10), [0, 0, 0], [0, 0, 0], [1, 1, 0.86]), spec.hairC, BN.torso);
  else add(T(new THREE.TorusGeometry(0.068, 0.017, 4, 12), [0, 1.105, 0.004], [Math.PI / 2, 0, 0], [1, 0.85, 1]), spec.collar || spec.top, BN.torso);

  /* ---------- Kollar: kol, el ---------- */
  for (const s of [1, -1]) {
    const b = s > 0 ? BN.armL : BN.armR;
    const x = s * SH_X;
    const sleeve = spec.sleeve || spec.over || spec.top;
    if (spec.short) {
      add(T(caps(0.058, 0.1, 10), [x, SH_Y - 0.06, 0]), sleeve, b);
      add(T(caps(0.045, 0.17, 7), [x, SH_Y - 0.22, 0]), spec.skin, b);
    } else add(T(caps(0.054, 0.25, 10), [x, SH_Y - 0.15, 0]), sleeve, b);
    add(T(sph(0.05, 8, 6), [x, SH_Y - ARM, 0.006], [0, 0, 0], [0.86, 1, 1]), spec.hand || spec.skin, b);
    if (spec.santa) add(T(new THREE.TorusGeometry(0.056, 0.022, 5, 12), [x, SH_Y - ARM + 0.075, 0], [Math.PI / 2, 0, 0]), FUR, b); // kürk yen
  }
  if (spec.santa) santaParts(add, bw);

  /* ---------- Baş: yüz, kulaklar, saç ---------- */
  add(T(cyl(0.048, 0.054, 0.1, 8), [0, NECK + 0.02, -0.005]), spec.skin, BN.head);
  add(T(sph(hr, 14, 10), [0, HY, 0]), spec.skin, BN.head);
  if (spec.hair !== 'scarf') {
    for (const s of [1, -1]) add(T(sph(0.045 * k, 7, 5), [s * hr * 0.97, HY - 0.02 * k, 0], [0, -s * 0.3, 0], [0.45, 0.8, 0.62]), spec.skin, BN.head);
  }
  add(face(T(sph(0.018 * k, 6, 4), [0, 0, 0], [0, 0, 0], [1.1, 0.85, 0.75]), 0, -0.05 * k, -0.006), skinD, BN.head);
  for (const s of [1, -1]) {
    add(face(T(disc(0.03 * k, 10), [0, 0, 0], [0, 0, 0], [1, 0.62, 1]), s * 0.112 * k, -0.066 * k, 0.0008), BLUSH, BN.head);
    add(face(T(disc(0.026 * k, 12), [0, 0, 0], [0, 0, 0], [0.8, 1.18, 1]), s * 0.072 * k, EYE_DY * k, 0.0012), INK, BN.eyes);
    add(face(disc(0.0095 * k, 6), s * 0.072 * k - 0.009 * k, (EYE_DY + 0.013) * k, 0.0026), '#ffffff', BN.eyes);
    add(face(disc(0.0048 * k, 6), s * 0.072 * k + 0.008 * k, (EYE_DY - 0.012) * k, 0.0026), '#ffffff', BN.eyes);
  }
  const sg = new THREE.TorusGeometry(0.024 * k, 0.0062 * k, 3, 8, 2.1);
  sg.rotateZ(-Math.PI / 2 - 1.05);
  add(face(sg, 0, MOUTH_DY * k + 0.004, 0.0006), MOUTH, BN.smile);
  add(face(disc(0.023 * k, 10, Math.PI, Math.PI), 0, MOUTH_DY * k + 0.006, 0.0012), MOUTH, BN.mouth);
  if (spec.glasses) {
    for (const s of [1, -1]) add(face(new THREE.TorusGeometry(0.036 * k, 0.0055, 4, 14), s * 0.072 * k, EYE_DY * k, 0.016), '#3b3f52', BN.head);
    add(face(box(0.036 * k, 0.006, 0.006), 0, (EYE_DY + 0.006) * k, 0.022), '#3b3f52', BN.head);
  }
  if (spec.mustache) for (const s of [1, -1]) add(face(T(sph(0.028 * k, 7, 4), [0, 0, 0], [0, 0, s * 0.3], [1.5, 0.55, 0.55]), s * 0.024 * k, -0.074 * k, 0.004), spec.mustache, BN.head);
  if (spec.brows) for (const s of [1, -1]) add(face(T(caps(0.009, 0.03, 5), [0, 0, 0], [0, 0, Math.PI / 2 + s * 0.18]), s * 0.076 * k, 0.046 * k, 0.004), spec.brows, BN.head);

  const H = spec.hairC;
  const hairParts = {
    short: () => [
      dome(hr * 1.07, 1.32, -0.38),
      T(sph(0.07 * k, 8, 5), [0, HY + hr * 0.8, hr * 0.4], [0.6, 0, 0], [1.5, 0.55, 0.9]),
    ],
    bob: () => [shell(hr * 1.08, 2.2, 1.92, -0.06), dome(hr * 1.085, 1.05, -0.22)],
    bun: () => [dome(hr * 1.07, 1.4, -0.34), T(sph(0.088 * k, 10, 7), [0, HY + hr * 0.74, -hr * 0.6])],
    pony: () => [dome(hr * 1.07, 1.4, -0.34), T(caps(0.052 * k, 0.12 * k, 7), [0, HY + hr * 0.05, -hr * 1.1], [0.5, 0, 0])],
    pigtails: () => [dome(hr * 1.07, 1.42, -0.3), ...[1, -1].map(s => T(sph(0.062 * k, 8, 6), [s * hr * 1.0, HY + hr * 0.02, -hr * 0.25], [0, 0, 0], [0.85, 1.2, 0.85]))],
    scarf: () => [shell(hr * 1.13, 1.55, 2.55, 0.02, 14, 8), dome(hr * 1.135, 1.0, 0.05, 14, 5)],
    flatcap: () => [dome(hr * 1.06, 1.3, -0.38, 12, 4)],
    cap: () => [dome(hr * 1.06, 1.36, -0.3, 12, 4)],
    bald: () => [T(new THREE.SphereGeometry(hr * 1.04, 16, 3, Math.PI / 2 + 1.3, Math.PI * 2 - 2.6, 1.32, 0.5), [0, HY, 0], [-0.32, 0, 0])], // yalnız kulak üstü ve ense
  };
  (hairParts[spec.hair] || hairParts.short)().forEach(g => add(g, H, BN.head));
  if (spec.hair === 'pony') add(T(sph(0.032 * k, 6, 4), [0, HY + hr * 0.36, -hr * 1.0]), spec.tieC || H, BN.head);
  if (spec.hair === 'pigtails') for (const s of [1, -1]) add(T(sph(0.026 * k, 6, 4), [s * hr * 0.9, HY + hr * 0.3, -hr * 0.24]), spec.tieC || H, BN.head);
  if (spec.hair === 'flatcap') {
    add(T(new THREE.SphereGeometry(hr * 1.13, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2), [0, HY + hr * 0.25, 0.01], [-0.1, 0, 0], [1, 0.48, 1.06]), spec.capC, BN.head);
    add(T(sph(0.12 * k, 10, 4), [0, HY + hr * 0.36, hr * 0.92], [-0.15, 0, 0], [1, 0.12, 0.6]), mix(spec.capC, '#000000', 0.25), BN.head);
  }
  if (spec.hair === 'cap') {
    // Kep (kurye): yuvarlak tepe, önde siper, alnında açık renkli şerit
    add(T(new THREE.SphereGeometry(hr * 1.1, 14, 5, 0, Math.PI * 2, 0, Math.PI / 2), [0, HY + hr * 0.1, -0.004], [-0.14, 0, 0], [1, 0.86, 1.05]), spec.capC, BN.head);
    add(T(new THREE.CylinderGeometry(0.115 * k, 0.115 * k, 0.014, 16, 1, false, -Math.PI / 2, Math.PI), [0, HY + hr * 0.3, hr * 0.9], [-0.18, 0, 0], [1, 1, 0.82]), mix(spec.capC, '#000000', 0.2), BN.head);
    add(T(new THREE.TorusGeometry(hr * 1.085, 0.012, 4, 24, Math.PI * 0.7), [0, HY + hr * 0.24, 0.004], [Math.PI / 2 - 0.14, 0, Math.PI * 0.15]), spec.capBand || '#ffffff', BN.head);
  }
  let wearTop = 0;
  if (spec.santa) {
    // Sakal: ağzın altından göğse; bıyık ve kaşlar spec'ten (beyaz)
    add(T(sph(0.13, 14, 10), [0, HY - 0.2, 0.09], [0.2, 0, 0], [1.22, 1.0, 0.78]), FUR, BN.head);
    add(T(sph(0.07, 10, 7), [0, HY - 0.3, 0.13], [0.4, 0, 0], [1.1, 1.0, 0.7]), FUR, BN.head);
  }
  if (spec.wear === 'noel' || spec.wear === 'elf') wearTop = hatParts(add, spec.wear, HY, hr, k, spec.hair === 'bald' || spec.hair === 'scarf' ? 1.05 : 1.09);
  if (spec.wear === 'boynuz') { antlerParts(add, HY, hr, k); wearTop = 0.16 * k; }
  if (spec.wear === 'atki') scarfParts(add);
  const hornPivot = spec.horn ? hornParts(add, HY, hr, k) : null;

  /* ---------- Elde ya da önde taşınan ---------- */
  let fillPivot = null;
  let fillBone = BN.root;
  const handAt = (s) => [s === 'L' ? SH_X : -SH_X, SH_Y - ARM, 0];
  // Elde taşınan eşya el düzleminde kurulur, kolun duruş dönüşünün tersiyle çevrilir: duruşta dik sarkar
  const inHand = (s, list, bone) => {
    const [rx, rz] = rest[s];
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)).invert();
    const M = new THREE.Matrix4().compose(new THREE.Vector3(...handAt(s)), q, new THREE.Vector3(1, 1, 1));
    list.forEach(([g, c]) => add(g.applyMatrix4(M), c, bone));
    return (v) => v.applyMatrix4(M);
  };
  const armOf = (s) => (s === 'L' ? BN.armL : BN.armR);

  if (spec.item === 'basket') {
    const c = spec.itemC;
    const dark = mix(c, '#101430', 0.3);
    const to = inHand(spec.side, [
      [T(new THREE.TorusGeometry(0.1, 0.008, 4, 12, Math.PI), [0, -0.1, 0], [0, Math.PI / 2, 0]), dark],
      [T(box(0.2, 0.15, 0.32), [0, -0.165, 0]), c],
      [T(box(0.212, 0.024, 0.024), [0, -0.09, 0.158]), dark],
      [T(box(0.212, 0.024, 0.024), [0, -0.09, -0.158]), dark],
      [T(box(0.024, 0.024, 0.33), [0.1, -0.09, 0]), dark],
      [T(box(0.024, 0.024, 0.33), [-0.1, -0.09, 0]), dark],
      [T(box(0.204, 0.018, 0.324), [0, -0.19, 0]), mix(c, '#ffffff', 0.3)],
    ], armOf(spec.side));
    fillBone = armOf(spec.side);
    fillPivot = inHandFill(spec.side, to, false);
  } else if (spec.item === 'bag') {
    const fold = mix(KRAFT, '#6b4a34', 0.3);
    const to = inHand(spec.side, [
      [T(box(0.12, 0.24, 0.2), [0, -0.17, 0]), KRAFT],
      [T(box(0.123, 0.022, 0.203), [0, -0.06, 0]), fold],
      ...[1, -1].map(s => [T(new THREE.TorusGeometry(0.04, 0.006, 3, 8, Math.PI), [s * 0.03, -0.045, 0], [0, Math.PI / 2, 0]), fold]),
    ], armOf(spec.side));
    fillBone = armOf(spec.side);
    fillPivot = inHandFill(spec.side, to, true);
  } else if (spec.item === 'cane') {
    inHand(spec.side, [
      [T(cyl(0.011, 0.012, 0.64, 6), [0, -0.33, 0.01]), '#7a5236'],
      [T(cyl(0.015, 0.015, 0.03, 6), [0, -0.655, 0.01]), '#3a3f55'],
      [T(caps(0.014, 0.07, 5), [0, -0.005, 0.03], [Math.PI / 2, 0, 0]), '#7a5236'],
    ], armOf(spec.side));
  } else if (spec.item === 'cart') {
    const a = 1.0;
    const hy = SH_Y - ARM * Math.cos(a);
    const hz = ARM * Math.sin(a) + 0.012;
    const R = BN.root;
    // Plastik market arabası: yumuşak indigo gövde, koyu kenar, açık oluklar
    const wire = mix(METAL, '#8b93a8', 0.25);
    const body = '#8e9ae6';
    add(T(cyl(0.017, 0.017, 0.5, 8), [0, hy, hz], [0, 0, Math.PI / 2]), '#2a2f44', R);
    for (const s of [1, -1]) add(T(box(0.022, 0.022, 0.12), [s * 0.235, hy, hz + 0.06]), wire, R);
    add(T(box(0.48, 0.3, 0.52), [0, 0.7, 0.67]), body, R);
    for (const y of [0.6, 0.68, 0.76]) add(T(box(0.488, 0.022, 0.528), [0, y, 0.67]), mix(body, '#ffffff', 0.3), R);
    add(T(box(0.5, 0.03, 0.03), [0, 0.86, 0.41]), ACC_D, R);
    add(T(box(0.5, 0.03, 0.03), [0, 0.86, 0.93]), ACC_D, R);
    for (const s of [1, -1]) add(T(box(0.03, 0.03, 0.54), [s * 0.245, 0.86, 0.67]), ACC_D, R);
    add(T(box(0.42, 0.02, 0.5), [0, 0.22, 0.67]), wire, R);
    for (const s of [1, -1]) {
      for (const z of [0.45, 0.89]) {
        add(T(box(0.022, 0.5, 0.022), [s * 0.2, 0.31, z]), wire, R);
        add(T(cyl(0.04, 0.04, 0.026, 8), [s * 0.2, 0.04, z], [0, 0, Math.PI / 2]), '#3a3f55', R);
      }
    }
    fillPivot = new THREE.Vector3(0, 0.82, 0.67);
    add(T(box(0.16, 0.14, 0.13), [-0.1, 0.84, 0.6]), KRAFT, BN.fill);
    add(T(box(0.12, 0.18, 0.1), [0.08, 0.86, 0.77]), '#ffffff', BN.fill);
    add(T(box(0.122, 0.04, 0.102), [0.08, 0.9, 0.77]), ACC, BN.fill);
    add(T(box(0.14, 0.1, 0.14), [0.07, 0.82, 0.55]), '#9fb8a0', BN.fill);
  } else if (spec.item === 'dolly') {
    const a = 0.85;
    const top = new THREE.Vector3(0, SH_Y - ARM * Math.cos(a), ARM * Math.sin(a) + 0.012);
    const bot = new THREE.Vector3(0, 0.07, top.z + 0.33);
    const u = top.clone().sub(bot);
    const L = u.length();
    u.normalize();
    const phi = Math.atan2(top.z - bot.z, top.y - bot.y); // eksi: tepe kişiye yatık
    const f = new THREE.Vector3(0, -u.z, u.y);             // çerçeveye dik, öne
    const R = BN.root;
    const frame = '#3e4a74';
    const at = (t, fw = 0, x = 0) => [x, bot.y + u.y * t + f.y * fw, bot.z + u.z * t + f.z * fw];
    for (const s of [1, -1]) add(T(box(0.024, L, 0.024), at(L / 2, 0, s * 0.16), [phi, 0, 0]), frame, R);
    for (const t of [0.3, 0.58]) add(T(box(0.34, 0.02, 0.02), at(t), [phi, 0, 0]), frame, R);
    for (const s of [1, -1]) add(T(new THREE.CylinderGeometry(0.02, 0.02, 0.09, 6), at(L - 0.01, 0, s * 0.16), [0, 0, Math.PI / 2]), '#2a2f44', R);
    add(T(box(0.36, 0.014, 0.17), [0, 0.035, bot.z + 0.085]), frame, R);
    for (const s of [1, -1]) add(T(cyl(0.075, 0.075, 0.03, 8), [s * 0.2, 0.075, bot.z - 0.05], [0, 0, Math.PI / 2]), '#2a2f44', R);
    let t = 0.03;
    [0.22, 0.24, 0.2].forEach((h, i) => {
      const w = 0.34 - i * 0.02;
      add(T(box(w, h, 0.26), at(t + h / 2, 0.145), [phi, 0, 0]), i % 2 ? mix(KRAFT, '#ffffff', 0.12) : KRAFT, R);
      add(T(box(0.05, h + 0.004, 0.262), at(t + h / 2, 0.145), [phi, 0, 0]), '#e9d3b0', R);
      add(T(box(0.1, 0.07, 0.004), at(t + h / 2, 0.278, 0.07), [phi, 0, 0]), '#ffffff', R);
      t += h + 0.004;
    });
  }

  /** Sepet ya da kese kâğıdının dolusu: alışveriş sürdükçe büyür; dönen: dolunun kemik ekseni */
  function inHandFill(s, to, bag) {
    const y0 = bag ? -0.04 : -0.1;
    const list = bag
      ? [[box(0.08, 0.09, 0.09), '#ffffff', [0, 0.0, 0.03]], [box(0.07, 0.11, 0.06), '#9fb8a0', [0, 0.01, -0.05]]]
      : [[box(0.07, 0.09, 0.06), KRAFT, [0.03, 0.0, 0.07]], [box(0.06, 0.11, 0.05), '#ffffff', [-0.04, 0.01, -0.05]], [box(0.08, 0.06, 0.07), '#9fb8a0', [0.0, -0.01, 0.0]]];
    list.forEach(([g, c, p]) => add(to(T(g, [p[0], p[1] + y0, p[2]])), c, BN.fill));
    return to(new THREE.Vector3(0, y0, 0));
  }

  // Raftan alınan ürün: iki elde de hazır, yalnız alırken görünür
  for (const s of ['L', 'R']) {
    const [hx, hy] = handAt(s);
    const b = s === 'L' ? BN.heldL : BN.heldR;
    add(T(box(0.085, 0.115, 0.07), [hx, hy - 0.02, 0.075]), '#ffffff', b);
    add(T(box(0.087, 0.03, 0.072), [hx, hy - 0.002, 0.075]), ACC, b);
  }

  /* ---------- Kemikler ---------- */
  const mouthZ = Math.sqrt(hr * hr - (MOUTH_DY * k) ** 2);
  const piv = [
    [0, 0, 0], [0, HIP, 0], [0, WAIST, 0], [0, NECK, 0],
    [SH_X, SH_Y, 0], [-SH_X, SH_Y, 0], [LEG_X, HIP, 0], [-LEG_X, HIP, 0],
    [0, HY + EYE_DY * k, hr * 0.95], [0, HY + MOUTH_DY * k + 0.006, mouthZ], [0, HY + MOUTH_DY * k, mouthZ],
    [...handAt('L')], [...handAt('R')], fillPivot ? [fillPivot.x, fillPivot.y, fillPivot.z] : [0, 0.8, 0],
  ];
  const parent = [-1, BN.root, BN.hips, BN.torso, BN.torso, BN.torso, BN.hips, BN.hips, BN.head, BN.head, BN.head, BN.armL, BN.armR, fillBone];
  if (hornPivot) { piv.push(hornPivot, hornPivot); parent.push(BN.head, BN.head); }
  const bones = piv.map(() => new THREE.Bone());
  bones.forEach((b, i) => {
    const pi = parent[i];
    const o = pi < 0 ? [0, 0, 0] : piv[pi];
    b.position.set(piv[i][0] - o[0], piv[i][1] - o[1], piv[i][2] - o[2]);
    if (pi >= 0) bones[pi].add(b);
  });

  const geo = mergeGeometries(parts, false);
  parts.forEach(g => g.dispose());
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.add(bones[0]);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.computeBoundingSphere();
  mesh.boundingSphere.radius *= 1.3; // kol kalkınca da kırpılmasın

  const reach = spec.item === 'dolly' || (spec.hold && !spec.kid) || spec.kid ? null : spec.item === 'cart' ? 'side' : spec.side === 'L' ? 'R' : 'L';
  const front = spec.item === 'cart' ? { off: 0.66, r: 0.3 } : spec.item === 'dolly' ? { off: 0.6, r: 0.28 } : null;
  const hairTop = spec.hair === 'flatcap' || spec.hair === 'bun' ? 0.07 : spec.hair === 'cap' ? 0.05 : spec.hair === 'scarf' ? 0.03 : 0.02;
  return { mesh, bones, spec, rest, swing: swingOf(spec), top: HY + hr + Math.max(hairTop, wearTop), reach, front, tris: geo.attributes.position.count / 3 };
}

/* ---------- Yılbaşı giysileri (hepsi baş ya da gövde kemiğinde, köşe renkli) ---------- */

/** Noel şapkası (kırmızı, beyaz kürk, ponpon) ya da cüce şapkası (yeşil, altın şerit, çıngırak); dönen: başın üstüne eklenen boy */
function hatParts(add, kind, HY, hr, k, fit) {
  const noel = kind === 'noel';
  const R = hr * fit;
  const len = noel ? 0.22 : 0.27;
  // Uç arkaya ve yana sarkar (önden bakınca da ponpon görünsün)
  const bend = noel ? new THREE.Euler(-0.5, 0, 0.95) : new THREE.Euler(-0.45, 0, 0.45);
  const M = new THREE.Matrix4().compose(new THREE.Vector3(0, HY + 0.045 * k, -0.012), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.22, 0, 0)), new THREE.Vector3(1, 1, 1));
  const at = (g) => g.applyMatrix4(M);
  const body = noel ? XRED : '#2f8a5a';
  const band = noel ? FUR : GOLD;
  add(at(T(new THREE.TorusGeometry(R, 0.034 * k, 6, 20), [0, 0, 0], [Math.PI / 2, 0, 0])), band, BN.head);
  add(at(T(cyl(R * 0.56, R * 0.99, 0.2 * k, 16), [0, 0.1 * k + 0.008, 0])), body, BN.head);
  add(at(T(T(cyl(0.008, R * 0.56, len * k, 12), [0, (len / 2) * k, 0]), [0, 0.2 * k, 0], [bend.x, bend.y, bend.z])), body, BN.head);
  add(at(T(new THREE.SphereGeometry(R * 0.56, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), [0, 0.2 * k, 0], [bend.x * 0.5, 0, bend.z * 0.5], [1, 0.45, 1])), body, BN.head); // kıvrımda yumuşak geçiş
  const tip = new THREE.Vector3(0, len * k, 0).applyEuler(bend).add(new THREE.Vector3(0, 0.2 * k, 0));
  add(at(T(sph((noel ? 0.048 : 0.03) * k, 10, 7), [tip.x, tip.y - 0.01, tip.z])), noel ? FUR : GOLD, BN.head);
  return 0.26 * k;
}

/** Geyik boynuzlu taç: başın üstünden geçen ince bant, iki dallı boynuz */
function antlerParts(add, HY, hr, k) {
  const brown = '#8a5a35';
  add(T(new THREE.TorusGeometry(hr * 1.1, 0.012, 4, 18, Math.PI), [0, HY, -0.01], [0, 0, 0]), '#3b3f52', BN.head);
  for (const s of [1, -1]) {
    const bx = s * hr * 0.55;
    const by = HY + hr * 0.92;
    add(T(caps(0.017 * k, 0.15 * k, 6), [bx + s * 0.03 * k, by + 0.075 * k, 0], [0, 0, -s * 0.38]), brown, BN.head);
    add(T(caps(0.013 * k, 0.08 * k, 6), [bx + s * 0.085 * k, by + 0.14 * k, 0], [0, 0, -s * 1.05]), brown, BN.head);
    add(T(caps(0.013 * k, 0.07 * k, 6), [bx - s * 0.005 * k, by + 0.13 * k, 0], [0, 0, s * 0.35]), brown, BN.head);
    add(T(sph(0.022 * k, 7, 5), [bx, by - 0.005, 0.02]), XRED, BN.head); // bantta küçük kırmızı ponpon
  }
}

/** Kırmızı-beyaz örgü atkı: boyunda halka, önde sarkan iki uç */
function scarfParts(add) {
  add(T(new THREE.TorusGeometry(0.1, 0.036, 6, 16), [0, 1.075, 0.005], [Math.PI / 2, 0, 0], [1, TZ * 1.1, 1]), XRED, BN.torso);
  [[0.055, 0.9, 0.24, 0.08], [0.1, 0.94, 0.16, -0.05]].forEach(([x, y, h, rz]) => {
    add(T(box(0.075, h, 0.024), [x, y, 0.15], [0.12, 0, rz]), XRED, BN.torso);
    add(T(box(0.077, 0.025, 0.026), [x, y - h * 0.18, 0.15], [0.12, 0, rz]), FUR, BN.torso);
    add(T(box(0.077, 0.025, 0.026), [x, y + h * 0.18, 0.15], [0.12, 0, rz]), FUR, BN.torso);
  });
}

/** Kaynana zırlatan: ağızda kısa ağızlık; açılan çizgili kâğıt (horn kemiği) ve kıvrık hali (curl kemiği). Dönen: kemik ekseni */
function hornParts(add, HY, hr, k) {
  const my = HY + MOUTH_DY * k;
  const mz = Math.sqrt(hr * hr - (MOUTH_DY * k) ** 2);
  add(T(cyl(0.011, 0.013, 0.04, 8), [0, my, mz + 0.012], [Math.PI / 2, 0, 0]), '#f4f1ea', BN.head);
  const z0 = mz + 0.03;
  const cols = [GOLD, ACC, XRED, GOLD, ACC, XRED];
  cols.forEach((c, i) => add(T(cyl(0.021 + i * 0.0014, 0.02 + i * 0.0014, 0.052, 9), [0, my, z0 + 0.026 + i * 0.052], [Math.PI / 2, 0, 0]), c, BN.horn));
  add(T(cyl(0.04, 0.028, 0.035, 10), [0, my, z0 + 0.33], [Math.PI / 2, 0, 0]), GOLD, BN.horn);
  add(T(new THREE.TorusGeometry(0.026, 0.011, 5, 12), [0, my - 0.024, z0 + 0.008], [0, Math.PI / 2, 0]), GOLD, BN.curl);
  return [0, my, z0];
}

/** Noel Baba: kürk yaka ve etek, önde kürk şerit, kemer ve tokası, çizme konçları */
function santaParts(add, bw) {
  add(T(new THREE.TorusGeometry(0.205 * bw, 0.032, 6, 20), [0, 0.53, 0], [Math.PI / 2, 0, 0], [1, TZ, 1]), FUR, BN.torso);
  add(T(box(0.07, 0.48, 0.03), [0, 0.8, 0.19 * bw * TZ + 0.012], [-0.08, 0, 0]), FUR, BN.torso);
  add(T(new THREE.TorusGeometry(0.2 * bw, 0.03, 6, 20), [0, 0.66, 0], [Math.PI / 2, 0, 0], [1, TZ, 1]), '#2a2730', BN.torso);
  add(T(box(0.11, 0.08, 0.025), [0, 0.66, 0.2 * bw * TZ + 0.026]), GOLD, BN.torso);
  add(T(box(0.06, 0.04, 0.028), [0, 0.66, 0.2 * bw * TZ + 0.028]), '#2a2730', BN.torso);
  add(T(new THREE.TorusGeometry(0.078, 0.03, 6, 16), [0, 1.08, 0], [Math.PI / 2, 0, 0], [1, TZ, 1]), FUR, BN.torso);
  for (const s of [1, -1]) add(T(cyl(0.082, 0.078, 0.2, 10), [s * LEG_X, 0.12, 0]), '#2a2730', s > 0 ? BN.legL : BN.legR);
}

/**
 * Duruş: p = { phase, walk (0-1), lean, twist, hunch, headYaw, headPitch, headRoll, blink, mouth,
 *   heldL, heldR, fill, reach (0-1), reachSide, reachA (kolun aşağıdan açısı), wave (0-1), waveSide, t }
 */
export function poseFigure(f, p) {
  const b = f.bones;
  const s = Math.sin(p.phase);
  const w = p.walk;
  const legA = (f.spec.skirt ? (f.spec.long ? 0.26 : 0.34) : 0.5) * w;
  b[BN.legL].rotation.x = -s * legA;
  b[BN.legR].rotation.x = s * legA;
  b[BN.hips].position.y = HIP + (Math.abs(Math.cos(p.phase)) - 0.6) * 0.024 * w;
  b[BN.hips].rotation.y = s * 0.05 * w;
  b[BN.torso].rotation.set((f.spec.hunch || 0) + p.lean, p.twist - s * 0.08 * w, p.sway || 0);
  for (const side of ['L', 'R']) {
    const arm = b[side === 'L' ? BN.armL : BN.armR];
    const sg = side === 'L' ? 1 : -1;
    let [rx, rz] = f.rest[side];
    rx += sg * s * f.swing[side] * w;
    if (p.reach > 0 && p.reachSide === side) {
      rx += (-p.reachA - rx) * p.reach;
      rz += (sg * 0.06 - rz) * p.reach;
    }
    if (p.wave > 0 && p.waveSide === side) {
      rx += (-0.3 - rx) * p.wave;
      rz += (sg * (2.5 + Math.sin(p.t * 9.5) * 0.32) - rz) * p.wave;
    }
    arm.rotation.set(rx, 0, rz);
  }
  b[BN.head].rotation.set(p.headPitch - (f.spec.hunch || 0) * 0.8, p.headYaw, p.headRoll || 0);
  b[BN.eyes].scale.y = p.blink ? 0.12 : 1;
  const open = Math.max(1e-4, p.mouth);
  b[BN.mouth].scale.set(1, open, 1);
  b[BN.smile].scale.setScalar(p.mouth > 0.02 ? 1e-4 : 1);
  b[BN.heldL].scale.setScalar(Math.max(1e-4, p.heldL));
  b[BN.heldR].scale.setScalar(Math.max(1e-4, p.heldR));
  b[BN.fill].scale.setScalar(Math.max(1e-4, p.fill));
  if (b[BN.horn]) {
    const h = Math.min(1, Math.max(0, p.horn || 0));
    b[BN.horn].scale.set(1, 1, Math.max(1e-4, h));
    b[BN.horn].rotation.set(-0.55 * h, 0.4 * h, 0); // havaya, biraz yana: önden de görünür
    b[BN.curl].scale.setScalar(Math.max(1e-4, 1 - h * 1.6));
  }
}
