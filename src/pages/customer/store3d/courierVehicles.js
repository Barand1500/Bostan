import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as art from './art';
import { canvasTex } from './world';
import { blobCanvas } from './peers';
import { at, tint, box, cyl } from './festKit';
import { VAN } from './layout';

/*
 * Kurye araçları (Ayarlar > 3D Mağaza > Stüdyo > Sahne > Kurye Aracı): panelvan, elektrikli van, kapalı kasa kamyonet,
 * motosiklet. Hepsi aynı arayüzü verir, courier.js zamanlamayı ve kuryeyi yürütür.
 * Yerel çerçeve: ileri +z, zemin y = 0; mağaza tarafı araç geri geri yanaşınca yerel +x, önden gelince (motor) yerel -x.
 * Dönen: {
 *   group, body (tekerler hariç; durunca yaylanır), wheels, wheelR, blinkMat, len, w,
 *   forward: önden gelip döner gider (yoksa geri geri yanaşır, düz çıkar),
 *   ride: kurye üstünde görünür { seat: [x, y, z] } ya da null (kabine biner, görünmez),
 *   spots: { cab: inip bindiği yer, step: kapının önü, load: yüklerken durduğu yer, face: yüklerken baktığı yerel yön,
 *            into: torbanın gittiği yer [x, y, z], bagScale },
 *   doors(cab, load): kapı açıklıkları (0..1), sounds: { arrive, horn }, dispose()
 * }
 * Hiçbiri VAN ölçüsünü (park yeri) aşmaz.
 */

const WHITE = '#fbfcfe';
const GLASS = '#26304d';
const TRIM = '#3a4258';
const TIRE = '#2a2f44';
const DARK = '#1a2036';
const ease = (t) => t * t * (3 - 2 * t);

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

/** Yan yüzde düz parça (cam, kapı izi, yazı): halfW genişliğin yanında, dışa (sgn) bakar */
function sideAt(halfW, sgn, z0, z1, y0, y1, dx = 0.004) {
  const g = new THREE.PlaneGeometry(z1 - z0, y1 - y0);
  g.rotateY(sgn * Math.PI / 2);
  g.translate(sgn * (halfW + dx), (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

const rbox = (w, h, d, r, x, y, z) => at(new RoundedBoxGeometry(w, h, d, 2, r), x, y, z);

/** Ortak parçalar: malzeme, birleşik gövde, yazı dokusu, dörtlüler, tekerler, gölge, bırakma */
function kit({ siteName, logoImg, aniso }, { len, w, light = false, wheelR = 0.34, roughness = 0.42 }) {
  const group = new THREE.Group();
  group.name = 'courierVehicle';
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0.08 });
  const body = new THREE.Group();
  group.add(body);
  const owned = { mats: [mat], texs: [], geos: [] };
  const merged = (parts) => {
    const m = new THREE.Mesh(mergeGeometries(parts, false), mat);
    parts.forEach(g => g.dispose());
    return m;
  };
  let decal = null;
  /** Yan yazının malzemesi (tabelayla aynı bant; light: beyaz bant indigo yazı) */
  const decalMat = (sub) => {
    if (decal) return decal;
    const tex = canvasTex(art.bandCanvas(siteName || 'Bostan', { sub, w: 2048, h: 380, logo: logoImg || null, light }), { aniso, once: true });
    decal = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, transparent: true, polygonOffset: true, polygonOffsetFactor: -1 });
    owned.mats.push(decal);
    owned.texs.push(tex);
    return decal;
  };
  const blinkMat = new THREE.MeshBasicMaterial({ color: 0x8a5a2e, toneMapped: false });
  owned.mats.push(blinkMat);
  const blinkers = (geos) => {
    const m = new THREE.Mesh(mergeGeometries(geos, false), blinkMat);
    geos.forEach(g => g.dispose());
    body.add(m);
  };
  // Teker: lastik, jant, göbek; aynı geometri dördünde
  const wheelGeo = (r, wd) => {
    const g = mergeGeometries([
      tint(at(cyl(r, r, wd, 18), 0, 0, 0, [0, 0, Math.PI / 2]), TIRE),
      tint(at(cyl(r * 0.5, r * 0.5, wd + 0.01, 12), 0, 0, 0, [0, 0, Math.PI / 2]), '#c9ced9'),
      tint(at(box(wd + 0.012, r * 0.15, r * 0.65), 0, 0, 0), '#9aa1b2'),
    ], false);
    owned.geos.push(g);
    return g;
  };
  const wheels = [];
  const addWheel = (g, x, z, r = wheelR) => {
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, r, z);
    group.add(m);
    wheels.push(m);
    return m;
  };
  const shTex = canvasTex(blobCanvas(), { mip: false });
  const shMat = new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, toneMapped: false, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  owned.mats.push(shMat);
  owned.texs.push(shTex);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.9, len + 0.9).rotateX(-Math.PI / 2), shMat);
  shadow.position.y = 0.008;
  shadow.renderOrder = 1;
  group.add(shadow);

  const finish = (api) => {
    group.traverse(o => { o.raycast = () => {}; });
    group.visible = false;
    return {
      group, body, wheels, wheelR, blinkMat, len, w,
      forward: false, ride: null, sounds: { arrive: 'reverse', horn: 'honk' },
      ...api,
      dispose() {
        const shared = new Set(owned.geos);
        group.traverse(o => { if (o.geometry && !shared.has(o.geometry)) o.geometry.dispose(); });
        owned.geos.forEach(g => g.dispose());
        owned.mats.forEach(m => m.dispose());
        owned.texs.forEach(t => t.dispose());
      },
    };
  };
  return { group, body, mat, merged, decalMat, blinkers, wheelGeo, addWheel, finish };
}

/* ---------- Panelvan ve elektrikli van: aynı gövde, farklı ölçü ve renk ---------- */

const PANELVAN = {
  len: VAN.len, w: VAN.w, h: VAN.h, wheelZ: [1.5, -1.55], cabZ: 1.05, hood: { z: 1.78, y: 1.3 },
  door: { z0: 0.2, z1: 1.02 }, slide: { z0: -1.0, z1: 0.12, back: 1.02 },
  color: WHITE, stripe: art.C.acc, roof: null, light: false, led: false, sub: 'Teslimat', arrive: 'reverse',
};
const ELEKTRIK = {
  len: 4.3, w: 1.88, h: 2.06, wheelZ: [1.42, -1.42], cabZ: 1.12, hood: { z: 1.86, y: 1.12 },
  door: { z0: 0.28, z1: 1.08 }, slide: { z0: -0.98, z1: 0.18, back: 0.98 },
  color: art.C.acc, stripe: '#ffffff', roof: '#ffffff', light: true, led: true, sub: 'Elektrikli Teslimat', arrive: 'evReverse',
};

function buildVan(o, P) {
  const { len: L, w: W, h: H, cabZ: CAB_Z, hood: HOOD, wheelZ } = P;
  const ZF = L / 2;
  const ZB = -L / 2;
  const DOOR = { ...P.door, y0: 0.42, y1: H - 0.14 };
  const SLIDE = { ...P.slide, y0: 0.44, y1: H - 0.2 };
  const DECAL = { z0: ZB + 0.25, z1: SLIDE.z1, y0: H * 0.44 };
  const K = kit(o, { len: L, w: W, light: P.light });
  const { body, merged } = K;
  const side = (sgn, z0, z1, y0, y1, dx) => sideAt(W / 2, sgn, z0, z1, y0, y1, dx);
  const parts = [];
  const put = (g, c) => parts.push(tint(g, c));
  const C0 = P.color;

  // Kasa ve kaput, ön camın iki yanı; elektrikli vanda tavan beyaz
  put(rbox(W, H - 0.36, CAB_Z - ZB + 0.06, 0.09, 0, 0.36 + (H - 0.36) / 2, (ZB + CAB_Z + 0.06) / 2), C0);
  if (P.roof) put(rbox(W - 0.04, 0.1, CAB_Z - ZB - 0.1, 0.04, 0, H - 0.02, (ZB + CAB_Z) / 2 - 0.02), P.roof);
  put(rbox(W - 0.02, HOOD.y - 0.36, ZF - CAB_Z + 0.1, 0.1, 0, 0.36 + (HOOD.y - 0.36) / 2, (CAB_Z - 0.1 + ZF) / 2), C0);
  put(prism([[CAB_Z, HOOD.y - 0.02], [HOOD.z, HOOD.y - 0.02], [CAB_Z, H - 0.1]], W - 0.06), C0);
  // Ön cam: eğik yüzün üstünde, koyu
  const wl = Math.hypot(HOOD.z - CAB_Z, H - 0.1 - HOOD.y);
  const tilt = Math.atan2(HOOD.z - CAB_Z, H - 0.1 - HOOD.y);
  const ws = new THREE.PlaneGeometry(W - 0.26, wl - 0.14);
  ws.rotateX(-tilt);
  ws.translate(0, (HOOD.y + H - 0.1) / 2 + Math.sin(tilt) * 0.008, (CAB_Z + HOOD.z) / 2 + Math.cos(tilt) * 0.008);
  put(ws, GLASS);
  for (const s of [1, -1]) {
    const k = 0.08;
    put(tri(s * (W / 2 - 0.025), [[CAB_Z + k, HOOD.y + k * 0.6], [HOOD.z - k * 2.4, HOOD.y + k * 0.6], [CAB_Z + k, H - 0.1 - k * 2.2]], s), GLASS);
    if (s < 0) put(side(s, DOOR.z0 + 0.06, DOOR.z1 - 0.04, H * 0.6, H - 0.22), GLASS);
    put(at(box(0.12, 0.16, 0.06), s * (W / 2 + 0.07), H * 0.66, CAB_Z + 0.02), TRIM);
    for (const wz of wheelZ) {
      const a = new THREE.CircleGeometry(0.42, 18, 0, Math.PI);
      a.rotateY(s * Math.PI / 2);
      a.translate(s * (W / 2 + 0.003), 0.32, wz);
      put(a, TIRE);
    }
    put(side(s, ZB + 0.12, CAB_Z - 0.06, 0.6, 0.69, 0.005), P.stripe);
    put(side(s, ZB + 0.1, ZF - 0.12, 0.38, 0.47, 0.006), TRIM);
  }
  put(side(1, DOOR.z0 + 0.02, DOOR.z1 - 0.02, DOOR.y0 + 0.04, DOOR.y1 - 0.04, 0.006), GLASS);
  // Ön: ızgara ve farlar (elektrikli vanda boydan boya ışık şeridi), tampon
  if (P.led) {
    put(at(box(W - 0.3, 0.05, 0.04), 0, HOOD.y - 0.12, ZF - 0.005), '#eaf1ff');
    put(at(box(W - 0.7, 0.16, 0.03), 0, 0.72, ZF + 0.01), TRIM);
  } else {
    put(at(box(W - 0.5, 0.26, 0.04), 0, 0.82, ZF + 0.01), TRIM);
    for (const s of [1, -1]) put(at(box(0.36, 0.14, 0.04), s * (W / 2 - 0.3), 1.04, ZF - 0.01), '#fff6dc');
  }
  put(at(box(W + 0.04, 0.2, 0.14), 0, 0.42, ZF + 0.02), TRIM);
  put(at(box(W + 0.04, 0.2, 0.14), 0, 0.42, ZB - 0.02), TRIM);
  // Arka: kapı boşluğu, stoplar, iki kanat kapı (kapalı)
  put(at(new THREE.PlaneGeometry(W - 0.16, H - 0.62).rotateY(Math.PI), 0, 0.5 + (H - 0.62) / 2, ZB - 0.004), DARK);
  for (const s of [1, -1]) {
    put(at(box(0.08, 0.5, 0.04), s * (W / 2 - 0.02), 1.0, ZB - 0.01), '#7a2d36');
    const dw = W / 2 - 0.07;
    put(at(box(dw, H - 0.58, 0.05), s * (dw / 2 + 0.015), 0.47 + (H - 0.58) / 2, ZB - 0.03), C0);
    put(at(new THREE.PlaneGeometry(dw - 0.18, 0.42).rotateY(Math.PI), s * (dw / 2 + 0.015), H - 0.52, ZB - 0.057), GLASS);
    put(at(box(0.03, 0.18, 0.03), s * 0.09, 1.2, ZB - 0.07), TRIM);
  }
  put(side(1, SLIDE.z0, SLIDE.z1, SLIDE.y0 + 0.02, SLIDE.y1 - 0.02, 0.006), DARK);
  for (const s of [1, -1]) put(at(box(0.04, 0.04, L * 0.6), s * (W / 2 - 0.14), H + 0.02, -0.3), TRIM);
  body.add(merged(parts));

  // Yan yazı (iki yanda da önden arkaya okunur); mağaza tarafında bir kısmı yük kapısıyla kayar
  const decal = K.decalMat(P.sub);
  const span = DECAL.z1 - DECAL.z0;
  const dh = span * (380 / 2048);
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

  const bl = [];
  for (const s of [1, -1]) {
    bl.push(at(box(0.16, 0.08, 0.05), s * (W / 2 - 0.12), P.led ? HOOD.y - 0.22 : 0.9, ZF + 0.005));
    bl.push(at(box(0.08, 0.14, 0.05), s * (W / 2 - 0.02), 1.38, ZB - 0.01));
    bl.push(at(box(0.04, 0.05, 0.12), s * (W / 2 + 0.01), 0.95, CAB_Z + 0.55));
  }
  K.blinkers(bl);

  // Kapılar: yük kapısı önce dışa çıkıp geriye kayar; şoför kapısı menteşesinde döner
  const slide = new THREE.Group();
  {
    const dz = SLIDE.z1 - SLIDE.z0;
    slide.add(merged([
      tint(at(box(0.04, SLIDE.y1 - SLIDE.y0, dz), W / 2 + 0.024, (SLIDE.y0 + SLIDE.y1) / 2, (SLIDE.z0 + SLIDE.z1) / 2), C0),
      tint(at(box(0.03, 0.03, 0.16), W / 2 + 0.056, 1.12, SLIDE.z1 - 0.14), TRIM),
      tint(side(1, SLIDE.z0 + 0.01, SLIDE.z1 - 0.01, 0.6, 0.69, 0.046), P.stripe),
    ]));
    slide.add(decalPart(1, SLIDE.z0, SLIDE.z1, 0.047));
  }
  body.add(slide);
  const cab = new THREE.Group();
  cab.position.set(W / 2 + 0.012, 0, DOOR.z1);
  {
    const dz = DOOR.z1 - DOOR.z0;
    cab.add(merged([
      tint(at(box(0.04, DOOR.y1 - DOOR.y0, dz), 0.008, (DOOR.y0 + DOOR.y1) / 2, -dz / 2), C0),
      tint(at(new THREE.PlaneGeometry(dz - 0.1, DOOR.y1 - H * 0.6 - 0.08).rotateY(Math.PI / 2), 0.03, (H * 0.6 + DOOR.y1 - 0.08) / 2, -dz / 2 - 0.01), GLASS),
      tint(at(box(0.03, 0.03, 0.14), 0.04, 1.12, -dz + 0.12), TRIM),
    ]));
  }
  body.add(cab);

  const wg = K.wheelGeo(0.34, 0.24);
  for (const s of [1, -1]) for (const wz of wheelZ) K.addWheel(wg, s * (W / 2 - 0.1), wz);

  const zc = (SLIDE.z0 + SLIDE.z1) / 2;
  const cabZ = (DOOR.z0 + DOOR.z1) / 2 + 0.04;
  return K.finish({
    sounds: { arrive: P.arrive, horn: 'honk' },
    spots: {
      cab: [W / 2 + 0.35, cabZ], step: [W / 2 + 0.55, cabZ - 0.1],
      load: [W / 2 + 0.55, zc], face: [-1, 0], into: [W / 2 - 0.55, 0.72, zc], bagScale: 1,
      board: [W / 2 - 0.1, cabZ],
    },
    doors(c, l) {
      const so = ease(l);
      slide.position.x = Math.min(1, so / 0.25) * 0.07;
      slide.position.z = -Math.max(0, (so - 0.25) / 0.75) * SLIDE.back;
      cab.rotation.y = -ease(c) * 1.15;
    },
  });
}

/* ---------- Kapalı kasa kamyonet: indigo kabin, beyaz yük kasası, arkada kepenk ---------- */

function buildTruck(o) {
  const L = VAN.len;
  const W = VAN.w;
  const ZF = L / 2;
  const ZB = -L / 2;
  const BOX = { z0: ZB, z1: 0.78, y0: 0.66, y1: 2.62 };
  const CAB = { z0: 0.86, z1: ZF - 0.06, h: 2.06 };
  const WHEEL_Z = [1.62, -1.32];
  const K = kit(o, { len: L, w: W, wheelR: 0.38 });
  const { body, merged } = K;
  const side = (sgn, z0, z1, y0, y1, dx) => sideAt(W / 2, sgn, z0, z1, y0, y1, dx);
  const parts = [];
  const put = (g, c) => parts.push(tint(g, c));
  const CABC = art.C.acc;

  // Şasi, yük kasası (beyaz, ince köşe dikmeleri), kabin (indigo)
  put(at(box(W - 0.3, 0.18, L - 0.4), 0, 0.5, -0.1), TRIM);
  put(rbox(W, BOX.y1 - BOX.y0, BOX.z1 - BOX.z0, 0.05, 0, (BOX.y0 + BOX.y1) / 2, (BOX.z0 + BOX.z1) / 2), WHITE);
  for (const s of [1, -1]) for (const z of [BOX.z0 + 0.03, BOX.z1 - 0.03]) put(at(box(0.06, BOX.y1 - BOX.y0 + 0.02, 0.06), s * (W / 2 - 0.01), (BOX.y0 + BOX.y1) / 2, z), '#d6dbe6');
  put(at(box(W + 0.02, 0.06, BOX.z1 - BOX.z0 + 0.02), 0, BOX.y1, (BOX.z0 + BOX.z1) / 2), '#d6dbe6');
  put(rbox(W - 0.04, CAB.h - 0.4, CAB.z1 - CAB.z0, 0.12, 0, 0.4 + (CAB.h - 0.4) / 2, (CAB.z0 + CAB.z1) / 2), CABC);
  put(rbox(W - 0.08, 0.5, 0.36, 0.1, 0, 0.62, ZF - 0.12), CABC);
  // Kabin camları, kapı izi, ayna; ön ızgara, farlar, tampon
  put(at(new THREE.PlaneGeometry(W - 0.3, 0.72), 0, CAB.h - 0.5, CAB.z1 + 0.004), GLASS);
  for (const s of [1, -1]) {
    put(side(s, CAB.z0 + 0.14, CAB.z1 - 0.12, CAB.h - 0.86, CAB.h - 0.16, -0.016), GLASS);
    put(side(s, CAB.z0 + 0.1, CAB.z1 - 0.08, 0.44, 0.48, -0.016), '#2f3fb8');
    put(at(box(0.1, 0.24, 0.06), s * (W / 2 + 0.06), CAB.h - 0.5, CAB.z1 - 0.04), TRIM);
    for (const wz of WHEEL_Z) {
      const a = new THREE.CircleGeometry(0.47, 18, 0, Math.PI);
      a.rotateY(s * Math.PI / 2);
      a.translate(s * (W / 2 + 0.003 - (wz > 0 ? 0.02 : 0)), 0.36, wz);
      put(a, TIRE);
    }
  }
  put(at(box(W - 0.6, 0.3, 0.04), 0, 0.92, ZF + 0.005), TRIM);
  for (const s of [1, -1]) put(at(box(0.3, 0.14, 0.04), s * (W / 2 - 0.28), 1.16, ZF - 0.02), '#fff6dc');
  put(at(box(W + 0.02, 0.2, 0.14), 0, 0.44, ZF + 0.02), TRIM);
  // Arka: kepenk boşluğu (koyu), basamak, stoplar
  put(at(new THREE.PlaneGeometry(W - 0.2, BOX.y1 - BOX.y0 - 0.16).rotateY(Math.PI), 0, (BOX.y0 + BOX.y1) / 2 + 0.02, ZB - 0.004), DARK);
  put(at(box(W - 0.2, 0.08, 0.3), 0, 0.4, ZB - 0.08), TRIM);
  for (const s of [1, -1]) put(at(box(0.1, 0.24, 0.04), s * (W / 2 - 0.08), 0.62, ZB - 0.02), '#7a2d36');
  body.add(merged(parts));

  // Yük kasasının iki yanında büyük yazı (düzlemin kendi dönüşüyle iki yanda da düz okunur)
  const decal = K.decalMat('Teslimat');
  const z0 = BOX.z0 + 0.25;
  const z1 = BOX.z1 - 0.2;
  const dh = (z1 - z0) * (380 / 2048);
  const yd = BOX.y0 + (BOX.y1 - BOX.y0 - dh) / 2 + 0.08;
  for (const s of [1, -1]) {
    body.add(new THREE.Mesh(side(s, z0, z1, yd, yd + dh, 0.008), decal));
  }

  // Kepenk: üstten sarılır (boyu kısalır, çizgileri kalır)
  const shutter = new THREE.Group();
  shutter.position.set(0, BOX.y1 - 0.08, ZB - 0.012);
  {
    const hh = BOX.y1 - BOX.y0 - 0.16;
    const ps = [tint(at(box(W - 0.2, hh, 0.02), 0, -hh / 2, 0), '#eef1f6')];
    for (let y = 0.12; y < hh; y += 0.16) ps.push(tint(at(box(W - 0.22, 0.012, 0.03), 0, -y, -0.004), '#cfd5e1'));
    ps.push(tint(at(box(0.3, 0.05, 0.05), 0, -hh + 0.1, -0.02), TRIM));
    shutter.add(merged(ps));
  }
  body.add(shutter);
  const cab = new THREE.Group();
  cab.position.set(W / 2 - 0.02, 0, CAB.z1 - 0.1);
  {
    const dz = CAB.z1 - CAB.z0 - 0.2;
    cab.add(merged([
      tint(at(box(0.04, CAB.h - 0.62, dz), 0.012, 0.44 + (CAB.h - 0.62) / 2, -dz / 2), CABC),
      tint(at(new THREE.PlaneGeometry(dz - 0.12, 0.62).rotateY(Math.PI / 2), 0.036, CAB.h - 0.52, -dz / 2), GLASS),
      tint(at(box(0.03, 0.03, 0.14), 0.04, 1.2, -dz + 0.12), TRIM),
    ]));
  }
  body.add(cab);

  const bl = [];
  for (const s of [1, -1]) {
    bl.push(at(box(0.14, 0.08, 0.05), s * (W / 2 - 0.12), 0.98, ZF + 0.01));
    bl.push(at(box(0.1, 0.1, 0.05), s * (W / 2 - 0.08), 0.84, ZB - 0.02));
    bl.push(at(box(0.04, 0.05, 0.12), s * (W / 2 - 0.01), 1.02, CAB.z0 + 0.3));
  }
  K.blinkers(bl);

  const wf = K.wheelGeo(0.38, 0.26);
  const wr = K.wheelGeo(0.38, 0.4);
  for (const s of [1, -1]) {
    K.addWheel(wf, s * (W / 2 - 0.14), WHEEL_Z[0]);
    K.addWheel(wr, s * (W / 2 - 0.2), WHEEL_Z[1]);
  }

  const cabZ = CAB.z1 - 0.1 - (CAB.z1 - CAB.z0 - 0.2) / 2;
  return K.finish({
    spots: {
      cab: [W / 2 + 0.35, cabZ], step: [W / 2 + 0.55, cabZ - 0.1],
      load: [0.25, ZB - 0.62], face: [0, 1], into: [0, 1.05, ZB + 0.55], bagScale: 1,
      board: [W / 2 - 0.2, cabZ],
    },
    doors(c, l) {
      shutter.scale.y = 1 - ease(l) * 0.9;
      cab.rotation.y = -ease(c) * 1.1;
    },
  });
}

/* ---------- Kurye motosikleti: indigo gövde, arkada beyaz taşıma kutusu; kurye üstünde ---------- */

function buildMoto(o) {
  const L = 1.9;
  const W = 0.72;
  const R = 0.24;
  const K = kit(o, { len: L, w: W, wheelR: R, roughness: 0.38 });
  const { body, merged } = K;
  const parts = [];
  const put = (g, c) => parts.push(tint(g, c));
  const ACC = art.C.acc;
  const BOXZ = -0.74;

  // Ayak basma tablası, arka gövde, sele, ön kalkan, gidon, far, çatal, aynalar
  put(rbox(0.36, 0.1, 0.72, 0.04, 0, 0.3, 0.1), TRIM);
  put(rbox(0.42, 0.34, 0.8, 0.12, 0, 0.5, -0.38), ACC);
  put(rbox(0.36, 0.1, 0.62, 0.05, 0, 0.72, -0.3), '#232838');
  put(at(rbox(0.48, 0.66, 0.12, 0.05, 0, 0, 0), 0, 0.66, 0.5, [-0.22, 0, 0]), ACC);
  put(at(cyl(0.025, 0.025, 0.5, 8), 0, 0.42, 0.63, [-0.3, 0, 0]), '#9aa1b2');
  put(at(box(0.66, 0.05, 0.05), 0, 1.06, 0.58), '#232838');
  put(at(rbox(0.2, 0.12, 0.12, 0.04, 0, 0, 0), 0, 1.02, 0.66), ACC);
  put(at(new THREE.CircleGeometry(0.05, 14), 0, 1.02, 0.722), '#fff6dc');
  for (const s of [1, -1]) {
    put(at(cyl(0.012, 0.012, 0.18, 6), s * 0.24, 1.15, 0.56), TRIM);
    put(at(box(0.08, 0.05, 0.02), s * 0.25, 1.25, 0.56), TRIM);
  }
  // Arka çamurluk ve stop
  put(rbox(0.26, 0.08, 0.36, 0.03, 0, 0.42, -0.82), ACC);
  put(at(box(0.16, 0.05, 0.03), 0, 0.5, -0.97), '#7a2d36');
  // Taşıma kutusu: taşıyıcı, gövde (kapak ayrı); arkada ve yanlarda yazı
  put(at(box(0.34, 0.03, 0.4), 0, 0.79, BOXZ), TRIM);
  put(rbox(0.5, 0.32, 0.46, 0.04, 0, 0.96, BOXZ), WHITE);
  body.add(merged(parts));
  const decal = K.decalMat('');
  for (const [g, s] of [[new THREE.PlaneGeometry(0.42, 0.42 * (380 / 2048)), 'b'], [new THREE.PlaneGeometry(0.4, 0.4 * (380 / 2048)), 'l'], [new THREE.PlaneGeometry(0.4, 0.4 * (380 / 2048)), 'r']]) {
    if (s === 'b') g.rotateY(Math.PI).translate(0, 0.96, BOXZ - 0.234);
    else if (s === 'l') g.rotateY(-Math.PI / 2).translate(-0.254, 0.96, BOXZ);
    else g.rotateY(Math.PI / 2).translate(0.254, 0.96, BOXZ);
    body.add(new THREE.Mesh(g, decal));
  }
  // Kapak: arka kenarında menteşe, öne doğru kalkar
  const lid = new THREE.Group();
  lid.position.set(0, 1.12, BOXZ - 0.23);
  lid.add(merged([
    tint(rbox(0.52, 0.08, 0.48, 0.035, 0, 0.02, 0.23), ACC),
    tint(at(new THREE.PlaneGeometry(0.44, 0.4).rotateX(Math.PI / 2), 0, -0.022, 0.23), DARK),
  ]));
  body.add(lid);

  const bl = [];
  for (const s of [1, -1]) {
    bl.push(at(box(0.06, 0.04, 0.04), s * 0.16, 0.98, 0.69));
    bl.push(at(box(0.05, 0.04, 0.03), s * 0.16, 0.5, -0.99));
  }
  K.blinkers(bl);

  const wg = K.wheelGeo(R, 0.12);
  K.addWheel(wg, 0, 0.66);
  K.addWheel(wg, 0, -0.62);

  return K.finish({
    forward: true,
    ride: { seat: [0, 0.2, -0.24] },
    sounds: { arrive: null, horn: 'motoHorn' },
    spots: {
      cab: [-0.62, -0.1], step: [-0.62, -0.1],
      load: [-0.66, BOXZ + 0.04], face: [1, 0], into: [0, 0.92, BOXZ], bagScale: 0.55,
      board: [0, -0.2],
    },
    doors(c, l) { lid.rotation.x = -ease(l) * 1.5; },
  });
}

/** Ayardaki araç (KURYELER anahtarı); bilinmeyen anahtar panelvan */
export function buildVehicle(kind, o) {
  if (kind === 'elektrik') return buildVan(o, ELEKTRIK);
  if (kind === 'kamyonet') return buildTruck(o);
  if (kind === 'motor') return buildMoto(o);
  return buildVan(o, PANELVAN);
}
