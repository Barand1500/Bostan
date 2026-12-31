import * as THREE from 'three';
import * as art from './art';
import { canvasTex } from './world';

/*
 * Kasa gösterisi (yalnız market). Sepete gidilince: kasaya yürünür, araba bandın başına yanaşır, ürünler arabadan
 * yürüyen banda dizilir, kasiyer her birini okuyucudan geçirir ("bip"), her bipte fişe bir satır yazılır, ürün kese
 * kâğıdına girer. Fiş, kasiyerin sözleri ve Siparişi Gönder React'tedir (CheckoutShow.jsx); burada 3D ve zamanlama.
 *
 * on(type, data): 'arrive' (okutma başlıyor), 'line' (i: fişe yazılan satır), 'ready' (hepsi okundu), 'done' (bitti)
 * Konumlar tezgâha göre (x: bant yönü, z: + kasiyer tarafı); world.js'teki kasa grubu döndürülmez.
 */

const { clamp, lerp } = THREE.MathUtils;
const ease = (t) => 1 - (1 - t) ** 3;
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2);

const BOX = { w: 0.15, h: 0.19, d: 0.1 };
const BELT_Y = 0.958;      // bandın üstü
const BELT0 = -0.92;       // bandın başı
const FRONT = 0.27;        // bandın sonu: okutulacak ürün burada bekler
const GAP = 0.2;           // banttaki ürünler arası
const SPEED = 1.6;         // bant hızı (m/sn)
const SCAN = { x: 0.6, z: 0.27 };   // okuyucu camı (world.js)
const BAG = { x: 0.93, z: -0.16, w: 0.3, h: 0.34, d: 0.19 };
const MAX3D = 14;          // 3D'de tek tek okutulan en çok satır; kalanlar hızlı geçer
const PITCH = -0.36;
const PITCH0 = -0.2;
const SIDE = { x: 0.55, z: -1.02, r: -Math.PI / 2 };  // park edilen araba (gövdeye göre): bandın başında, sağda

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

/** Kese kâğıdı: açık ağızlı, önünde mağaza adı; kulpları büklüm kâğıt */
function bagCanvas(name) {
  const c = art.makeCanvas(256, 290);
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 290);
  g.addColorStop(0, '#d6b78f');
  g.addColorStop(1, '#c39d70');
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 290);
  // kâğıt lifleri
  x.globalAlpha = 0.07;
  for (let i = 0; i < 260; i++) {
    x.fillStyle = i % 2 ? '#5a3d1e' : '#fff5e6';
    x.fillRect((i * 97) % 256, (i * 53) % 290, 1 + (i % 3), 1);
  }
  x.globalAlpha = 1;
  // ağız kıvrımı
  x.fillStyle = 'rgba(90, 60, 30, 0.16)';
  x.fillRect(0, 0, 256, 22);
  x.fillStyle = 'rgba(255, 245, 230, 0.25)';
  x.fillRect(0, 22, 256, 2);
  // mağaza adı
  x.fillStyle = art.C.accDeep;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = `800 30px ${art.FONT}`;
  x.fillText(art.fitText(x, name, 210), 128, 150);
  x.fillStyle = art.C.acc;
  x.fillRect(98, 176, 60, 4);
  return c;
}

export default class CheckoutShow {
  /**
   * lines: sepetin geçerli satırları, fişteki sırayla [{ key, pid }]
   * deps: { cut (ürün görseli kesimi), on, siteName }
   */
  constructor(eng, lines, { cut, on, siteName = '' }) {
    this.e = eng;
    this.lines = lines;
    this.cut = cut;
    this.on = on;
    this.siteName = siteName;
    const K = eng.layout.checkout;
    this.K = K;
    this.k = eng.world.checkout;
    this.cashier = eng.world.cashier;
    this.reduced = eng.reduced;
    this.n = lines.length;
    this.n3 = this.reduced ? 0 : Math.min(this.n, MAX3D);
    this.T = clamp(6 / Math.max(1, this.n3), 0.55, 0.95); // ürün başına okutma süresi
    this.phase = 'go';
    this.t = 0;
    this.items = [];        // 3D ürünler: { i, mesh, st: 'fly'|'ride'|'scan'|'bag', ... }
    this.unloaded = 0;      // arabadan çıkan satır
    this.printed = 0;       // fişe yazılan satır
    this.unloadT = 0;
    this.fastT = 0;
    this.scanning = null;
    this.glow = 0;
    this.say = null;        // ekrandaki konuşma balonu (React verir)
    this.mats = [];
    this.texes = [];
    this.geo = new THREE.BoxGeometry(BOX.w, BOX.h, BOX.d);
    this.handV = new THREE.Vector3();
    this.lookV = new THREE.Vector3();
    this.group = new THREE.Group();
    eng.scene.add(this.group);
    this.cartFrom = { p: eng.cart.group.position.clone(), r: eng.cart.group.rotation.y };
    this.pitch0 = eng.pitch;
    this.cashier?.setShow(true);
    eng.crowd?.holdPay(true);
    this.buildBag();
    this.walk();
  }

  /* ---------- Konumlar ---------- */

  /** Tezgâha göre konum → dünya */
  W(x, y, z, out = new THREE.Vector3()) { return out.set(this.K.x + x, y, this.K.z + z); }

  /** Duruş yeri: geniş ekranda bütün tezgâh görünür; dar (dik telefon) ekranda okuyucu ve kasiyer ortada */
  stand() {
    const host = this.e.canvas.parentElement || this.e.canvas;
    const narrow = host.clientWidth / Math.max(1, host.clientHeight) < 0.9;
    // dik ekranda sahne fişin üstündeki dar şeritte: kamera daha az eğilir (kasiyerin başı üst banda girmesin)
    // out: sipariş gidince kurye aracı camın önüne gelir; bakış biraz kalkar, cam ve meydan görünsün
    return narrow ? { x: this.K.x + 0.25, z: this.K.z - 2.05, pitch: -0.11, out: -0.03 } : { x: this.K.x - 0.12, z: this.K.z - 1.85, pitch: PITCH, out: -0.22 };
  }

  walk() {
    const e = this.e;
    const s = this.stand();
    this.st = s;
    const d = Math.hypot(s.x - e.pos.x, s.z - e.pos.y);
    const path = d > 0.25 ? e.nav.find(e.pos.x, e.pos.y, s.x, s.z) : null;
    if (path && path.length) {
      e.turnTo = null;
      e.auto = { path, i: 0, speed: this.reduced ? 9 : clamp(d / 2.6, 3.9, 8), faceYaw: Math.PI, done: () => this.arrive() };
    } else {
      // Yol bulunamazsa (ya da zaten oradaysa) doğrudan yerine geçer
      e.pos.set(s.x, s.z);
      e.yaw = Math.PI;
      this.arrive();
    }
  }

  arrive() {
    if (this.phase !== 'go') return;
    this.phase = 'park';
    this.t = 0;
    this.e.auto = null;
    this.e.vel.set(0, 0);
  }

  /* ---------- Kese kâğıdı ---------- */

  buildBag() {
    const t = canvasTex(bagCanvas(this.siteName || 'Bostan'), { aniso: this.e.mobile ? 2 : 4 });
    this.texes.push(t);
    const kraft = new THREE.MeshStandardMaterial({ color: 0xcaa67a, roughness: 0.92, side: THREE.DoubleSide });
    const front = new THREE.MeshStandardMaterial({ map: t, roughness: 0.92, side: THREE.DoubleSide });
    const hidden = new THREE.MeshBasicMaterial({ visible: false });
    const inner = new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 1 });
    this.mats.push(kraft, front, hidden, inner);
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(BAG.w, BAG.h, BAG.d), [kraft, kraft, hidden, kraft, kraft, front]);
    body.position.y = BAG.h / 2;
    g.add(body);
    // içi gölgeli: ağızdan bakınca dibi koyu görünür
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(BAG.w - 0.01, BAG.d - 0.01).rotateX(-Math.PI / 2), inner);
    floor.position.y = BAG.h * 0.55;
    g.add(floor);
    // kulplar: büklüm kâğıt
    const hg = new THREE.TorusGeometry(0.055, 0.006, 6, 18, Math.PI);
    [-1, 1].forEach(s => {
      const h = new THREE.Mesh(hg, kraft);
      h.position.set(0, BAG.h - 0.004, s * (BAG.d / 2 - 0.012));
      g.add(h);
    });
    g.position.copy(this.W(BAG.x, 0.9, BAG.z));
    g.rotation.y = 0.12;
    g.scale.setScalar(0.001);
    this.bag = { g, body, n: 0, bump: 0, show: 0, peek: [] };
    this.group.add(g);
  }

  /** Okunan ürün torbaya girer; son üçünün üstü ağızdan görünür */
  dropInBag(it) {
    const B = this.bag;
    B.n++;
    B.bump = 1;
    it.st = 'bag';
    B.g.attach(it.mesh);
    const k = B.peek.length;
    it.mesh.position.set(-0.08 + (k % 3) * 0.08, BAG.h - 0.06 + (k % 2) * 0.02, -0.02 + (k % 2) * 0.03);
    it.mesh.rotation.set(-0.12, (k - 1) * 0.25, (k - 1) * 0.12);
    it.mesh.scale.setScalar(0.82);
    B.peek.push(it);
    if (B.peek.length > 3) {
      const old = B.peek.shift();
      old.mesh.removeFromParent();
      this.dropMats(old);
    }
  }

  /* ---------- Ürün kutuları ---------- */

  makeItem(i) {
    const e = this.e;
    const l = this.lines[i];
    const p = e.o.products.get(l.pid);
    const hue = art.nameHue(p?.name || String(l.pid));
    const side = new THREE.MeshStandardMaterial({ color: new THREE.Color(`hsl(${hue}, 40%, 78%)`), roughness: 0.6 });
    const face = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const mesh = new THREE.Mesh(this.geo, [side, side, side, side, face, face]);
    const it = { i, mesh, side, face, tex: null, st: 'fly', t: 0, x: BELT0 };
    const paint = (c) => {
      if (it.dead) return;
      const cv = art.makeCanvas(96, 122);
      const x = cv.getContext('2d');
      x.fillStyle = '#ffffff';
      x.fillRect(0, 0, 96, 122);
      if (c) art.drawFitted(x, c.canvas, 0, 0, 96, 122, 6);
      else art.drawCarton(x, 0, 0, 96, 122, p?.name || '', hue, 'kutu');
      it.tex = canvasTex(cv, { aniso: 2 });
      face.map = it.tex;
      face.needsUpdate = true;
      if (c?.avg) side.color.setRGB(c.avg[0] / 255, c.avg[1] / 255, c.avg[2] / 255, THREE.SRGBColorSpace).lerp(new THREE.Color(0xffffff), 0.35);
    };
    if (p?.image) this.cut(p.image, 160).then(paint); else paint(null);
    return it;
  }

  dropMats(it) {
    it.dead = true;
    it.side.dispose();
    it.face.dispose();
    it.tex?.dispose();
  }

  /** Bu satırın arabadaki kutuları: biri görünür kalır (uçanın çıktığı yer), sonra hepsi gizlenir */
  basketOf(key) {
    const out = [];
    for (const [k, b] of this.e.basket) if (k.startsWith(`${key}#`)) out.push(b);
    return out;
  }

  unload() {
    const i = this.unloaded++;
    const it = this.makeItem(i);
    const bs = this.basketOf(this.lines[i].key);
    if (bs.length) {
      bs[0].mesh.getWorldPosition(_v);
      bs.forEach(b => { b.mesh.visible = false; });
    } else {
      const s = this.e.cart.slots[i % this.e.cart.slots.length];
      this.e.cart.group.localToWorld(_v.copy(s));
    }
    it.from = _v.clone();
    it.mesh.position.copy(it.from);
    it.mesh.rotation.set(0, 0.3, 0);
    it.mesh.scale.setScalar(0.8);
    this.group.add(it.mesh);
    this.items.push(it);
  }

  /** Banttaki sıra: okutulmayı bekleyenler (önden arkaya) */
  queue() { return this.items.filter(it => it.st === 'ride' || it.st === 'fly'); }

  /* ---------- Okutma ---------- */

  beep(i) {
    this.printed = Math.max(this.printed, i + 1);
    this.glow = 1;
    this.e.sound?.play('beep');
    this.on('line', i);
  }

  startScan(it) {
    it.st = 'scan';
    it.t = 0;
    it.beeped = false;
    it.p0 = it.mesh.position.clone();
    this.scanning = it;
  }

  updateScan(it, dt) {
    const T = this.T;
    it.t += dt;
    const k = it.t / T;
    const A = this.W(SCAN.x - 0.1, 1.06, SCAN.z - 0.01, _w); // kasiyerin kolunun yetiştiği yer: camın hemen önü
    const m = it.mesh;
    // bip: kare seyrek gelse de (yavaş cihaz) hiçbir ürün atlanmaz
    if (!it.beeped && k >= 0.46) { it.beeped = true; this.beep(it.i); }
    let hand;
    if (k < 0.32) {
      const u = easeIO(k / 0.32);
      m.position.lerpVectors(it.p0, A, u);
      m.position.y += Math.sin(Math.PI * u) * 0.05;
      m.rotation.y = lerp(0, -0.25, u);
      hand = m.position;
    } else if (k < 0.62) {
      const u = easeIO((k - 0.32) / 0.3);
      m.position.copy(A);
      m.position.x += u * 0.25;
      m.position.y -= Math.sin(Math.PI * u) * 0.025;
      m.rotation.y = -0.25 + u * 0.15;
      hand = m.position;
    } else if (k < 1) {
      // torbaya atış: ağzın üstüne yay çizer, içine iner
      if (!it.toss) it.toss = m.position.clone();
      const u = (k - 0.62) / 0.38;
      const to = this.W(BAG.x, 0.9 + BAG.h + 0.02, BAG.z);
      m.position.lerpVectors(it.toss, to, easeIO(u));
      m.position.y += Math.sin(Math.PI * u) * 0.16;
      m.rotation.z = u * 0.6;
      hand = this.W(SCAN.x - 0.05, 1.04, SCAN.z - 0.02, _w);
    } else {
      this.dropInBag(it);
      this.scanning = null;
      return null;
    }
    return hand;
  }

  /* ---------- Kare ---------- */

  update(dt) {
    const e = this.e;
    this.t += dt;
    const cg = e.cart.group;
    const ph = this.phase;
    // kamera: kasada aşağı, bandın üstüne bakar
    const toP = ph === 'sent' && this.bag.handed ? this.st.out : this.st.pitch;
    if (ph !== 'go' && ph !== 'leave') e.pitch += (toP - e.pitch) * Math.min(1, dt * (ph === 'sent' ? 1.2 : 3.5));
    // araba: kasaya yanaşınca bandın başına, sağa çekilir; dönüşte eski yerine
    const park = ph !== 'go' && ph !== 'leave';
    const tp = park ? SIDE : { x: this.cartFrom.p.x, z: this.cartFrom.p.z, r: 0 };
    const kk = Math.min(1, dt * (this.reduced ? 20 : 4));
    cg.position.x += (tp.x - cg.position.x) * kk;
    cg.position.z += (tp.z - cg.position.z) * kk;
    cg.position.y = 0;
    cg.rotation.y += (tp.r - cg.rotation.y) * kk;

    const B = this.bag;
    const bagOn = ph === 'park' || ph === 'run' || ph === 'total' || ph === 'ready';
    if (!B.handed && (bagOn || B.show > 0)) {
      B.show = clamp(B.show + (bagOn ? dt * 3 : -dt * 4), 0, 1);
      B.bump = Math.max(0, B.bump - dt * 4);
      const s = Math.max(0.001, ease(B.show)) * (1 + Math.sin(B.bump * Math.PI) * 0.06);
      if (!B.flying && !B.inCart) B.g.scale.set(s, s * (1 - Math.sin(B.bump * Math.PI) * 0.05), s);
    }

    // okuyucu camının ışığı
    this.glow = Math.max(0, this.glow - dt * 5);
    if (e.world.scanGlow) e.world.scanGlow.material.opacity = 0.3 + this.glow * 0.7;

    let hand = null;
    let look = null;
    if (ph === 'park') {
      if (this.t > (this.reduced ? 0.15 : 0.7)) { this.phase = 'run'; this.t = 0; this.on('arrive'); }
    } else if (ph === 'run') {
      hand = this.run(dt);
      look = this.scanning?.mesh.position || this.queue()[0]?.mesh.position || null;
    } else if (ph === 'total') {
      if (this.t > 0.45) { this.phase = 'ready'; this.t = 0; e.sound?.play('total'); this.on('ready'); }
    } else if (ph === 'sent') {
      this.updateSent(dt);
    } else if (ph === 'leave') {
      e.pitch += (PITCH0 - e.pitch) * Math.min(1, dt * 3);
      if (this.t > (this.reduced ? 0.1 : 0.6)) this.finish();
    }
    if (this.cashier) {
      this.cashier.reachTo(hand ? this.handV.copy(hand) : null, 1);
      this.cashier.lookAt(look ? this.lookV.copy(look) : null);
    }
    this.placeSay();
  }

  run(dt) {
    // arabadan banda: sırada yer varsa bir ürün daha uçar
    const q = this.queue();
    this.unloadT -= dt;
    const last = q[q.length - 1];
    const room = !last || (last.st === 'ride' && last.x > BELT0 + GAP);
    if (this.unloaded < this.n3 && q.length < 6 && room && this.unloadT <= 0) {
      this.unload();
      this.unloadT = 0.2;
    }
    // uçanlar ve banttakiler
    const start = this.W(BELT0, BELT_Y + BOX.h / 2, 0);
    q.forEach((it, j) => {
      const m = it.mesh;
      if (it.st === 'fly') {
        it.t += dt / 0.42;
        const u = Math.min(1, it.t);
        m.position.lerpVectors(it.from, start, easeIO(u));
        m.position.y += Math.sin(Math.PI * u) * 0.32;
        m.rotation.y = lerp(0.3, 0, u);
        m.scale.setScalar(lerp(0.8, 1, u));
        if (u >= 1) { it.st = 'ride'; it.x = BELT0; }
      } else {
        const target = FRONT - j * GAP;
        it.x = Math.min(target, it.x + SPEED * dt);
        this.W(it.x, BELT_Y + BOX.h / 2, 0, m.position);
      }
    });
    // okutma: öndeki bandın sonuna varınca kasiyer alır
    let hand = null;
    if (this.scanning) hand = this.updateScan(this.scanning, dt);
    else {
      const f = q[0];
      if (f && f.st === 'ride' && f.x >= FRONT - 0.005) {
        this.startScan(f);
        hand = this.updateScan(f, 0);
      }
    }
    // 3D'de okutulanlar bitti: kalan satırlar hızlı geçer
    if (this.printed >= this.n3 && !this.scanning && this.unloaded >= this.n3) {
      if (this.printed < this.n) {
        this.fastT -= dt;
        if (this.fastT <= 0) {
          this.fastT = this.reduced ? 0.12 : 0.07;
          const i = this.printed;
          this.basketOf(this.lines[i].key).forEach(b => { b.mesh.visible = false; });
          this.printed++;
          this.glow = 1;
          this.e.sound?.play('tick');
          this.on('line', i);
          this.bag.bump = 1;
        }
      } else { this.phase = 'total'; this.t = 0; }
    }
    return hand;
  }

  /** Atla: okutulmamışlar hemen yazılır, ürünler torbaya girer */
  skip() {
    if (this.phase !== 'run' && this.phase !== 'park' && this.phase !== 'go') return;
    if (this.phase === 'go') { const s = this.st; this.e.pos.set(s.x, s.z); this.e.yaw = Math.PI; this.e.auto = null; }
    this.items.filter(it => it.st !== 'bag').forEach(it => { if (it.st === 'scan' && !it.beeped) it.beeped = true; this.dropInBag(it); });
    this.scanning = null;
    for (let i = this.unloaded; i < this.n; i++) this.basketOf(this.lines[i].key).forEach(b => { b.mesh.visible = false; });
    this.unloaded = this.n;
    for (let i = this.printed; i < this.n; i++) this.on('line', i);
    this.printed = this.n;
    this.bag.show = 1;
    this.phase = 'total';
    this.t = 0.3;
  }

  /* ---------- Gönderildi: torba arabaya ---------- */

  sent() {
    if (this.phase !== 'ready') return;
    this.phase = 'sent';
    this.t = 0;
    this.e.sound?.play('stamp');
    this.cashier?.greet('', { wave: true });
    const B = this.bag;
    // Kurye varsa torba tezgâhta kalır, kurye gelip alır (courier.js); yoksa arabaya uçar
    if (this.e.courier?.take(B.g)) { B.handed = true; return; }
    B.flying = true;
    B.from = B.g.position.clone();
  }

  updateSent() {
    const B = this.bag;
    if (!B.flying) return;
    const e = this.e;
    const u = Math.min(1, Math.max(0, this.t - 0.5) / 0.7);
    // arabanın içine, ortaya
    e.cart.group.updateMatrixWorld(true);
    const to = e.cart.group.localToWorld(_v.set(0, 0.56, -0.5));
    B.g.position.lerpVectors(B.from, to, easeIO(u));
    B.g.position.y += Math.sin(Math.PI * u) * 0.35;
    B.g.scale.setScalar(lerp(1, 0.92, u));
    if (u >= 1) {
      B.flying = false;
      B.inCart = true;
      e.cart.group.attach(B.g);
      B.g.position.set(0, 0.56, -0.5);
      B.g.rotation.set(0, 0.2, 0);
      e.sound?.play('drop');
      e.adoptBag(B.g);
    }
  }

  /* ---------- Bitiş ---------- */

  /** Kasadan ayrıl: gönderilmediyse ürünler arabaya geri döner */
  leave() {
    if (this.phase === 'leave' || this.phase === 'done') return;
    const B = this.bag;
    if (B.flying) { this.t = 1.3; this.updateSent(); }
    if (!B.inCart && !B.handed) {
      // gönderilmedi: banttakiler ve torba kalkar, arabadaki kutular yeniden görünür
      this.items.forEach(it => { if (it.st !== 'bag') { it.mesh.removeFromParent(); this.dropMats(it); } });
      for (const b of this.e.basket.values()) { if (!b.mesh.visible) { b.mesh.visible = true; b.t = 0; } }
      B.g.visible = false;
    }
    this.cashier?.reachTo(null);
    this.phase = 'leave';
    this.t = 0;
  }

  finish() {
    const e = this.e;
    this.phase = 'done';
    e.cart.group.position.copy(this.cartFrom.p);
    e.cart.group.rotation.y = 0;
    this.cashier?.setShow(false);
    e.crowd?.holdPay(false);
    if (e.world.scanGlow) e.world.scanGlow.material.opacity = 0.3;
    this.dispose();
    this.on('done');
  }

  /* ---------- Konuşma balonu: kasiyerin başının üstünde (ekranda React çizer) ---------- */

  setSay(el) { this.say = el; this.placeSay(); }

  /** Başın üstünde yer yoksa (üst bant) balon yüzün yanına geçer, kuyruğu sola bakar */
  placeSay() {
    const el = this.say;
    if (!el) return;
    const e = this.e;
    if (this.cashier) this.cashier.headTop(_v);
    else this.W(0.55, 2.0, 0.62, _v);
    e.camera.updateMatrixWorld();
    _v.project(e.camera);
    const w = e.canvas.clientWidth;
    const h = e.canvas.clientHeight;
    const inner = el.firstElementChild;
    const bw = inner ? inner.offsetWidth : 0;
    const bh = inner ? inner.offsetHeight : 0;
    let x = (_v.x + 1) / 2 * w;
    let y = (1 - _v.y) / 2 * h;
    const side = y - bh - 16 < 78;
    if (side) {
      x = clamp(x + 46, 8, w - bw - 8);
      y = clamp(y + 50, bh / 2 + 70, h - bh / 2 - 8);
    } else x = clamp(x, bw / 2 + 8, w - bw / 2 - 8);
    if (el.dataset.side !== (side ? '1' : '0')) el.dataset.side = side ? '1' : '0';
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  dispose() {
    // torba arabadaysa ona motor sahip çıkar (adoptBag: içindekilerle birlikte); değilse her şey burada bırakılır
    const kept = this.bag.inCart || this.bag.handed;
    this.items.forEach(it => { if (!it.dead && !(kept && it.st === 'bag')) this.dropMats(it); });
    this.items.length = 0;
    if (!kept) {
      this.mats.forEach(m => m.dispose());
      this.texes.forEach(t => t.dispose());
      this.bag.g.traverse(o => { if (o.geometry && o.geometry !== this.geo) o.geometry.dispose(); });
      this.geo.dispose();
    }
    this.group.removeFromParent();
  }
}
