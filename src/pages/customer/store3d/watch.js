import * as THREE from 'three';
import { DIM, aisleAt } from './layout';

/*
 * Canlı Pano (yönetici): mağazayı tavandaki güvenlik kameralarından izleme.
 * Dört sabit kamera mağaza planından yerleşir: Giriş, Reyonlar, Fırsat Köşesi (yoksa Arka Koridor), Kasa.
 * Ana görüntü seçili kameradır (motorun kendi kamerası: ad etiketleri ona göre konur); küçük görüntüler aynı tuvalin
 * başka bölgelerine çizilir (viewport + scissor). Bölgeleri arayüz verir: setViews(ana, [küçükler]) ile DOM kutuları.
 * Takip: tavandaki kubbe kameralardan kişiye en yakın ve onu göreni ana görüntüye gelir, kişiye döner ve yakınlaşır.
 * Kubbeler 1,4 m'lik bir ızgaradadır: kişi yürüdükçe görüntü bir kubbeden ötekine geçer (sabit kamera hissi; dik açıdan
 * baktıkları için raflar ve tabelalar araya girmez). Mağazanın dışındaki kişiyi Giriş kamerası izler.
 * Saniyede 15 kare çizilir (engine.loop): güvenlik kamerası hissi, düşük yük.
 */

export const WATCH_FPS = 15;
const H_MARKET = DIM.CEIL - 0.5;   // tavanın hemen altı; reyon tabelaları (3,2 m) aşağıda kalır
const H_OUT = 3.8;                  // dış cephe kamerası (kapının üstü, saçak hizası)
const H_STREET = 5.4;
const FOV = 80;
const FOV_MIN = 24;
const SWITCH_S = 0.8;      // takipte kamera seçimi bu aralıkla yoklanır
const DOME_R = 2.8;        // kubbenin kişiye yatay uzaklığı (dik ama yüzü de gören açı)
const DOME_G = 1.4;        // kubbe ızgarası
const DOME_FAR = 5.2;      // kişi bundan uzaklaşınca kubbe değişir
const TOP_H = DIM.GON_H + 0.65; // raf üstündeki stok kolileriyle birlikte rafın yüksekliği
const GAP = 0x0b0e18;      // görüntülerin arası (Pano'nun zemini)
const DPR_MAX = 1.5;       // beş görüntü birden çizilir: keskinlik biraz düşük, yük az
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const face = (x, z, tx, tz) => Math.atan2(-(tx - x), -(tz - z));
const angDiff = (a, b) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};
// Raf ve duvar gibi göz hizasını kapatan engeller (kişi, saksı, palet, kasa altta kalır)
const LOW = new Set(['pallet', 'person', 'planter', 'checkout', 'decor']);

/**
 * Plana göre kameralar: { id, n, label, x, y, z, out, home: { yaw, pitch, fov } }.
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

export default class WatchCams {
  constructor(eng) {
    this.e = eng;
    this.cams = watchCams(eng.layout, eng.plan);
    this.sel = 0;
    this.followId = null;
    this.dome = null;      // takipteki kubbe kamera { x, y, z, yaw, pitch, fov, n, label }
    this.pickT = 0;
    this.views = { main: null, thumbs: [] };
    this.rect = { x: 0, y: 0, w: 1, h: 1 };   // ana görüntü (tuvale göre, CSS piksel)
    this.thumbRects = [];
    this.cam = null;
    this.onChange = null; // (tür, veri): 'cam' seçili kamera değişti, 'follow' takip değişti
    this.other = new THREE.PerspectiveCamera(FOV, 1, 0.1, 400);
    this.other.rotation.order = 'YXZ';
    this.ndc = new THREE.Vector2();
    this.blockers = eng.solids.filter(s => !LOW.has(s.kind));
    if (eng.dpr > DPR_MAX) { eng.dpr = DPR_MAX; eng.renderer.setPixelRatio(DPR_MAX); }
    // Kutuların yeri her karede değil, boyutları değişince ölçülür (Pano tam ekran: yer boyutla birlikte değişir)
    this.dirty = true;
    this.ro = new ResizeObserver(() => { this.dirty = true; });
    this.ro.observe(eng.canvas);
    this.place(0);
  }

  /** Ana görüntü ve küçük görüntülerin DOM kutuları (sıra kamera sırasıdır; olmayan küçük görüntü çizilmez) */
  setViews(main, thumbs = []) {
    this.views = { main, thumbs };
    this.ro.disconnect();
    this.ro.observe(this.e.canvas);
    [main, ...thumbs].forEach(el => el && this.ro.observe(el));
    this.dirty = true;
  }

  /** Değişiklik bildirimi: fn('cam', sıra) | fn('follow', id) | fn('dome', { n, label } ya da null); dönen işlev aboneliği bitirir */
  listen(fn) {
    this.onChange = fn;
    return () => { if (this.onChange === fn) this.onChange = null; };
  }

  /** Kameraya geç (elle seçilince takip biter) */
  select(i, { keepFollow = false } = {}) {
    const n = clamp(i | 0, 0, this.cams.length - 1);
    if (!keepFollow && this.followId) this.setFollow(null);
    if (n === this.sel) return;
    this.sel = n;
    this.onChange?.('cam', n);
  }

  setFollow(id) {
    if (this.followId === id) return;
    this.followId = id;
    this.pickT = 0;
    if (!id) this.setDome(null);
    this.onChange?.('follow', id);
  }

  setDome(d) {
    if (this.dome === d) return;
    this.dome = d;
    this.onChange?.('dome', d ? { n: d.n, label: d.label } : null);
  }

  /** Kamera kişiyi görüyor mu: kameradan kişinin göğsüne giden doğru rafa (üstündeki kolilerle) ya da duvara çarpıyor mu */
  sees(c, x, z) {
    // Dış kamera duvarın içini görmez (yalnız kapının ağzı)
    if (c.out && z < (Math.abs(x) < DIM.DOOR_W / 2 ? -2 : 0)) return false;
    const ty = 1.2;
    const N = 24;
    for (let i = 3; i < N; i++) {
      const t = i / N;
      const py = c.y + (ty - c.y) * t;
      if (py > TOP_H) continue;
      const px = c.x + (x - c.x) * t;
      const pz = c.z + (z - c.z) * t;
      for (const s of this.blockers) if (px > s.x0 && px < s.x1 && pz > s.z0 && pz < s.z1) return false;
    }
    return true;
  }

  /** Kişiyi gören kubbe: çevresindeki ızgara noktalarından uzaklığı DOME_R'ye en yakın ve görüşü açık olan */
  pickDome(px, pz) {
    const L = this.e.layout;
    const b = L.bounds;
    const y = L.street ? H_STREET : H_MARKET;
    let best = null;
    let bs = Infinity;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const x = clamp(Math.round((px + Math.sin(a) * DOME_R) / DOME_G) * DOME_G, b.minX + 0.6, b.maxX - 0.6);
      const z = clamp(Math.round((pz + Math.cos(a) * DOME_R) / DOME_G) * DOME_G, b.minZ + 0.6, -0.6);
      const d = Math.hypot(x - px, z - pz);
      if (d < 1.4) continue;
      const c = { x, y, z };
      // Girişe bakan taraf biraz öne: kişi çoğu zaman rafa ya da ileri bakar, yüzü görünsün
      const s = Math.abs(d - DOME_R) + (this.sees(c, px, pz) ? 0 : 50) + (z < pz ? 0.35 : 0);
      if (s < bs) { bs = s; best = c; }
    }
    return best ? Object.assign(best, this.zone(px, pz)) : null;
  }

  /** Kişinin bölgesi; her bölgenin kendi kubbesi var (bölge değişince kamera da değişir): { zone, n, label } */
  zone(px, pz) {
    const L = this.e.layout;
    const ai = aisleAt(L, px, pz);
    if (ai >= 0) { const a = L.aisles[ai]; return { zone: `a${ai}`, n: 10 + a.num, label: `${L.street ? 'Tezgah' : 'Reyon'} ${a.num} · ${a.label}` }; }
    const k = L.checkout;
    if (k && Math.hypot(px - k.x, pz - k.z) < 2.8) return { zone: 'k', n: 8, label: 'Kasa Önü' };
    return { zone: 'x', n: 9, label: L.street ? 'Çarşı' : 'Mağaza İçi' };
  }

  /** Kubbe kişiye bakar (yön, eğim, yakınlaştırma) */
  aim(c, x, z) {
    const d = Math.hypot(x - c.x, z - c.z);
    const dist = Math.hypot(d, c.y - 1.1);
    return {
      yaw: face(c.x, c.z, x, z),
      pitch: Math.atan2(1.0 - c.y, Math.max(0.5, d)),
      // Kişi ve çevresi görüntüyü yaklaşık 3,4 metre yükseklikte doldurur
      fov: clamp((2 * Math.atan(1.7 / dist) * 180) / Math.PI, FOV_MIN, FOV),
    };
  }

  place(i) {
    const c = this.cams[i];
    this.cam = { x: c.x, y: c.y, z: c.z, yaw: c.yaw, pitch: c.pitch };
  }

  /** Kutuların tuvale göre yeri (CSS piksel); DOM'a yazılmadan önce okunur (zorunlu yerleşim hesabı olmasın) */
  measure() {
    const cr = this.e.canvas.getBoundingClientRect();
    const rel = (el) => {
      if (!el || !el.isConnected) return null;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return null;
      return { x: r.left - cr.left, y: r.top - cr.top, w: r.width, h: r.height };
    };
    this.canvasH = cr.height;
    this.rect = rel(this.views.main) || { x: 0, y: 0, w: cr.width, h: cr.height };
    this.thumbRects = this.cams.map((_, i) => rel(this.views.thumbs[i]));
  }

  update(dt) {
    const e = this.e;
    if (this.dirty) { this.dirty = false; this.measure(); }
    const k = e.reduced ? 1 : 1 - Math.exp(-dt * 3.2);
    let tgt = null;
    if (this.followId) {
      const w = e.peers?.where(this.followId);
      if (!w) this.setFollow(null);
      else {
        // Dışarıdaki kişiyi Giriş kamerası izler; içeride kubbeler
        const outside = !e.layout.street && w.z > -0.4;
        this.pickT -= dt;
        if (outside) {
          this.setDome(null);
          const gi = this.cams.findIndex(c => c.out);
          if (gi >= 0 && gi !== this.sel) this.select(gi, { keepFollow: true });
          tgt = this.aim(this.cams[this.sel], w.x, w.z);
        } else {
          const cur = this.dome;
          const keep = cur && this.pickT > 0;
          if (!keep) {
            this.pickT = SWITCH_S;
            const far = !cur || cur.zone !== this.zone(w.x, w.z).zone || Math.hypot(w.x - cur.x, w.z - cur.z) > DOME_FAR || !this.sees(cur, w.x, w.z);
            if (far) {
              const d = this.pickDome(w.x, w.z);
              // Yeni kubbeye kesme ile geçilir (gerçek kamera değişimi gibi), yönü doğrudan kişiye
              if (d) { Object.assign(d, this.aim(d, w.x, w.z)); this.setDome(d); }
            }
          }
          if (this.dome) tgt = this.aim(this.dome, w.x, w.z);
        }
      }
    }
    const D = this.dome;
    if (D && tgt) {
      D.yaw += angDiff(D.yaw, tgt.yaw) * k;
      D.pitch += (tgt.pitch - D.pitch) * k;
      D.fov += (tgt.fov - D.fov) * k;
    }
    // Sabit kameralar evine döner; dışarıdaki kişiyi izleyen Giriş kamerası ona
    this.cams.forEach((c, i) => {
      const T = i === this.sel && tgt && !D ? tgt : c.home;
      c.yaw += angDiff(c.yaw, T.yaw) * k;
      c.pitch += (T.pitch - c.pitch) * k;
      c.fov += (T.fov - c.fov) * k;
    });
    const c = D || this.cams[this.sel];
    this.cam = { x: c.x, y: c.y, z: c.z, yaw: c.yaw, pitch: c.pitch };
    // Fotoğraf yükleme ve ad etiketi ölçeği için "bakılan yer": kameranın baktığı zemin noktası
    const fd = Math.min(16, c.y / Math.tan(Math.max(0.1, -c.pitch)));
    e.pos.set(c.x - Math.sin(c.yaw) * fd, c.z - Math.cos(c.yaw) * fd);
    // Ana kamera bu karenin görüntüsüne göre (ad etiketleri bu izdüşümle konur)
    const cam = e.camera;
    cam.clearViewOffset();
    cam.fov = c.fov;
    cam.aspect = this.rect.w / this.rect.h;
    cam.updateProjectionMatrix();
  }

  /** Ana görüntüde tıklanan kişi (yoksa null) */
  pick(clientX, clientY) {
    const e = this.e;
    if (!e.peers) return null;
    const cr = e.canvas.getBoundingClientRect();
    const R = this.rect;
    const x = clientX - cr.left - R.x;
    const y = clientY - cr.top - R.y;
    if (x < 0 || y < 0 || x > R.w || y > R.h) return null;
    this.ndc.set((x / R.w) * 2 - 1, -(y / R.h) * 2 + 1);
    e.ray.setFromCamera(this.ndc, e.camera);
    const hits = e.ray.intersectObjects(e.peers.pickables, true);
    const h = hits.find(o => o.object.userData?.kind === 'peer');
    return h ? h.object.userData.id : null;
  }

  render() {
    const r = this.e.renderer;
    const H = this.canvasH || this.e.canvas.clientHeight;
    const draw = (R, cam) => {
      const y = H - R.y - R.h;
      r.setViewport(R.x, y, R.w, R.h);
      r.setScissor(R.x, y, R.w, R.h);
      r.render(this.e.scene, cam);
    };
    r.setScissorTest(false);
    r.setViewport(0, 0, this.e.viewW || 1, this.e.viewH || 1);
    // Sahne zemini çizilirken temizleme rengi değişir; aralar her karede yeniden Pano renginde
    r.setClearColor(GAP, 1);
    r.clear();
    r.setScissorTest(true);
    draw(this.rect, this.e.camera);
    const o = this.other;
    this.cams.forEach((c, i) => {
      const R = this.thumbRects[i];
      if (!R) return;
      o.position.set(c.x, c.y, c.z);
      o.rotation.set(c.pitch, c.yaw, 0);
      o.fov = c.fov;
      o.aspect = R.w / R.h;
      o.updateProjectionMatrix();
      draw(R, o);
    });
    r.setScissorTest(false);
    r.setViewport(0, 0, this.e.viewW || 1, this.e.viewH || 1);
  }

  dispose() {
    this.ro.disconnect();
    this.views = { main: null, thumbs: [] };
    this.onChange = null;
  }
}
