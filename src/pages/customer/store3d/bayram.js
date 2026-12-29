import * as THREE from 'three';
import { DIM } from './layout';
import { canvasTex, mergeAll, quad } from './world';
import { FONT, makeCanvas } from './art';
import { ARM, BN, CAST, KID } from './crowdFigures';
import { makeGreeter } from './greeter';
import { at, box, bulbs, cyl, seeded, sph, tint, vmat } from './festKit';

/*
 * Bayram süsleri (Ayarlar > 3D Mağaza > Sahne > Bayram ve Yılbaşı Süsü; utils/magaza3d.js activeSus).
 * Aynı anda yalnız biri kurulur; Yılbaşı xmas.js'te.
 * - 23 Nisan ve 29 Ekim: cephede iki dalgalanan Türk bayrağı, sayvanda bayrak dizisi, camda bayrak ve kutlama
 *   çıkartması. 23 Nisan'da kapı yanlarında balon demetleri ve kapıda bayrak sallayan çocuk; 29 Ekim'de bayrak
 *   sallayan esnaf. Müşterilerin çocukları elinde bayrakla gezer (crowd.js, handFlag).
 * - Ramazan Bayramı: sayvanın altında renkli camlı fenerler, ortada ışıklı ay yıldız, sayvanda sıcak ampuller,
 *   camda "Bayramınız Mübarek Olsun" ve kapıda şeker tepsisiyle ikram eden dede.
 * Bayrak 2893 sayılı Türk Bayrağı Kanunu'nun oranlarıyla çizilir (drawFlag). Gerçek kişi tasviri yok.
 */

export const FLAG_RED = '#e30a17';
const WHITE = '#ffffff';
const GOLD = '#e7b24a';
const INK = '#1f2433';
const ACC_D = '#2f3fb8';

/** Beş köşeli yıldız (rot: ilk ucun açısı) */
function star(x, cx, cy, R, rot) {
  const r = R * 0.381966;
  x.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = rot + (i * Math.PI) / 5;
    const rr = i % 2 ? r : R;
    if (i) x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    else x.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  x.closePath();
  x.fill();
}

/**
 * Türk bayrağı, G = yükseklik (boy 1,5 G). Kanundaki oranlar: dış ay çemberinin merkezi gönderden G/2, çapı G/2;
 * iç ay çemberi merkezler arası G/16, çapı 0,4 G; yıldızın çevrel çemberi G/4 çaplı ve iç ay çemberinin gönder
 * yanından G/3 uzakta; yıldızın bir ucu göndere bakar.
 */
export function drawFlag(x, ox, oy, G) {
  x.fillStyle = FLAG_RED;
  x.fillRect(ox, oy, 1.5 * G, G);
  const cy = oy + G / 2;
  x.fillStyle = WHITE;
  x.beginPath(); x.arc(ox + 0.5 * G, cy, 0.25 * G, 0, Math.PI * 2); x.fill();
  x.fillStyle = FLAG_RED;
  x.beginPath(); x.arc(ox + 0.5625 * G, cy, 0.2 * G, 0, Math.PI * 2); x.fill();
  x.fillStyle = WHITE;
  star(x, ox + (0.3625 + 1 / 3 + 0.125) * G, cy, 0.125 * G, Math.PI);
}

/** Bayrak dokusu (gönder solda) */
export function flagTexture({ w = 384, aniso = 4 } = {}) {
  const c = makeCanvas(w, Math.round(w / 1.5));
  drawFlag(c.getContext('2d'), 0, 0, c.height);
  return canvasTex(c, { aniso, once: true });
}

/**
 * Elde taşınan küçük bayrak: sopa yukarı, hafif öne eğik; bayrak dışa doğru (crowd.js, sol ele takılır).
 * Dönen Object3D'yi kolun kemiğine ekleyin; malzemeleri dokuyla birlikte kemik ağacıyla atılır.
 */
export function handFlag(tex, { len = 0.6, w = 0.3 } = {}) {
  const h = w / 1.5;
  const o = new THREE.Object3D();
  o.position.set(0, -ARM - 0.01, 0.02);
  o.rotation.x = 0.45;
  const stick = new THREE.Mesh(cyl(0.008, 0.008, len, 6).translate(0, len / 2 - 0.05, 0), new THREE.MeshStandardMaterial({ color: 0xd8c6a4, roughness: 0.8 }));
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(w / 2 + 0.006, len - 0.05 - h / 2 - 0.005, 0), new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.85 }));
  stick.raycast = () => {};
  flag.raycast = () => {};
  o.add(stick, flag);
  return o;
}

/** Dalgalanan bayrak: gönder kenarı yerel x = 0'da, dalga uca doğru büyür (yüzey normali her karede yenilenir) */
function wavingFlag(tex, w, { seg = [18, 8], amp = 0.07, speed = 4.6, reduced = false, phase = 0 } = {}) {
  const h = w / 1.5;
  const g = new THREE.PlaneGeometry(w, h, seg[0], seg[1]);
  g.translate(w / 2, 0, 0);
  const pos = g.attributes.position;
  const base = Float32Array.from(pos.array);
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.82 }));
  mesh.raycast = () => {};
  const shape = (t) => {
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3];
      const y = base[i * 3 + 1];
      const u = x / w;
      const z = amp * u * (Math.sin(u * 6.5 - t * speed + phase + y * 1.2) + 0.3 * Math.sin(u * 13 - t * speed * 1.6 + phase));
      pos.setXYZ(i, x * (1 - 0.035 * u), y - amp * 0.35 * u * u, z);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
  };
  shape(0.8);
  return { mesh, h, update: reduced ? () => {} : (t) => shape(t) };
}

/* ============================ Cam çıkartması ============================ */

function fit(x, text, maxW, px, weight = 800) {
  let p = px;
  x.font = `${weight} ${p}px ${FONT}`;
  while (p > 24 && x.measureText(text).width > maxW) { p -= 3; x.font = `${weight} ${p}px ${FONT}`; }
  return p;
}

function roundRect(x, l, t, w, h, r) {
  x.beginPath();
  x.moveTo(l + r, t);
  x.arcTo(l + w, t, l + w, t + h, r);
  x.arcTo(l + w, t + h, l, t + h, r);
  x.arcTo(l, t + h, l, t, r);
  x.arcTo(l, t, l + w, t, r);
  x.closePath();
}

/** Ay yıldız (ramazan çıkartması): bayraktaki oranlarla, renk serbest */
function crescent(x, cx, cy, G, color) {
  x.save();
  x.fillStyle = color;
  x.beginPath(); x.arc(cx, cy, 0.25 * G, 0, Math.PI * 2); x.fill();
  x.globalCompositeOperation = 'destination-out';
  x.beginPath(); x.arc(cx + 0.0625 * G, cy, 0.2 * G, 0, Math.PI * 2); x.fill();
  x.restore();
  x.fillStyle = color;
  star(x, cx + (-0.1375 + 1 / 3 + 0.125) * G, cy, 0.125 * G, Math.PI);
}

/** Sağ cam çıkartması (4:1): solda bayrak ya da ay yıldız, sağda kutlama yazısı */
function stickerCanvas(kind, year) {
  const W = 2048;
  const H = 512;
  const c = makeCanvas(W, H);
  const x = c.getContext('2d');
  const dark = kind === 'ramazan';
  x.fillStyle = dark ? ACC_D : WHITE;
  roundRect(x, 8, 8, W - 16, H - 16, 40);
  x.fill();
  if (!dark) {
    x.fillStyle = FLAG_RED;
    x.fillRect(8, H - 46, W - 16, 22);
  }
  const G = 300;
  if (dark) crescent(x, 70 + 0.5 * G, H / 2, G * 1.15, GOLD);
  else drawFlag(x, 64, (H - G) / 2 - 10, G);
  const tx = 64 + 1.5 * G + 64;
  const tw = W - tx - 70;
  x.textBaseline = 'alphabetic';
  x.textAlign = 'left';
  const lines = kind === 'ramazan'
    ? [['RAMAZAN BAYRAMI', GOLD, 56, 700], ['Bayramınız', WHITE, 150, 800], ['Mübarek Olsun', GOLD, 150, 800]]
    : kind === 'nisan23'
      ? [['ULUSAL EGEMENLİK VE ÇOCUK BAYRAMI', FLAG_RED, 56, 700], ['23 Nisan', INK, 150, 800], ['Kutlu Olsun', FLAG_RED, 150, 800]]
      : [[`29 EKİM · CUMHURİYETİMİZİN ${year - 1923}. YILI`, FLAG_RED, 56, 700], ['Cumhuriyet Bayramımız', INK, 132, 800], ['Kutlu Olsun', FLAG_RED, 132, 800]];
  let y = 112;
  lines.forEach(([t, col, px, wt], i) => {
    const p = fit(x, t, tw, px, wt);
    if (i === 0 && wt === 700) x.letterSpacing = '4px';
    x.fillStyle = col;
    x.fillText(t, tx, y);
    x.letterSpacing = '0px';
    y += i === 0 ? p * 0.6 + 120 : p * 1.04;
  });
  return c;
}

/* ============================ Kurulum ============================ */

/** e: StoreEngine; kind: 'ramazan' | 'nisan23' | 'ekim29'. Dönen: { group, update(dt, t), dispose() } */
export function buildBayram(e, kind) {
  const { layout, mobile, reduced } = e;
  const { bounds } = layout;
  const hw = DIM.DOOR_W / 2;
  const wx = Math.max(hw + 1.4, Math.min(8, bounds.maxX - 0.8)); // world.js cephe ile aynı
  const w0 = hw + 0.6;
  const fw = Math.min(7.2, 2 * wx - 1); // tabela genişliği
  const group = new THREE.Group();
  const xv = [];   // köşe renkli, mat
  const shiny = []; // köşe renkli, parlak (balon, altın)
  const updates = [];
  const rnd = seeded(71);
  const aniso = mobile ? 2 : 8;
  const flags = kind !== 'ramazan';
  const ftex = flags ? flagTexture({ w: mobile ? 384 : 768, aniso }) : null;

  /* ---------- Sayvan: bayrak dizisi (23 Nisan, 29 Ekim) ya da sıcak ampuller (Ramazan) ---------- */
  const span = wx + 0.2;
  const nSw = Math.max(2, Math.round((2 * span) / 1.5));
  const swW = (2 * span) / nSw;
  const SAG = 0.2;
  const cordY = (u) => 2.975 - SAG * 4 * u * (1 - u);
  const bunting = [];
  const lightList = [];
  for (let k = 0; k < nSw; k++) {
    const xa = -span + k * swW;
    const path = [];
    for (let i = 0; i <= 16; i++) path.push(new THREE.Vector3(xa + (i / 16) * swW, cordY(i / 16), 2.05));
    xv.push(tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 24, 0.006, 4), flags ? '#f2f2f2' : '#5a4a2e'));
    if (flags) {
      const fwid = 0.27;
      const n = Math.max(3, Math.floor(swW / 0.34));
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n;
        const xc = xa + u * swW;
        const slope = Math.atan2(-SAG * 4 * (1 - 2 * u), swW); // ipin eğimi (x boyunca)
        const g = new THREE.PlaneGeometry(fwid, fwid / 1.5);
        g.translate(0, -fwid / 3, 0); // üst kenar ipte
        bunting.push(at(g, xc, cordY(u) - 0.004, 2.05, [(rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.3, slope]));
      }
    } else {
      const nb = Math.max(4, Math.round(swW / (mobile ? 0.24 : 0.17)));
      for (let i = 1; i < nb; i++) {
        const u = i / nb;
        lightList.push({ x: xa + u * swW, y: cordY(u) - 0.035, z: 2.05, c: i % 3 ? '#ffd27a' : '#fff1c9' });
      }
    }
  }
  if (bunting.length) {
    const m = new THREE.Mesh(mergeAll(bunting), new THREE.MeshStandardMaterial({ map: ftex, side: THREE.DoubleSide, roughness: 0.85 }));
    m.raycast = () => {};
    group.add(m);
  }

  /* ---------- Cephe: iki eğik gönderde dalgalanan bayrak (tabelanın iki yanında, ikisi de sağa açılır) ---------- */
  if (flags) {
    const FW = mobile ? 1.2 : 1.35;
    const tilt = 0.87; // gönder dikeyden ~50° öne eğik
    const L = 2.05;
    const poleM = new THREE.MeshStandardMaterial({ color: 0xe9ecf2, roughness: 0.35, metalness: 0.6 });
    [-(fw / 2 + 0.3 + FW), fw / 2 + 0.3].forEach((px, i) => {
      const g = new THREE.Group();
      g.position.set(px, 3.55, 0.31);
      g.rotation.x = tilt;
      const pole = new THREE.Mesh(mergeAll([cyl(0.022, 0.022, L, 10).translate(0, L / 2, 0), sph(0.045, 10, 8).translate(0, L + 0.03, 0), box(0.12, 0.12, 0.04).translate(0, 0, -0.02)]), poleM);
      pole.raycast = () => {};
      const fl = wavingFlag(ftex, FW, { reduced, phase: i * 1.7 });
      fl.mesh.position.set(0.02, L - 0.06 - fl.h / 2, 0);
      g.add(pole, fl.mesh);
      group.add(g);
      updates.push((dt, t) => fl.update(t));
    });
  }

  /* ---------- Camlar: sağda kutlama çıkartması, solda bayrak (23 Nisan, 29 Ekim) ---------- */
  {
    const ww = wx - w0;
    const z = 0.205;
    const year = new Date().getFullYear();
    const st = canvasTex(stickerCanvas(kind, year), { aniso, once: true });
    const tw = Math.min(2.6, ww - 0.3);
    if (ww > 1.2) {
      const sy = flags ? 2.3 : 1.85; // Ramazan'da fenerlerin altında kalsın
      const m = new THREE.Mesh(quad((w0 + wx) / 2, sy, z, 0, 1, tw, tw / 4), new THREE.MeshBasicMaterial({ map: st, transparent: true, toneMapped: false }));
      m.raycast = () => {};
      group.add(m);
    } else st.dispose();
    if (flags && ww > 1.0) {
      const s = Math.min(1.1, ww - 0.4);
      const m = new THREE.Mesh(quad(-(w0 + wx) / 2, 2.3, z, 0, 1, s, s / 1.5), new THREE.MeshBasicMaterial({ map: ftex, toneMapped: false }));
      m.raycast = () => {};
      group.add(m);
    }
  }

  /* ---------- 23 Nisan: kapının iki yanında kırmızı beyaz balon demeti, hafifçe salınır ---------- */
  if (kind === 'nisan23') {
    [-1, 1].forEach((sg, ci) => {
      const g = new THREE.Group();
      g.position.set(sg * (hw + 0.32), 1.25, 0.46);
      const parts = [];
      const lines = [];
      const n = mobile ? 4 : 6;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + ci;
        const r = 0.12 + (i % 2) * 0.1;
        const bx = Math.cos(a) * r * 1.3 + sg * 0.05;
        const by = 0.95 + (i % 3) * 0.2 + rnd() * 0.08;
        const bz = Math.sin(a) * r * 0.6 + 0.08;
        const col = i % 2 ? WHITE : FLAG_RED;
        parts.push(tint(at(sph(0.15, 16, 12), bx, by, bz, [0, 0, (rnd() - 0.5) * 0.3], [1, 1.2, 1]), col));
        parts.push(tint(at(new THREE.ConeGeometry(0.025, 0.04, 8), bx, by - 0.19, bz, [Math.PI, 0, 0]), col));
        lines.push(tint(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(bx, by - 0.21, bz)), 1, 0.003, 3), '#d9d9d9'));
      }
      const m = new THREE.Mesh(mergeAll(parts), vmat({ roughness: 0.25, metalness: 0.05 }));
      const l = new THREE.Mesh(mergeAll(lines), vmat({ roughness: 0.9 }));
      m.raycast = () => {};
      l.raycast = () => {};
      g.add(m, l);
      group.add(g);
      if (!reduced) updates.push((dt, t) => { g.rotation.z = Math.sin(t * 0.9 + ci * 2) * 0.05; g.rotation.x = Math.sin(t * 0.7 + ci) * 0.04; });
    });
  }

  /* ---------- Ramazan: fenerler, ortada ışıklı ay yıldız ---------- */
  if (kind === 'ramazan') {
    const glass = ['#ffcf7a', '#ff9f6e', '#a9bcff', '#ffe09a', '#8fd6b4'];
    const frame = [];
    const body = [];
    const xs = [];
    for (const sg of [-1, 1]) {
      const a = w0 + 0.35;
      const b = wx - 0.3;
      const n = Math.max(1, Math.round((b - a) / (mobile ? 1.2 : 0.9)) + 1);
      for (let i = 0; i < n; i++) xs.push(sg * (n === 1 ? (a + b) / 2 : a + (i * (b - a)) / (n - 1)));
    }
    xs.forEach((lx, i) => {
      const drop = 0.22 + (i % 2) * 0.2;
      const top = 3.02 - drop;
      const z = 1.55;
      const c = glass[i % glass.length];
      frame.push(tint(at(cyl(0.003, 0.003, drop, 3), lx, 3.02 - drop / 2, z), '#5a4a2e'));
      frame.push(tint(at(new THREE.TorusGeometry(0.02, 0.005, 5, 10), lx, top, z), GOLD));
      frame.push(tint(at(new THREE.ConeGeometry(0.085, 0.1, 8), lx, top - 0.06, z), GOLD));
      frame.push(tint(at(cyl(0.09, 0.09, 0.018, 8), lx, top - 0.115, z), GOLD));
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2;
        frame.push(tint(at(box(0.008, 0.22, 0.008), lx + Math.cos(ang) * 0.086, top - 0.235, z + Math.sin(ang) * 0.086), GOLD));
      }
      frame.push(tint(at(cyl(0.09, 0.09, 0.018, 8), lx, top - 0.355, z), GOLD));
      frame.push(tint(at(new THREE.ConeGeometry(0.06, 0.08, 8), lx, top - 0.405, z, [Math.PI, 0, 0]), GOLD));
      body.push(tint(at(cyl(0.082, 0.082, 0.22, 8), lx, top - 0.235, z), c));
      lightList.push({ x: lx, y: top - 0.235, z, c });
    });
    // Ay yıldız: bayraktaki oranlarla altın gövde, dış yayında ampuller; sayvanın altında iki iple asılı
    const G = 1.15;
    const R = 0.25 * G;
    const d = 0.0625 * G;
    const r = 0.2 * G;
    const ix = (d * d + R * R - r * r) / (2 * d);
    const iy = Math.sqrt(R * R - ix * ix);
    const a1 = Math.atan2(iy, ix);
    const b1 = Math.atan2(iy, ix - d);
    const cr = new THREE.Shape();
    cr.moveTo(ix, iy);
    cr.absarc(0, 0, R, a1, Math.PI * 2 - a1, false);
    cr.absarc(d, 0, r, -b1, b1, true);
    const sx = (-0.1375 + 1 / 3 + 0.125) * G;
    const sR = 0.125 * G;
    const stS = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const ang = Math.PI + (i * Math.PI) / 5;
      const rr = i % 2 ? sR * 0.381966 : sR;
      if (i) stS.lineTo(sx + Math.cos(ang) * rr, Math.sin(ang) * rr);
      else stS.moveTo(sx + Math.cos(ang) * rr, Math.sin(ang) * rr);
    }
    const ext = { depth: 0.03, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 24 };
    const cy = 2.6;
    const cz = 1.72;
    const cx = -0.06;
    shiny.push(tint(at(new THREE.ExtrudeGeometry([cr, stS], ext), cx, cy, cz - 0.015), GOLD));
    for (const hx of [-R * 0.55, sx]) frame.push(tint(at(cyl(0.003, 0.003, 3.02 - cy - 0.12, 3), cx + hx, (3.02 + cy + 0.12) / 2, cz), '#5a4a2e'));
    for (let i = 0; i <= 14; i++) {
      const ang = a1 + 0.12 + ((Math.PI * 2 - 2 * a1 - 0.24) * i) / 14;
      lightList.push({ x: cx + Math.cos(ang) * (R + 0.03), y: cy + Math.sin(ang) * (R + 0.03), z: cz + 0.03, c: '#fff1c9' });
    }
    // Fenerin camı içten yanar gibi: ışıktan etkilenmeyen düz renk
    const bm = new THREE.Mesh(mergeAll(body), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
    bm.raycast = () => {};
    group.add(bm);
    shiny.push(...frame);
  }
  if (lightList.length) {
    const lights = bulbs(lightList, { r: 0.026, halo: kind === 'ramazan' ? 0.32 : 0.24, reduced });
    group.add(lights.group);
    updates.push(lights.update);
  }

  /* ---------- Kapıda karşılayıcı ---------- */
  const fmat = vmat({ roughness: 0.72 });
  const byKey = (k) => CAST.find(c => c.key === k);
  let greeter;
  if (kind === 'ramazan') {
    // Dede, sağ elinde lokum ve şeker tepsisi; tepsi kolun eğiminden bağımsız düz durur
    const spec = { ...byKey('dede'), item: null, hunch: 0.06 };
    const tray = [];
    tray.push(tint(at(cyl(0.17, 0.16, 0.014, 20), 0, 0, 0), '#d9d4c8'));
    tray.push(tint(at(new THREE.TorusGeometry(0.168, 0.009, 6, 24), 0, 0.007, 0, [Math.PI / 2, 0, 0]), GOLD));
    const sweets = ['#f6efe6', '#f2b8c6', '#f6efe6', '#c8e6b8', '#f6efe6', '#f2b8c6']; // lokum
    const candy = ['#e94b4b', '#4f63e0', '#f2b63a']; // ambalajlı şeker
    for (let i = 0; i < 12; i++) {
      const ang = i * 2.39996;
      const rr = 0.035 + 0.1 * Math.sqrt(i / 12);
      const px = Math.cos(ang) * rr;
      const pz = Math.sin(ang) * rr;
      if (i % 3 === 2) tray.push(tint(at(cyl(0.014, 0.014, 0.05, 8), px, 0.022, pz, [0, ang, Math.PI / 2]), candy[Math.floor(i / 3) % 3]));
      else tray.push(tint(at(box(0.032, 0.026, 0.032), px, 0.021, pz, [0, ang, 0]), sweets[i % sweets.length]));
    }
    const trayM = new THREE.Mesh(mergeAll(tray), vmat({ roughness: 0.55 }));
    trayM.position.set(0, 0.02, 0.09);
    trayM.raycast = () => {};
    const holder = new THREE.Object3D();
    holder.rotation.order = 'ZYX';
    holder.position.set(0, -ARM - 0.01, 0.02);
    holder.add(trayM);
    greeter = makeGreeter(e, {
      spec, mat: fmat, scale: 1.02, sound: 'chime', laugh: false,
      line: (leaving, n) => (leaving ? ['İyi bayramlar!', 'Yine bekleriz.'] : n > 1 ? ['Yine buyurun!', 'Bayramınız mübarek olsun.'] : ['Bayramınız mübarek olsun!', 'Buyurun, şekerimiz var.']),
      hold: (f, t) => {
        const bob = reduced ? 0 : Math.sin(t * 1.3) * 0.04;
        const rx = -1.05 + bob;
        const rz = -0.18;
        f.bones[BN.armR].rotation.set(rx, 0, rz);
        holder.rotation.set(-rx, 0, -rz);
      },
    });
    greeter.f.bones[BN.armR].add(holder);
  } else {
    // Sol elde bayrak, kol havada sağa sola sallanır; selamda sağ el sallanır
    const kid = kind === 'nisan23';
    const spec = kid
      ? { ...KID, hold: null, hair: 'short', top: '#d7262e', skirt: false, bottom: '#f4f4f6', shoes: '#f4f4f6' }
      : { ...byKey('esnaf'), item: null };
    const fl = wavingFlag(ftex, kid ? 0.42 : 0.48, { seg: [10, 5], amp: 0.035, speed: 6, reduced });
    const holder = new THREE.Object3D();
    holder.rotation.order = 'ZYX';
    holder.position.set(0, -ARM - 0.015, 0.02);
    const len = kid ? 0.62 : 0.7;
    const stick = new THREE.Mesh(cyl(0.01, 0.01, len, 6).translate(0, len / 2 - 0.06, 0), new THREE.MeshStandardMaterial({ color: 0xd8c6a4, roughness: 0.8 }));
    stick.raycast = () => {};
    fl.mesh.position.set(0.01, len - 0.07 - fl.h / 2, 0);
    holder.add(stick, fl.mesh);
    greeter = makeGreeter(e, {
      spec, mat: fmat, scale: kid ? 0.82 : 1.05, sound: 'chime', waveSide: 'R',
      line: kid
        ? (leaving) => (leaving ? ['İyi bayramlar!', 'Yine bekleriz.'] : ['23 Nisan kutlu olsun!', 'Hoş geldiniz!'])
        : (leaving) => (leaving ? ['İyi bayramlar!', 'Yine bekleriz.'] : ['Cumhuriyet Bayramımız kutlu olsun!', 'Hoş geldiniz.']),
      hold: (f, t) => {
        const sw = reduced ? 0 : Math.sin(t * (kid ? 3.4 : 2.6));
        const rx = 0.25;
        const rz = 2.3 + sw * 0.22;
        f.bones[BN.armL].rotation.set(rx, 0, rz);
        holder.rotation.set(-rx, 0, -rz + sw * 0.35);
        fl.update(t);
      },
    });
    greeter.f.bones[BN.armL].add(holder);
  }
  group.add(greeter.mesh);
  updates.push(greeter.update);

  if (xv.length) group.add(new THREE.Mesh(mergeAll(xv), vmat({ roughness: 0.75 })));
  if (shiny.length) group.add(new THREE.Mesh(mergeAll(shiny), vmat({ roughness: 0.25, metalness: 0.6 })));
  group.traverse(o => { if (o.isMesh && !o.isSkinnedMesh) o.raycast = () => {}; });

  const update = (dt, t) => { for (const u of updates) u(dt, t); };
  return { group, update, dispose: () => greeter.dispose() };
}
