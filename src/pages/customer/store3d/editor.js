import * as THREE from 'three';
import { DIM, FRONT_MAX, GRID, HALF, footOf, overlaps, rectW, toWorld, yawOf } from './layout';
import { BASKET, ISLAND_S, PLANT, posterAt, posterSize, turned } from './decor';
import { collide } from './nav';
import { SAKSILAR } from '../../../utils/magaza3d';

/*
 * Mağaza Stüdyosu: yönetici mağazayı Sims'teki yapı modu gibi düzenler (yalnız market).
 *   Kuşbakışı: duvarlar 3 m'de kesilir, tavan gizlenir. Boş yeri sürükle: kaydır · sağ tuşla sürükle: döndür ve eğ ·
 *   tekerlek: imlecin olduğu yere yakınlaş · WASD / oklar: kaydır · Q / E: döndür. Dokunmatik: iki parmakla yakınlaş, döndür.
 *   İçeriden bak: müşteri gözüyle yürünür (WASD), boş yeri sürükleyince bakılır.
 *   Nesneler (reyon, fırsat köşesi, sepet yığını, reyon panosu, saksı, afiş) tıklanınca seçilir, sürüklenince taşınır.
 *   Reyon, pano ve sepet R ile (ya da Stüdyo'daki Döndür düğmesiyle) çeyrek tur döner: tutarken hayalet döner, seçiliyken
 *   yerinde döner (sığmazsa yakındaki boş yere kayar). Bırakılan yer uygunsa Stüdyo'ya config.duzen yaması bildirilir
 *   (cb.change); Stüdyo ayarı değiştirir, sahne o yerle yeniden kurulur. Uygun değilse (başka bir şeyin üstü, giriş yolu)
 *   nesne yerinde kalır, nedeni söylenir (cb.blocked).
 *
 * cb: { select(item|null), change(patch, text), blocked(text), view(v), placing(kind|null), labelsEl, actionEl }
 *   actionEl: seçili öğe dönebiliyorsa üstünde duran "Döndür" düğmesi (Stüdyo çizer, burada ekranda öğeyle birlikte kayar)
 */

const CLIP_Y = 3.0;
const ACC = 0x4f63e0;
const BAD = 0xf59e0b;
const ENTRY = { x0: -2.1, x1: 2.1, z0: -1.7, z1: 0.5 }; // girişten içeri yürüme yolu boş kalır
const snap = (v, g) => Math.round(v / g) * g;
const rectAt = (x, z, w, d) => ({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
const KIND_NAME = { aisle: 'reyonun', island: 'Fırsat Köşesi\'nin', basket: 'sepet yığınının', board: 'reyon panosunun', plant: 'saksının', poster: 'afişin', checkout: 'kasanın', person: 'kasiyerin', pallet: 'paletin' };
/** R ile dönen öğeler (fırsat köşesi kare, saksı yuvarlak: dönünce değişmez) */
export const ROTATABLE = new Set(['aisle', 'board', 'basket']);
const turn = (r, dir) => ((((r || 0) + dir) % 4) + 4) % 4;
// Yerinde dönüş sığmazsa denenecek kaydırmalar: önce yerinde, sonra 25 cm adımla 2 m'ye kadar sekiz yön
const RING = [[0, 0]];
for (let d = 0.25; d <= 2.01; d += 0.25) [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(([u, v]) => RING.push([u * d, v * d]));
const withR = (p) => (p.r ? { x: p.x, z: p.z, r: p.r } : { x: p.x, z: p.z });

/** Stüdyo yaması için şu anki yerleşimin kopyası (kind: reyon | saksi | afis) */
export function snapshotDuzen(layout, plan, kind) {
  if (kind === 'reyon') return Object.fromEntries(layout.aisles.map(a => [a.key, withR({ x: a.xc, z: a.zf, r: a.rot })]));
  if (kind === 'saksi') return plan.plants.map(p => ({ x: p.x, z: p.z, t: p.kind }));
  if (kind === 'afis') return plan.posters.map(p => ({ d: p.d, u: p.u, pid: p.pid ?? null, boyut: p.boyut || 'o', cerceve: p.cerceve || 'lacivert' }));
  return null;
}

/** Afişin duvardaki kutusu (seçme ve çerçeve için) */
function posterBox(p) {
  const t = 0.1;
  const y0 = p.y - p.h / 2;
  const y1 = p.y + p.h / 2;
  if (p.d === 'B') return { x0: p.u - p.w / 2, x1: p.u + p.w / 2, y0, y1, z0: p.z, z1: p.z + t };
  return { x0: p.d === 'L' ? p.x : p.x - t, x1: p.d === 'L' ? p.x + t : p.x, y0, y1, z0: p.u - p.w / 2, z1: p.u + p.w / 2 };
}

export default class StoreEditor {
  constructor(eng, cb = {}) {
    this.e = eng;
    this.cb = cb;
    this.view = 'orbit';
    this.cam = null;
    this.sel = null;
    this.hov = null;
    this.drag = null;
    this.place = null;
    this.pending = null;
    this.keys = new Set();
    this.pointers = new Map();
    this.group = new THREE.Group();
    eng.scene.add(this.group);
    this.clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), CLIP_Y);
    this.box3 = new THREE.Box3();
    this.v3 = new THREE.Vector3();
    this.initFx();
    this.collect();
    this.home(true);
    this.setView('orbit');
    this.bind();
  }

  /* ================= Öğeler ================= */

  collect() {
    const { layout: L, plan: P } = this.e;
    const items = [];
    const AW = DIM.AISLE_W / 2;
    L.aisles.forEach(a => {
      const f = a.foot;
      const top = DIM.GON_H + 0.3;
      items.push({
        // x, z: ön ucun ortası (kayıttaki yer); cx, cz: dikdörtgenin ortası (taşıma ve dönüş bunun çevresinde)
        id: `a:${a.key}`, kind: 'aisle', key: a.key, catId: a.catId, a, x: a.xc, z: a.zf, rot: a.rot || 0,
        cx: (f.x0 + f.x1) / 2, cz: (f.z0 + f.z1) / 2, S: a.S, name: a.label, num: a.num,
        box: { ...f, y0: 0, y1: top },
        // seçme: iki raf ve koridorun zemini (koridorun içindeyken kamera kutunun içinde kalmasın)
        hit: [
          rectW(a, { x0: a.xc - HALF, x1: a.xc - AW, y0: 0, y1: top, z0: a.zb, z1: a.zf }),
          rectW(a, { x0: a.xc + AW, x1: a.xc + HALF, y0: 0, y1: top, z0: a.zb, z1: a.zf }),
          rectW(a, { x0: a.xc - AW, x1: a.xc + AW, y0: 0, y1: 0.03, z0: a.zb, z1: a.zf }),
        ],
      });
    });
    if (P.island) {
      const { x, z } = P.island;
      const tree = !!this.e.xmas; // Yılbaşında adanın yerinde Noel ağacı (xmas.js)
      items.push({ id: 'ada', kind: 'island', x, z, cx: x, cz: z, rot: 0, w: ISLAND_S, d: ISLAND_S, name: tree ? 'Noel Ağacı' : 'Fırsat Köşesi', box: { ...rectAt(x, z, ISLAND_S, ISLAND_S), y0: 0, y1: tree ? 3.2 : 1.35 } });
    }
    {
      const { x, z, r = 0 } = P.baskets;
      const [w, d] = turned(BASKET.w, BASKET.d, r);
      items.push({ id: 'sepet', kind: 'basket', x, z, cx: x, cz: z, rot: r, w0: BASKET.w, d0: BASKET.d, w, d, name: 'Sepet Yığını', box: { ...rectAt(x, z, w, d), y0: 0, y1: BASKET.h } });
    }
    if (P.pano) {
      const { x, z, r = 0 } = P.pano;
      const [w, d] = turned(P.pano.w, P.pano.d, r);
      items.push({ id: 'pano', kind: 'board', x, z, cx: x, cz: z, rot: r, w0: P.pano.w, d0: P.pano.d, w, d, name: 'Reyon Panosu', box: { ...rectAt(x, z, w, d), y0: 0, y1: P.pano.h } });
    }
    P.plants.forEach((p, i) => {
      const r = PLANT[p.kind].r;
      items.push({ id: `s:${i}`, kind: 'plant', i, t: p.kind, x: p.x, z: p.z, cx: p.x, cz: p.z, rot: 0, w: r * 2, d: r * 2, name: SAKSILAR[p.kind], box: { ...rectAt(p.x, p.z, r * 2, r * 2), y0: 0, y1: PLANT[p.kind].h } });
    });
    P.posters.forEach((p, i) => {
      items.push({ id: `f:${i}`, kind: 'poster', i, d: p.d, u: p.u, w: p.w, h: p.h, y: p.y, pid: p.pid ?? null, boyut: p.boyut || 'o', cerceve: p.cerceve || 'lacivert', name: 'Duvar Afişi', box: posterBox(p) });
    });
    items.forEach(it => { if (!it.hit) it.hit = [it.box]; });
    this.items = items;
    this.byId = new Map(items.map(it => [it.id, it]));
    this.buildLabels();
  }

  item(id) { return id ? this.byId.get(id) || null : null; }

  /** Sahne yeniden kurulunca: duvar kapakları, öğeler, seçim */
  onRebuild() {
    this.buildCaps();
    this.collect();
    this.clearGhost();
    this.pending = null;
    clearTimeout(this.pendT);
    this.setView(this.view, true);
    this.hov = null; // eski kutu kalmasın: bir sonraki fare hareketi yeniden bulur
    this.hovFx.visible = false;
    const want = this.selectAfter || this.sel;
    this.selectAfter = null;
    this.select(this.byId.has(want) ? want : null);
  }

  select(id) {
    this.sel = id && this.byId.has(id) ? id : null;
    this.showBox(this.selFx, this.item(this.sel));
    this.labelsDirty = true;
    this.cb.select?.(this.item(this.sel));
  }

  /* ================= Görsel: seçim, üstüne gelme, hayalet, duvar kapakları ================= */

  initFx() {
    const unit = new THREE.BoxGeometry(1, 1, 1);
    unit.translate(0, 0.5, 0);
    const edges = new THREE.EdgesGeometry(unit);
    const plane = new THREE.PlaneGeometry(1, 1);
    plane.rotateX(-Math.PI / 2);
    this.geo = [unit, edges, plane];
    const mk = (color, fill, line, floor) => {
      const g = new THREE.Group();
      const m = new THREE.Mesh(unit, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: fill, depthWrite: false, toneMapped: false }));
      const l = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color, transparent: true, opacity: line, depthTest: false, toneMapped: false }));
      const f = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: floor, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 }));
      m.renderOrder = 5;
      l.renderOrder = 6;
      f.renderOrder = 2;
      m.visible = fill > 0;
      g.add(m, l, f);
      g.visible = false;
      g.userData = { m, l, f };
      this.group.add(g);
      return g;
    };
    this.selFx = mk(ACC, 0.07, 0.95, 0.16);
    this.hovFx = mk(ACC, 0, 0.5, 0.08);
    this.ghost = mk(ACC, 0.2, 0.95, 0.22);
    this.capMat = new THREE.MeshStandardMaterial({ color: 0x2c3560, roughness: 0.6 });
    this.buildCaps();
  }

  /** Kesilen duvarların üstü: koyu kapak (Sims'teki gibi duvar çizgisi okunur) */
  buildCaps() {
    if (this.caps) { this.caps.geometry.dispose(); this.caps.removeFromParent(); }
    const B = this.e.layout.bounds;
    const parts = [];
    const add = (x0, x1, z0, z1) => { const g = new THREE.BoxGeometry(x1 - x0, 0.03, z1 - z0); g.translate((x0 + x1) / 2, CLIP_Y - 0.02, (z0 + z1) / 2); parts.push(g); };
    const T = 0.3;
    add(B.minX - T, B.minX, B.minZ - T, T);
    add(B.maxX, B.maxX + T, B.minZ - T, T);
    add(B.minX, B.maxX, B.minZ - T, B.minZ);
    add(B.minX - T, B.maxX + T, 0, T);
    const g = parts.length === 1 ? parts[0] : mergeBoxes(parts);
    this.caps = new THREE.Mesh(g, this.capMat);
    this.caps.visible = this.view === 'orbit';
    this.group.add(this.caps);
  }

  showBox(fx, it, bad = false) {
    if (!it) { fx.visible = false; return; }
    const b = it.box;
    this.placeBox(fx, b, bad);
  }

  placeBox(fx, b, bad = false) {
    const { m, l, f } = fx.userData;
    const w = Math.max(0.05, b.x1 - b.x0);
    const d = Math.max(0.05, b.z1 - b.z0);
    const h = Math.max(0.05, b.y1 - b.y0);
    [m, l].forEach(o => { o.scale.set(w, h, d); o.position.set((b.x0 + b.x1) / 2, b.y0, (b.z0 + b.z1) / 2); });
    f.scale.set(w, 1, d);
    f.position.set((b.x0 + b.x1) / 2, 0.012, (b.z0 + b.z1) / 2);
    f.visible = b.y0 < 0.1;
    const c = bad ? BAD : ACC;
    [m, l, f].forEach(o => o.material.color.setHex(c));
    fx.visible = true;
  }

  clearGhost() { this.ghost.visible = false; }

  /* ================= Reyon adları (HTML) ================= */

  buildLabels() {
    const host = this.cb.labelsEl;
    if (!host) return;
    host.replaceChildren();
    this.lbls = this.items.filter(it => it.kind === 'aisle').map(it => {
      const el = document.createElement('span');
      el.className = 'm3s-lbl';
      const b = document.createElement('b');
      b.textContent = String(it.num);
      const t = document.createElement('span');
      t.textContent = it.name;
      el.append(b, t);
      host.appendChild(el);
      return { it, el };
    });
    this.labelsDirty = true;
  }

  /** Seçili öğenin üstündeki "Döndür" düğmesi (cb.actionEl): öğeyle birlikte ekranda kayar; tutarken gizlenir */
  placeAction() {
    const el = this.cb.actionEl;
    if (!el) return;
    const it = this.item(this.sel);
    if (!it || !ROTATABLE.has(it.kind) || this.drag?.moved || this.place) { el.style.visibility = 'hidden'; return; }
    const cam = this.e.camera;
    cam.updateMatrixWorld();
    const r = this.e.canvas.getBoundingClientRect();
    const v = this.v3.set(it.cx, Math.min(it.box.y1, this.view === 'orbit' ? CLIP_Y : 9) + 0.25, it.cz).project(cam);
    const off = v.z > 1 || v.x < -1.05 || v.x > 1.05 || v.y < -1.05 || v.y > 1.05;
    el.style.visibility = off ? 'hidden' : 'visible';
    if (!off) el.style.transform = `translate(${Math.round((v.x + 1) / 2 * r.width)}px, ${Math.round((1 - v.y) / 2 * r.height)}px) translate(-50%, calc(-100% - 8px))`;
  }

  frame() {
    this.placeAction();
    if (!this.lbls || !this.cb.labelsEl) return;
    const show = this.view === 'orbit';
    this.cb.labelsEl.style.display = show ? '' : 'none';
    if (!show) return;
    const cam = this.e.camera;
    cam.updateMatrixWorld();
    const r = this.e.canvas.getBoundingClientRect();
    const key = `${cam.matrixWorld.elements.map(v => v.toFixed(3)).join(',')}|${r.width}|${r.height}|${this.sel}|${this.hov}|${this.drag?.it.id || ''}`;
    if (key === this.lblKey && !this.labelsDirty) return;
    this.lblKey = key;
    this.labelsDirty = false;
    const v = this.v3;
    this.lbls.forEach(({ it, el }) => {
      const y = DIM.GON_H + 0.55;
      // iki reyon arası ekranda dar kalıyorsa yalnız numara (seçili ve üstüne gelinen reyonun adı hep görünür);
      // ölçü reyonun eni boyunca (dönmüş reyonda z yönünde)
      const odd = it.rot % 2 === 1;
      const ax = odd ? 0 : DIM.PITCH / 2;
      const az = odd ? DIM.PITCH / 2 : 0;
      v.set(it.cx - ax, y, it.cz - az).project(cam);
      const lx = v.x;
      const ly = v.y;
      v.set(it.cx + ax, y, it.cz + az).project(cam);
      const gap = Math.hypot((v.x - lx) / 2 * r.width, (v.y - ly) / 2 * r.height);
      v.set(it.cx, y, it.cz).project(cam);
      const off = v.z > 1 || v.x < -1.2 || v.x > 1.2 || v.y < -1.2 || v.y > 1.2;
      el.style.visibility = off ? 'hidden' : '';
      if (off) return;
      el.style.transform = `translate(${Math.round((v.x + 1) / 2 * r.width)}px, ${Math.round((1 - v.y) / 2 * r.height)}px) translate(-50%, -50%)`;
      const sel = this.sel === it.id, hov = this.hov === it.id;
      el.classList.toggle('is-sel', sel);
      el.classList.toggle('is-min', gap < 118 && !sel && !hov);
      el.classList.toggle('is-top', sel || hov);
      el.classList.toggle('is-drag', !!(this.drag?.moved && this.drag.it.id === it.id));
    });
  }

  /* ================= Kamera ================= */

  /** Kuşbakışı: bütün mağaza görünsün (instant: animasyonsuz) */
  home(instant = false) {
    const B = this.e.layout.bounds;
    const w = B.maxX - B.minX;
    const d = B.maxZ - B.minZ;
    const goal = { tx: 0, tz: B.minZ * 0.5 + 1.5, dist: Math.max(14, Math.min(130, Math.max(w * 0.95, d * 1.05))), yaw: 0, pitch: 0.92 };
    if (instant || !this.orbit) { this.orbit = { ...goal }; this.goal = null; } else this.goal = goal;
  }

  /** Bir öğeye yaklaş (Stüdyo listesinden seçilince) */
  focus(id) {
    const it = this.item(id);
    if (!it) return;
    const b = it.box;
    const cx = (b.x0 + b.x1) / 2;
    const cz = (b.z0 + b.z1) / 2;
    const size = Math.max(b.x1 - b.x0, b.z1 - b.z0, 2);
    if (this.view === 'walk') { this.walkTo(it); return; }
    this.goal = { tx: cx, tz: cz, dist: Math.max(9, Math.min(40, size * 2.4)), yaw: this.orbit.yaw, pitch: Math.max(0.75, this.orbit.pitch) };
  }

  zoomBy(k) { const O = this.goal || this.orbit; this.goal = { ...O, dist: this.clampDist(O.dist * k) }; }
  rotateBy(a) { const O = this.goal || this.orbit; this.goal = { ...O, yaw: O.yaw + a }; }
  clampDist(d) { return Math.max(5, Math.min(150, d)); }

  setView(v, quiet = false) {
    const e = this.e;
    const orbit = v === 'orbit';
    const was = this.view;
    this.view = orbit ? 'orbit' : 'walk';
    e.renderer.clippingPlanes = orbit ? [this.clip] : [];
    const P = e.world.parts || {};
    if (P.ceiling) P.ceiling.visible = !orbit;
    if (P.light) P.light.visible = !orbit;
    if (this.caps) this.caps.visible = orbit;
    // LED panosu kendi gölgelendiricisiyle çizilir: kesim düzlemine o da uysun
    e.decor.group.traverse(o => { if (o.material?.isShaderMaterial && !o.material.clipping) { o.material.clipping = true; o.material.needsUpdate = true; } });
    if (!orbit && was === 'orbit' && !quiet) {
      const it = this.item(this.sel);
      if (it) this.walkTo(it, true);
      else { e.pos.set(0, -4.4); e.yaw = 0; e.pitch = -0.08; }
    }
    if (orbit) {
      e.scene.fog.near = 120;
      e.scene.fog.far = 320;
    } else {
      e.scene.fog.near = e.mobile ? 15 : 20;
      e.scene.fog.far = e.mobile ? 40 : 54;
      this.cam = null;
    }
    this.labelsDirty = true;
    if (!quiet) this.cb.view?.(this.view);
  }

  /** İçeriden bakışta öğenin önüne git */
  walkTo(it, instant = false) {
    const e = this.e;
    let x;
    let z;
    let yaw;
    if (it.kind === 'aisle') { [x, z] = toWorld(it.a, it.a.xc, it.a.zf + 1.2); yaw = yawOf(it.a); } else if (it.kind === 'poster') {
      const n = it.d === 'L' ? [1, 0] : it.d === 'R' ? [-1, 0] : [0, 1];
      const px = it.d === 'B' ? it.u : it.box.x0;
      const pz = it.d === 'B' ? it.box.z0 : it.u;
      x = px + n[0] * 2.4; z = pz + n[1] * 2.4; yaw = Math.atan2(n[0], n[1]);
    } else {
      // önüne geçilir (pano döndürülmüşse yüzü başka yöne bakar)
      yaw = ((it.rot || 0) * Math.PI) / 2;
      x = it.x + Math.sin(yaw) * 2.2; z = it.z + Math.cos(yaw) * 2.2;
    }
    const [cx, cz] = collide(e.solids, x, z);
    e.pos.set(cx, cz);
    e.yaw = yaw;
    e.pitch = it.kind === 'poster' ? 0 : -0.12;
    if (!instant) e.vel?.set(0, 0);
  }

  update(dt) {
    const e = this.e;
    if (this.view === 'orbit') {
      const O = this.orbit;
      const k = this.keys;
      const pan = ((k.has('KeyW') || k.has('ArrowUp')) ? 1 : 0) - ((k.has('KeyS') || k.has('ArrowDown')) ? 1 : 0);
      const side = ((k.has('KeyD') || k.has('ArrowRight')) ? 1 : 0) - ((k.has('KeyA') || k.has('ArrowLeft')) ? 1 : 0);
      const turn = (k.has('KeyQ') ? 1 : 0) - (k.has('KeyE') ? 1 : 0);
      if (pan || side || turn) {
        this.goal = null;
        const sp = O.dist * 0.9 * dt;
        const sy = Math.sin(O.yaw);
        const cy = Math.cos(O.yaw);
        O.tx += (-sy * pan + cy * side) * sp;
        O.tz += (-cy * pan - sy * side) * sp;
        O.yaw += turn * 1.4 * dt;
      }
      if (this.goal) {
        const G = this.goal;
        const a = Math.min(1, dt * 6);
        O.tx += (G.tx - O.tx) * a;
        O.tz += (G.tz - O.tz) * a;
        O.dist += (G.dist - O.dist) * a;
        O.yaw += (G.yaw - O.yaw) * a;
        O.pitch += (G.pitch - O.pitch) * a;
        if (Math.abs(G.dist - O.dist) < 0.01 && Math.abs(G.tx - O.tx) < 0.005 && Math.abs(G.tz - O.tz) < 0.005 && Math.abs(G.yaw - O.yaw) < 0.001) this.goal = null;
      }
      // hedef mağazanın çevresinde kalır
      const B = e.layout.bounds;
      O.tx = Math.max(B.minX - 6, Math.min(B.maxX + 6, O.tx));
      O.tz = Math.max(B.minZ - 6, Math.min(16, O.tz));
      const cp = Math.cos(O.pitch);
      this.cam = { x: O.tx + O.dist * cp * Math.sin(O.yaw), y: O.dist * Math.sin(O.pitch), z: O.tz + O.dist * cp * Math.cos(O.yaw), yaw: O.yaw, pitch: -O.pitch };
      e.pos.set(O.tx, O.tz); // raflar bakılan yerin çevresinde yüklenir
      return;
    }
    // İçeriden bak: yürüme
    const k = this.keys;
    const f = ((k.has('KeyW') || k.has('ArrowUp')) ? 1 : 0) - ((k.has('KeyS') || k.has('ArrowDown')) ? 1 : 0);
    const s = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const turn = ((k.has('ArrowLeft') || k.has('KeyQ')) ? 1 : 0) - ((k.has('ArrowRight') || k.has('KeyE')) ? 1 : 0);
    e.yaw += turn * 1.9 * dt;
    if (f || s || this.push) {
      const sp = (k.has('ShiftLeft') || k.has('ShiftRight')) ? 6.2 : 3.4;
      const sy = Math.sin(e.yaw);
      const cy = Math.cos(e.yaw);
      let tx = (-sy * f + cy * s) * sp * dt;
      let tz = (-cy * f - sy * s) * sp * dt;
      if (this.push) {
        const st = Math.sign(this.push) * Math.min(Math.abs(this.push), dt * 5);
        tx += -sy * st;
        tz += -cy * st;
        this.push -= st;
        if (Math.abs(this.push) < 0.01) this.push = 0;
      }
      const [nx, nz] = collide(e.solids, e.pos.x + tx, e.pos.y + tz);
      e.pos.set(nx, nz);
    }
  }

  /* ================= Seçme ve taşıma ================= */

  rayAt(cx, cy) {
    const r = this.e.canvas.getBoundingClientRect();
    const v = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    this.e.camera.updateMatrixWorld();
    this.e.ray.setFromCamera(v, this.e.camera);
    return this.e.ray.ray;
  }

  pick(cx, cy) {
    const ray = this.rayAt(cx, cy);
    let best = null;
    let bt = Infinity;
    for (const it of this.items) {
      for (const b of it.hit) {
        // kuşbakışında kesim düzleminin üstü sayılmaz
        this.box3.min.set(b.x0, b.y0, b.z0);
        this.box3.max.set(b.x1, this.view === 'orbit' ? Math.min(b.y1, CLIP_Y) : b.y1, b.z1);
        if (ray.intersectBox(this.box3, this.v3)) {
          const t = this.v3.distanceTo(ray.origin);
          if (t < bt) { bt = t; best = it; }
        }
      }
    }
    return best;
  }

  floorAt(cx, cy) {
    const ray = this.rayAt(cx, cy);
    if (ray.direction.y > -1e-4) return null;
    const t = -ray.origin.y / ray.direction.y;
    if (t > 600) return null;
    return { x: ray.origin.x + ray.direction.x * t, z: ray.origin.z + ray.direction.z * t };
  }

  /** İmlecin gösterdiği duvar noktası (afiş için); duvara bakmıyorsa zemindeki noktaya en yakın duvar */
  wallAt(cx, cy) {
    const ray = this.rayAt(cx, cy);
    const B = this.e.layout.bounds;
    const o = ray.origin;
    const d = ray.direction;
    let best = null;
    const tryHit = (t, wall, u, y, lo, hi) => {
      if (!(t > 0) || y < 0.25 || y > CLIP_Y + (this.view === 'orbit' ? 0 : 1.2) || u < lo || u > hi) return;
      if (!best || t < best.t) best = { t, d: wall, u };
    };
    if (Math.abs(d.x) > 1e-5) {
      let t = (B.minX - o.x) / d.x;
      tryHit(t, 'L', o.z + d.z * t, o.y + d.y * t, B.minZ, 0);
      t = (B.maxX - o.x) / d.x;
      tryHit(t, 'R', o.z + d.z * t, o.y + d.y * t, B.minZ, 0);
    }
    if (Math.abs(d.z) > 1e-5) {
      const t = (B.minZ - o.z) / d.z;
      tryHit(t, 'B', o.x + d.x * t, o.y + d.y * t, B.minX, B.maxX);
    }
    if (best) return best;
    const f = this.floorAt(cx, cy);
    if (!f) return null;
    const dl = Math.abs(f.x - B.minX);
    const dr = Math.abs(f.x - B.maxX);
    const db = Math.abs(f.z - B.minZ);
    if (db <= dl && db <= dr) return { d: 'B', u: f.x };
    return dl < dr ? { d: 'L', u: f.z } : { d: 'R', u: f.z };
  }

  /**
   * Bir dikdörtgen nelerle çakışıyor: ilk engelin türü ya da null. Reyon taşınırken paletler engel sayılmaz
   * (paletler reyonların yanındaki boşluğa göre yeniden dizilir; sırt sırta gelen reyonun paleti kalkar).
   */
  blocker(r, selfId, { pallets = true } = {}) {
    const e = this.e;
    for (const s of e.solids) {
      if (s.kind === 'wall' || s.kind === 'planter' || s.kind === 'shelf' || s.kind === 'pallet') continue;
      if (s.id && s.id === selfId) continue;
      if (r.x0 < s.x1 - 0.01 && r.x1 > s.x0 + 0.01 && r.z0 < s.z1 - 0.01 && r.z1 > s.z0 + 0.01) {
        if (s.kind === 'decor') return s.id === 'ada' ? 'island' : s.id === 'sepet' ? 'basket' : s.id === 'pano' ? 'board' : 'plant';
        return s.kind;
      }
    }
    for (const it of this.items) {
      if (it.kind !== 'aisle' || it.id === selfId) continue;
      if (overlaps(r, it.a.foot)) return 'aisle';
    }
    if (pallets) {
      for (const s of e.solids) {
        if (s.kind === 'pallet' && r.x0 < s.x1 && r.x1 > s.x0 && r.z0 < s.z1 && r.z1 > s.z0) return 'pallet';
      }
    }
    return null;
  }

  why(kind) { return `Buraya konamaz: ${KIND_NAME[kind] || 'başka bir şeyin'} üstüne geliyor`; }

  /**
   * Taşınan öğenin yeni yeri (ızgaraya oturmuş) ve uygunluğu. cx, cz: öğenin ortası nereye gelsin; rot: çeyrek tur.
   * Dönen x, z: kayıttaki yer (reyonda ön ucun ortası, ötekilerde orta), r: dönüş.
   */
  propose(it, cx, cz, rot = it.rot || 0) {
    const B = this.e.layout.bounds;
    if (it.kind === 'aisle') {
      // istenen ön uç ortası: dikdörtgenin ortası bu dönüşte ön uca göre nerede
      const f0 = footOf(0, 0, it.S, rot);
      const wx = cx - (f0.x0 + f0.x1) / 2;
      const wz = cz - (f0.z0 + f0.z1) / 2;
      let xc = snap(wx, GRID);
      let zf = snap(wz, GRID);
      // Mıknatıs: yakındaki reyonla aynı hizada (kenarlar çakışır) ya da aynı yöndelerse sırt sırta (eni boyunca değer)
      let bx = 0.55;
      let bz = 0.55;
      const even = rot % 2 === 0;
      for (const o of this.items) {
        if (o.kind !== 'aisle' || o.id === it.id) continue;
        const F = o.a.foot;
        const oEven = (o.rot || 0) % 2 === 0;
        const xs = [F.x0 - f0.x0, F.x1 - f0.x1];
        if (even && oEven) xs.push(F.x1 - f0.x0, F.x0 - f0.x1);
        const zs = [F.z1 - f0.z1, F.z0 - f0.z0];
        if (!even && !oEven) zs.push(F.z1 - f0.z0, F.z0 - f0.z1);
        for (const c of xs) { const dd = Math.abs(wx - c); if (dd < bx) { bx = dd; xc = c; } }
        for (const c of zs) { const dd = Math.abs(wz - c); if (dd < bz) { bz = dd; zf = c; } }
      }
      zf = Math.min(FRONT_MAX - f0.z1, Math.max(-150, zf));
      xc = Math.max(-70, Math.min(70, xc));
      const f = footOf(xc, zf, it.S, rot);
      const bad = this.blocker(f, it.id, { pallets: false });
      return { x: xc, z: zf, r: rot, box: { ...f, y0: 0, y1: DIM.GON_H + 0.3 }, ok: !bad, why: bad ? this.why(bad) : null };
    }
    const g = it.kind === 'island' ? 0.1 : 0.05;
    const px = snap(cx, g);
    const pz = snap(cz, g);
    const [w, d] = it.w0 ? turned(it.w0, it.d0, rot) : [it.w, it.d];
    const r = rectAt(px, pz, w, d);
    let why = null;
    if (r.x0 < B.minX + 0.05 || r.x1 > B.maxX - 0.05 || r.z0 < B.minZ + 0.05 || r.z1 > -0.35) why = 'Buraya konamaz: mağazanın dışında kalıyor';
    else if (overlaps(r, ENTRY, 0)) why = 'Buraya konamaz: giriş yolunu kapatıyor';
    else { const bad = this.blocker(r, it.id); if (bad) why = this.why(bad); }
    return { x: px, z: pz, r: rot, box: { ...r, y0: 0, y1: it.box.y1 - it.box.y0 }, ok: !why, why };
  }

  /**
   * Seçili ya da tutulan öğeyi çeyrek tur döndürür (R; Shift+R ters yöne); to verilirse o yöne (0 girişe, 1 sağa,
   * 2 arkaya, 3 sola bakar). Tutarken: hayalet döner, bırakınca yeni yönüyle konur. Seçiliyken: ortası yerinde kalır;
   * sığmazsa 2 m içindeki ilk boş yere kayar, yoksa nedeni söylenir.
   */
  rotate(dir = 1, to = null) {
    const D = this.drag;
    if (D?.moved) {
      if (!ROTATABLE.has(D.it.kind)) return false;
      D.rot = to ?? turn(D.rot ?? D.it.rot, dir);
      const A = this.act;
      const f = A ? this.floorAt(A.lx, A.ly) : null;
      if (f) { D.prop = this.propose(D.it, f.x + D.ox, f.z + D.oz, D.rot); this.placeBox(this.ghost, D.prop.box, !D.prop.ok); }
      return true;
    }
    const it = this.item(this.sel);
    if (!it || !ROTATABLE.has(it.kind) || this.pending || this.place) return false;
    const r = to ?? turn(it.rot, dir);
    if (r === (it.rot || 0)) return false;
    let first = null;
    for (const [dx, dz] of RING) {
      const p = this.propose(it, it.cx + dx, it.cz + dz, r);
      if (p.ok) {
        this.selectAfter = it.id;
        this.commit(this.patchFor(it, p), dx || dz ? `${it.name} döndürüldü, sığması için biraz kaydırıldı` : `${it.name} döndürüldü`, p.box);
        return true;
      }
      first = first || p;
    }
    this.cb.blocked?.((first?.why || 'Buraya konamaz').replace('Buraya konamaz', 'Döndürülemez'));
    return false;
  }

  proposePoster(it, cx, cy) {
    const hit = this.wallAt(cx, cy);
    if (!hit) return null;
    const B = this.e.layout.bounds;
    const p = posterAt(B, hit.d, snap(hit.u + (this.drag?.du || 0), 0.05), it.w);
    const sz = { w: it.w, h: it.h, y: it.y };
    const box = posterBox({ ...p, ...sz });
    const clash = this.items.some(o => o.kind === 'poster' && o.id !== it.id && o.d === p.d && Math.abs(o.u - p.u) < (o.w + it.w) / 2 + 0.12);
    return { d: p.d, u: p.u, box, ok: !clash, why: clash ? 'Buraya konamaz: başka bir afişin üstüne geliyor' : null };
  }

  /** Bırakılan yer için config.duzen yaması */
  patchFor(it, p) {
    const { layout: L, plan: P } = this.e;
    if (it.kind === 'aisle') { const r = snapshotDuzen(L, P, 'reyon'); r[it.key] = withR(p); return { reyon: r }; }
    if (it.kind === 'island') return { ada: { x: p.x, z: p.z } };
    if (it.kind === 'basket') return { sepet: withR(p) };
    if (it.kind === 'board') return { pano: withR(p) };
    if (it.kind === 'plant') { const s = snapshotDuzen(L, P, 'saksi'); s[it.i] = { ...s[it.i], x: p.x, z: p.z }; return { saksi: s }; }
    if (it.kind === 'poster') { const a = snapshotDuzen(L, P, 'afis'); a[it.i] = { ...a[it.i], d: p.d, u: p.u }; return { afis: a }; }
    return null;
  }

  commit(patch, text, ghostBox, bad = false) {
    if (!patch) return;
    if (ghostBox) this.placeBox(this.ghost, ghostBox, bad);
    // sahne yeniden kurulana kadar hayalet yeni yerde kalır; ayar değişmezse kısa süre sonra kalkar
    this.pending = true;
    clearTimeout(this.pendT);
    this.pendT = setTimeout(() => { if (this.pending) { this.pending = null; this.clearGhost(); } }, 2500);
    this.cb.change?.(patch, text);
  }

  /* ================= Ekleme ================= */

  /** Yeni saksı ya da afiş: hayalet imleci izler, tıklanan yere konur; Esc vazgeçer */
  startPlace(kind, t = 'bush') {
    this.place = { kind, t, prop: null };
    this.hovFx.visible = false;
    this.cb.placing?.(kind);
  }

  cancelPlace() {
    if (!this.place) return;
    this.place = null;
    this.clearGhost();
    this.cb.placing?.(null);
  }

  placeProbe(cx, cy) {
    const P = this.place;
    if (P.kind === 'plant') {
      const f = this.floorAt(cx, cy);
      if (!f) return;
      const r = PLANT[P.t].r;
      P.prop = this.propose({ kind: 'plant', id: '+', w: r * 2, d: r * 2, box: { y0: 0, y1: PLANT[P.t].h } }, f.x, f.z);
    } else {
      const sz = posterSize('o', this.e.mobile);
      P.prop = this.proposePoster({ id: '+', w: sz.w, h: sz.h, y: sz.y }, cx, cy);
    }
    if (P.prop) this.placeBox(this.ghost, P.prop.box, !P.prop.ok);
  }

  placeCommit() {
    const P = this.place;
    if (!P?.prop) return;
    if (!P.prop.ok) { this.cb.blocked?.(P.prop.why); return; }
    const { layout: L, plan: Pl } = this.e;
    if (P.kind === 'plant') {
      const s = snapshotDuzen(L, Pl, 'saksi');
      s.push({ x: P.prop.x, z: P.prop.z, t: P.t });
      this.selectAfter = `s:${Pl.plants.length}`;
      this.commit({ saksi: s }, `${SAKSILAR[P.t]} eklendi`, P.prop.box);
    } else {
      const a = snapshotDuzen(L, Pl, 'afis');
      a.push({ d: P.prop.d, u: P.prop.u, pid: null, boyut: 'o', cerceve: 'lacivert' });
      this.selectAfter = `f:${Pl.posters.length}`;
      this.commit({ afis: a }, 'Afiş eklendi', P.prop.box);
    }
    this.place = null;
    this.cb.placing?.(null);
  }

  /** Seçili saksıyı ya da afişi kaldır */
  remove(id = this.sel) {
    const it = this.item(id);
    if (!it || (it.kind !== 'plant' && it.kind !== 'poster')) return false;
    const { layout: L, plan: P } = this.e;
    if (it.kind === 'plant') {
      const s = snapshotDuzen(L, P, 'saksi');
      s.splice(it.i, 1);
      this.commit({ saksi: s }, `${it.name} kaldırıldı`);
    } else {
      const a = snapshotDuzen(L, P, 'afis');
      a.splice(it.i, 1);
      this.commit({ afis: a }, 'Afiş kaldırıldı');
    }
    this.sel = null;
    this.selFx.visible = false;
    this.cb.select?.(null);
    return true;
  }

  /* ================= Giriş ================= */

  bind() {
    const c = this.e.canvas;
    const typing = (ev) => { const t = ev.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); };
    const MOVE = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
    this.onKeyDown = (ev) => {
      if (typing(ev) || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (ev.code === 'Escape') {
        if (this.place) { this.cancelPlace(); ev.preventDefault(); return; }
        if (this.drag?.moved) { this.drag = null; this.clearGhost(); return; }
        if (this.sel) { this.select(null); ev.preventDefault(); }
        return;
      }
      if ((ev.code === 'Delete' || ev.code === 'Backspace') && this.sel) { if (this.remove()) ev.preventDefault(); return; }
      if (ev.code === 'KeyR') { if (!ev.repeat && this.rotate(ev.shiftKey ? -1 : 1)) ev.preventDefault(); return; }
      if (!MOVE.has(ev.code)) return;
      // Stüdyo paneli açıkken ok tuşları listede gezinir; tuval odakta değilse yalnız WASD
      if (ev.code.startsWith('Arrow') && document.activeElement && document.activeElement !== document.body && document.activeElement !== c) return;
      ev.preventDefault();
      this.keys.add(ev.code);
    };
    this.onKeyUp = (ev) => this.keys.delete(ev.code);
    this.onBlur = () => this.keys.clear();
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);

    const P = this.pointers;
    let gest = null; // iki parmak: { d, a, mx, my }
    const two = () => {
      const [p, q] = [...P.values()];
      return { d: Math.hypot(p.x - q.x, p.y - q.y), a: Math.atan2(q.y - p.y, q.x - p.x), mx: (p.x + q.x) / 2, my: (p.y + q.y) / 2 };
    };
    this.onDown = (ev) => {
      c.focus?.({ preventScroll: true });
      c.setPointerCapture?.(ev.pointerId);
      P.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (P.size === 2) {
        // ikinci parmak: taşıma ya da kaydırma bırakılır, yakınlaştırma/döndürme başlar
        if (this.drag?.moved) this.clearGhost();
        this.drag = null;
        this.act = null;
        gest = two();
        return;
      }
      if (P.size > 2) return;
      const btn = ev.pointerType === 'mouse' ? ev.button : 0;
      const it = btn === 0 && !this.place ? this.pick(ev.clientX, ev.clientY) : null;
      this.act = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, lx: ev.clientX, ly: ev.clientY, btn, it, moved: false, shift: ev.shiftKey };
      if (it) {
        const f = it.kind === 'poster' ? null : this.floorAt(ev.clientX, ev.clientY);
        let du = 0;
        if (it.kind === 'poster') { const w = this.wallAt(ev.clientX, ev.clientY); if (w && w.d === it.d) du = it.u - w.u; }
        this.drag = { it, ox: f ? it.cx - f.x : 0, oz: f ? it.cz - f.z : 0, du, prop: null, moved: false, rot: it.rot || 0 };
      }
    };
    this.onMove = (ev) => {
      if (P.has(ev.pointerId)) P.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (P.size === 2 && gest) {
        const g = two();
        if (this.view === 'orbit') {
          this.goal = null;
          this.orbit.dist = this.clampDist(this.orbit.dist * (gest.d / Math.max(20, g.d)));
          this.orbit.yaw -= (g.a - gest.a);
          const f0 = this.floorAt(gest.mx, gest.my);
          const f1 = this.floorAt(g.mx, g.my);
          if (f0 && f1) { this.orbit.tx -= f1.x - f0.x; this.orbit.tz -= f1.z - f0.z; }
        } else {
          this.push = Math.max(-2.2, Math.min(2.2, (this.push || 0) + (g.d - gest.d) * 0.01));
        }
        gest = g;
        return;
      }
      const A = this.act;
      if (A && ev.pointerId === A.id) {
        const dx = ev.clientX - A.lx;
        const dy = ev.clientY - A.ly;
        if (!A.moved && Math.hypot(ev.clientX - A.x, ev.clientY - A.y) > 5) A.moved = true;
        if (A.moved) {
          const D = this.drag;
          if (D) {
            if (!D.moved) { D.moved = true; this.hovFx.visible = false; c.style.cursor = 'grabbing'; if (this.sel !== D.it.id) this.select(D.it.id); }
            D.prop = D.it.kind === 'poster' ? this.proposePoster(D.it, ev.clientX, ev.clientY) : (() => {
              const f = this.floorAt(ev.clientX, ev.clientY);
              return f ? this.propose(D.it, f.x + D.ox, f.z + D.oz, D.rot) : null;
            })();
            if (D.prop) this.placeBox(this.ghost, D.prop.box, !D.prop.ok);
          } else if (this.view === 'orbit') {
            this.goal = null;
            const O = this.orbit;
            if (A.btn === 2 || A.shift) {
              O.yaw -= dx * 0.006;
              O.pitch = Math.max(0.3, Math.min(1.5, O.pitch + dy * 0.004));
            } else {
              // boş yeri sürükle: zemin imleçle birlikte kayar
              const f0 = this.floorAt(A.lx, A.ly);
              const f1 = this.floorAt(ev.clientX, ev.clientY);
              if (f0 && f1) { O.tx -= f1.x - f0.x; O.tz -= f1.z - f0.z; }
              c.style.cursor = 'move';
            }
          } else {
            const k = ev.pointerType === 'touch' ? -0.0055 : 0.0042;
            this.e.yaw -= dx * k;
            this.e.pitch = Math.max(-1.05, Math.min(0.9, this.e.pitch - dy * k * 0.85));
          }
        }
        A.lx = ev.clientX;
        A.ly = ev.clientY;
        return;
      }
      // Fare boşta: ekleme hayaleti ya da üstüne gelinen öğe
      if (ev.pointerType !== 'mouse') return;
      if (this.place) { this.placeProbe(ev.clientX, ev.clientY); c.style.cursor = 'copy'; return; }
      const it = this.pick(ev.clientX, ev.clientY);
      if (it?.id !== this.hov) {
        this.hov = it?.id || null;
        if (it && it.id !== this.sel) this.showBox(this.hovFx, it); else this.hovFx.visible = false;
      }
      c.style.cursor = it ? 'grab' : '';
    };
    this.onUp = (ev) => {
      P.delete(ev.pointerId);
      if (P.size < 2) gest = null;
      const A = this.act;
      if (!A || ev.pointerId !== A.id) return;
      this.act = null;
      c.style.cursor = '';
      const D = this.drag;
      this.drag = null;
      if (this.place) {
        if (!A.moved) { this.placeProbe(ev.clientX, ev.clientY); this.placeCommit(); }
        return;
      }
      if (D?.moved) {
        const p = D.prop;
        if (!p || !p.ok) { this.clearGhost(); this.cb.blocked?.(p?.why || 'Buraya konamaz'); return; }
        const same = D.it.kind === 'poster' ? (p.d === D.it.d && Math.abs(p.u - D.it.u) < 0.01) : (Math.abs(p.x - D.it.x) < 0.01 && Math.abs(p.z - D.it.z) < 0.01 && (p.r || 0) === (D.it.rot || 0));
        if (same) { this.clearGhost(); return; }
        const text = { aisle: `${D.it.name} taşındı`, island: `${D.it.name} taşındı`, basket: 'Sepet yığını taşındı', board: 'Reyon panosu taşındı', plant: `${D.it.name} taşındı`, poster: 'Afiş taşındı' }[D.it.kind];
        this.commit(this.patchFor(D.it, p), text, p.box);
        return;
      }
      if (!A.moved && A.btn === 0) this.select(A.it ? A.it.id : null);
    };
    this.onCancel = (ev) => { P.delete(ev.pointerId); gest = null; this.act = null; if (this.drag?.moved) this.clearGhost(); this.drag = null; };
    this.onLeave = () => { this.hovFx.visible = false; this.hov = null; if (this.place) this.clearGhost(); };
    this.onWheel = (ev) => {
      ev.preventDefault();
      if (this.view === 'walk') { this.push = Math.max(-2.2, Math.min(2.2, (this.push || 0) - ev.deltaY * 0.004)); return; }
      const O = this.orbit;
      this.goal = null;
      const k = Math.exp(ev.deltaY * (ev.deltaMode === 1 ? 0.05 : 0.0012));
      const nd = this.clampDist(O.dist * k);
      // imlecin altındaki nokta yerinde kalsın
      const f = this.floorAt(ev.clientX, ev.clientY);
      if (f) { const t = 1 - nd / O.dist; O.tx += (f.x - O.tx) * t; O.tz += (f.z - O.tz) * t; }
      O.dist = nd;
    };
    this.onCtx = (ev) => { ev.preventDefault(); if (this.place) this.cancelPlace(); };
    c.addEventListener('pointerdown', this.onDown);
    c.addEventListener('pointermove', this.onMove);
    c.addEventListener('pointerup', this.onUp);
    c.addEventListener('pointercancel', this.onCancel);
    c.addEventListener('pointerleave', this.onLeave);
    c.addEventListener('wheel', this.onWheel, { passive: false });
    c.addEventListener('contextmenu', this.onCtx);
  }

  dispose() {
    clearTimeout(this.pendT);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    const c = this.e.canvas;
    c.removeEventListener('pointerdown', this.onDown);
    c.removeEventListener('pointermove', this.onMove);
    c.removeEventListener('pointerup', this.onUp);
    c.removeEventListener('pointercancel', this.onCancel);
    c.removeEventListener('pointerleave', this.onLeave);
    c.removeEventListener('wheel', this.onWheel);
    c.removeEventListener('contextmenu', this.onCtx);
    this.cb.labelsEl?.replaceChildren();
    this.e.renderer.clippingPlanes = [];
  }
}

/** Kapak kutularını tek geometride birleştirir (BufferGeometryUtils'e gerek kalmadan) */
function mergeBoxes(list) {
  const pos = [];
  const nor = [];
  const idx = [];
  let base = 0;
  list.forEach(g => {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); }
    const ix = g.index.array;
    for (let i = 0; i < ix.length; i++) idx.push(ix[i] + base);
    base += p.count;
    g.dispose();
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setIndex(idx);
  return out;
}
