import { DIM, toWorld, yawOf } from './layout';

/*
 * Ayarlar > 3D Mağaza canlı önizlemesi: kamera mağazada kendiliğinden, yavaşça gezer.
 * Duraklar: genel bakış → iki reyon → kasa → dış cephe → giriş → (başa). Duraklar arası yol nav.find ile
 * bulunur (raflara, kasaya çarpmaz); kamera yolu sabit hızla izler, bakışı yumuşakça döner, durakta
 * sağa sola bakar. focus(id) ile tek durağa gidip orada kalır; focus(null) turu sürdürür.
 */

const SPEED = 1.35;       // m/sn
const AHEAD = 2.4;        // bakış için yolun bu kadar ilerisi
const easeS = (t) => t * t * (3 - 2 * t);
const angDiff = (a, b) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};
const face = (x, z, tx, tz) => Math.atan2(-(tx - x), -(tz - z));

/** Plana göre duraklar; reyon sayısı ve genişliği ne olursa olsun boş yerlerde durur */
export function tourStops(layout) {
  if (layout.tour) return layout.tour; // manav çarşısı: duraklar planda (street.js)
  const { aisles, bounds, checkout } = layout;
  const stops = [];
  // Genel bakış: sol ön köşeden çapraz; duvar, tavan, zemin ve reyonlar birlikte görünür
  const gx = bounds.minX + 2.1;
  stops.push({ id: 'genel', label: 'Genel Bakış', x: gx, z: -1.7, yaw: face(gx, -1.7, gx + 9, -11), pitch: 0.02, hold: 5, pan: 0.32 });
  // Reyonlar: ilk sıradan ortaya en yakın iki koridor; koridorun içinde iki yandaki raflara bakılır
  // (Stüdyo'da döndürülmüş reyonda durak ve bakış da döner)
  const cx = (a) => (a.foot.x0 + a.foot.x1) / 2;
  const row0 = aisles.filter(a => a.row === 0).sort((p, q) => Math.abs(cx(p) + DIM.PITCH * 0.6) - Math.abs(cx(q) + DIM.PITCH * 0.6));
  row0.slice(0, 2).sort((p, q) => cx(p) - cx(q)).forEach((a, k) => {
    const [x, z] = toWorld(a, a.xc, a.zf - Math.min(2.6, (a.zf - a.zb) / 2));
    stops.push({ id: k ? 'reyon2' : 'reyon', label: 'Reyon', x, z, yaw: yawOf(a), pitch: -0.1, hold: 6, pan: 0.95 });
  });
  // Kasa: müşterinin durduğu yerin biraz gerisinden
  const kx = checkout.x - 0.7;
  const kz = checkout.z - 2.5;
  stops.push({ id: 'kasa', label: 'Kasa', x: kx, z: kz, yaw: face(kx, kz, checkout.x + 0.3, checkout.z), pitch: 0.02, hold: 4.5, pan: 0.25 });
  // Dış cephe: meydandan tabela, camlar ve gökyüzü
  stops.push({ id: 'cephe', label: 'Dış Cephe', x: 0, z: 8.6, yaw: 0, pitch: 0.12, hold: 4.5, pan: 0.2 });
  // Giriş: kapıdan girince karşıdaki reyon tabelaları
  stops.push({ id: 'giris', label: 'Giriş', x: 0, z: -3.2, yaw: 0, pitch: -0.04, hold: 3.5, pan: 0.55 });
  return stops;
}

export default class PreviewTour {
  /** start: kaldığı durağın sırası (yeniden kurulunca); focus: sabit durak kimliği ya da null */
  constructor(eng, { start = 0, focus = null } = {}) {
    this.e = eng;
    this.stops = tourStops(eng.layout);
    const n = this.stops.length;
    const fi = focus ? this.stops.findIndex(s => s.id === focus) : -1;
    this.i = fi >= 0 ? fi : ((start % n) + n) % n;
    this.focusId = fi >= 0 ? focus : null;
    // Hareket azaltılmışsa kamera genel bakışta durur, dönmez
    this.still = !!eng.reduced;
    if (this.still && fi < 0) this.i = 0;
    const s = this.stops[this.i];
    eng.pos.set(s.x, s.z);
    eng.yaw = s.yaw;
    eng.pitch = s.pitch;
    this.phase = 'hold';
    this.t = 0;
    this.path = null;
  }

  get stop() { return this.stops[this.i]; }

  /** Tek bir durağa git ve orada kal; null: tura devam */
  focus(id) {
    const k = id ? this.stops.findIndex(s => s.id === id) : -1;
    this.focusId = k >= 0 ? id : null;
    if (k >= 0 && k !== this.i) this.walkTo(k);
    else if (k < 0 && this.phase === 'hold') this.t = Math.min(this.t, this.stop.hold * 0.6);
  }

  walkTo(k) {
    const e = this.e;
    const to = this.stops[k];
    const found = e.nav.find(e.pos.x, e.pos.y, to.x, to.z);
    this.i = k;
    this.t = 0;
    if (!found || !found.length) {
      // yol yoksa durağa atla
      e.pos.set(to.x, to.z);
      e.yaw = to.yaw;
      this.phase = 'hold';
      return;
    }
    const pts = [{ x: e.pos.x, z: e.pos.y }, ...found, { x: to.x, z: to.z }];
    const cum = [0];
    for (let j = 1; j < pts.length; j++) cum.push(cum[j - 1] + Math.hypot(pts[j].x - pts[j - 1].x, pts[j].z - pts[j - 1].z));
    this.path = { pts, cum, len: cum[cum.length - 1], s: 0 };
    this.phase = 'walk';
  }

  at(s) {
    const { pts, cum } = this.path;
    let j = 1;
    while (j < cum.length - 1 && cum[j] < s) j++;
    const seg = cum[j] - cum[j - 1] || 1;
    const u = Math.max(0, Math.min(1, (s - cum[j - 1]) / seg));
    return { x: pts[j - 1].x + (pts[j].x - pts[j - 1].x) * u, z: pts[j - 1].z + (pts[j].z - pts[j - 1].z) * u };
  }

  update(dt) {
    const e = this.e;
    const st = this.stop;
    if (this.phase === 'walk') {
      const P = this.path;
      const edge = Math.min(P.s, P.len - P.s);
      const v = SPEED * Math.max(0.22, Math.min(1, edge / 1.4 + 0.1));
      P.s = Math.min(P.len, P.s + v * dt);
      const p = this.at(P.s);
      e.pos.set(p.x, p.z);
      const a = this.at(Math.min(P.len, P.s + AHEAD));
      let want = Math.hypot(a.x - p.x, a.z - p.z) > 0.2 ? face(p.x, p.z, a.x, a.z) : st.yaw;
      // varışa yaklaşırken bakış durağın yönüne döner
      const w = easeS(Math.max(0, Math.min(1, 1 - (P.len - P.s) / 2.6)));
      want += angDiff(want, st.yaw) * w;
      e.yaw += angDiff(e.yaw, want) * Math.min(1, dt * 2.4);
      e.pitch += ((w > 0.5 ? st.pitch : -0.04) - e.pitch) * Math.min(1, dt * 1.6);
      if (P.s >= P.len - 1e-3) { this.phase = 'hold'; this.t = 0; this.path = null; }
      return;
    }
    // Durakta: sağa sola yavaşça bakar
    this.t += dt;
    const pan = this.still ? 0 : st.pan * Math.sin((this.t / st.hold) * Math.PI * 2);
    e.yaw += angDiff(e.yaw, st.yaw + pan) * Math.min(1, dt * 2.2);
    e.pitch += (st.pitch - e.pitch) * Math.min(1, dt * 1.6);
    if (!this.still && !this.focusId && this.t >= st.hold) this.walkTo((this.i + 1) % this.stops.length);
    else if (this.focusId && this.t >= st.hold) this.t = 0;
  }
}
