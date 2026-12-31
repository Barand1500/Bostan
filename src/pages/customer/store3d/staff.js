import * as THREE from 'three';
import { buildFigure, poseFigure } from './crowdFigures';
import { canvasTex } from './world';
import { blobCanvas } from './peers';

/*
 * Mağaza görevlisi: yönetici Canlı Pano'dan bir müşteriye yazınca mağazada beliren personel (beyaz gömlek, indigo yelek).
 * Müşterinin ekranında arkasından bir yerden çıkıp ona doğru yürür (yol bulma: engine.nav), yanında durur, ona döner,
 * ilk sözde el sallar; söylediği başının üstündeki balonda görünür. Sohbet bitince geldiği yere yürüyüp kaybolur.
 * Canlı Pano'da da aynı görevli konuşulan kişinin yanına yürür; iki taraf yolu kendisi hesaplar (aynı yerde buluşurlar).
 * Ad etiketi ve balon peers.js'teki müşteri etiketleriyle aynı görünümdedir (.s3-peer), görevli olduğu rozetle belli olur.
 * engine: StoreEngine (nav, layout, camera, canvas, pos, yaw, watching, watch, reduced). Dönen: { group, update, come, say, leave, dispose }
 */

const SPEC = {
  key: 'gorevli', scale: 1.04, skin: '#e1ab86', hair: 'short', hairC: '#2b211c',
  top: '#f7f8fb', over: '#2f3fb8', sleeve: '#f7f8fb', bottom: '#2f3a5c', shoes: '#3b2a21',
};
const COLOR = '#2f3fb8';
const SPEED = 1.9;        // m/s: müşteriyi bekletmeyen tempolu yürüyüş
// Müşterinin bu kadar önünde durur: kendi ekranında arabasının ötesinde (yüzü ekranı kapatmasın); Pano'da daha yakın
const NEAR_ME = 2.3;
const NEAR_WATCH = 1.5;
const FAR = 3.6;          // müşteri bundan uzaklaşınca peşinden gider
const REPATH_S = 0.7;
const SAY_S = 7;
const SAY_MAX = 110;      // balonda en çok bu kadar harf (tamamı sohbet kartında)
const SPAWN_R = [8, 10, 6, 12, 4.5];
const STRIDE = (Math.PI * 2) / 1.25;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (x) => x * x * (3 - 2 * x);
const angDiff = (a, b) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};
const pathLen = (x, z, pts) => {
  let L = 0;
  let px = x;
  let pz = z;
  for (const p of pts) { L += Math.hypot(p.x - px, p.z - pz); px = p.x; pz = p.z; }
  return L;
};

export function buildStaff(engine) {
  const { reduced } = engine;
  const watching = !!engine.watching;
  const NEAR = watching ? NEAR_WATCH : NEAR_ME;
  const host = engine.canvas.parentElement;
  const cam = engine.camera;
  const group = new THREE.Group();
  group.name = 'staff';
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 });
  const f = buildFigure(SPEC, mat);
  f.mesh.scale.setScalar(SPEC.scale);
  f.mesh.frustumCulled = false;
  f.mesh.raycast = () => {};
  f.mesh.visible = false;
  group.add(f.mesh);
  const shTex = canvasTex(blobCanvas(), { mip: false });
  const shMat = new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.68).rotateX(-Math.PI / 2), shMat);
  sh.renderOrder = 1;
  sh.raycast = () => {};
  sh.visible = false;
  group.add(sh);

  // Ad etiketi ve balon (DOM: yazı net kalsın)
  let el = null;
  let sayEl = null;
  let nameEl = null;
  const layer = host ? document.createElement('div') : null;
  if (layer) {
    layer.className = 's3-peers';
    layer.setAttribute('aria-hidden', 'true');
    el = document.createElement('div');
    el.className = 's3-peer is-staff';
    el.style.setProperty('--c', COLOR);
    sayEl = document.createElement('div');
    sayEl.className = 's3-peer-say';
    const name = document.createElement('div');
    name.className = 's3-peer-name';
    const badge = document.createElement('em');
    badge.textContent = 'Görevli';
    nameEl = document.createElement('span');
    name.append(badge, nameEl);
    el.append(sayEl, name);
    layer.appendChild(el);
    host.appendChild(layer);
  }

  const pose = { phase: 0, walk: 0, lean: 0, twist: 0, headYaw: 0, headPitch: 0, headRoll: 0, blink: false, mouth: 0, heldL: 0, heldR: 0, fill: 0, reach: 0, reachSide: 'L', reachA: 1.2, wave: 0, waveSide: 'L', t: 0, sway: 0 };
  const v3 = new THREE.Vector3();
  const S = {
    mode: 'off', // off | come | stay | leave
    x: 0, z: 0, r: 0, path: [], target: null, home: null, goal: null, repath: 0,
    walk: 0, phase: 0, wave: 0, talk: 0, blink: 0, blinkIn: 2, sayUntil: 0, greeted: false, on: false, tx: -1e4, ty: -1e4, ts: 0,
  };
  let clock = 0;

  const tgt = () => {
    const p = S.target?.();
    return p && Number.isFinite(p.x) && Number.isFinite(p.z) ? p : null;
  };

  /**
   * Çıkış yeri: kişiden birkaç metre ötede, yürünebilir ve yolu olan bir nokta. Müşterinin ekranında arkasında kalanı
   * seçilir (görevli birden belirmesin, yürüyerek gelsin); Pano'da en kısa yollusu.
   */
  function spawnFor(t) {
    const nav = engine.nav;
    if (!nav) return null;
    const fx = -Math.sin(engine.yaw || 0);
    const fz = -Math.cos(engine.yaw || 0);
    let best = null;
    let bs = Infinity;
    for (const R of SPAWN_R) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const cx = t.x + Math.sin(a) * R;
        const cz = t.z + Math.cos(a) * R;
        if (cz > 0.2 && t.z < 0) continue; // mağazadaki kişiye dışarıdan gelmesin
        const path = nav.find(cx, cz, t.x, t.z);
        if (!path || !path.length) continue;
        const L = pathLen(cx, cz, path);
        if (L > R * 1.8 + 2) continue; // rafın öbür yanından dolanmasın
        const behind = (cx - t.x) * fx + (cz - t.z) * fz;
        const s = Math.abs(L - 8) + (watching ? 0 : behind > 0 ? 6 : 0);
        if (s < bs) { bs = s; best = { x: cx, z: cz, path }; }
      }
      if (best && bs < 4) break;
    }
    return best;
  }

  function route(tx, tz) {
    const path = engine.nav?.find(S.x, S.z, tx, tz);
    S.path = path ? path.slice() : [];
    S.goal = { x: tx, z: tz };
    S.repath = REPATH_S;
  }

  /** getTarget() → { x, z }: konuşulan kişinin yeri (her karede okunur) */
  function come(getTarget, { ad = '' } = {}) {
    if (nameEl && ad) nameEl.textContent = ad;
    S.target = getTarget;
    if (S.mode === 'come' || S.mode === 'stay') return;
    const t = tgt();
    if (!t) return;
    if (S.mode === 'off') {
      const sp = spawnFor(t);
      if (!sp) { // yol yok: kişinin yanında belirir
        S.x = t.x + 1.2; S.z = t.z + 0.4; S.home = { x: S.x, z: S.z }; S.path = [];
      } else {
        S.x = sp.x; S.z = sp.z; S.home = { x: sp.x, z: sp.z }; S.path = sp.path.slice();
      }
      S.r = Math.atan2(t.x - S.x, t.z - S.z);
      S.greeted = false;
      S.walk = 0;
    }
    S.mode = 'come';
    S.goal = { x: t.x, z: t.z };
    S.repath = REPATH_S;
  }

  function say(text) {
    if (S.mode === 'off' || S.mode === 'leave') return;
    const s = String(text || '').trim();
    S.talk = Math.min(2.4, 0.8 + s.length * 0.03);
    if (!S.greeted && !reduced) S.wave = 1.8;
    S.greeted = true;
    if (!sayEl || !s) return;
    sayEl.textContent = s.length > SAY_MAX ? `${s.slice(0, SAY_MAX - 1).trimEnd()}…` : s;
    sayEl.classList.remove('is-on');
    void sayEl.offsetWidth; // aynı söz arka arkaya gelince de canlansın
    sayEl.classList.add('is-on');
    S.sayUntil = clock + SAY_S;
  }

  function leave() {
    if (S.mode === 'off' || S.mode === 'leave') return;
    S.mode = 'leave';
    S.target = null;
    if (!reduced && S.greeted) S.wave = 1.4;
    const h = S.home || { x: S.x + 6, z: S.z };
    route(h.x, h.z);
  }

  function hide() {
    S.mode = 'off';
    f.mesh.visible = false;
    sh.visible = false;
    if (S.on) { S.on = false; el?.classList.remove('is-on'); }
    sayEl?.classList.remove('is-on');
  }

  function walkPath(dt) {
    let left = SPEED * dt;
    let moved = 0;
    while (left > 0 && S.path.length) {
      const p = S.path[0];
      const dx = p.x - S.x;
      const dz = p.z - S.z;
      const d = Math.hypot(dx, dz);
      if (d < 1e-3) { S.path.shift(); continue; }
      const st = Math.min(left, d);
      S.x += (dx / d) * st;
      S.z += (dz / d) * st;
      S.r += angDiff(S.r, Math.atan2(dx, dz)) * Math.min(1, dt * 10);
      left -= st;
      moved += st;
      if (st >= d) S.path.shift();
    }
    return moved;
  }

  function update(dt) {
    clock += dt;
    if (S.mode === 'off') return;
    let moved = 0;
    const t = tgt();
    if (S.mode === 'come' || S.mode === 'stay') {
      if (!t) { leave(); return; }
      const d = Math.hypot(t.x - S.x, t.z - S.z);
      if (S.mode === 'stay' && d > FAR) { S.mode = 'come'; route(t.x, t.z); }
      if (S.mode === 'come') {
        S.repath -= dt;
        if (S.repath <= 0 && (!S.goal || Math.hypot(t.x - S.goal.x, t.z - S.goal.z) > 0.8)) route(t.x, t.z);
        if (d <= NEAR) { S.mode = 'stay'; S.path = []; } else moved = walkPath(dt);
        if (S.mode === 'come' && !S.path.length && d > NEAR) {
          // Yol bitti ama hâlâ uzak (kişi engelin öbür yanında): düz yaklaş
          const st = Math.min(SPEED * dt, d - NEAR);
          S.x += ((t.x - S.x) / d) * st;
          S.z += ((t.z - S.z) / d) * st;
          moved += st;
        }
      }
      if (S.mode === 'stay') S.r += angDiff(S.r, Math.atan2(t.x - S.x, t.z - S.z)) * Math.min(1, dt * 5);
    } else if (S.mode === 'leave') {
      moved = walkPath(dt);
      if (!S.path.length) { hide(); return; }
    }
    const speed = moved / Math.max(dt, 1e-4);
    S.walk += (clamp(speed / 1.4, 0, 1) - S.walk) * Math.min(1, dt * 8);
    S.phase += Math.min(speed, 3.2) * STRIDE * dt;
    S.wave = Math.max(0, S.wave - dt);
    S.talk = Math.max(0, S.talk - dt);
    S.blinkIn -= dt;
    if (S.blinkIn <= 0) { S.blink = 0.14; S.blinkIn = 2.2 + Math.random() * 3.2; }
    S.blink = Math.max(0, S.blink - dt);

    // Müşterinin kendi ekranında dibine girince gizlenir (kameranın içinden görünmesin)
    const px = engine.pos.x;
    const pz = engine.pos.y;
    const dMe = Math.hypot(S.x - px, S.z - pz);
    const show = watching || dMe > 0.45;
    f.mesh.visible = show;
    sh.visible = show;
    f.mesh.position.set(S.x, 0, S.z);
    f.mesh.rotation.y = S.r;
    sh.position.set(S.x, 0.006, S.z);
    sh.rotation.y = S.r;
    // Dururken başı kişiye bakar (müşterinin ekranında göz hizasına)
    const look = S.mode === 'stay' && t ? clamp(-Math.atan2(watching ? 0 : 0.15, Math.max(1, dMe)), -0.25, 0.2) : 0;
    Object.assign(pose, {
      phase: S.phase, walk: S.walk * (reduced ? 0.7 : 1), headPitch: look, blink: S.blink > 0,
      mouth: S.talk > 0 ? (reduced ? 0.5 : 0.35 + 0.6 * Math.abs(Math.sin(clock * 12))) : 0,
      wave: S.wave > 0 ? ease(clamp(Math.min(S.wave * 3.2, (1.8 - S.wave) * 4), 0, 1)) : 0, t: clock,
      sway: reduced ? 0 : Math.sin(clock * 0.7) * 0.012 * (1 - S.walk),
    });
    poseFigure(f, pose);

    // Etiket: başın üstünde; Pano'da ana görüntünün kutusunda
    if (!el) return;
    if (sayEl && clock > S.sayUntil && sayEl.classList.contains('is-on')) sayEl.classList.remove('is-on');
    const view = watching ? engine.watch?.rect : null;
    const wc = watching ? engine.watch?.cam : null;
    const W = view ? view.w : engine.canvas.clientWidth;
    const H = view ? view.h : engine.canvas.clientHeight;
    v3.set(S.x, f.top * SPEC.scale + 0.2, S.z).project(cam);
    const x = (v3.x * 0.5 + 0.5) * W;
    const y = (-v3.y * 0.5 + 0.5) * H;
    const dc = wc ? Math.hypot(S.x - wc.x, S.z - wc.z, wc.y - 1.6) : dMe;
    const top = view ? 12 : engine.mobile ? 110 : 60;
    const vis = show && engine.mode !== 'intro' && v3.z < 1 && v3.z > -1 && x > -60 && x < W + 60 && y > top && y < H + 20 && dc < 40;
    if (vis !== S.on) { S.on = vis; el.classList.toggle('is-on', vis); }
    if (!vis) return;
    const sc = clamp((view ? 8 : 5.5) / Math.max(0.5, dc), 0.72, 1);
    const tx = x + (view ? view.x : 0);
    const ty = y + (view ? view.y : 0);
    if (Math.abs(tx - S.tx) > 0.4 || Math.abs(ty - S.ty) > 0.4 || Math.abs(sc - S.ts) > 0.004) {
      S.tx = tx; S.ty = ty; S.ts = sc;
      el.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${sc.toFixed(3)})`;
    }
  }

  function dispose() {
    group.remove(f.mesh, sh);
    f.mesh.geometry.dispose();
    f.mesh.skeleton?.dispose();
    mat.dispose();
    sh.geometry.dispose();
    shMat.dispose();
    shTex.dispose();
    layer?.remove();
  }

  return {
    group, update, come, say, leave, dispose,
    get active() { return S.mode !== 'off' && S.mode !== 'leave'; },
    get pos() { return S.mode === 'off' ? null : { x: S.x, z: S.z }; },
  };
}
