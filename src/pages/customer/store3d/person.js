import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as art from './art';

/*
 * Kasiyer: kasanın arkasında duran, şapkasında mağazanın adı yazan sade bir karakter.
 * Yaklaşınca başını ve gövdesini müşteriye çevirir, göz kırpar, el sallar, konuşma balonu gösterir.
 * Yerel eksen: ayaklar y = 0'da, yüz +z yönüne bakar.
 */

const SKIN = 0xe8b48f;
const HAIR = 0x3a2a20;
const SHIRT = 0xf8f9fc;
const PANTS = 0x2c3560;

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0, ...o });
const merge = (list) => mergeGeometries(list.map(g => (g.index ? g.toNonIndexed() : g)), false);
const at = (g, x, y, z) => { g.translate(x, y, z); return g; };
const sph = (r, x, y, z, sx = 1, sy = 1, sz = 1) => { const g = new THREE.SphereGeometry(r, 18, 12); g.scale(sx, sy, sz); return at(g, x, y, z); };
const cap = (r, len, x, y, z) => at(new THREE.CapsuleGeometry(r, len, 6, 14), x, y, z);

/** Şapka önündeki yazı: kenarları şapka renginde, yazı beyaz; uzun adlar iki satıra bölünür */
function capText(name) {
  const W = 512;
  const H = 250;
  const c = art.makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = art.C.acc;
  ctx.fillRect(0, 0, W, H);
  const text = String(name || 'Bostan').trim();
  const fit = (s, max) => {
    let px = max;
    ctx.font = `800 ${px}px ${art.FONT}`;
    while (px > 30 && ctx.measureText(s).width > W * 0.84) { px -= 2; ctx.font = `800 ${px}px ${art.FONT}`; }
    return px;
  };
  let lines = [text];
  let px = fit(text, 104);
  if (px < 70 && text.includes(' ')) {
    const words = text.split(/\s+/);
    let best = null;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(' ');
      const b = words.slice(i).join(' ');
      const d = Math.abs(a.length - b.length);
      if (!best || d < best.d) best = { a, b, d };
    }
    lines = [best.a, best.b];
    px = Math.min(fit(best.a, 80), fit(best.b, 80));
  }
  ctx.font = `800 ${px}px ${art.FONT}`;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lh = px * 1.02;
  lines.forEach((s, i) => ctx.fillText(s, W / 2, H * 0.54 + (i - (lines.length - 1) / 2) * lh));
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

export function buildCashier({ name = 'Bostan', aniso = 4 } = {}) {
  const M = {
    skin: mat(SKIN, { roughness: 0.62 }),
    hair: mat(HAIR, { roughness: 0.85 }),
    shirt: mat(SHIRT, { roughness: 0.75 }),
    pants: mat(PANTS, { roughness: 0.8 }),
    apron: mat(art.C.accDeep, { roughness: 0.7, side: THREE.DoubleSide }),
    capM: mat(art.C.acc, { roughness: 0.6, side: THREE.DoubleSide }),
    dark: mat(0x1a2142, { roughness: 0.35 }),
    blush: mat(0xeb9f8f, { roughness: 0.7 }),
    badge: mat(0xffffff, { roughness: 0.5 }),
  };
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Bacaklar, kalça, ayakkabılar (çoğu tezgâhın arkasında kalır)
  body.add(new THREE.Mesh(merge([
    cap(0.075, 0.6, -0.09, 0.42, 0), cap(0.075, 0.6, 0.09, 0.42, 0),
    at(new THREE.CylinderGeometry(0.175, 0.16, 0.16, 16).scale(1.12, 1, 0.75), 0, 0.82, 0),
  ]), M.pants));
  body.add(new THREE.Mesh(merge([
    at(new THREE.BoxGeometry(0.11, 0.07, 0.22), -0.09, 0.035, 0.04),
    at(new THREE.BoxGeometry(0.11, 0.07, 0.22), 0.09, 0.035, 0.04),
  ]), M.dark));

  // Gövde: beyaz polo, önünde lacivert önlük ve küçük isim kartı
  const torso = new THREE.Group();
  torso.position.y = 0.9;
  body.add(torso);
  const tg = new THREE.CapsuleGeometry(0.18, 0.4, 6, 18);
  tg.scale(1.15, 1, 0.75);
  torso.add(new THREE.Mesh(at(tg, 0, 0.22, 0), M.shirt));
  const ap = new THREE.CylinderGeometry(0.18, 0.185, 0.5, 18, 1, true, -1.15, 2.3);
  ap.scale(1.17, 1, 0.8);
  torso.add(new THREE.Mesh(at(ap, 0, 0.17, 0), M.apron));
  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, 0.008), M.badge);
  badge.position.set(-0.075, 0.34, 0.136);
  badge.rotation.y = -0.25;
  torso.add(badge);
  // yaka
  const collar = new THREE.TorusGeometry(0.068, 0.016, 6, 16);
  collar.rotateX(Math.PI / 2);
  torso.add(new THREE.Mesh(at(collar, 0, 0.585, 0.005), M.shirt));

  // Kollar: omuzdan dirseğe kısa kollu gömlek, sonra ten rengi ön kol ve el
  const arms = [-1, 1].map(s => {
    const sh = new THREE.Group();
    sh.position.set(0.215 * s, 0.52, 0);
    torso.add(sh);
    sh.add(new THREE.Mesh(merge([cap(0.058, 0.1, 0, -0.07, 0)]), M.shirt));
    sh.add(new THREE.Mesh(cap(0.046, 0.14, 0, -0.17, 0), M.skin));
    const el = new THREE.Group();
    el.position.y = -0.27;
    sh.add(el);
    el.add(new THREE.Mesh(merge([cap(0.042, 0.17, 0, -0.12, 0), sph(0.05, 0, -0.27, 0, 0.85, 1.05, 0.75)]), M.skin));
    return { sh, el, s };
  });

  // Baş: boyun, yüz, kulaklar, burun, yanaklar, saç; gözler ayrı (göz kırpma)
  const neck = new THREE.Mesh(at(new THREE.CylinderGeometry(0.052, 0.058, 0.1, 12), 0, 0.615, 0), M.skin);
  torso.add(neck);
  const head = new THREE.Group();
  head.position.y = 0.64;
  torso.add(head);
  const HC = 0.12; // baş merkezi boyun tepesinden yukarıda
  head.add(new THREE.Mesh(merge([
    sph(0.125, 0, HC, 0),
    sph(0.03, -0.122, HC - 0.005, 0, 0.5, 1, 0.8), sph(0.03, 0.122, HC - 0.005, 0, 0.5, 1, 0.8),
    sph(0.015, 0, HC - 0.028, 0.122),
  ]), M.skin));
  head.add(new THREE.Mesh(merge([
    sph(0.019, -0.068, HC - 0.045, 0.092, 1, 0.7, 0.35), sph(0.019, 0.068, HC - 0.045, 0.092, 1, 0.7, 0.35),
  ]), M.blush));
  const hair = new THREE.SphereGeometry(0.131, 22, 12, Math.PI - 0.62, Math.PI + 1.24, 0, 1.95);
  head.add(new THREE.Mesh(at(hair, 0, HC, -0.002), M.hair));
  const smile = new THREE.TorusGeometry(0.028, 0.0065, 6, 14, Math.PI);
  smile.rotateZ(Math.PI);
  smile.rotateX(0.42);
  head.add(new THREE.Mesh(at(smile, 0, HC - 0.045, 0.111), M.dark));
  const eyes = new THREE.Mesh(merge([sph(0.017, -0.043, 0, 0, 1, 1.25, 0.6), sph(0.017, 0.043, 0, 0, 1, 1.25, 0.6)]), M.dark);
  eyes.position.set(0, HC - 0.008, 0.114);
  head.add(eyes);

  // Şapka: tepe (iki yüzlü), ön yüzde mağaza adı, siperlik ve tepe düğmesi
  const capG = new THREE.Group();
  capG.position.y = HC + 0.035;
  capG.scale.y = 0.88; // kubbe biraz basık: kask değil kasket
  head.add(capG);
  const CR = 0.137;
  capG.add(new THREE.Mesh(new THREE.SphereGeometry(CR, 28, 14, 0, Math.PI * 2, 0, 1.62), M.capM));
  const tex = new THREE.CanvasTexture(capText(name));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  const front = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  capG.add(new THREE.Mesh(new THREE.SphereGeometry(CR + 0.0012, 24, 8, Math.PI / 2 - 0.82, 1.64, 0.78, 0.74), front));
  const visor = new THREE.CylinderGeometry(CR + 0.002, CR + 0.002, 0.012, 28, 1, false, -Math.PI / 2, Math.PI);
  visor.scale(1, 1, 1.6);
  const vm = new THREE.Mesh(visor, M.apron);
  vm.position.y = -0.006;
  vm.rotation.x = 0.13;
  capG.add(vm);
  capG.add(new THREE.Mesh(sph(0.013, 0, CR - 0.002, 0), M.capM));

  // Konuşma balonu: kameraya döner, açılıp kapanır; tıklamayı yakalamaz
  const bubbleMat = new THREE.SpriteMaterial({ transparent: true, opacity: 0, toneMapped: false, depthWrite: false });
  const bubble = new THREE.Sprite(bubbleMat);
  bubble.scale.set(0.82, 0.256, 1);
  bubble.position.set(0, 2.08, 0);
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

  // Dinlenme duruşu: eller tezgâhın üstünde
  const REST = { shX: -0.55, shZ: 0.12, elX: -0.3 };
  arms.forEach(a => { a.sh.rotation.set(REST.shX, 0, REST.shZ * a.s); a.el.rotation.set(REST.elX, 0, 0); });

  const st = {
    t: Math.random() * 10, bodyYaw: 0, headYaw: 0, headPitch: 0, blinkIn: 2.5, blink: 0,
    wave: 0, waveCd: 0, say: 0, sayTxt: '', hello: false, prevD: Infinity,
  };
  const v = new THREE.Vector3();

  /** Konuşma balonu + el sallama */
  const greet = (text, { wave = true } = {}) => {
    if (text) {
      bubbleMat.map = bubbleTex(text);
      bubbleMat.needsUpdate = true;
      st.sayTxt = text;
      st.say = 3.2;
      bubble.visible = true;
    }
    if (wave) { st.wave = 2.2; st.waveCd = 18; }
  };

  /**
   * Her kare: oyuncuya dön, göz kırp, nefes al; yaklaşınca selamla.
   * p: { x, z, eye, reduced, items } (oyuncunun dünya konumu)
   */
  const update = (dt, p) => {
    st.t += dt;
    root.updateWorldMatrix(true, false);
    v.set(p.x, p.eye, p.z);
    root.worldToLocal(v);
    const d = Math.hypot(v.x, v.z);
    const seen = d < 11;
    const ang = Math.atan2(v.x, v.z);
    const total = seen ? THREE.MathUtils.clamp(ang, -2.2, 2.2) : 0;
    const bodyTo = THREE.MathUtils.clamp(total * 0.55, -1.3, 1.3);
    const headTo = seen ? THREE.MathUtils.clamp(total - st.bodyYaw, -0.75, 0.75) : Math.sin(st.t * 0.31) * 0.25;
    const pitchTo = seen ? THREE.MathUtils.clamp(-Math.atan2(v.y - 1.7, Math.max(0.6, d)) * 0.6, -0.12, 0.12) : 0.04;
    st.bodyYaw += (bodyTo - st.bodyYaw) * Math.min(1, dt * 1.6);
    st.headYaw += (headTo - st.headYaw) * Math.min(1, dt * 4.5);
    st.headPitch += (pitchTo - st.headPitch) * Math.min(1, dt * 4);
    body.rotation.y = st.bodyYaw;
    head.rotation.set(st.headPitch, st.headYaw, Math.sin(st.t * 0.9) * 0.025);

    // Selam: ilk yaklaşmada "Hoş geldiniz", sonra arada bir el sallama
    st.waveCd = Math.max(0, st.waveCd - dt);
    if (d < 6.5 && st.prevD >= 6.5) {
      if (!st.hello) { st.hello = true; greet('Hoş geldiniz!'); }
      else if (!st.waveCd) greet(p.items > 0 ? 'Kasa burada, buyurun' : '', { wave: true });
    }
    st.prevD = d;

    // Nefes ve göz kırpma
    const still = p.reduced;
    torso.scale.set(1, 1 + (still ? 0 : Math.sin(st.t * 1.7) * 0.008), 1);
    st.blinkIn -= dt;
    if (st.blinkIn <= 0) { st.blink = 0.16; st.blinkIn = 2.2 + Math.random() * 3.2; }
    st.blink = Math.max(0, st.blink - dt);
    eyes.scale.y = st.blink > 0 ? 0.12 : 1;

    // El sallama: sağ üst kol (karakterin sağı -x) yana açılır, ön kol dik kalkıp sallanır
    const R = arms[0];
    const L = arms[1];
    st.wave = Math.max(0, st.wave - dt);
    const w = still ? 0 : Math.min(1, st.wave * 3, (2.2 - st.wave) * 5);
    const k = Math.min(1, dt * 10);
    R.sh.rotation.x += ((REST.shX * (1 - w) - 0.12 * w) - R.sh.rotation.x) * k;
    R.sh.rotation.z += ((-REST.shZ * (1 - w) - 1.62 * w) - R.sh.rotation.z) * k;
    R.el.rotation.x += ((REST.elX * (1 - w)) - R.el.rotation.x) * k;
    R.el.rotation.z = w * (-1.4 + Math.sin(st.t * 10) * 0.34);
    L.sh.rotation.x = REST.shX + (still ? 0 : Math.sin(st.t * 1.7) * 0.015);

    // Konuşma balonu: hafif büyüyerek açılır, süresi bitince söner
    if (st.say > 0 || bubbleMat.opacity > 0) {
      st.say = Math.max(0, st.say - dt);
      const to = st.say > 0 ? 1 : 0;
      bubbleMat.opacity += (to - bubbleMat.opacity) * Math.min(1, dt * 8);
      if (bubbleMat.opacity < 0.02 && !to) { bubbleMat.opacity = 0; bubble.visible = false; }
      const s = 0.9 + bubbleMat.opacity * 0.1;
      bubble.scale.set(0.82 * s, 0.256 * s, 1);
      bubble.position.y = 2.06 + (still ? 0 : Math.sin(st.t * 2.4) * 0.01);
    }
  };

  const dispose = () => { bubbles.forEach(t => t.dispose()); bubbles.clear(); };

  return { root, update, greet, dispose };
}
