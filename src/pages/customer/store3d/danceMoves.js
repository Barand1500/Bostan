import { BN } from './crowdFigures';

/*
 * Dans hareketleri: yalnız kemik açılarıyla yazılır (dirsek, diz yok): kol, bacak, kalça, gövde, baş ve kök (zıplama, dönme).
 * Kendi dansında (dance.js) ve Canlı Mağazada öteki müşterilerin bedeninde (peers.js) aynı pozlar oynar.
 * Beden yönü: beden kendi +z yönüne bakar; kol ve bacakta L +x tarafındadır.
 *   kol: rz = taraf·açı yana kaldırır (taraf L için +1), rx < 0 öne; bacak: rx < 0 öne tekme, rz = taraf·açı yana.
 */

export const BPM = 120;
const BEAT = 60 / BPM;
export const DANCE_S = 8 * BEAT;   // 8 vuruş
export const TADA_S = 0.8;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (x) => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };
const lerp = (a, b, k) => a + (b - a) * k;
const TAU = Math.PI * 2;
/** Neredeyse kare dalga: iki poz arasında vuruşa oturan hızlı geçiş */
const snap = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.3);

/* ---------- Danslar: (t: dans içindeki saniye) → kemik hedefleri ---------- */

/**
 * Her dans bir hedef nesnesi doldurur: aL/aR [rx, rz], lL/lR [rx, rz], torso [x, y, z], head [x, y, z],
 * hipY (kalça dönüşü), root [y (zıplama), ry (dönme), x (yana kayma)], mouth (0-1).
 */
export const DANCES = [
  {
    key: 'disko', label: 'Disko', // tek kol yukarı çapraz, sonra aşağı karşı tarafa
    pose(t, o) {
      const B = t / BEAT;
      const s = snap(Math.sin(B * Math.PI));
      const up = (s + 1) / 2;
      o.aR = [lerp(-0.55, -0.35, up), lerp(0.55, -2.55, up)];
      o.aL = [0.35, 0.55];
      o.torso = [0.04, lerp(0.25, -0.18, up), -0.1 * s];
      o.head = [lerp(0.25, -0.22, up), lerp(0.35, -0.3, up), 0.12 * s];
      o.lL = [0, 0.05];
      o.lR = [0, lerp(-0.05, -0.28, up)];
      o.root = [Math.abs(Math.sin(B * Math.PI)) * 0.03, 0, 0.05 * s];
      o.mouth = 0.25 + 0.3 * up;
    },
  },
  {
    key: 'tavuk', label: 'Tavuk dansı', // kanat çırpar, başını gagalar gibi öne atar, ayak değiştirir
    pose(t, o) {
      const B = t / BEAT;
      const flap = 0.5 + 0.5 * Math.sin(B * TAU * 2);
      o.aL = [0.45, 0.25 + 0.75 * flap];
      o.aR = [0.45, -(0.25 + 0.75 * flap)];
      o.torso = [0.3, 0.08 * Math.sin(B * Math.PI), 0];
      const peck = Math.max(0, Math.sin(B * TAU));
      o.head = [-0.35 + 0.75 * peck, 0.25 * snap(Math.sin(B * Math.PI * 0.5)), 0];
      const s = snap(Math.sin(B * Math.PI));
      o.lL = [-0.35 * Math.max(0, s), 0.12];
      o.lR = [-0.35 * Math.max(0, -s), -0.12];
      o.root = [Math.abs(Math.sin(B * Math.PI)) * 0.045, 0, 0];
      o.mouth = 0.15 + 0.6 * peck;
    },
  },
  {
    key: 'robot', label: 'Robot', // kesik kesik dört poz, aralarda titreme
    pose(t, o) {
      const B = t / BEAT;
      const P = [
        { aL: [-1.57, 0.04], aR: [0.05, -0.06], head: [0, 0.6, 0], tw: 0.25 },
        { aL: [0.05, 0.06], aR: [-1.57, -0.04], head: [0, -0.6, 0], tw: -0.25 },
        { aL: [-0.1, 1.57], aR: [-0.1, -1.57], head: [-0.18, 0, 0], tw: 0 },
        { aL: [-1.57, 0.25], aR: [-1.57, -0.25], head: [0.1, 0, 0.35], tw: 0 },
      ];
      const i = Math.floor(B) % P.length;
      const a = P[(i + P.length - 1) % P.length];
      const b = P[i];
      const k = ease((B - Math.floor(B)) / 0.22); // vuruşun başında hızlı geçiş, sonra donma
      const mix2 = (p, q) => [lerp(p[0], q[0], k), lerp(p[1], q[1], k)];
      const jit = Math.sin(t * 70) * 0.015 * (1 - k);
      o.aL = mix2(a.aL, b.aL);
      o.aR = mix2(a.aR, b.aR);
      o.head = [lerp(a.head[0], b.head[0], k), lerp(a.head[1], b.head[1], k) + jit, lerp(a.head[2], b.head[2], k)];
      o.torso = [0, lerp(a.tw, b.tw, k), jit];
      o.lL = [0, 0.04];
      o.lR = [0, -0.04];
      o.root = [0, 0, 0];
      o.mouth = 0;
    },
  },
  {
    key: 'kazak', label: 'Kazak tekmesi', // kollar önde, sırayla öne tekme
    pose(t, o) {
      const B = t / BEAT;
      const s = snap(Math.sin(B * Math.PI));
      o.aL = [-1.35, -0.3];
      o.aR = [-1.35, 0.3];
      o.torso = [-0.08, 0.1 * s, 0];
      o.head = [-0.1, -0.15 * s, 0.1 * s];
      o.lL = [-1.0 * Math.max(0, s), 0.06];
      o.lR = [-1.0 * Math.max(0, -s), -0.06];
      o.root = [0.05 + Math.abs(Math.sin(B * Math.PI)) * 0.06, 0, 0];
      o.mouth = 0.55;
    },
  },
  {
    key: 'salla', label: 'Kalça salla', // kollar havada iki yana, kalça fırıl fırıl
    pose(t, o) {
      const B = t / BEAT;
      const s = Math.sin(B * Math.PI);
      const w = Math.sin(B * TAU);
      o.aL = [-0.1, 2.75 + 0.32 * s];
      o.aR = [-0.1, -2.75 + 0.32 * s];
      o.hipY = 0.42 * w;
      o.torso = [0, -0.25 * w, -0.16 * s];
      o.head = [-0.12, 0.2 * w, 0.22 * s];
      o.lL = [0, 0.1 + 0.08 * w];
      o.lR = [0, -0.1 + 0.08 * w];
      o.root = [Math.abs(w) * 0.02, 0, 0.06 * s];
      o.mouth = 0.45 + 0.4 * Math.abs(s);
    },
  },
  {
    key: 'firildak', label: 'Fırıldak', // kollar açık iki tur döner, arada zıplar
    pose(t, o) {
      const B = t / BEAT;
      const spin = B < 2 ? ease(B / 2) : B < 4 ? 1 : B < 6 ? 1 + ease((B - 4) / 2) : 2;
      const hop = B >= 2 && B < 4 ? Math.abs(Math.sin((B - 2) * Math.PI)) : B >= 6 ? Math.abs(Math.sin((B - 6) * Math.PI)) : 0;
      o.aL = [-0.15, 1.5 + 0.15 * Math.sin(B * TAU)];
      o.aR = [-0.15, -1.5 + 0.15 * Math.sin(B * TAU)];
      o.torso = [0, 0, 0.12 * Math.sin(B * Math.PI)];
      o.head = [-0.15, 0, -0.12 * Math.sin(B * Math.PI)];
      o.lL = [0, 0.18];
      o.lR = [-0.2 * (1 - hop), -0.35];
      o.root = [hop * 0.12, spin * TAU, 0];
      o.mouth = 0.6;
    },
  },
];

/** Bitiş: iki kol V, küçük zıplama, ağız açık */
function tada(k, o) {
  const hop = Math.sin(clamp(k * 1.6, 0, 1) * Math.PI) * 0.14;
  o.aL = [-0.25, 2.45];
  o.aR = [-0.25, -2.45];
  o.torso = [-0.08, 0, 0];
  o.head = [-0.25, 0, 0];
  o.lL = [0, 0.16];
  o.lR = [0, -0.16];
  o.root = [hop, o.root ? o.root[1] : 0, 0];
  o.mouth = 0.9;
}

const tgt = () => ({ aL: null, aR: null, lL: null, lR: null, torso: null, head: null, hipY: 0, root: [0, 0, 0], mouth: 0 });
const T1 = tgt();
const T2 = tgt();
const rot = (bone, x, y, z, k) => { const r = bone.rotation; r.set(lerp(r.x, x, k), lerp(r.y, y, k), lerp(r.z, z, k)); };

/**
 * Bedene dans pozu: önce poseFigure ile duruş kurulmuş olmalı. idx: dans, t: dansın saniyesi
 * (DANCE_S sonrası ta-da), k: ağırlık (0: duruş, 1: tam dans). Kök kemiği her çağrıda yeniden yazılır.
 */
export function dancePose(f, idx, t, k) {
  const b = f.bones;
  const o = Object.assign(T1, tgt());
  const D = DANCES[((idx % DANCES.length) + DANCES.length) % DANCES.length];
  if (t < DANCE_S) D.pose(Math.max(0, t), o);
  else {
    // Dansın son pozundan ta-da'ya yumuşak geçiş
    D.pose(DANCE_S - 1e-3, o);
    const m = ease((t - DANCE_S) / 0.18);
    const q = Object.assign(T2, tgt());
    q.root = [0, o.root[1], 0];
    tada((t - DANCE_S) / TADA_S, q);
    for (const key of ['aL', 'aR', 'lL', 'lR']) o[key] = [lerp(o[key][0], q[key][0], m), lerp(o[key][1], q[key][1], m)];
    for (const key of ['torso', 'head']) o[key] = o[key].map((v, i) => lerp(v, q[key][i], m));
    o.root = [lerp(o.root[0], q.root[0], m), o.root[1], lerp(o.root[2], 0, m)];
    o.hipY = lerp(o.hipY, 0, m);
    o.mouth = lerp(o.mouth, q.mouth, m);
  }
  rot(b[BN.armL], o.aL[0], 0, o.aL[1], k);
  rot(b[BN.armR], o.aR[0], 0, o.aR[1], k);
  rot(b[BN.legL], o.lL[0], 0, o.lL[1], k);
  rot(b[BN.legR], o.lR[0], 0, o.lR[1], k);
  rot(b[BN.torso], o.torso[0], o.torso[1], o.torso[2], k);
  rot(b[BN.head], o.head[0], o.head[1], o.head[2], k);
  b[BN.hips].rotation.y = lerp(b[BN.hips].rotation.y, o.hipY, k);
  b[BN.root].position.set(o.root[2] * k, o.root[0] * k, 0);
  b[BN.root].rotation.y = o.root[1] * k;
  const open = lerp(b[BN.mouth].scale.y, Math.max(1e-4, o.mouth), k);
  b[BN.mouth].scale.set(1, open, 1);
  b[BN.smile].scale.setScalar(open > 0.02 ? 1e-4 : 1);
}

/** Dansın tamamı (ta-da dahil) */
export const DANCE_TOTAL = DANCE_S + TADA_S;

/* ---------- Seyirci: dansa tepki veren gezen müşteriler (crowd.js) ---------- */

/** Seyirci tepkileri; 'join' dansın kendisidir (dancePose) */
export const CHEER_KINDS = ['clap', 'cheer', 'laugh', 'shake'];

/**
 * Seyirci pozu: önce poseFigure ile duruş kurulmuş olmalı. kind: clap | cheer | laugh | shake,
 * t: tepkinin saniyesi, beat: dansın vuruşu (alkış vuruşa oturur), fast: ta-da alkışı, k: ağırlık.
 */
export function cheerPose(f, kind, t, beat, fast, k) {
  const b = f.bones;
  const o = Object.assign(T1, tgt());
  if (kind === 'clap') {
    // Eller önde, vuruşta birleşir (ta-da'da hızlı ve düzensiz alkış)
    const frac = fast ? (t * 3.4) % 1 : ((beat % 1) + 1) % 1;
    const open = Math.pow(Math.sin(frac * Math.PI), 0.6);
    o.aL = [-1.15, -0.34 + 0.3 * open];
    o.aR = [-1.15, 0.34 - 0.3 * open];
    o.torso = [0.02, 0, 0];
    o.head = [0.06 * Math.sin(beat * Math.PI * 2), 0, 0];
    o.mouth = 0;
  } else if (kind === 'cheer') {
    // Kollar havada sallanır, vuruşta hafif zıplar
    o.aL = [-0.2, 2.5 + 0.25 * Math.sin(t * 7)];
    o.aR = [-0.2, -2.5 - 0.25 * Math.sin(t * 7 + 1.3)];
    o.torso = [-0.05, 0, 0.06 * Math.sin(t * 3.5)];
    o.head = [-0.18, 0, 0.1 * Math.sin(t * 3.5)];
    o.root = [Math.abs(Math.sin(beat * Math.PI)) * 0.035, 0, 0];
    o.mouth = 0.75;
  } else if (kind === 'laugh') {
    // Geriye yaslanıp karnını tutarak sarsıla sarsıla güler
    const shake = Math.sin(t * 15);
    o.aL = [-0.55, -0.22];
    o.aR = [-0.55, 0.22];
    o.torso = [-0.16 + 0.04 * shake, 0, 0];
    o.head = [-0.32 + 0.05 * shake, 0, 0.06 * Math.sin(t * 4)];
    o.mouth = 0.55 + 0.35 * Math.abs(shake);
  } else {
    // shake: eller arkada, "tövbe tövbe" diye başını iki yana sallar
    o.aL = [0.38, 0.12];
    o.aR = [0.38, -0.12];
    o.torso = [0.04, 0, 0];
    o.head = [0.12, 0.38 * Math.sin(t * 6.5), 0];
    o.mouth = 0;
  }
  if (o.aL) { rot(b[BN.armL], o.aL[0], 0, o.aL[1], k); rot(b[BN.armR], o.aR[0], 0, o.aR[1], k); }
  if (o.torso) rot(b[BN.torso], o.torso[0], o.torso[1], o.torso[2], k);
  if (o.head) rot(b[BN.head], o.head[0], o.head[1], o.head[2], k);
  b[BN.root].position.set(0, o.root[0] * k, 0);
  b[BN.root].rotation.y = 0;
  const open = lerp(b[BN.mouth].scale.y, Math.max(1e-4, o.mouth), k);
  b[BN.mouth].scale.set(1, open, 1);
  b[BN.smile].scale.setScalar(open > 0.02 ? 1e-4 : 1);
}

/** Tepki bitince kök kemiği (zıplama, dönme) yerine */
export function resetRoot(f) {
  f.bones[BN.root].position.set(0, 0, 0);
  f.bones[BN.root].rotation.y = 0;
}
