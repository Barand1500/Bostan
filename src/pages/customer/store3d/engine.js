import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { DIM, aisleAt, slotAt, slotYaw, standFor, toWorld, yawOf } from './layout';
import { aisleMatrix, placeInAisle, toAisle } from './xf';
import { buildNav, collide, rayFree } from './nav';
import * as art from './art';
import { buildWorld, buildCart, canvasTex, quad, mergeAll } from './world';
import { buildDecor, decorPlan } from './decor';
import { DEFAULT_MAGAZA3D, activeSus, etiketOf, resolveTheme } from '../../../utils/magaza3d';
import { applyLightMood, applyWorldTheme } from './theme';
import PreviewTour from './preview';
import WatchCams, { WATCH_FPS } from './watch';
import { buildCctv, cctvPlan } from './cctv';
import { buildStaff } from './staff';
import { buildCourier } from './courier';
import { PICK_TRIS, createRack, facingFill, itemCarton, itemFromCut, itemPlaceholder, stockFrac } from './packages';
import { buildCrowd } from './crowd';
import { buildPeers } from './peers';
// Manav Çarşısı (Ayarlar > 3D Mağaza: tip = manav): sokak sahnesi ve kasalı tezgahlar
import { TAG } from './street-art';
import { createStall, paintTag, tagQuad } from './crates';
import { applyStreetMood, buildStreetDecor, buildStreetWorld } from './street-world';
import StoreEditor from './editor';
import CheckoutShow from './kasa';
import DanceShow from './dance';
import { DANCES } from './danceMoves';
import { buildXmas } from './xmas';
import { buildBayram } from './bayram';
import { greeterSolid } from './greeter';

/*
 * 3D mağaza motoru (React'ten bağımsız). Yürüme, bakma, çarpışma, ürünleri yakına gelince yükleme,
 * ürünü ele alma / çevirme / arabaya atma, yol tarifi, kapılar, arabadaki ürünler.
 * React tarafı "on" geri çağırmalarıyla haberdar olur; motoru yalnızca açık yöntemleriyle sürer.
 */

const CELL = { w: 112, h: 140 };          // raf ürünü atlas hücresi (ITEM_W : ITEM_H oranında)
const PITCH0 = -0.2;
const DOOR_SOLID = [{ x0: -DIM.DOOR_W / 2 - 0.2, x1: DIM.DOOR_W / 2 + 0.2, z0: -0.1, z1: 0.1 }];
const EYE = DIM.EYE;
const START = { x: 0, z: 12.5, yaw: 0 };
const INSIDE = { x: 0, z: -4.4, yaw: 0 };
// Kare temposu: 120/144 Hz ekranda da en çok 60 kare; bu kadar saniye kimse dokunmazsa 30 kare (müşteriler, LED yazı yine akar)
const CALM_AFTER = 2.5;
const WAKE_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'];

const ease = (t) => 1 - (1 - t) ** 3;
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2);
const bounce = (t) => {
  const n = 7.5625;
  const d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) { const u = t - 1.5 / d; return n * u * u + 0.75; }
  if (t < 2.5 / d) { const u = t - 2.25 / d; return n * u * u + 0.9375; }
  const u = t - 2.625 / d;
  return n * u * u + 0.984375;
};
const angDiff = (a, b) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

/* ---------- Görsel kesimi önbelleği (motor kapanıp açılınca da kalır) ---------- */
function loadImage(url) {
  return new Promise((res) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.decoding = 'async';
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = url;
  });
}
/* Kesimler sıraya girer, her dilimde ~8 ms işlenir: onlarca görsel aynı anda yüklenince sayfa donmasın */
const CUT_Q = [];
function pumpCuts() {
  const t0 = performance.now();
  while (CUT_Q.length && performance.now() - t0 < 8) {
    const job = CUT_Q.shift();
    try { job.res(art.cutout(job.im, job.maxDim)); } catch { job.res(null); }
  }
  if (CUT_Q.length) setTimeout(pumpCuts, 0);
}
function queueCut(im, maxDim) {
  return new Promise(res => {
    CUT_Q.push({ im, maxDim, res });
    if (CUT_Q.length === 1) setTimeout(pumpCuts, 0);
  });
}
const CUTS = new Map();
function cutOf(url, maxDim) {
  const key = `${maxDim}|${url}`;
  if (CUTS.has(key)) {
    const v = CUTS.get(key);
    CUTS.delete(key);
    CUTS.set(key, v);
    return v;
  }
  const p = loadImage(url).then(im => (im ? queueCut(im, maxDim) : null)).catch(() => null);
  CUTS.set(key, p);
  if (CUTS.size > 360) CUTS.delete(CUTS.keys().next().value);
  return p;
}

/**
 * Atlas (raf fotoğrafları, fiyat etiketleri) tamamlanıp ekran kartına yüklenince tuvalin piksel belleği bırakılır:
 * doku kartta kalır, tuvalin kopyası RAM'de boşuna durmaz. Yükleme anında hâlâ çizilecek bir şey varsa bırakılmaz.
 * Bırakılan atlas bir daha çizilmez; gerekirse (fiyat değişti, bağlam kaybı) baştan kurulur.
 */
function releaseAfterUpload(o) {
  if (o.freed) return;
  o.tex.onUpdate = () => {
    if (o.pending || o.todo?.length || !o.alive) return;
    o.tex.onUpdate = null;
    o.tex.userData.size = [o.canvas.width, o.canvas.height];
    o.canvas.width = 1;
    o.canvas.height = 1;
    o.freed = true;
  };
}

function kindOf(o) {
  for (let x = o; x; x = x.parent) if (x.userData?.kind) return x.userData.kind;
  return null;
}

export default class StoreEngine {
  /**
   * o: { layout, products (Map id → ürün), describe(p), kunye(p), dv, siteName, logoImg, mobile, reduced,
   *      sound, tipEl, start (konum ya da null → giriş), on: { ready, introDone, hover, handOpen, handClosed,
   *      cart, aisle, arrive, route } }
   */
  constructor(canvas, o) {
    this.o = o;
    this.on = o.on || {};
    this.layout = o.layout;
    this.mobile = !!o.mobile;
    this.reduced = !!o.reduced;
    this.sound = o.sound;
    this.canvas = canvas;
    this.street = !!o.layout.street; // manav: içeri girilmez, sokakta yürünür (street.js)
    this.edit = !!o.edit; // Mağaza Stüdyosu (yönetici): kuşbakışı kamera, nesneler tutulup taşınır (editor.js)
    this.watching = !!o.watch; // Canlı Pano (yönetici): tavandaki güvenlik kameraları, yalnız gerçek müşteriler (watch.js)
    this.config = o.config || DEFAULT_MAGAZA3D; // Ayarlar > 3D Mağaza (utils/magaza3d.js)
    this.highlights = o.highlights || []; // highlights.js: gerçek veriden öne çıkan ürünler
    this.planDecor();

    const r = new THREE.WebGLRenderer({ canvas, antialias: !this.mobile, powerPreference: 'high-performance' });
    this.dpr = Math.min(window.devicePixelRatio || 1, this.mobile ? 1.5 : 2);
    r.setPixelRatio(this.dpr);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1.02;
    this.renderer = r;

    const scene = new THREE.Scene();
    // Sis hafif sıcak: uzaktaki krem zemin beyaza dönmeden yumuşakça kaybolur
    scene.background = new THREE.Color(0xf1eee8);
    scene.fog = new THREE.Fog(0xf1eee8, this.mobile ? 15 : 20, this.mobile ? 40 : 54);
    this.scene = scene;
    this.makeEnv();
    scene.environmentIntensity = 0.8;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0xece6db, 0.95);
    scene.add(this.hemi);
    const sun = new THREE.DirectionalLight(0xffffff, 0.9);
    sun.position.set(-6, 14, 9);
    scene.add(sun);
    this.sun = sun;

    this.camera = new THREE.PerspectiveCamera(66, 1, 0.1, 400); // yakın düzlem küçük olursa uzaktaki yüzeyler titrer
    this.camera.rotation.order = 'YXZ';
    this.body = new THREE.Group();
    this.body.add(this.camera);
    this.camera.position.y = EYE;
    scene.add(this.body);

    this.buildContent();

    this.cart = buildCart();
    this.cart.group.position.set(0, 0, -0.62);
    this.cart.group.visible = !this.edit && !this.watching;
    this.body.add(this.cart.group);

    this.ray = new THREE.Raycaster();
    this.queue = [];
    this.inflight = 0;
    this.basket = new Map();
    this.initAisles();
    this.initFx();

    const s = o.start || START;
    this.pos = new THREE.Vector2(s.x, s.z);
    this.yaw = s.yaw;
    this.pitch = s.pitch ?? PITCH0;
    this.vel = new THREE.Vector2();
    this.keys = new Set();
    this.stick = { x: 0, y: 0 };
    this.push = 0;
    this.auto = null;
    this.hand = null;
    this.route = null;
    this.danceShow = null;
    this.lastDance = -1;
    this.preview = !!o.preview; // Ayarlar önizlemesi: giriş yok, kamera kendiliğinden gezer (preview.js)
    this.mode = this.edit ? 'edit' : this.preview ? 'preview' : this.watching ? 'watch' : o.start ? 'walk' : 'intro';
    this.paused = false;
    this.doorOpen = 0;
    this.doorWas = false;
    this.bob = 0;
    this.stepAcc = 0;
    this.turnRate = 0;
    this.curAisle = -2;
    this.locked = false;
    this.unlockedAt = 0;
    this.cartItems = 0; // arabadaki kalem sayısı: doluyken kapı dışarı açılmaz
    this.blockedAt = 0;
    this.shake = 0;
    this.tStream = 0;
    this.t = 0;
    this.clock = new THREE.Clock();
    this.calm = 0;
    this.lastDraw = 0;
    this.nextDraw = 0;
    this.gaps = [];
    this.gapSum = 0;
    this.wake = () => { this.calm = 0; };
    WAKE_EVENTS.forEach(t => window.addEventListener(t, this.wake, { passive: true }));
    // Ekran kartı sıfırlanırsa (bağlam kaybı) RAM'den bırakılmış tuvaller yeniden çizilsin: sahne, raflar ve yansıma baştan kurulur
    this.onRestore = () => { this.makeEnv(); this.rebuild({ layout: this.layout, config: this.config, highlights: this.highlights }); };
    canvas.addEventListener('webglcontextrestored', this.onRestore);
    this.hover = { dirty: false, x: 0, y: 0, pid: null };
    this.vs = { x: 0, y: 0 };   // görüntü kaydırma (px): kasada fiş paneli sağda ya da altta, sahne kalan alanın ortasına
    this.vsTo = { x: 0, y: 0 };
    this.cartBags = [];         // gönderilen siparişin kese kâğıtları: arabada kalır, yeni ürün gelince kalkar
    // Gezen müşteriler (crowd.js): anahtar kapalıysa hiç kurulmaz; Stüdyo'da yoklar (taşımaya engel olmasınlar),
    // Canlı Pano'da da yoklar (kamerada yalnız gerçek müşteriler)
    if (!this.edit && !this.watching && this.config.goster?.musteriler !== false) { this.crowd = buildCrowd(this); scene.add(this.crowd.group); }
    // Canlı mağaza (peers.js): aynı anda gezen öteki müşteriler; oda canli.js'ten gelir, önizlemede ve Stüdyo'da yok
    if (!this.edit && !this.preview && o.room) { this.peers = buildPeers(this, o.room); scene.add(this.peers.group); }
    // Mağaza görevlisi (staff.js): yönetici Canlı Pano'dan bir müşteriye yazınca o müşterinin yanına yürür
    if (!this.edit && !this.preview && o.room) { this.staff = buildStaff(this); scene.add(this.staff.group); }
    // Siparişin yolculuğu (courier.js): kasada sipariş gönderilince kurye aracı gelir, kese kâğıdını alıp götürür
    this.makeCourier();

    // Girişte ilk sıranın ürünleri hemen yüklenir (kapıdan girerken raflar dolu görünsün)
    this.rt.filter(rt => rt.a.row === 0).slice(0, 12).forEach(rt => this.loadPhotos(rt));

    if (this.edit) this.editor = new StoreEditor(this, o.editor || {});
    else if (this.preview) this.tour = new PreviewTour(this, { start: o.start?.stop ?? 0, focus: o.previewStop || null });
    else if (this.watching) this.watch = new WatchCams(this);
    else this.bindInput();
    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas.parentElement || canvas);
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);

    if (this.mode === 'intro') {
      this.auto = { path: [{ x: 0, z: 2.2 }, { x: INSIDE.x, z: INSIDE.z }], i: 0, speed: this.reduced ? 6 : 2.7, faceYaw: 0, intro: true, done: () => this.endIntro() };
    }
    // Hazır (yükleme ekranı kalkar): gölgelendiriciler derlenince
    this.warm().then(() => { if (!this.disposed) this.on.ready?.(); });
  }

  /**
   * Gölgelendiriciler ekran kartında arka planda (KHR_parallel_shader_compile) derlenir; bitene kadar çizilmez.
   * İlk çizimde derlenselerdi tarayıcı her birini bekler, sayfa saniyelerce donardı. Derleme bitince her programın
   * uniform listesi (tarayıcıya eşzamanlı soru) karelere bölünerek alınır: ilk çizim beklemeden gider.
   */
  warm() {
    this.warming = true;
    const id = (this.warmId = (this.warmId || 0) + 1); // art arda yeniden kurulumda yalnız sonuncusu çizimi açar
    const r = this.renderer;
    // Bağlam kaybında derleme hiç bitmeyebilir: en çok 4 sn beklenir, sahne yükleme ekranında takılı kalmaz
    const compiled = r.compileAsync
      ? Promise.race([r.compileAsync(this.scene, this.camera).catch(() => null), new Promise(res => setTimeout(res, 4000))])
      : Promise.resolve();
    return compiled.then(() => new Promise(resolve => {
      const queue = [...r.info.programs];
      const step = () => {
        const t0 = performance.now();
        while (queue.length && !this.disposed && performance.now() - t0 < 8) {
          const p = queue.pop();
          p.getUniforms();
          p.getAttributes();
        }
        if (queue.length && !this.disposed) requestAnimationFrame(step);
        else resolve();
      };
      step();
    })).then(() => { if (this.warmId === id) this.warming = false; });
  }

  /** Yansıma ortamı (oda ışığı); ekran kartı sıfırlanınca içeriği kaybolur, yeniden üretilir */
  makeEnv() {
    this.envRT?.dispose();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.envRT = pmrem.fromScene(room, 0.04);
    room.traverse(x => { x.geometry?.dispose?.(); });
    pmrem.dispose();
    this.scene.environment = this.envRT.texture;
  }

  /* ================= Sahne içeriği: plan, dünya, süsler (Stüdyo'da baştan açmadan yeniden kurulur) ================= */

  /** Dekorun planı ve katı engelleri (fırsat adası, sepetler, saksılar da çarpışmaya ve yol bulmaya girer) */
  planDecor() {
    const L = this.layout;
    // Bayram ve Yılbaşı süsü: aynı anda yalnız biri (Ayarlar'da Otomatik, Kapalı ya da biri seçili). Kapıda karşılayıcı durur.
    this.sus = this.street ? null : activeSus(this.config);
    this.xmas = this.sus === 'yilbasi';
    this.plan = this.street ? null : decorPlan(L, this.highlights, { mobile: this.mobile, duzen: this.config.duzen, afis: this.config.goster?.afis !== false, xmas: this.xmas });
    // Güvenlik kameraları (cctv.js): Canlı Mağaza açıkken mağazada gerçekten durur, Canlı Pano bunlardan izler
    this.camPlan = !this.street && (this.watching || this.config.goster?.canli !== false) ? cctvPlan(L, this.plan) : null;
    this.solids = this.street ? [...L.solids] : [...L.solids, ...this.plan.solids, ...(this.sus ? [greeterSolid()] : []), ...(this.camPlan?.solids || [])];
    this.nav = buildNav({ ...L, solids: this.solids });
  }

  buildContent() {
    const o = this.o;
    this.world = (this.street ? buildStreetWorld : buildWorld)(this.layout, { siteName: o.siteName, logoImg: o.logoImg, mobile: this.mobile, config: this.config });
    this.scene.add(this.world.root);
    this.cctv = this.camPlan ? buildCctv(this.camPlan, { mobile: this.mobile }) : null;
    if (this.cctv) this.world.root.add(this.cctv.group);
    // Süsler (decor.js): mağaza adı, afişler, LED yazı, fırsat adası; reyon tabelaları da buradan tıklanır
    this.decor = (this.street ? buildStreetDecor : buildDecor)(this.layout, {
      highlights: this.highlights, siteName: o.siteName, logoImg: o.logoImg, config: this.config, mobile: this.mobile, reduced: this.reduced,
      dv: o.dv, cut: cutOf, signs: this.world.signs, plan: this.plan, describe: (p) => this.o.describe(p), products: o.products, xmas: this.xmas,
    });
    this.scene.add(this.decor.group);
    // Yılbaşı: Noel Baba, kar, ampuller, girland, cam süsleri (ağaç decor.js'te); bayramlarda bayraklar, fenerler (bayram.js)
    if (this.sus) { this.fest = this.xmas ? buildXmas(this) : buildBayram(this, this.sus); this.scene.add(this.fest.group); }
    if (this.street) applyStreetMood(this, this.config.manav?.saat); // gündüz, gün batımı, akşam
    else applyLightMood(this, resolveTheme(this.config).light); // ışık havası: gün ışığı, sıcak, akşam (theme.js)
  }

  /**
   * Kurye (Ayarlar'da seçilen araç): yalnız markette. Gezerken sipariş alır; Stüdyo'da ve ayar önizlemesinde araç
   * yalnız park yerinde durur. Canlı Pano'da, azaltılmış harekette ve 'kapali' seçiliyken yok.
   */
  makeCourier() {
    this.courier?.dispose();
    this.courier = null;
    const kind = this.config.kurye || 'panelvan';
    const display = !!(this.edit || this.preview);
    if (kind === 'kapali' || this.watching || !this.layout.dock || (this.reduced && !display)) return;
    this.courier = buildCourier(this, kind, { display });
    this.scene.add(this.courier.group);
  }

  /** Bir alt ağacın geometri, malzeme ve dokularını bırakır */
  disposeTree(root) {
    const seen = new Set();
    root.traverse(x => {
      if (x.geometry && !seen.has(x.geometry)) { seen.add(x.geometry); x.geometry.dispose(); }
      const mats = Array.isArray(x.material) ? x.material : x.material ? [x.material] : [];
      mats.forEach(m => {
        if (seen.has(m)) return;
        seen.add(m);
        Object.values(m).forEach(v => { if (v?.isTexture && !seen.has(v)) { seen.add(v); v.dispose(); } });
        m.dispose();
      });
    });
    root.removeFromParent();
  }

  /**
   * Stüdyo: plan ya da ayar değişince sahne aynı çizicide yeniden kurulur (bağlam, gölgelendiriciler, ortam ışığı korunur;
   * ürün görselleri kesim önbelleğinden hızla gelir). Kamera yerinde kalır.
   */
  rebuild({ layout, config, highlights }) {
    this.stopDance();
    this.courier?.reset();
    this.rt.forEach(rt => { rt.photos && (rt.photos.alive = false); rt.labels && (rt.labels.alive = false); this.unloadPhotos(rt); this.unloadLabels(rt); });
    this.queue.length = 0;
    if (this.shadows) { this.disposeTree(this.shadows); this.shadows = null; }
    this.world.cashier?.dispose();
    this.decor.dispose();
    this.disposeTree(this.decor.group);
    if (this.fest) { this.fest.dispose(); this.disposeTree(this.fest.group); this.fest = null; }
    this.cctv?.dispose();
    this.disposeTree(this.world.root);
    if (this.routeMesh) this.buildRibbon(null);
    this.layout = layout;
    this.config = config || DEFAULT_MAGAZA3D;
    this.highlights = highlights || [];
    this.planDecor();
    this.buildContent();
    this.initAisles();
    this.makeCourier(); // yükleme yeri yeni plana göre
    this.tStream = 0;
    this.editor?.onRebuild();
    this.warm(); // yeni sahnenin gölgelendiricileri: derlenene kadar son kare ekranda kalır
  }

  /** Etiket ayarı değişince etiketler yeni biçimle yeniden çizilir (sahne kurulmaz) */
  setLabels(config) {
    this.config = config || this.config;
    this.rt.forEach(rt => this.unloadLabels(rt));
    this.tStream = 0;
  }

  /* ================= Raflardaki ürünler: yakına gelince yüklenir ================= */

  initAisles() {
    const sh = [];
    this.layout.aisles.forEach(a => {
      if (this.street) return;
      const m = aisleMatrix(a); // Stüdyo'da döndürülmüş reyon
      a.slots.forEach((s, si) => {
        const pr = a.products[s.pi];
        if (pr.p.inStock === false) return;
        if (!facingFill(stockFrac(pr.p), pr.slots.indexOf(si), pr.slots.length, 1)) return; // stoğu azalmış ürünün boş yüzü
        const g = new THREE.PlaneGeometry(0.42, DIM.ITEM_W * 1.02);
        g.rotateX(-Math.PI / 2);
        g.translate(s.faceX - s.nx * 0.25, s.y + 0.003, s.z);
        sh.push(toAisle(g, a, m));
      });
    });
    if (sh.length) {
      const m = new THREE.Mesh(mergeAll(sh), new THREE.MeshBasicMaterial({ map: canvasTex(art.shadowCanvas(), { mip: false }), transparent: true, depthWrite: false, toneMapped: false }));
      m.renderOrder = 1;
      this.scene.add(m);
      this.shadows = m;
    }
    this.rt = this.layout.aisles.map(a => ({ a, photos: null, labels: null, d: Infinity }));
  }

  drawPlaceholder(ctx, x, y) {
    ctx.clearRect(x, y, CELL.w, CELL.h);
    ctx.fillStyle = '#e7eaf3';
    ctx.beginPath();
    ctx.roundRect?.(x + 16, y + 40, CELL.w - 32, CELL.h - 46, 10);
    if (!ctx.roundRect) ctx.rect(x + 16, y + 40, CELL.w - 32, CELL.h - 46);
    ctx.fill();
  }

  drawNoImage(ph, pi, p) {
    const { ctx } = ph;
    const { x, y } = ph.cellRect(pi);
    const dv = this.o.dv || {};
    if (dv.url) {
      this.drawPlaceholder(ctx, x, y);
      ph.pending++;
      cutOf(dv.url, 256).then(c => {
        if (!ph.alive) return;
        ph.pending--;
        ph.texDirty = true;
        ctx.clearRect(x, y, CELL.w, CELL.h);
        if (c) {
          art.drawFitted(ctx, c.canvas, x, y, CELL.w, CELL.h, 6);
          ph.rack?.setItem(pi, itemFromCut(p.name, c, CELL, 6, 'box'));
        } else ph.rack?.setItem(pi, itemCarton(p.name, CELL, art.drawCarton(ctx, x, y, CELL.w, CELL.h, p.name, art.nameHue(p.name), 'kutu'), 'kutu'));
        ph.dirty = true;
      });
      return;
    }
    ctx.clearRect(x, y, CELL.w, CELL.h);
    const kind = dv.kind || 'kutu';
    ph.rack?.setItem(pi, itemCarton(p.name, CELL, art.drawCarton(ctx, x, y, CELL.w, CELL.h, p.name, art.nameHue(p.name), kind), kind));
  }

  loadPhotos(rt) {
    if (rt.photos) return;
    const a = rt.a;
    const np = a.products.length;
    const cols = Math.min(16, Math.ceil(Math.sqrt(np)));
    const rows = Math.ceil(np / cols);
    const canvas = art.makeCanvas(cols * CELL.w, rows * CELL.h);
    const ctx = canvas.getContext('2d');
    const cellRect = (pi) => ({ x: (pi % cols) * CELL.w, y: Math.floor(pi / cols) * CELL.h });
    // Boyut burada sabitlenir: doku ekran kartına yüklenince tuval 1×1'e küçültülür (releaseAfterUpload);
    // elde tutulan görselsiz ürün UV'sini sonradan ister, o an tuvalin boyutuna bakılırsa atlasın dışını gösterir
    const [AW, AH] = [canvas.width, canvas.height];
    const uvOf = (pi) => {
      const { x, y } = cellRect(pi);
      return [x / AW, 1 - (y + CELL.h) / AH, (x + CELL.w) / AW, 1 - y / AH];
    };
    // dirty: raf (paket gövdeleri) güncellenecek · texDirty: tuval değişti, doku yeniden yüklenecek · pending: yolda olan görsel
    const ph = { canvas, ctx, cellRect, uvOf, alive: true, dirty: true, texDirty: true, pending: 0, lastUp: 0 };
    ph.tex = canvasTex(canvas, { aniso: this.mobile ? 2 : 8 });
    // Ürünler 3B paket (packages.js): fotoğraf önde, arkasında siluetinden gövde, yer varsa 2-3 sıra
    ph.rack = (this.street ? createStall : createRack)({
      a, tex: ph.tex, cell: CELL, cellXY: (pi) => { const r = cellRect(pi); return [r.x, r.y]; }, size: [AW, AH],
      items: a.products.map(pr => itemPlaceholder(pr.p.name, CELL)), mobile: this.mobile, cold: !!a.cold,
    });
    ph.slotQuad = ph.rack.slotQuad;
    ph.quadSlot = ph.rack.quadSlot;
    placeInAisle(ph.rack.group, a); // raf kanonik kurulur; reyon döndürülmüşse grup döner
    a.products.forEach((pr, pi) => {
      if (pr.p.image) { const { x, y } = cellRect(pi); this.drawPlaceholder(ctx, x, y); } else this.drawNoImage(ph, pi, pr.p);
    });
    if (ph.quadSlot.length) {
      ph.mf = ph.rack.pick; // seçme vekili (görünmez): ön yüz + orta kanat
      ph.mf.userData = { kind: 'photos', rt };
      this.scene.add(ph.rack.group);
    }
    rt.photos = ph;
    a.products.forEach((pr, pi) => { if (pr.p.image) { ph.pending++; this.queue.push({ rt, ph, pi, url: pr.p.image, p: pr.p }); } });
  }

  unloadPhotos(rt) {
    const ph = rt.photos;
    if (!ph) return;
    if (this.hand?.rt === rt) return;
    ph.alive = false;
    ph.rack.dispose();
    ph.tex.dispose();
    rt.photos = null;
  }

  loadLabels(rt) {
    if (rt.labels) return;
    const a = rt.a;
    const np = a.products.length;
    const cols = Math.min(8, np);
    const rows = Math.ceil(np / cols);
    // Etiket biçimi: mağaza geneli + bu reyona özel (Stüdyo); boyut hem çizimi hem raftaki ölçüyü belirler
    const opt = this.street ? null : etiketOf(this.config, a.catId);
    const sz = this.street ? TAG : (art.LABEL_SIZES[opt.boyut] || art.LABEL_SIZES.o);
    const { w, h } = sz;
    const canvas = art.makeCanvas(cols * w, rows * h);
    const ctx = canvas.getContext('2d');
    const cellRect = (pi) => ({ x: (pi % cols) * w, y: Math.floor(pi / cols) * h });
    const qs = [];
    const quadPi = [];
    a.products.forEach((pr, pi) => {
      const s = a.slots[pr.slots[0]];
      if (!s) return;
      const { x, y } = cellRect(pi);
      const uv = [x / canvas.width, 1 - (y + h) / canvas.height, (x + w) / canvas.width, 1 - y / canvas.height];
      // üst kenarı fiyat rayının üstüyle hizalı; büyük etiket rayın altına sarkar
      qs.push(this.street ? tagQuad(s, uv) : quad(s.faceX + s.nx * 0.004, s.y - 0.0075 - sz.qh / 2, s.z, s.nx, 0, sz.qw, sz.qh, uv));
      quadPi.push(pi);
    });
    const tex = canvasTex(canvas, { aniso: this.mobile ? 4 : 8 });
    const lb = { canvas, ctx, cellRect, tex, quadPi, opt, todo: a.products.map((_, i) => i), alive: true, dirty: false };
    if (qs.length) {
      lb.mesh = new THREE.Mesh(toAisle(mergeAll(qs), a), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
      lb.mesh.userData = { kind: 'labels', rt };
      this.scene.add(lb.mesh);
    }
    rt.labels = lb;
  }

  unloadLabels(rt) {
    const lb = rt.labels;
    if (!lb) return;
    lb.alive = false;
    if (lb.mesh) { this.scene.remove(lb.mesh); lb.mesh.geometry.dispose(); lb.mesh.material.dispose(); }
    lb.tex.dispose();
    rt.labels = null;
  }

  stream() {
    const px = this.pos.x;
    const pz = this.pos.y;
    // Stüdyo kuşbakışında ve Canlı Pano'da bütün raflar dolu görünsün; etiketler yalnız bakılan yerin çevresinde
    const wide = this.editor?.view === 'orbit' || this.watching;
    // Yükleme yarıçapı; bırakma birkaç metre ötede (sınırda gidip gelince sürekli kurulup sökülmesin)
    const R_IN = wide ? 70 : this.mobile ? 12 : 16;
    const L_IN = wide ? 16 : this.mobile ? 7 : 10;
    this.rt.forEach(rt => {
      const a = rt.a;
      const f = a.foot;
      rt.d = this.layout.distTo ? this.layout.distTo(a, px, pz) : Math.hypot(Math.max(f.x0 - px, 0, px - f.x1), Math.max(f.z0 - pz, 0, pz - f.z1));
      // Uzak koridorda paketler tek sıra ve kaba gövdeyle çizilir
      if (rt.photos?.rack.setLod(rt.d > (this.mobile ? 3.5 : 5) ? 1 : 0)) rt.photos.dirty = true;
    });
    const list = [...this.rt].sort((p, q) => p.d - q.d);
    let built = 0;
    for (const rt of list) {
      if (rt.photos && rt.d > R_IN + 5) this.unloadPhotos(rt);
      if (rt.labels && rt.d > L_IN + 4) this.unloadLabels(rt);
      if (built < 2 && !rt.photos && rt.d < R_IN) { this.loadPhotos(rt); built++; }
      if (built < 2 && !rt.labels && rt.d < L_IN) { this.loadLabels(rt); built++; }
    }
  }

  pumpQueue() {
    while (this.inflight < 6 && this.queue.length) {
      const job = this.queue.shift();
      if (!job.ph.alive) continue;
      this.inflight++;
      cutOf(job.url, 160).then(c => {
        this.inflight--;
        if (!job.ph.alive) return;
        job.ph.pending--;
        const { x, y } = job.ph.cellRect(job.pi);
        if (c) {
          job.ph.ctx.clearRect(x, y, CELL.w, CELL.h);
          art.drawFitted(job.ph.ctx, c.canvas, x, y, CELL.w, CELL.h, 5);
          job.ph.rack.setItem(job.pi, itemFromCut(job.p.name, c, CELL, 5), c);
        } else this.drawNoImage(job.ph, job.pi, job.p);
        job.ph.dirty = true;
        job.ph.texDirty = true;
      });
    }
  }

  pumpLabels() {
    let budget = 18;
    for (const rt of this.rt) {
      const lb = rt.labels;
      if (!lb || !lb.todo.length) continue;
      while (lb.todo.length && budget > 0) {
        const pi = lb.todo.shift();
        const { x, y } = lb.cellRect(pi);
        const p = rt.a.products[pi].p;
        if (this.street) paintTag(lb, pi, this.o.describe(p), p, cutOf); // kasadaki karton etiket
        else art.drawShelfLabel(lb.ctx, x, y, this.o.describe(p), lb.opt);
        budget--;
      }
      lb.dirty = true;
      if (budget <= 0) break;
    }
  }

  flushTextures() {
    for (const rt of this.rt) {
      const ph = rt.photos;
      if (ph && (ph.dirty || ph.texDirty) && this.t - ph.lastUp > 0.2) {
        if (ph.texDirty && !ph.freed) { ph.tex.needsUpdate = true; if (!ph.pending) releaseAfterUpload(ph); }
        ph.texDirty = false;
        if (ph.dirty) { ph.rack.update(); ph.dirty = false; }
        ph.lastUp = this.t;
      }
      const lb = rt.labels;
      if (lb?.dirty && !lb.freed && (!lb.todo.length || this.t - (lb.lastUp || 0) > 0.25)) {
        lb.tex.needsUpdate = true; lb.dirty = false; lb.lastUp = this.t;
        // manavın karton etiketine görsel sonradan eklenir; onun tuvali kalır
        if (!lb.todo.length && !this.street) releaseAfterUpload(lb);
      }
    }
  }

  /** Elde tutulan ürün raftan kalkar: öndeki paket gizlenir, arkadaki sıra görünür */
  hideSlot(rt, si, hidden) {
    const ph = rt.photos;
    if (!ph?.rack || ph.slotQuad[si] < 0) return;
    ph.rack.setHidden(si, hidden);
  }

  /** Fiyatlar ya da stok değişince: raflar yeniden kurulur (görseller önbellekten hızla gelir) */
  refresh() {
    this.rt.forEach(rt => {
      // tuvali bırakılmış etiketler baştan kurulur (yakındaysa yükleme döngüsü hemen yeniden çizer)
      if (rt.labels?.freed) this.unloadLabels(rt);
      else if (rt.labels) rt.labels.todo = rt.a.products.map((_, i) => i);
    });
  }

  /* ================= Efektler: çerçeve, halka, yol, iğne ================= */

  initFx() {
    this.frame = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: canvasTex(art.frameCanvas(), { mip: false }), transparent: true, depthWrite: false, toneMapped: false }));
    this.frame.visible = false;
    this.frame.renderOrder = 3;
    this.scene.add(this.frame);

    const ringG = new THREE.PlaneGeometry(0.7, 0.7);
    ringG.rotateX(-Math.PI / 2);
    this.ring = new THREE.Mesh(ringG, new THREE.MeshBasicMaterial({ map: canvasTex(art.ringCanvas(), { mip: false }), transparent: true, depthWrite: false, toneMapped: false }));
    this.ring.visible = false;
    this.ring.renderOrder = 2;
    this.scene.add(this.ring);

    this.routeTex = canvasTex(art.routeCanvas(), { repeat: true });
    this.routeMat = new THREE.MeshBasicMaterial({ map: this.routeTex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });

    const pin = new THREE.Group();
    const pm = new THREE.MeshStandardMaterial({ color: art.C.acc, roughness: 0.35, emissive: art.C.acc, emissiveIntensity: 0.25 });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 24, 16), pm);
    head.position.y = 0.3;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.26, 20), pm);
    cone.rotation.x = Math.PI;
    cone.position.y = 0.13;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    dot.position.set(0, 0.3, 0.12);
    pin.add(head, cone, dot);
    pin.visible = false;
    this.pin = pin;
    this.scene.add(pin);
  }

  placeFrame(rt, si, scale = 1) {
    const s = rt.a.slots[si];
    // manav kasası: çerçeve kasanın önünde (göz ölçüsü planda: fw, fh, fy)
    const [fx, fz] = slotAt(rt.a, s, s.fw ? -0.012 : 0.038);
    this.frame.position.set(fx, s.fy ?? s.y + DIM.ITEM_H / 2 + 0.005, fz);
    this.frame.rotation.set(0, slotYaw(rt.a, s), 0);
    this.frame.scale.set((s.fw ? s.fw : DIM.ITEM_W * 1.16) * scale, (s.fh ? s.fh : DIM.ITEM_H * 1.1) * scale, 1);
    this.frame.visible = true;
  }

  buildRibbon(points) {
    if (this.routeMesh) { this.scene.remove(this.routeMesh); this.routeMesh.geometry.dispose(); this.routeMesh = null; }
    if (!points || points.length < 2) return 0;
    const W = 0.34;
    const pos = [];
    const uv = [];
    const idx = [];
    let acc = 0;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const a = points[Math.max(0, i - 1)];
      const b = points[Math.min(points.length - 1, i + 1)];
      let dx = b.x - a.x;
      let dz = b.z - a.z;
      const len = Math.hypot(dx, dz) || 1;
      dx /= len; dz /= len;
      if (i > 0) acc += Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z);
      const nx = -dz * (W / 2);
      const nz = dx * (W / 2);
      pos.push(p.x - nx, 0.014, p.z - nz, p.x + nx, 0.014, p.z + nz);
      uv.push(0, acc / 0.55, 1, acc / 0.55);
      // yüzü yukarı baksın (saat yönünün tersi, yukarıdan bakınca)
      if (i > 0) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.routeMesh = new THREE.Mesh(g, this.routeMat);
    this.routeMesh.renderOrder = 2;
    this.scene.add(this.routeMesh);
    return acc;
  }

  /* ================= Açık yöntemler (React) ================= */

  setPaused(v) { this.paused = v; if (v) { this.keys.clear(); this.vel.set(0, 0); this.unlock(); this.decor.hover(null); this.stopDance(); } }
  setStick(x, y) { this.stick.x = x; this.stick.y = y; if (x || y) { this.cancelAuto(); this.danceShow?.end(); } }
  getPose() { return { x: this.pos.x, z: this.pos.y, yaw: this.yaw, stop: this.tour?.i }; }

  /** Canlı mağazada öbürlerine giden konum: yürürken, girişte ve kasada (r: bakış yönü, p: bakış eğimi) */
  livePose() {
    if (this.mode !== 'walk' && this.mode !== 'intro' && this.mode !== 'kasa' && this.mode !== 'dance') return null;
    return { x: this.pos.x, z: this.pos.y, r: this.yaw, p: this.pitch };
  }

  /** Canlı mağaza: kişinin yanına yürü (dibine girmeden durur, ona döner) */
  walkToPeer(id) {
    const q = this.peers?.where(id);
    if (!q || this.mode !== 'walk') return false;
    const faceTo = (x, z) => Math.atan2(-(q.x - x), -(q.z - z));
    const path = this.nav.find(this.pos.x, this.pos.y, q.x, q.z);
    const pts = path ? [{ x: this.pos.x, z: this.pos.y }, ...path] : null;
    let left = 1.6;
    while (pts && pts.length > 1) {
      const b = pts[pts.length - 1];
      const a = pts[pts.length - 2];
      const L = Math.hypot(b.x - a.x, b.z - a.z);
      if (L > left) { const k = (L - left) / L; pts[pts.length - 1] = { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k }; break; }
      left -= L;
      pts.pop();
    }
    const route = pts ? pts.slice(1) : [];
    if (!route.length) { this.cancelAuto(); this.turnTo = faceTo(this.pos.x, this.pos.y); return true; }
    const end = route[route.length - 1];
    this.ring.position.set(end.x, 0.016, end.z);
    this.ring.visible = true;
    return this.goPath(route, { faceYaw: faceTo(end.x, end.z), done: () => { this.ring.visible = false; } });
  }
  getRoute() { return this.route?.points || null; }

  /** Ayarlar önizlemesi: tema değişince malzemeler, zemin dokusu ve ışık sahne yeniden kurulmadan güncellenir */
  applyTheme(config) {
    this.config = config || DEFAULT_MAGAZA3D;
    if (this.street) { applyStreetMood(this, this.config.manav?.saat); return; }
    // Kurye aracı değişince yalnız araç yeniden kurulur (Stüdyo'da seçilirken sahne baştan kurulmaz)
    if ((this.config.kurye || 'panelvan') !== (this.courier?.kind || 'kapali') && !this.courier?.busy) this.makeCourier();
    const th = resolveTheme(this.config);
    applyWorldTheme(this.world, th, this.mobile ? 2 : 8);
    applyLightMood(this, th.light);
  }

  /** Görünmezken çizim döngüsü tamamen durur (önizleme ekran dışına kayınca) */
  setActive(on) {
    if (!on === !!this.idle) return;
    this.idle = !on;
    cancelAnimationFrame(this.raf);
    if (on) { this.clock.getDelta(); this.raf = requestAnimationFrame(this.loop); }
  }

  endIntro() {
    if (this.mode !== 'intro') return;
    this.mode = 'walk';
    this.auto = null;
    this.on.introDone?.();
  }

  skipIntro() {
    if (this.mode !== 'intro') return;
    this.pos.set(INSIDE.x, INSIDE.z);
    this.yaw = INSIDE.yaw;
    this.pitch = PITCH0;
    this.endIntro();
  }

  cancelAuto() {
    if (this.auto && !this.auto.intro) { this.auto = null; this.ring.visible = false; }
  }

  goPath(path, opts = {}) {
    if (!path || !path.length) return false;
    this.turnTo = null;
    this.auto = { path, i: 0, speed: this.reduced ? 7 : 3.9, ...opts };
    return true;
  }

  walkToPoint(x, z, opts = {}) {
    if (this.mode !== 'walk') return false;
    const path = this.nav.find(this.pos.x, this.pos.y, x, z);
    if (!path) return false;
    const end = path[path.length - 1];
    this.ring.position.set(end.x, 0.016, end.z);
    this.ring.visible = true;
    return this.goPath(path, { done: () => { this.ring.visible = false; }, ...opts });
  }

  walkToAisle(idx) {
    const a = this.layout.aisles[idx];
    if (!a || this.mode !== 'walk') return;
    if (a.stand) this.walkToPoint(a.stand.x, a.stand.z, { faceYaw: a.stand.yaw });
    else { const [x, z] = toWorld(a, a.xc, a.zf + 1.1); this.walkToPoint(x, z, { faceYaw: yawOf(a) }); }
  }

  walkToCheckout() {
    const k = this.layout.checkout;
    const st = k.stand || { x: k.x, z: k.z - 1.3, yaw: Math.PI };
    this.walkToPoint(st.x, st.z, { faceYaw: st.yaw, done: () => { this.ring.visible = false; this.on.cart?.('arrived'); } });
  }

  /* ---------- Dans (dance.js): kamera arkaya geçer, beden rastgele bir dans yapar, sonra her şey eski haline ---------- */

  /** Başlarsa dans numarası, başlamazsa -1 (elde ürün, kasa, giriş, Stüdyo) */
  startDance() {
    if (this.mode !== 'walk' || this.edit || this.preview || this.paused || this.danceShow) return -1;
    if (this.route) this.cancelRoute();
    this.auto = null;
    this.ring.visible = false;
    this.keys.clear();
    this.stick.x = 0; this.stick.y = 0;
    this.vel.set(0, 0);
    this.turnRate = 0;
    this.push = 0;
    this.frame.visible = false;
    this.setHover(null);
    this.decor.hover(null);
    // Arka arkaya aynı dans gelmesin
    let idx = (Math.random() * DANCES.length) | 0;
    if (idx === this.lastDance) idx = (idx + 1 + ((Math.random() * (DANCES.length - 1)) | 0)) % DANCES.length;
    this.lastDance = idx;
    this.mode = 'dance';
    this.danceShow = new DanceShow(this, idx);
    this.on.dance?.(idx);
    return idx;
  }

  /** Dansı hemen bitirir (panel açıldı, sahne yeniden kuruldu); yumuşak bitiş için danceShow.end() */
  stopDance() {
    if (!this.danceShow) return;
    this.danceShow.dispose();
    this.danceShow = null;
    if (this.mode === 'dance') this.mode = 'walk';
    this.on.dance?.(null);
  }

  /* ---------- Kasa gösterisi (kasa.js): ürünler banda, bip bip okutma, fiş ---------- */

  /** lines: sepetin geçerli satırları [{ key, pid }]; başlarsa true */
  startCheckout(lines) {
    if (this.mode !== 'walk' || this.street || this.kasa || !this.layout.checkout || !lines?.length) return false;
    if (this.route) this.cancelRoute();
    this.auto = null;
    this.ring.visible = false;
    this.keys.clear();
    this.stick.x = 0; this.stick.y = 0;
    this.push = 0;
    this.unlock();
    this.setHover(null);
    this.frame.visible = false;
    this.mode = 'kasa';
    this.kasa = new CheckoutShow(this, lines, {
      cut: cutOf,
      siteName: this.o.siteName,
      on: (type, d) => {
        if (type === 'done') { this.kasa = null; this.mode = 'walk'; this.vsTo.x = 0; this.vsTo.y = 0; }
        this.on.kasa?.(type, d);
      },
    });
    return true;
  }
  kasaSkip() { this.kasa?.skip(); }
  kasaSent() { this.kasa?.sent(); }
  endCheckout() { this.kasa?.leave(); this.vsTo.x = 0; this.vsTo.y = 0; }
  kasaSay(el) { this.kasa?.setSay(el); }
  kasaTalk(sec) { this.world.cashier?.speak(sec); }
  /** Fiş paneline yer: sahnenin ortası sağdan x, alttan y piksel içeri kayar */
  setViewShift(x, y) { this.vsTo.x = Math.max(0, x || 0); this.vsTo.y = Math.max(0, y || 0); }
  adoptBag(g) { this.cartBags.push(g); }
  clearBags() {
    this.cartBags.forEach(g => this.disposeTree(g));
    this.cartBags.length = 0;
  }

  /** Yol tarifi: yerde ürüne giden çizgi ve ürünün üstünde iğne; dönen mesafe metre */
  routeTo(pid) {
    const st = standFor(this.layout, pid);
    if (!st) return null;
    this.route = { pid, st, tRe: 0, points: null, dist: 0 };
    const a = this.layout.aisles[st.aisle];
    const s = a.slots[st.slot];
    this.pinY = this.street ? s.y + (s.fh || 0.3) + 0.36 : DIM.GON_H + 0.42 + (this.world.shelves?.topClear(a.idx, s.side) || 0); // rafın üstündeki kolilerin üstünde
    const [pinX, pinZ] = slotAt(a, s, 0.25);
    this.pin.position.set(pinX, this.pinY, pinZ);
    this.pin.visible = true;
    this.updateRoute();
    // Duruyorsan yüzünü yola çevir: yerdeki çizgi hemen görünsün
    const P = this.route?.points;
    if (!this.auto && P?.length > 1) {
      const t = P.find(p => Math.hypot(p.x - this.pos.x, p.z - this.pos.y) > 1.5) || P[P.length - 1];
      this.turnTo = Math.atan2(-(t.x - this.pos.x), -(t.z - this.pos.y));
    }
    return this.route?.dist ?? null;
  }

  updateRoute() {
    const R = this.route;
    if (!R) return;
    const path = this.nav.find(this.pos.x, this.pos.y, R.st.x, R.st.z);
    if (!path) return;
    R.points = [{ x: this.pos.x, z: this.pos.y }, ...path];
    R.dist = this.buildRibbon(R.points);
    if (this.auto?.route) { this.auto.path = path; this.auto.i = 0; }
    this.on.route?.({ pid: R.pid, dist: R.dist });
  }

  followRoute() {
    const R = this.route;
    if (!R || this.mode !== 'walk') return;
    this.updateRoute();
    const pid = R.pid;
    this.goPath(R.points.slice(1), { route: true, faceYaw: R.st.yaw, done: () => this.arrive(pid, true) });
  }

  cancelRoute() {
    this.route = null;
    this.buildRibbon(null);
    this.pin.visible = false;
    if (this.auto?.route) this.auto = null;
    this.on.route?.(null);
  }

  arrive(pid, auto) {
    const R = this.route;
    if (!R || R.pid !== pid) return;
    this.route = null;
    this.buildRibbon(null);
    this.sound?.play('arrive');
    this.on.route?.(null);
    this.on.arrive?.(pid, auto);
    setTimeout(() => { if (!this.route) this.pin.visible = false; }, 1800);
    if (auto) {
      const st = R.st;
      const rt = this.rt[st.aisle];
      if (!rt.photos) this.loadPhotos(rt);
      setTimeout(() => this.pick(rt, st.slot), 260);
    }
  }

  /** Ürünü ele al: raftan kalkıp kameranın önüne uçar */
  pick(rt, si) {
    if (this.mode !== 'walk' || !rt?.photos) return;
    const a = rt.a;
    const s = a.slots[si];
    const p = a.products[s.pi].p;
    if (this.route?.pid === p.id) this.cancelRoute();
    this.auto = null;
    this.ring.visible = false;
    this.frame.visible = false;
    this.mode = 'hand';
    this.keys.clear();
    this.vel.set(0, 0);
    this.unlock(); // paneldeki düğmeler için imleç geri gelir

    const g = new THREE.Group();
    // Görselsiz ürün: koli eldeyken keskin görünsün diye 4 kat büyük çizilir (atlas hücresi büyütülünce bulanık)
    const dv = this.o.dv || {};
    let own = null;
    if (!p.image && !dv.url) {
      const S = 4;
      const c = art.makeCanvas(CELL.w * S, CELL.h * S);
      const cx = c.getContext('2d');
      cx.scale(S, S);
      art.drawCarton(cx, 0, 0, CELL.w, CELL.h, p.name, art.nameHue(p.name), dv.kind || 'kutu');
      own = canvasTex(c);
    }
    const frontMat = new THREE.MeshBasicMaterial({ map: own || rt.photos.tex, alphaTest: 0.5, toneMapped: false });
    const front = new THREE.Mesh(quad(0, 0, 0, 0, 1, DIM.ITEM_W, DIM.ITEM_H, own ? undefined : rt.photos.uvOf(s.pi)), frontMat);
    front.userData.kind = 'hand';
    g.add(front);
    const info = this.o.kunye(p);
    const kc = art.kunyeCanvas(info);
    const kt = canvasTex(kc);
    const bh = 0.36;
    const back = new THREE.Mesh(quad(0, 0, -0.004, 0, -1, bh * (kc.width / kc.height), bh), new THREE.MeshBasicMaterial({ map: kt, toneMapped: false, alphaTest: 0.5 }));
    back.userData.kind = 'hand';
    g.add(back);
    const [hx, hz] = slotAt(a, s, 0.07);
    g.position.set(hx, s.y + DIM.ITEM_H / 2, hz);
    g.rotation.set(0, slotYaw(a, s), 0);
    this.scene.add(g);
    this.hideSlot(rt, si, true);
    this.world.shelves?.openDoor(a.idx, s); // soğuk reyonda önündeki cam kapı açılır
    this.hand = {
      rt, si, pid: p.id, g, front, back, kt, t: 0, phase: 'in', flip: 0, flipTo: 0,
      fromPos: g.position.clone(), fromQ: g.quaternion.clone(), owned: [frontMat], ownTex: own,
    };
    const url = p.image || dv.url; // varsayılan görselli ürün de elde büyük görselle görünür
    if (url) {
      cutOf(url, 512).then(c => {
        const H = this.hand;
        if (!c || !H || H.pid !== p.id) return;
        const t = canvasTex(c.canvas);
        let hh = 0.3;
        let ww = hh * (c.w / c.h);
        if (ww > 0.27) { ww = 0.27; hh = ww * (c.h / c.w); }
        H.front.geometry.dispose();
        H.front.geometry = quad(0, 0, 0, 0, 1, ww, hh);
        H.front.material.map = t;
        H.front.material.needsUpdate = true;
        H.ownTex = t;
      });
    }
    this.sound?.play('pick');
    this.setHover(null);
  }

  /** Panelde birim değişince elde tutulan ürünün arkasındaki künye de değişir */
  setHandInfo(info) {
    const H = this.hand;
    if (!H) return;
    const kc = art.kunyeCanvas(info);
    const kt = canvasTex(kc);
    H.back.geometry.dispose();
    H.back.geometry = quad(0, 0, -0.004, 0, -1, 0.36 * (kc.width / kc.height), 0.36);
    H.back.material.map = kt;
    H.back.material.needsUpdate = true;
    H.kt.dispose();
    H.kt = kt;
  }

  flipHand() {
    if (!this.hand || this.hand.phase !== 'idle') return;
    this.hand.flipTo = this.hand.flipTo ? 0 : 1;
    this.sound?.play('ui');
    this.on.flip?.(!!this.hand.flipTo);
  }

  dropHand() {
    const H = this.hand;
    if (!H || (H.phase !== 'idle' && H.phase !== 'in')) return;
    H.phase = 'back';
    H.t = 0;
    H.fromPos = H.g.position.clone();
    H.fromQ = H.g.quaternion.clone();
    this.sound?.play('back');
  }

  /** Ürün arabaya uçar; bitince done() (React sepete ekler, araba dolar) */
  handToCart(done) {
    const H = this.hand;
    if (!H || H.phase !== 'idle') return;
    H.phase = 'cart';
    H.t = 0;
    H.done = done;
    H.fromPos = H.g.position.clone();
    H.fromQ = H.g.quaternion.clone();
    const used = new Set([...this.basket.values()].map(b => b.slot));
    let si = 0;
    while (used.has(si) && si < this.cart.slots.length - 1) si++;
    H.toLocal = this.cart.slots[si].clone();
  }

  finishHand() {
    const H = this.hand;
    if (!H) return;
    this.scene.remove(H.g);
    H.front.geometry.dispose();
    H.back.geometry.dispose();
    H.front.material.dispose();
    H.back.material.dispose();
    H.kt.dispose();
    H.ownTex?.dispose();
    this.hideSlot(H.rt, H.si, false);
    this.world.shelves?.closeDoor();
    this.hand = null;
    this.mode = 'walk';
    this.on.handClosed?.();
  }

  /** Arabadaki ürünler: sepetin satırları (her satırdan en çok 3 kutu) */
  setBasket(lines, { initial = false } = {}) {
    this.cartItems = lines.length;
    if (lines.length && this.cartBags.length && !this.kasa) this.clearBags(); // yeni alışveriş: eski torbalar kalkar
    const want = new Map();
    lines.forEach(l => {
      const n = Math.min(3, Math.max(1, Math.ceil(l.qty)));
      for (let k = 0; k < n; k++) want.set(`${l.key}#${k}`, l);
    });
    for (const [key, b] of this.basket) {
      if (!want.has(key)) {
        this.cart.group.remove(b.mesh);
        b.mesh.geometry.dispose();
        b.mats.forEach(m => m.dispose());
        b.tex?.dispose();
        this.basket.delete(key);
      }
    }
    let dropped = false;
    for (const [key, l] of want) {
      if (this.basket.has(key)) continue;
      const used = new Set([...this.basket.values()].map(b => b.slot));
      let slot = 0;
      while (used.has(slot) && slot < this.cart.slots.length - 1) slot++;
      const p = this.o.products.get(l.pid);
      if (!p) continue;
      const hue = art.nameHue(p.name);
      const side = new THREE.MeshStandardMaterial({ color: new THREE.Color(`hsl(${hue}, 40%, 78%)`), roughness: 0.6 });
      const face = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
      const mats = [side, side, side, side, face, face];
      const geo = new THREE.BoxGeometry(0.12, 0.15, 0.08);
      const mesh = new THREE.Mesh(geo, mats);
      const at = this.cart.slots[slot];
      mesh.position.copy(at);
      mesh.rotation.y = ((slot * 37) % 11 - 5) * 0.05;
      mesh.userData.kind = 'cart';
      this.cart.group.add(mesh);
      const b = { mesh, mats: [side, face], slot, t: initial ? 1 : 0, y: at.y };
      this.basket.set(key, b);
      if (!initial) dropped = true;
      const paint = (c) => {
        if (!this.basket.has(key)) return;
        const cv = art.makeCanvas(96, 120);
        const x = cv.getContext('2d');
        x.fillStyle = '#ffffff';
        x.fillRect(0, 0, 96, 120);
        if (c) art.drawFitted(x, c.canvas, 0, 0, 96, 120, 6);
        else art.drawCarton(x, 0, 0, 96, 120, p.name, hue, 'kutu');
        const t = canvasTex(cv, { aniso: 2 });
        face.map = t;
        face.needsUpdate = true;
        b.tex = t;
        if (c?.avg) side.color.setRGB(c.avg[0] / 255, c.avg[1] / 255, c.avg[2] / 255, THREE.SRGBColorSpace).lerp(new THREE.Color(0xffffff), 0.35);
      };
      if (p.image) cutOf(p.image, 160).then(paint); else paint(null);
    }
    if (dropped) setTimeout(() => this.sound?.play('drop'), 60);
  }

  /* ================= Giriş: klavye, fare, dokunma ================= */

  bindInput() {
    const c = this.canvas;
    const blocked = () => this.paused || !!document.querySelector('.cp-layer, .cp-umenu');
    const typing = (e) => {
      const t = e.target;
      return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    };
    const MOVE = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
    this.onKeyDown = (e) => {
      if (typing(e) || blocked() || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'KeyO' && !e.repeat) { if (this.startDance() >= 0) e.preventDefault(); return; }
      if (!MOVE.has(e.code)) return;
      if (this.mode === 'dance') { this.danceShow?.end(); return; } // yürümeye kalkınca dans yarıda biter
      if (this.mode === 'intro') { this.skipIntro(); return; }
      if (this.mode !== 'walk') return;
      e.preventDefault();
      this.keys.add(e.code);
      if (!e.code.startsWith('Shift')) this.cancelAuto();
    };
    this.onKeyUp = (e) => this.keys.delete(e.code);
    this.onBlur = () => this.keys.clear();
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);

    /*
     * Fare (bilgisayar): oyunlardaki gibi. Bir kez tıklayınca imleç kilitlenir, fare basılı tutmadan bakar
     * (sağa → sağa döner), ortadaki nişangâhın gösterdiği şeye tıklanır; Esc imleci bırakır.
     * Kilit yokken sürüklemek de aynı yönde çevirir. Dokunmatik: Google Sokak Görünümü gibi (parmak dünyayı çeker).
     */
    const look = (dx, dy, k) => {
      this.yaw -= dx * k;
      this.turnTo = null;
      this.pitch = Math.max(-1.05, Math.min(0.9, this.pitch - dy * k * 0.85));
    };
    this.onLockChange = () => {
      const on = document.pointerLockElement === c;
      if (on === this.locked) return;
      this.locked = on;
      if (!on) this.unlockedAt = performance.now();
      else { this.hover.inside = true; this.hover.dirty = true; }
      this.on.lock?.(on);
    };
    document.addEventListener('pointerlockchange', this.onLockChange);

    let down = null;
    this.onDown = (e) => {
      if (down && e.pointerId !== down.id) return;
      if (!this.locked) c.setPointerCapture?.(e.pointerId);
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: performance.now(), drag: false };
    };
    this.onMove = (e) => {
      if (this.locked) {
        if (this.mode === 'walk' && !blocked()) look(e.movementX || 0, e.movementY || 0, 0.0023);
        this.hover.dirty = true;
        return;
      }
      if (down && e.pointerId === down.id) {
        const dx = e.clientX - down.lx;
        const dy = e.clientY - down.ly;
        if (!down.drag && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) down.drag = true;
        if (down.drag && this.mode === 'walk') {
          if (e.pointerType === 'touch') look(-dx, -dy, 0.0055);
          else look(dx, dy, 0.0042);
          this.setHover(null);
        }
        down.lx = e.clientX;
        down.ly = e.clientY;
      }
      if (e.pointerType === 'mouse') { this.hover.x = e.clientX; this.hover.y = e.clientY; this.hover.dirty = true; this.hover.inside = true; }
    };
    this.onUp = (e) => {
      if (!down || e.pointerId !== down.id) return;
      const wasDrag = down.drag;
      const quick = performance.now() - down.t < 600;
      down = null;
      if (blocked()) return;
      if (this.locked) { const [x, y] = this.center(); this.click(x, y); return; }
      if (wasDrag || !quick) return;
      this.click(e.clientX, e.clientY, e.pointerType === 'mouse');
    };
    this.onCancel = () => { down = null; };
    this.onLeave = () => { this.hover.inside = false; this.frame.visible = false; this.setHover(null); this.decor.hover(null); };
    this.onWheel = (e) => {
      if (this.mode !== 'walk' || blocked()) return;
      e.preventDefault();
      this.cancelAuto();
      this.push = Math.max(-2.2, Math.min(2.2, this.push - e.deltaY * 0.004));
    };
    this.onCtx = (e) => e.preventDefault();
    c.addEventListener('pointerdown', this.onDown);
    c.addEventListener('pointermove', this.onMove);
    c.addEventListener('pointerup', this.onUp);
    c.addEventListener('pointercancel', this.onCancel);
    c.addEventListener('pointerleave', this.onLeave);
    c.addEventListener('wheel', this.onWheel, { passive: false });
    c.addEventListener('contextmenu', this.onCtx);
  }

  pickables() {
    const list = [this.world.floor, this.cart.group, this.world.checkout, ...this.decor.pickables];
    if (this.crowd) list.push(...this.crowd.pickables);
    if (this.peers) list.push(...this.peers.pickables);
    this.rt.forEach(rt => {
      if (rt.photos?.mf && rt.d < 14) list.push(rt.photos.mf);
      if (rt.labels?.mesh && rt.d < 14) list.push(rt.labels.mesh);
    });
    return list;
  }

  hitTest(cx, cy, list = this.pickables()) {
    const r = this.canvas.getBoundingClientRect();
    const v = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
    const hits = this.ray.intersectObjects(list, true);
    for (const h of hits) {
      const kind = kindOf(h.object);
      if (kind === 'photos' || kind === 'labels') {
        if (h.distance > 7.5) return null;
        const rt = h.object.userData.rt;
        const qi = Math.floor(h.faceIndex / (kind === 'photos' ? PICK_TRIS : 2));
        const si = kind === 'photos' ? rt.photos.quadSlot[qi] : rt.a.products[rt.labels.quadPi[qi]].slots[0];
        return { kind: 'product', rt, si, pid: rt.a.slots[si].pid };
      }
      if (kind === 'cart' || kind === 'checkout' || kind === 'hand') return { kind };
      if (kind === 'sign' || kind === 'decor') { const d = this.decor.hit(h, kind, this); if (d) return d; continue; }
      if (kind === 'crowd') { const d = this.crowd.hit(h); if (d) return d; continue; }
      if (kind === 'peer') { const d = this.peers?.hit(h); if (d) return d; continue; }
      if (kind === 'floor') return { kind, point: h.point, dist: h.distance };
    }
    return null;
  }

  center() {
    const r = this.canvas.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  }

  /** İmleci kilitle (fareyle bakış); tarayıcı izin vermezse sürükleyerek bakmak yine çalışır */
  lock() {
    if (this.mobile || this.locked || this.mode !== 'walk' || this.paused || !this.canvas.requestPointerLock) return;
    try {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch { /* desteklenmiyor */ }
  }

  unlock() {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  /** Esc imleci bırakırken mağazayı da kapatmasın diye */
  justUnlocked() { return this.locked || performance.now() - (this.unlockedAt || 0) < 300; }

  click(cx, cy, mouse = false) {
    if (this.mode === 'intro') { this.skipIntro(); return; }
    if (this.mode === 'hand') {
      const H = this.hand;
      const hit = this.hitTest(cx, cy, [H.g]);
      if (hit?.kind === 'hand') this.flipHand(); else this.dropHand();
      return;
    }
    if (this.mode !== 'walk') return;
    const hit = this.crowd?.bubbleHit(cx, cy) || this.hitTest(cx, cy);
    // İmleç serbestken ürüne, arabaya ya da kasaya tıklamak doğrudan çalışır; boş yere tıklamak fareyle bakışı açar
    if (mouse && !this.locked && !this.mobile && (!hit || hit.kind === 'floor')) { this.lock(); return; }
    if (!hit) return;
    if (hit.kind === 'product') this.pick(hit.rt, hit.si);
    else if (hit.kind === 'cart') this.on.cart?.('cart');
    else if (hit.kind === 'checkout') this.on.cart?.('checkout');
    else if (hit.kind === 'decor') this.decor.pick(hit, this);
    else if (hit.kind === 'crowd') this.crowd.pick(hit);
    else if (hit.kind === 'peer') this.on.peer?.(hit.id);
    else if (hit.kind === 'floor' && hit.dist < 40) this.walkToPoint(hit.point.x, hit.point.z);
  }

  setHover(pid, x, y) {
    if (this.hover.pid !== pid) {
      this.hover.pid = pid;
      this.on.hover?.(pid);
      this.canvas.style.cursor = pid ? 'pointer' : '';
    }
    const tip = this.o.tipEl;
    if (tip && pid) tip.style.transform = `translate(${Math.round(x + 16)}px, ${Math.round(y + 18)}px)`;
  }

  doHover() {
    this.hover.dirty = false;
    if (this.mode !== 'walk') { this.frame.visible = false; this.decor.hover(null); this.peers?.hover(null); return; }
    const hit = this.crowd?.bubbleHit(this.hover.x, this.hover.y) || this.hitTest(this.hover.x, this.hover.y);
    // Canlı mağazadaki kişi: etiketi vurgulanır, tıklayınca ona el sallanır
    this.peers?.hover(hit?.kind === 'peer' ? hit.id : null);
    // Gezen müşteri ya da balonu: yerde halka, imleç el olur; tıklayınca konuştuğu ürüne yol tarifi
    if (hit?.kind === 'crowd') {
      this.frame.visible = false;
      this.setHover(null);
      this.decor.hover(null);
      this.crowd.hover(hit, this.hover.x, this.hover.y);
      this.canvas.style.cursor = 'pointer';
      if (!this.auto) this.ring.visible = false;
      return;
    }
    this.crowd?.hover(null);
    if (hit?.kind === 'peer') {
      this.frame.visible = false;
      this.setHover(null);
      this.decor.hover(null);
      this.canvas.style.cursor = 'pointer';
      if (!this.auto) this.ring.visible = false;
      return;
    }
    if (hit?.kind === 'decor') {
      this.frame.visible = false;
      this.setHover(null);
      this.decor.hover(hit, this.hover.x, this.hover.y, this);
      this.canvas.style.cursor = 'pointer';
      if (!this.auto) this.ring.visible = false;
      return;
    }
    this.decor.hover(null);
    if (hit?.kind === 'product') {
      this.placeFrame(hit.rt, hit.si);
      this.setHover(hit.pid, this.hover.x, this.hover.y);
      if (!this.auto) this.ring.visible = false;
      return;
    }
    this.frame.visible = false;
    this.setHover(null);
    this.canvas.style.cursor = hit && (hit.kind === 'cart' || hit.kind === 'checkout') ? 'pointer' : '';
    if (!this.auto) {
      if (hit?.kind === 'floor' && hit.dist < 40) {
        this.ring.position.set(hit.point.x, 0.016, hit.point.z);
        this.ring.visible = true;
      } else this.ring.visible = false;
    }
  }

  /* ================= Döngü ================= */

  updateMove(dt) {
    if (this.mode === 'hand') return;
    const k = this.keys;
    let fwd = 0;
    let side = 0;
    let turn = 0;
    if (this.mode === 'walk') {
      fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) + this.stick.y;
      side = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + this.stick.x;
      turn = (k.has('ArrowLeft') || k.has('KeyQ') ? 1 : 0) - (k.has('ArrowRight') || k.has('KeyE') ? 1 : 0);
    }
    const run = k.has('ShiftLeft') || k.has('ShiftRight');
    this.turnRate += (turn * 1.9 - this.turnRate) * Math.min(1, dt * 10);
    this.yaw += this.turnRate * dt;

    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    let tx = 0;
    let tz = 0;
    const A = this.auto;
    if (A) {
      const wp = A.path[A.i];
      if (wp) {
        const dx = wp.x - this.pos.x;
        const dz = wp.z - this.pos.y;
        const d = Math.hypot(dx, dz);
        const last = A.i === A.path.length - 1;
        if (d < (last ? 0.12 : 0.45)) { A.i++; } else {
          const want = Math.atan2(-dx, -dz);
          const diff = angDiff(this.yaw, want);
          this.yaw += Math.sign(diff) * Math.min(Math.abs(diff), dt * 3.4);
          const align = Math.max(0.15, Math.cos(Math.min(Math.abs(diff), Math.PI / 2)));
          const sp = A.speed * align * (last ? Math.min(1, d / 1.2 + 0.25) : 1);
          tx = (dx / d) * sp;
          tz = (dz / d) * sp;
        }
        this.pitch += (PITCH0 - this.pitch) * Math.min(1, dt * 2);
      } else if (A.faceYaw != null && Math.abs(angDiff(this.yaw, A.faceYaw)) > 0.02) {
        const diff = angDiff(this.yaw, A.faceYaw);
        this.yaw += Math.sign(diff) * Math.min(Math.abs(diff), dt * 3.2);
      } else {
        this.auto = null;
        A.done?.();
      }
    } else {
      if (this.turnTo != null) {
        const diff = angDiff(this.yaw, this.turnTo);
        if (fwd || side || turn || this.push || Math.abs(diff) < 0.01) this.turnTo = null;
        else this.yaw += Math.sign(diff) * Math.min(Math.abs(diff), dt * 2.6);
      }
      const speed = run ? 6.2 : 3.4;
      const f = Math.max(-1, Math.min(1, fwd));
      const s = Math.max(-1, Math.min(1, side));
      tx = (-sy * f + cy * s) * speed;
      tz = (-cy * f - sy * s) * speed;
      if (this.push) {
        const step = Math.sign(this.push) * Math.min(Math.abs(this.push), dt * 5);
        tx += (-sy * step) / dt;
        tz += (-cy * step) / dt;
        this.push -= step;
        if (Math.abs(this.push) < 0.01) this.push = 0;
      }
    }
    const acc = Math.min(1, dt * (A ? 6 : 9));
    this.vel.x += (tx - this.vel.x) * acc;
    this.vel.y += (tz - this.vel.y) * acc;
    let [nx, nz] = collide(this.solids, this.pos.x + this.vel.x * dt, this.pos.y + this.vel.y * dt);
    // Araba doluyken kapıdan çıkılmaz: kapının önünde durur, hafifçe geri sekip uyarı çıkar.
    // Manavda kapı yok: kemerden meydana (fırsat afişlerine) her zaman çıkılır
    const EXIT_Z = -1.3;
    if (!this.street && this.cartItems > 0 && this.mode === 'walk' && this.pos.y < 0.05 && nz > Math.max(EXIT_Z, this.pos.y) && Math.abs(nx) < DIM.DOOR_W / 2 + 0.7) {
      nz = Math.max(EXIT_Z, this.pos.y) - 0.02;
      this.vel.y = -1.4;
      if (this.auto && !this.auto.intro) { this.auto = null; this.ring.visible = false; }
      const now = performance.now();
      if (now - this.blockedAt > 2200) {
        this.blockedAt = now;
        this.shake = 1;
        this.sound?.play('alarm');
        this.on.exitBlocked?.();
        this.world.cashier?.greet('Kasa bu tarafta!');
      }
    }
    const moved = Math.hypot(nx - this.pos.x, nz - this.pos.y);
    this.pos.set(nx, nz);

    const sp = moved / Math.max(dt, 1e-4);
    if (sp > 0.25 && !this.reduced) {
      this.bob += dt * sp * 2.2;
      this.stepAcc += moved;
      if (this.stepAcc > (run ? 0.95 : 0.72)) { this.stepAcc = 0; this.sound?.play('step'); }
    } else this.bob += (Math.round(this.bob / Math.PI) * Math.PI - this.bob) * Math.min(1, dt * 6);
  }

  updateDoors(dt) {
    if (this.street) return; // çarşıda kapı yok: kemerin altından geçilir
    // Canlı Pano'da oyuncu yok: kapıyı yalnız geçen müşteriler açar
    const near = !this.watching && Math.abs(this.pos.x) < 4 && this.pos.y > -5 && this.pos.y < 6.5;
    const held = this.cartItems > 0 && this.pos.y < -0.05; // içerideyken araba doluysa kapı kapalı kalır
    // Gezen müşteri ve canlı mağazadaki öteki müşteri kapıdan geçerken de açılır (ses yalnız oyuncu yakındayken)
    const atDoor = (x, z) => Math.abs(x) < 2.4 && z > -2.4 && z < 2.8;
    const guest = !!(this.crowd?.some(atDoor) || this.peers?.some(atDoor) || this.courier?.near(atDoor));
    const target = (near && !held) || guest ? 1 : 0;
    this.doorOpen += (target - this.doorOpen) * Math.min(1, dt * 3.2);
    this.world.doors.forEach(d => { d.position.x = d.userData.sgn * (0.8 + this.doorOpen * 1.42); });
    const open = this.doorOpen > 0.3;
    if (open && !this.doorWas && near) { this.sound?.play('door'); this.sound?.play('chime'); }
    this.doorWas = open;
  }

  updateHand(dt) {
    const H = this.hand;
    if (!H) return;
    H.t += dt;
    const cam = this.camera;
    cam.updateMatrixWorld();
    const dist = 0.62;
    const vh = Math.tan((cam.fov * Math.PI) / 360) * dist;
    const vw = vh * cam.aspect;
    const portrait = cam.aspect < 0.9;
    const off = portrait ? new THREE.Vector3(0, vh * 0.36, -dist) : new THREE.Vector3(-vw * 0.36, -vh * 0.02, -dist);
    const target = cam.localToWorld(off);
    const camQ = new THREE.Quaternion();
    cam.getWorldQuaternion(camQ);
    H.flip += (H.flipTo - H.flip) * Math.min(1, dt * 7);
    const sway = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin(H.t * 1.3) * 0.1 + H.flip * Math.PI);
    const tq = camQ.clone().multiply(sway);

    if (H.phase === 'in') {
      const k = Math.min(1, H.t / (this.reduced ? 0.2 : 0.55));
      const e = ease(k);
      H.g.position.lerpVectors(H.fromPos, target, e);
      H.g.position.y += Math.sin(Math.PI * k) * 0.12;
      H.g.quaternion.slerpQuaternions(H.fromQ, tq, e);
      if (k >= 1) { H.phase = 'idle'; H.t = 0; this.on.handOpen?.(H.pid); }
    } else if (H.phase === 'idle') {
      H.g.position.copy(target);
      H.g.position.y += Math.sin(H.t * 2) * 0.006;
      H.g.quaternion.copy(tq);
    } else if (H.phase === 'back') {
      const k = Math.min(1, H.t / (this.reduced ? 0.15 : 0.42));
      const e = easeIO(k);
      const s = H.rt.a.slots[H.si];
      const [hx, hz] = slotAt(H.rt.a, s, 0.07);
      const to = new THREE.Vector3(hx, s.y + DIM.ITEM_H / 2, hz);
      const toQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), slotYaw(H.rt.a, s));
      H.g.position.lerpVectors(H.fromPos, to, e);
      H.g.quaternion.slerpQuaternions(H.fromQ, toQ, e);
      if (k >= 1) this.finishHand();
    } else if (H.phase === 'cart') {
      const k = Math.min(1, H.t / (this.reduced ? 0.2 : 0.62));
      const e = easeIO(k);
      this.cart.group.updateMatrixWorld();
      const to = this.cart.group.localToWorld(H.toLocal.clone().add(new THREE.Vector3(0, 0.1, 0)));
      H.g.position.lerpVectors(H.fromPos, to, e);
      H.g.position.y += Math.sin(Math.PI * k) * 0.18;
      const sc = 1 - e * 0.62;
      H.g.scale.setScalar(sc);
      H.g.quaternion.copy(H.fromQ);
      if (k >= 1) {
        const done = H.done;
        this.finishHand();
        done?.();
      }
    }
  }

  updateBasket(dt) {
    for (const b of this.basket.values()) {
      if (b.t >= 1) continue;
      b.t = Math.min(1, b.t + dt * 1.9);
      b.mesh.position.y = b.y + (1 - bounce(b.t)) * 0.5;
    }
  }

  updateFx(dt) {
    if (this.route) {
      this.routeTex.offset.y -= dt * 1.1;
      this.route.tRe -= dt;
      const R = this.route;
      if (Math.hypot(this.pos.x - R.st.x, this.pos.y - R.st.z) < 0.9 && !this.auto?.route) this.arrive(R.pid, false);
      else if (R.tRe <= 0) { R.tRe = 0.7; this.updateRoute(); }
    }
    if (this.pin.visible) {
      this.pin.rotation.y += dt * 1.6;
      this.pin.position.y = (this.pinY || DIM.GON_H + 0.42) + Math.sin(this.t * 2.6) * 0.06;
    }
    if (this.ring.visible) {
      const s = 1 + Math.sin(this.t * 5) * 0.06;
      this.ring.scale.set(s, 1, s);
    }
    if (this.kasa) return; // kasada arabayı gösteri yerleştirir
    // Araba: dönerken hafifçe geride kalır, yürürken sallanır
    const cg = this.cart.group;
    cg.rotation.y += (-this.turnRate * 0.05 - cg.rotation.y) * Math.min(1, dt * 6);
    // Rafa yaklaşınca araba rafın içine girmez: önündeki boşluk kadar sana yanaşır
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    let free = 2.4;
    const doorShut = !this.street && this.cartItems > 0 && this.pos.y < -0.05; // kapalı kapı araba için de duvar
    for (const o of [-0.3, 0, 0.3]) {
      const px = this.pos.x + fz * -o;
      const pz = this.pos.y + fx * o;
      free = Math.min(free, rayFree(this.solids, px, pz, fx, fz, 2.4));
      if (doorShut) free = Math.min(free, rayFree(DOOR_SOLID, px, pz, fx, fz, 2.4));
    }
    const pull = Math.max(-0.12, Math.min(0.62, free - 0.98));
    cg.position.z += (-pull - cg.position.z) * Math.min(1, dt * 8);
    cg.position.y = Math.abs(Math.sin(this.bob)) * 0.008;
  }

  checkAisle() {
    const i = aisleAt(this.layout, this.pos.x, this.pos.y);
    if (i !== this.curAisle) { this.curAisle = i; this.on.aisle?.(i); }
  }

  resize() {
    const host = this.canvas.parentElement || this.canvas;
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.viewW = w;
    this.viewH = h;
    this.applyView();
  }

  /**
   * Kamera: dik ekranda geniş açı. Kaydırma varken (kasada fiş paneli) görüntü daha geniş bir karenin parçası olarak
   * çizilir: ölçek değişmez, sahnenin ortası panelin dışında kalan alanın ortasına gelir.
   */
  applyView() {
    const cam = this.camera;
    const w = this.viewW || 1;
    const h = this.viewH || 1;
    const base = w / h < 0.9 ? 80 : 66;
    const { x: sx, y: sy } = this.vs;
    if (sx < 0.5 && sy < 0.5) {
      cam.clearViewOffset();
      cam.aspect = w / h;
      cam.fov = base;
    } else {
      const W = w + sx;
      const H = h + sy;
      cam.aspect = W / H;
      cam.fov = (2 * Math.atan(Math.tan((base * Math.PI) / 360) * (H / h)) * 180) / Math.PI;
      cam.setViewOffset(W, H, sx, sy, w, h);
    }
    cam.updateProjectionMatrix();
  }

  /** Uyarlanır çözünürlük: kareler sürekli yavaş geliyorsa (ekran kartı yetişemiyor) piksel yoğunluğu adım adım 1'e iner */
  adaptDpr(gap, calm) {
    if (this.dpr <= 1 || this.mode === 'intro' || this.t < 4) return;
    if (gap > 1000) { this.gaps.length = 0; this.gapSum = 0; return; } // sekme değişimi, uzun takılma: sayılmaz
    this.gaps.push(calm ? gap / 2 : gap); // sakinken hedef 30 kare: aralık 60 kare ölçeğine çevrilir
    this.gapSum += gap;
    // en az ~2,5 sn ya da 60 kare dolunca karar (çok yavaş cihazda da kısa sürede iner)
    if (this.gaps.length < 60 && (this.gaps.length < 8 || this.gapSum < 2500)) return;
    const med = [...this.gaps].sort((p, q) => p - q)[this.gaps.length >> 1];
    this.gaps.length = 0;
    this.gapSum = 0;
    if (med < 24) return; // saniyede ~40 kareden hızlı: yeter
    this.dpr = Math.max(1, Math.round((this.dpr - 0.25) * 4) / 4);
    this.renderer.setPixelRatio(this.dpr);
    this.resize();
  }

  loop(now = performance.now()) {
    this.raf = requestAnimationFrame(this.loop);
    if (document.hidden || this.warming) { this.clock.getDelta(); return; }
    // Kare temposu: 120/144 Hz ekranda da en çok 60 kare; bir süredir kimse dokunmuyorsa 30 kare.
    // Çizim zamanı birikerek ilerler (144 Hz'de 2-3 karede bir çizilir, ortalama 60); geride kalan cihaz her karede çizer.
    const calm = this.calm > CALM_AFTER;
    if (now < this.nextDraw - 2) return;
    this.nextDraw = Math.max(now, this.nextDraw + (this.watch ? 1000 / WATCH_FPS : calm ? 1000 / 30 : 1000 / 60));
    if (this.lastDraw && !this.watch) this.adaptDpr(now - this.lastDraw, calm);
    this.lastDraw = now;
    // Yavaş cihazda kare seyrek gelse de yürüyüş gerçek zamanda ilerler: hareket 0,05 sn'lik adımlara bölünür (duvardan geçmez)
    const dt = Math.min(0.25, this.clock.getDelta());
    this.t += dt;
    if (this.editor) this.editor.update(dt);
    else if (this.tour) this.tour.update(dt);
    else if (this.watch) this.watch.update(dt);
    else if (!this.paused) for (let left = dt; left > 1e-4; left -= 0.05) this.updateMove(Math.min(0.05, left));
    this.kasa?.update(dt);
    // Kasa fişine yer açarken görüntü yumuşakça kayar
    const vs = this.vs;
    const vt = this.vsTo;
    if (vs.x !== vt.x || vs.y !== vt.y) {
      const k = this.reduced ? 1 : Math.min(1, dt * 5);
      vs.x += (vt.x - vs.x) * k;
      vs.y += (vt.y - vs.y) * k;
      if (Math.abs(vt.x - vs.x) < 0.5) vs.x = vt.x;
      if (Math.abs(vt.y - vs.y) < 0.5) vs.y = vt.y;
      this.applyView();
    }
    this.updateDoors(dt);
    // Kasiyer oyuncuya döner; Canlı Pano'da oyuncu yok (kameranın baktığı yere dönmesin)
    this.world.cashier?.update(dt, { x: this.pos.x, z: this.watching ? 60 : this.pos.y, eye: EYE, reduced: this.reduced, items: this.cartItems });
    this.updateHand(dt);
    this.world.shelves?.update(dt);
    this.updateBasket(dt);
    this.updateFx(dt);
    this.decor.update(dt, this.t, this);
    this.fest?.update(dt, this.t);
    this.tStream -= dt;
    if (this.tStream <= 0) { this.tStream = 0.3; this.stream(); this.checkAisle(); }
    this.pumpQueue();
    this.pumpLabels();
    this.flushTextures();
    const ec = this.editor?.cam || this.watch?.cam; // Stüdyo kuşbakışı ve tavan kamerası: kamera yüksekte, hedefe bakar
    this.body.position.set(ec ? ec.x : this.pos.x, 0, ec ? ec.z : this.pos.y);
    this.body.rotation.y = ec ? ec.yaw : this.yaw;
    this.camera.rotation.x = ec ? ec.pitch : this.pitch;
    this.camera.position.y = ec ? ec.y : EYE + Math.sin(this.bob * 2) * 0.016;
    // Kapıda durdurulunca kısa bir "hop" sarsıntısı
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 3.2);
    this.camera.position.x = this.reduced ? 0 : Math.sin(this.t * 55) * 0.022 * this.shake;
    this.camera.position.z = 0;
    this.camera.rotation.y = 0;
    if (this.danceShow) {
      this.danceShow.update(dt);
      if (this.danceShow.done) this.stopDance();
    }
    this.crowd?.update(dt);
    this.peers?.update(dt);
    this.staff?.update(dt);
    this.courier?.update(dt);
    // Fare duruyorken yürüyüp dönünce de imlecin altındaki ürün değişir
    const moving = this.vel.lengthSq() > 0.01 || Math.abs(this.turnRate) > 0.01;
    if (moving || this.auto || this.tour || this.mode === 'intro' || this.mode === 'kasa' || this.danceShow) this.calm = 0; else this.calm += dt;
    if (this.locked) { const [x, y] = this.center(); this.hover.x = x; this.hover.y = y; }
    if (!this.edit && !this.mobile && !this.paused && this.hover.inside && (this.hover.dirty || moving)) this.doHover();
    this.editor?.frame();
    if (this.watch) this.watch.render();
    else this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    WAKE_EVENTS.forEach(t => window.removeEventListener(t, this.wake));
    this.canvas.removeEventListener('webglcontextrestored', this.onRestore);
    document.removeEventListener('pointerlockchange', this.onLockChange);
    this.unlock();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    const c = this.canvas;
    c.removeEventListener('pointerdown', this.onDown);
    c.removeEventListener('pointermove', this.onMove);
    c.removeEventListener('pointerup', this.onUp);
    c.removeEventListener('pointercancel', this.onCancel);
    c.removeEventListener('pointerleave', this.onLeave);
    c.removeEventListener('wheel', this.onWheel);
    c.removeEventListener('contextmenu', this.onCtx);
    this.rt.forEach(rt => { rt.photos && (rt.photos.alive = false); rt.labels && (rt.labels.alive = false); });
    this.kasa?.dispose();
    this.kasa = null;
    this.danceShow?.dispose();
    this.danceShow = null;
    this.crowd?.dispose();
    this.peers?.dispose();
    this.staff?.dispose();
    this.courier?.dispose();
    this.editor?.dispose();
    this.watch?.dispose();
    const seen = new Set();
    this.scene.traverse(o => {
      if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      mats.forEach(m => {
        if (seen.has(m)) return;
        seen.add(m);
        Object.values(m).forEach(v => { if (v?.isTexture && !seen.has(v)) { seen.add(v); v.dispose(); } });
        m.dispose();
      });
    });
    this.world.cashier?.dispose();
    this.decor.dispose();
    this.fest?.dispose();
    this.cctv?.dispose();
    this.routeTex.dispose();
    this.routeMat.dispose();
    this.envRT.dispose();
    this.renderer.dispose();
  }
}
