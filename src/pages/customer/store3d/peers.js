import * as THREE from 'three';
import { rayFree } from './nav';
import { canvasTex } from './world';
import * as art from './art';
import { buildFigure, poseFigure } from './crowdFigures';
import { peerWear } from './xmas';
import { MESAJ, renkOf } from './canli';
import { DANCE_TOTAL, dancePose } from './danceMoves';

/*
 * Canlı mağaza: aynı anda gezen öteki müşterilerin bedenleri (gezen müşterilerle aynı aileden), başlarının üstünde
 * adları (yönetici panelinde verilen müşteri adı) ve hazır mesaj balonları.
 * Konum canli.js'teki odadan okunur. Ağdan saniyede birkaç kez gelen konuma beden her karede yumuşakça kayar,
 * adım temposu gerçek hızdan gelir. Ad etiketleri DOM katmanıdır (yazı net olsun); rafın arkasında kalan soluklaşır.
 * Canlı Pano'da (engine.watch) herkes görünür, etiketler ana kamera görüntüsünün kutusuna göre konur, takip edilen
 * kişinin etiketi işaretlidir; boyut kameraya uzaklıktan gelir (tavandan bakılır, raf arkası sayılmaz).
 * engine: StoreEngine (layout, camera, canvas, pos, mobile, reduced, o.products). Dönen: { group, pickables, update, hit, hover, where, some, dispose }
 */

const MAX_DESK = 10;
const MAX_MOB = 6;
const MAX_WATCH = 60;
const SNAP = 6;           // bu kadar sıçrayan (kapıdan içeri, sayfa yenileme) yürümez, oraya konur
const SAY_S = 3.6;
const TAG_D = 42;
const STRIDE = (Math.PI * 2) / 1.25;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (x) => x * x * (3 - 2 * x);
const angDiff = (a, b) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

/** Görünüş numarasından beden: tişört rengi kişinin rengidir; elde mağaza sepeti (kendi dansında da aynı beden) */
export function specOf(g) {
  const n = Number(g) >>> 0;
  const hairs = ['short', 'bob', 'pony', 'bun', 'flatcap', 'short', 'bob', 'pony'];
  const skins = ['#efc6a6', '#d9a27c', '#f2cdb0', '#e1ab86'];
  const hairCs = ['#2b211c', '#5a3a28', '#8a5a35', '#3b2a21'];
  const bottoms = ['#3d4560', '#4a4e5c', '#2f3a5c', '#5a6f9e'];
  const top = renkOf(n);
  return {
    key: 'canli', scale: 1, skin: skins[(n >> 3) & 3], hair: hairs[(n >> 5) & 7], hairC: hairCs[(n >> 1) & 3], capC: '#5d6275', tieC: top,
    top, short: true, collar: '#f7f8fb', bottom: bottoms[(n >> 2) & 3], shoes: '#f3f3f5', item: 'basket', side: 'R', itemC: '#4f63e0',
  };
}

export function blobCanvas() {
  const c = art.makeCanvas(64, 64);
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(22,26,52,0.42)');
  g.addColorStop(0.55, 'rgba(22,26,52,0.18)');
  g.addColorStop(1, 'rgba(22,26,52,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return c;
}

export function buildPeers(engine, room) {
  const { layout, mobile, reduced } = engine;
  const host = engine.canvas.parentElement;
  const cam = engine.camera;
  const watching = !!engine.watching;
  const MAX = watching ? MAX_WATCH : mobile ? MAX_MOB : MAX_DESK;
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74, metalness: 0 });
  const occluders = layout.solids.filter(s => !['pallet', 'person', 'planter', 'gate', 'checkout', 'decor'].includes(s.kind));
  const proxyGeo = new THREE.BoxGeometry(0.56, 1.8, 0.5).translate(0, 0.9, 0);
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const shTex = canvasTex(blobCanvas(), { mip: false });
  const shGeo = new THREE.PlaneGeometry(0.78, 0.66).rotateX(-Math.PI / 2);
  const shMat = new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const layer = host ? document.createElement('div') : null;
  if (layer) {
    layer.className = 's3-peers';
    layer.setAttribute('aria-hidden', 'true');
    host.appendChild(layer);
  }
  const avs = new Map(); // id → beden
  const v3 = new THREE.Vector3();
  const pose = { phase: 0, walk: 0, lean: 0, twist: 0, headYaw: 0, headPitch: 0, headRoll: 0, blink: false, mouth: 0, heldL: 0, heldR: 0, fill: 0.3, reach: 0, reachSide: 'L', reachA: 1.2, wave: 0, waveSide: 'L', t: 0, sway: 0 };
  let clock = 0;
  let hoverId = null;

  function make(q) {
    const sp = specOf(q.g);
    const f = buildFigure(engine.xmas ? { ...sp, wear: peerWear(sp.hair, q.g) } : sp, mat);
    f.mesh.visible = false;
    f.mesh.raycast = () => {}; // seçim görünmez vekil kutuyla (ucuz)
    group.add(f.mesh);
    const px = new THREE.Mesh(proxyGeo, proxyMat);
    px.userData = { kind: 'peer', id: q.id };
    group.add(px);
    const sh = new THREE.Mesh(shGeo, shMat);
    sh.renderOrder = 1;
    sh.raycast = () => {};
    group.add(sh);
    let el = null;
    let sayEl = null;
    if (layer) {
      el = document.createElement('div');
      el.className = 's3-peer';
      el.style.setProperty('--c', renkOf(q.g));
      sayEl = document.createElement('div');
      sayEl.className = 's3-peer-say';
      const name = document.createElement('div');
      name.className = 's3-peer-name';
      const dot = document.createElement('i');
      const nm = document.createElement('span');
      nm.textContent = q.ad;
      name.append(dot, nm);
      el.append(sayEl, name);
      layer.appendChild(el);
    }
    const a = {
      id: q.id, f, px, sh, el, sayEl, x: q.x, z: q.z, r: q.r + Math.PI, p: q.p || 0, d: 99,
      walk: 0, phase: 0, wave: 0, talk: 0, sayN: q.say?.n || 0, sayUntil: 0, clear: true, clearT: 0, blink: 0, blinkIn: 1 + Math.random() * 3,
      on: false, tx: -1e4, ty: -1e4, ts: 0,
    };
    avs.set(q.id, a);
    return a;
  }

  function drop(a) {
    group.remove(a.f.mesh, a.px, a.sh);
    a.f.mesh.geometry.dispose();
    a.f.mesh.skeleton.dispose();
    a.el?.remove();
    avs.delete(a.id);
  }

  const clearTo = (px, pz, x, z) => {
    const dx = x - px;
    const dz = z - pz;
    const L = Math.hypot(dx, dz);
    if (L < 0.8) return true;
    return rayFree(occluders, px, pz, dx / L, dz / L, L) >= L - 0.35;
  };

  /** Ürün adı (Şuna bak): müşterinin kendi kataloğundan; yoksa yalnız söz */
  function sayText(s) {
    const m = MESAJ[s.m];
    if (!m || m.dance) return '';
    const p = s.m === 'bak' && s.u != null ? engine.o?.products?.get(s.u) : null;
    return p ? `${m.say}: ${p.name}` : m.say;
  }

  function hide(a) {
    if (a.f.mesh.visible) { a.f.mesh.visible = false; a.sh.visible = false; a.px.visible = false; }
    if (a.on) { a.on = false; a.el?.classList.remove('is-on'); }
  }

  function update(dt) {
    clock += dt;
    const px0 = engine.pos.x;
    const pz0 = engine.pos.y;
    for (const a of avs.values()) if (!room.people.has(a.id)) drop(a);
    const list = [];
    for (const q of room.people.values()) {
      if (typeof q.x !== 'number') continue;
      list.push([Math.hypot(q.x - px0, q.z - pz0), q]);
    }
    list.sort((p, q) => p[0] - q[0]);
    // Canlı Pano: etiketler ana görüntünün kutusunda; uzaklık kameradan
    const view = watching ? engine.watch?.rect : null;
    const wc = watching ? engine.watch?.cam : null;
    const followId = watching ? engine.watch?.followId : null;
    const W = view ? view.w : engine.canvas.clientWidth;
    const H = view ? view.h : engine.canvas.clientHeight;
    const ox0 = view ? view.x : 0;
    const oy0 = view ? view.y : 0;
    const top = view ? 0 : mobile ? 120 : 70;
    const intro = engine.mode === 'intro';
    // Tavan kamerası dönerken etiket bir kare geride kalmasın: kameranın dünya matrisi şimdi güncellenir
    if (view) { engine.body.updateMatrixWorld(true); cam.matrixWorldInverse.copy(cam.matrixWorld).invert(); }
    list.forEach(([, q], i) => {
      let a = avs.get(q.id);
      if (i >= MAX) { if (a) hide(a); return; }
      if (!a) a = make(q);
      const ox = a.x;
      const oz = a.z;
      const tr = q.r + Math.PI;
      if (Math.hypot(q.x - a.x, q.z - a.z) > SNAP) { a.x = q.x; a.z = q.z; a.r = tr; }
      else {
        const k = 1 - Math.exp(-dt * 9);
        a.x += (q.x - a.x) * k;
        a.z += (q.z - a.z) * k;
        a.r += angDiff(a.r, tr) * (1 - Math.exp(-dt * 8));
      }
      a.p += ((q.p || 0) - a.p) * Math.min(1, dt * 6);
      const moved = Math.hypot(a.x - ox, a.z - oz);
      const speed = moved / Math.max(dt, 1e-4);
      a.walk += (clamp(speed / 1.3, 0, 1) - a.walk) * Math.min(1, dt * 7);
      a.phase += Math.min(speed, 3.2) * STRIDE * dt;
      a.d = Math.hypot(a.x - px0, a.z - pz0);

      // Yeni mesaj: balon, ağız, selamda el sallama
      if (q.say && q.say.n !== a.sayN) {
        a.sayN = q.say.n;
        const txt = sayText(q.say);
        if (txt && a.sayEl) {
          a.sayEl.textContent = txt;
          a.sayEl.classList.remove('is-on');
          void a.sayEl.offsetWidth; // aynı söz arka arkaya gelince de canlansın
          a.sayEl.classList.add('is-on');
        }
        a.sayUntil = clock + SAY_S;
        a.talk = 0.9;
        if (MESAJ[q.say.m]?.wave && !reduced) a.wave = 1.8;
        if (MESAJ[q.say.m]?.dance && !reduced) a.dance = { idx: Math.max(0, (q.say.u || 1) - 1), t: 0 };
      }
      if (a.dance) a.dance.t += dt;
      if (a.sayEl && clock > a.sayUntil && a.sayEl.classList.contains('is-on')) a.sayEl.classList.remove('is-on');
      a.talk = Math.max(0, a.talk - dt);
      a.wave = Math.max(0, a.wave - dt);

      // Beden, vekil, gölge (dibine girince beden gizlenir: kameranın içinden görünmesin; tavan kamerasında hep görünür)
      const show = watching || (a.d > 0.45 && a.d < 70);
      const m = a.f.mesh;
      m.visible = show;
      a.sh.visible = show;
      a.px.visible = show;
      m.position.set(a.x, 0, a.z);
      m.rotation.y = a.r;
      a.px.position.set(a.x, 0, a.z);
      a.px.rotation.y = a.r;
      a.sh.position.set(a.x, 0.006, a.z);
      a.sh.rotation.y = a.r;
      if (show && a.d < 30) {
        a.blinkIn -= dt;
        if (a.blinkIn <= 0) { a.blink = 0.14; a.blinkIn = 2.2 + Math.random() * 3.4; }
        a.blink = Math.max(0, a.blink - dt);
        Object.assign(pose, {
          phase: a.phase, walk: a.walk * (reduced ? 0.7 : 1), headPitch: clamp(-a.p * 0.8, -0.45, 0.45),
          blink: a.blink > 0, mouth: a.talk > 0 ? (reduced ? 0.6 : 0.35 + 0.65 * Math.abs(Math.sin(clock * 12))) : 0,
          wave: a.wave > 0 ? ease(clamp(Math.min(a.wave * 3.2, (1.8 - a.wave) * 4), 0, 1)) : 0, waveSide: 'L', t: clock,
          sway: reduced ? 0 : Math.sin(clock * 0.6 + a.phase * 0.01) * 0.012 * (1 - a.walk),
        });
        poseFigure(a.f, pose);
        if (a.dance) {
          const t = a.dance.t;
          dancePose(a.f, a.dance.idx, Math.min(t, DANCE_TOTAL), ease(clamp(Math.min(t / 0.25, (DANCE_TOTAL + 0.3 - t) / 0.3), 0, 1)));
        }
      }
      // Dans bitti: kök kemiği (zıplama, dönme) yerine
      if (a.dance && a.dance.t > DANCE_TOTAL + 0.3) { dancePose(a.f, a.dance.idx, DANCE_TOTAL, 0); a.dance = null; }

      // Ad etiketi (ve balonu): başın üstünde; ekran dışında ya da çok uzakta gizli, raf arkasında soluk
      if (!a.el) return;
      a.clearT -= dt;
      if (a.clearT <= 0) { a.clearT = 0.3; a.clear = watching || clearTo(px0, pz0, a.x, a.z); }
      v3.set(a.x, a.f.top + 0.2, a.z).project(cam);
      const x = (v3.x * 0.5 + 0.5) * W;
      const y = (-v3.y * 0.5 + 0.5) * H;
      const dc = wc ? Math.hypot(a.x - wc.x, a.z - wc.z, wc.y - 1.6) : a.d;
      const vis = show && !intro && v3.z < 1 && v3.z > -1 && (view
        ? x > 0 && x < W && y > 12 && y < H
        : x > -60 && x < W + 60 && y > top - 10 && y < H + 20) && dc < TAG_D;
      if (vis !== a.on) { a.on = vis; a.el.classList.toggle('is-on', vis); }
      a.el.classList.toggle('is-behind', !a.clear);
      a.el.classList.toggle('is-hover', hoverId === a.id);
      if (watching) a.el.classList.toggle('is-follow', followId === a.id);
      if (!vis) return;
      const sc = clamp((view ? 8 : 5.5) / Math.max(0.5, dc), 0.72, 1);
      const tx = x + ox0;
      const ty = y + oy0;
      if (Math.abs(tx - a.tx) > 0.4 || Math.abs(ty - a.ty) > 0.4 || Math.abs(sc - a.ts) > 0.004) {
        a.tx = tx; a.ty = ty; a.ts = sc;
        a.el.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${sc.toFixed(3)})`;
      }
    });
  }

  function hit(h) {
    const id = h.object.userData.id;
    const a = avs.get(id);
    if (!a || !a.f.mesh.visible || h.distance > 24) return null;
    return { kind: 'peer', id };
  }

  function hover(id) { hoverId = id; }

  /** Görünen biri için koşul (kapı açılması gibi): fn(x, z) */
  function some(fn) {
    for (const a of avs.values()) if (a.f.mesh.visible && fn(a.x, a.z)) return true;
    return false;
  }

  /** Kişinin şu an çizildiği yer (yanına yürümek için) */
  function where(id) {
    const a = avs.get(id);
    if (a) return { x: a.x, z: a.z };
    const q = room.people.get(id);
    return q && typeof q.x === 'number' ? { x: q.x, z: q.z } : null;
  }

  function dispose() {
    for (const a of [...avs.values()]) drop(a);
    engine.scene?.remove(group);
    mat.dispose();
    proxyGeo.dispose();
    proxyMat.dispose();
    shGeo.dispose();
    shMat.dispose();
    shTex.dispose();
    layer?.remove();
  }

  const pickables = [group];
  return { group, pickables, update, hit, hover, where, some, dispose };
}
