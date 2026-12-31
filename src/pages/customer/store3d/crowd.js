import * as THREE from 'three';
import { standFor } from './layout';
import { collide, rayFree } from './nav';
import { canvasTex } from './world';
import * as art from './art';
import { BN, CAST, KID, SH_Y, buildFigure, poseFigure } from './crowdFigures';
import { generalLine, greetLine, newLineMemory, productLine } from './crowdLines';
import { XMAS_WEAR } from './xmas';
import { flagTexture, handFlag } from './bayram';
import { BPM, DANCE_S, cheerPose, dancePose, resetRoot } from './danceMoves';
import { money } from './highlights';

/*
 * Gezen müşteriler (Ayarlar > 3D Mağaza > Gezen Müşteriler). Kapalıyken bu dosya hiç çalışmaz.
 *
 * Plandan bağımsızdır: yalnızca planın ortak arayüzünü kullanır (standFor, where, solids, bounds, plaza, checkout)
 * ve motorun yol bulucusunu (nav.find). Bina, kapı ya da sabit koordinat varsaymaz.
 *
 * Her müşteri basit bir durum makinesidir:
 *   düşün → öne çıkan (ya da rastgele) bir ürünün önüne yürü → rafa dön, bak, uzan, sepete koy, konuş →
 *   birkaç üründen sonra kasada öde → meydandan çık, bir süre sonra yeniden gel.
 * Oyuncuyu hiç durdurmazlar: oyuncu yaklaşınca yavaşlar, yana çekilir, gerekirse başka ürüne giderler.
 * Oyuncu dans edince (dance.js) yakında ve onu gören müşteriler durup döner: alkışlar, tezahürat eder, güler,
 * dede başını sallar; bir çocuk (yoksa bir genç) aynı dansı taklit ederek katılır. Dans bitince işlerine dönerler.
 * Konuşma balonları DOM katmanıdır (yazı net olsun); her karede yalnızca konumları değişir, React render'ı yok.
 */

const MAX_SAY = 2;        // aynı anda en fazla balon
const SAY_GAP = 2.6;      // iki balonun başlaması arası (sn)
const PLAYER_R = 0.32;
const CART_R = 0.34;
const EYE = 1.58;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (x) => x * x * (3 - 2 * x);
const angDiff = (a, b) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

/** Ayak altı yumuşak gölge */
function blobCanvas() {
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

/** Balonun içi: ürün adı kalın, indirimli fiyat turuncu, eski fiyat çizili */
function fillSay(el, segs) {
  el.replaceChildren();
  segs.forEach(s => {
    let n;
    if (s.k === 'b') n = document.createElement('b');
    else if (s.k === 'deal') { n = document.createElement('em'); n.className = 'is-deal'; }
    else if (s.k === 'old') n = document.createElement('s');
    else if (s.k === 'r') { n = document.createElement('span'); n.className = 'is-r'; }
    if (n) { n.textContent = s.t; el.append(n); } else el.append(document.createTextNode(s.t));
  });
}

/**
 * engine: StoreEngine (layout, solids, nav, pos, yaw, pitch, camera, canvas, highlights, config, mobile, reduced, preview).
 * Dönen: { group, pickables, update(dt), hit(h), bubbleHit(x, y), hover(hit, x, y), pick(hit), some(fn), dispose }
 */
export function buildCrowd(engine) {
  const { layout, mobile, reduced } = engine;
  const solids = engine.solids;
  const nav = engine.nav;
  const preview = !!engine.preview;
  const tip = engine.config?.tip === 'manav' ? 'manav' : 'market';
  const host = engine.canvas.parentElement;
  const cam = engine.camera;
  const rnd = Math.random;
  const xmas = !!engine.xmas; // Yılbaşı: şapka, boynuz, atkı; çocuğun ağzında kaynana zırlatan
  // 23 Nisan ve 29 Ekim: çocuk sol elinde bayrakla gezer (bayram.js); doku ilk çocukta çizilir
  const wantFlag = engine.sus === 'nisan23' || engine.sus === 'ekim29';
  let kidFlag = null;
  let hornAt = -99;
  const mem = newLineMemory();
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74, metalness: 0 });
  // Görüşü kapatan katı kutular (raf, duvar); alçak olanlar (palet, kasa, saksı) kapatmaz
  const occluders = layout.solids.filter(s => !['pallet', 'person', 'planter', 'gate', 'checkout', 'decor'].includes(s.kind));
  const TALK_D = mobile ? 8.5 : 11;
  const ANIM_D = mobile ? 11 : 16;
  const HIDE_D = mobile ? 30 : 42;

  /* ---------- Gidilecek yerler: öne çıkan ürünler (gerçek veri) ve rastgele ürünler ---------- */
  const marks = [];
  for (const h of engine.highlights || []) {
    const st = standFor(layout, h.id);
    if (st) marks.push({ h, st });
  }
  const markOf = new Map(marks.map(m => [m.h.id, m]));
  const allIds = layout.where ? [...layout.where.keys()] : [];

  /* ---------- Meydan: plana bakmadan, mağazadan en uzak serbest noktalar (giriş-çıkış) ---------- */
  const B = layout.bounds;
  const mid = { x: (B.minX + B.maxX) / 2, z: (B.minZ + B.maxZ) / 2 };
  const free = (x, z, r = 0.34) => { const [cx, cz] = collide(solids, x, z, r); return Math.hypot(cx - x, cz - z) < 0.02; };
  const gates = [];
  const PZ = layout.plaza;
  if (PZ) {
    const pts = [];
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 5; j++) {
        const x = PZ.x0 + 0.9 + ((PZ.x1 - PZ.x0 - 1.8) * i) / 4;
        const z = PZ.z0 + 0.9 + ((PZ.z1 - PZ.z0 - 1.8) * j) / 4;
        if (free(x, z)) pts.push({ x, z, d: Math.hypot(x - mid.x, z - mid.z) });
      }
    }
    pts.sort((a, b) => b.d - a.d);
    for (const p of pts) {
      if (gates.length >= 4) break;
      if (nav.find(p.x, p.z, mid.x, mid.z)) gates.push(p);
    }
  }
  // Kasa: tezgâhın mağaza içine bakan yanında, kasiyerin karşısında; tek kişilik
  let paySpot = null;
  const K = layout.checkout;
  if (K) {
    const dz = (K.d || 0.8) / 2 + 0.55;
    const cands = [[K.x - 0.4, K.z - dz], [K.x - 0.4, K.z + dz]].sort((a, b) => Math.hypot(a[0] - mid.x, a[1] - mid.z) - Math.hypot(b[0] - mid.x, b[1] - mid.z));
    const c = cands.find(([x, z]) => free(x, z, 0.3));
    if (c) paySpot = { x: c[0], z: c[1], face: Math.atan2(0, Math.sign(K.z - c[1]) || 1) };
  }
  let payBusy = null;

  /* ---------- Kadro ---------- */
  const keys = reduced ? (mobile ? ['teyze', 'abi'] : ['teyze', 'abi', 'dede']) : (mobile ? ['teyze', 'abi', 'dede'] : CAST.map(c => c.key));
  const figures = [];
  const proxyGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const makeFig = (spec, a) => {
    const f = buildFigure(xmas ? { ...spec, wear: XMAS_WEAR[spec.key], horn: !!spec.kid } : spec, mat);
    f.mesh.scale.setScalar(spec.scale);
    group.add(f.mesh);
    // Seçme vekili (görünmez kutu): gövde ve önde itilen
    const px = new THREE.Mesh(proxyGeo, proxyMat);
    const long = f.front ? 1.25 : 0.42;
    px.scale.set(0.5 * spec.scale, f.top * spec.scale, long * spec.scale);
    px.userData = { kind: 'crowd', agent: a, off: f.front ? 0.38 * spec.scale : 0 };
    group.add(px);
    f.proxy = px;
    f.x = 0; f.z = 0; f.r = 0; f.phase = rnd() * 6; f.walk = 0;
    f.blinkIn = 1 + rnd() * 3; f.blink = 0;
    figures.push(f);
    return f;
  };

  const agents = keys.map((key, i) => {
    const spec = CAST.find(c => c.key === key);
    const a = {
      i, spec, x: 0, z: 0, r: 0, vx: 0, vz: 0, vmax: spec.vmax * (reduced ? 0.9 : 1),
      rad: 0.27 * spec.scale, st: 'think', t: 0, wait: 0, goal: null, path: null, pi: 0,
      visits: 0, maxVisits: 4 + Math.floor(rnd() * 4), recent: [], fill: 0.25, addr: 0,
      talkCd: 3 + i * 2.5, greetCd: 6 + rnd() * 6, gaze: 0, say: null, talk: 0, wave: 0, lastPid: null, lastPidT: -99,
      d: 99, clear: true, clearT: rnd() * 0.3, cx0: 0, cz0: 0, ax0: 0, az0: 0, stuckT: 0, progT: 0, stuck: 0, nearP: 0, waitP: 0, put: false, take: false,
      headYaw: 0, headPitch: 0, twist: 0, lean: 0, reach: 0, held: 0, moved: 0,
    };
    a.fig = makeFig(spec, a);
    a.stride = (Math.PI * 2) / (0.78 * spec.scale);
    if (spec.withKid && !mobile && !reduced) {
      a.kid = makeFig(KID, a);
      if (wantFlag) a.kid.bones[BN.armL].add(handFlag(kidFlag ??= flagTexture({ w: 128, aniso: 2 })));
      a.kid.stride = (Math.PI * 2) / 0.5;
      a.kidOff = 0.72 * spec.scale;
    }
    return a;
  });

  const circlesOf = (a, x = a.x, z = a.z, r = a.r) => {
    const out = [{ x, z, r: a.rad }];
    if (a.fig.front) out.push({ x: x + Math.sin(r) * a.fig.front.off * a.spec.scale, z: z + Math.cos(r) * a.fig.front.off * a.spec.scale, r: a.fig.front.r });
    if (a.kid) out.push({ x: a.kid.x, z: a.kid.z, r: 0.2 });
    return out;
  };

  /* ---------- Gölgeler (tek çizim), üstüne gelince yerde halka ---------- */
  const shTex = canvasTex(blobCanvas(), { mip: false });
  const shGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const shadows = new THREE.InstancedMesh(shGeo, new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), figures.length);
  shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shadows.frustumCulled = false;
  shadows.renderOrder = 1;
  shadows.raycast = () => {};
  group.add(shadows);
  const haloTex = canvasTex(art.ringCanvas(), { mip: false });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, depthWrite: false, toneMapped: false }));
  halo.visible = false;
  halo.renderOrder = 2;
  halo.raycast = () => {};
  group.add(halo);

  /* ---------- Balonlar (DOM) ---------- */
  const layer = host ? document.createElement('div') : null;
  const says = [];
  if (layer) {
    layer.className = 's3-crowd';
    layer.setAttribute('aria-hidden', 'true');
    host.appendChild(layer);
    for (let n = 0; n < MAX_SAY; n++) {
      const el = document.createElement('div');
      el.className = 's3-say';
      const inn = document.createElement('div');
      inn.className = 's3-say-in';
      el.appendChild(inn);
      layer.appendChild(el);
      const s = { el, inn, a: null, pid: null, until: 0, x: 0, y: 0, w: 0, h: 0, sc: 1, measured: false, off: 0, gone: 0 };
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (s.a && s.pid != null) pick({ kind: 'crowd', a: s.a, pid: s.pid });
      });
      says.push(s);
    }
  }
  let tipEl = null;

  /* ---------- Durum ---------- */
  let clock = 0;
  let lastSay = -99;
  let genT = 10 + rnd() * 10;
  let annT = 0;
  let ann = false;
  let token = 0;            // karede bir yol hesabı (ani takılma olmasın)
  let px = engine.pos.x;
  let pz = engine.pos.y;
  const pObs = [{ x: 0, z: 0, r: PLAYER_R }, { x: 0, z: 0, r: CART_R }];
  const frustum = new THREE.Frustum();
  const pm = new THREE.Matrix4();
  const v3 = new THREE.Vector3();
  const sphere = new THREE.Sphere(new THREE.Vector3(), 1);
  const mt = new THREE.Matrix4();
  const qt = new THREE.Quaternion();
  const sc3 = new THREE.Vector3();
  const pos3 = new THREE.Vector3();

  const setPlayer = () => {
    px = engine.pos.x;
    pz = engine.pos.y;
    const fx = -Math.sin(engine.yaw);
    const fz = -Math.cos(engine.yaw);
    pObs[0].x = px; pObs[0].z = pz;
    pObs[1].x = px + fx * 0.72; pObs[1].z = pz + fz * 0.72;
  };
  setPlayer();

  const pidOf = (a) => {
    if (a.say?.pid != null) return a.say.pid;
    if (a.goal?.h && (a.st === 'browse' || a.st === 'walk')) return a.goal.h.id;
    return a.lastPid != null && clock - a.lastPidT < 25 ? a.lastPid : null;
  };

  /** Oyuncunun görüşünde mi (ekranda ve rafın arkasında değil) */
  const inView = (x, y, z, r = 0.6) => { sphere.center.set(x, y, z); sphere.radius = r; return frustum.intersectsSphere(sphere); };
  const clearTo = (x, z) => {
    const dx = x - px;
    const dz = z - pz;
    const L = Math.hypot(dx, dz);
    if (L < 0.8) return true;
    return rayFree(occluders, px, pz, dx / L, dz / L, L) >= L - 0.35;
  };
  const seenAt = (x, z) => Math.hypot(x - px, z - pz) < 26 && inView(x, 0.9, z, 0.9) && clearTo(x, z);

  /* ---------- Dans seyircileri ---------- */
  const REACT_D = mobile ? 7 : 9;
  const BEAT_S = 60 / BPM;
  const CHEERS = ['Helal olsun!', 'Bravo!', 'Yaşa be!', 'Oha, süper!', 'Döktürdü!', 'Hadi bakalım!'];
  const ENCORE = ['Bir daha, bir daha!', 'Alkışlar size!', 'Ayakta alkışlıyoruz!', 'Şov yaptınız!'];
  let watched = null;     // izlenen dans (DanceShow)
  let applauded = false;
  const lineOf = (text) => ({ text, segs: [{ t: text }], pid: null });
  const pickOf = (list) => list[Math.floor(rnd() * list.length)];

  /** Dans başladı: yakında ve oyuncuyu gören müşterilere rol (en çok 5 kişi, uzaktaki daha geç tepki verir) */
  function castDance(sh) {
    if (reduced) return;
    const list = agents.filter(a => a.st !== 'away' && a.st !== 'pay' && a.d < REACT_D && a.clear).sort((p, q) => p.d - q.d).slice(0, 5);
    if (!list.length) return;
    const t0 = clock - sh.danceT; // dansın başladığı an (saat cinsinden)
    // Katılan: önce yanında çocuğu olan (çocuk dans eder), yoksa bir genç; tek kişi kaldıysa yarı yarıya
    const withKid = list.find(a => a.kid);
    const young = list.find(a => ['genc', 'abi', 'esnaf'].includes(a.spec.key));
    const joiner = withKid ? null : (list.length > 1 || rnd() < 0.5 ? young : null);
    const talkers = list.filter(a => a !== joiner);
    list.forEach((a, i) => {
      let kind;
      if (a === joiner) kind = 'join';
      else if (a.spec.key === 'dede' && rnd() < 0.6) kind = 'shake';
      else if ((a.spec.key === 'teyze' || a.spec.key === 'anne') && rnd() < 0.5) kind = 'laugh';
      else kind = rnd() < 0.62 ? 'clap' : 'cheer';
      a.react = {
        kind, sh, t0, until: Infinity, k: 0,
        start: clock + 0.15 + i * 0.18 + rnd() * 0.35 + a.d * 0.04,
        kidJoin: a === withKid,
        line: a === talkers[0] ? pickOf(CHEERS) : a === talkers[1] ? pickOf(ENCORE) : null,
        lineAt: a === talkers[0] ? t0 + 1.4 : t0 + DANCE_S + 0.1,
      };
    });
  }

  /** Bu karede tepki veriyor mu; bitince bedeni toparlar */
  function reactOf(a, dt) {
    const R = a.react;
    if (!R || clock < R.start) return null;
    if (clock > R.until) {
      a.react = null;
      resetRoot(a.fig);
      if (a.kid) resetRoot(a.kid);
      return null;
    }
    R.k = Math.min(1, R.k + dt / 0.3, Math.max(0, (R.until - clock) / 0.35));
    if (R.line && clock >= R.lineAt && a.st !== 'away') {
      say(a, lineOf(R.line), { force: true, dur: 2.4 });
      R.line = null;
    }
    return R;
  }

  /** Seyirci pozu (poseFigure'den sonra) */
  function reactPose(f, R, join) {
    const dT = clock - R.t0;
    if (join) dancePose(f, R.sh.idx, clamp(dT, 0, DANCE_S + 0.8), R.k);
    else cheerPose(f, R.kind, clock - R.start, dT / BEAT_S, dT > DANCE_S, R.k);
  }

  /* ---------- Hedef seçimi ---------- */
  function spotFor(st, ok) {
    const fx = -Math.sin(st.yaw);
    const fz = -Math.cos(st.yaw);
    const sx = -fz;
    const sz = fx;
    const sg = rnd() < 0.5 ? 1 : -1;
    // Oyuncunun duracağı yerin biraz önü ve yanı: oyuncunun önünü kapatmaz
    for (const [k, l] of [[0.5, 0.5 * sg], [0.5, -0.5 * sg], [0.36, 0.78 * sg], [0.3, 0]]) {
      const x = st.x + fx * k + sx * l;
      const z = st.z + fz * k + sz * l;
      if (!free(x, z, 0.3) || !ok(x, z)) continue;
      return { x, z, face: Math.atan2(fx, fz) };
    }
    return null;
  }

  function pickGoal(a) {
    const others = agents.filter(b => b !== a && b.st !== 'away');
    const R = engine.route?.st;
    const ok = (x, z) => {
      if (Math.hypot(x - px, z - pz) < 1.6) return false;
      if (R && Math.hypot(x - R.x, z - R.z) < 1.3) return false;
      for (const b of others) {
        if (b.goal && Math.hypot(x - b.goal.x, z - b.goal.z) < 1.6) return false;
        if (Math.hypot(x - b.x, z - b.z) < 1.0) return false;
      }
      return true;
    };
    const near = (d) => (d < 2 ? 0.25 : Math.exp(-((Math.max(0, d - 5) / (mobile ? 8 : 11)) ** 2)));
    const cands = [];
    if (marks.length && rnd() < 0.72) {
      for (const m of marks) {
        if (a.recent.includes(m.h.id) || others.some(b => b.goal?.pid === m.h.id)) continue;
        const d = Math.hypot(m.st.x - px, m.st.z - pz);
        cands.push([near(d) * (m.h.kind === 'indirim' ? 1.4 : 1) * (0.5 + rnd()), m.st, m.h, m.h.id]);
      }
    }
    if (!cands.length) {
      for (let n = 0; n < 16 && allIds.length; n++) {
        const id = allIds[Math.floor(rnd() * allIds.length)];
        const st = standFor(layout, id);
        if (!st) continue;
        cands.push([near(Math.hypot(st.x - px, st.z - pz)) * (0.5 + rnd()), st, markOf.get(id)?.h || null, id]);
      }
    }
    cands.sort((p, q) => q[0] - p[0]);
    for (const [, st, h, id] of cands.slice(0, 8)) {
      const sp = spotFor(st, ok);
      if (sp) {
        const sl = layout.aisles?.[st.aisle]?.slots?.[st.slot];
        return { kind: 'shelf', ...sp, st, h, pid: id, shelfY: (sl?.y ?? 0.8) + 0.17 };
      }
    }
    return null;
  }

  function goTo(a, g) {
    if (token > 0) return false;
    token++;
    const p = nav.find(a.x, a.z, g.x, g.z);
    if (!p || !p.length) return false;
    a.path = p;
    a.pi = 0;
    a.goal = g;
    a.st = 'walk';
    a.t = 0;
    a.cx0 = a.x;
    a.cz0 = a.z;
    a.progT = 0;
    a.stuck = 0;
    a.waitP = 0;
    return true;
  }

  function think(a) {
    if (a.visits >= a.maxVisits) {
      if (paySpot && (!payBusy || payBusy === a) && rnd() < 0.85) {
        payBusy = a;
        if (goTo(a, { kind: 'pay', x: paySpot.x, z: paySpot.z, face: paySpot.face })) return;
        payBusy = null;
        return;
      }
      if (gates.length) {
        const g = gates[Math.floor(rnd() * gates.length)];
        if (goTo(a, { kind: 'exit', x: g.x + (rnd() - 0.5) * 0.8, z: g.z, face: a.r })) return;
      }
      a.visits = 0; // çıkış yoksa alışverişe devam
    }
    if (token > 0) return;
    const g = pickGoal(a);
    if (!g || !goTo(a, g)) { a.wait = a.t + 0.6 + rnd(); }
  }

  function arrive(a) {
    const g = a.goal;
    a.t = 0;
    if (g?.kind === 'shelf') {
      a.st = 'browse';
      a.take = !!a.fig.reach && rnd() < 0.62;
      a.lookT = 1.5 + rnd() * 0.6;
      a.endT = a.lookT + (a.take ? 2.0 : 1.2) + rnd() * 1.2;
      a.put = false;
      a.talked = false;
      // Araba ve el arabası itenler gövdeyi koridor boyunca tutar, beli ve başı rafa döner
      a.along = a.fig.front ? [g.face + Math.PI / 2, g.face - Math.PI / 2].sort((p, q) => Math.abs(angDiff(a.r, p)) - Math.abs(angDiff(a.r, q)))[0] : null;
    } else if (g?.kind === 'pay') a.st = 'pay';
    else if (g?.kind === 'exit') a.st = 'leave';
    else { a.st = 'think'; a.wait = 0.4; }
  }

  function endVisit(a) {
    if (a.goal?.pid != null) { a.recent.unshift(a.goal.pid); a.recent.length = Math.min(a.recent.length, 6); }
    a.visits++;
    a.goal = null;
    a.st = 'think';
    a.t = 0;
    a.wait = 0.3 + rnd() * 0.8;
  }

  function goAway(a) {
    if (payBusy === a) payBusy = null;
    a.st = 'away';
    a.t = 0;
    a.wait = 4 + rnd() * 8;
    a.goal = null;
    a.path = null;
    a.stuckT = 0;
    if (a.say) release(a.say);
    a.fig.mesh.visible = false;
    if (a.kid) a.kid.mesh.visible = false;
  }

  /** Oyuncu çok yaklaştı ya da yol tıkandı: yer değiştir */
  function giveWay(a) {
    if (payBusy === a) payBusy = null;
    if (a.st === 'browse') a.recent.unshift(a.goal?.pid);
    a.goal = null;
    a.path = null;
    a.st = 'think';
    a.t = 0;
    a.wait = 0.15;
  }

  // Kasa gösterisi (kasa.js): oyuncu kasadayken müşteriler kasaya gelmez; oraya giden ya da orada olan yer değiştirir
  const HOLD = { hold: true };
  function holdPay(on) {
    if (on) {
      if (payBusy && payBusy !== HOLD) giveWay(payBusy);
      payBusy = HOLD;
    } else if (payBusy === HOLD) payBusy = null;
  }

  /* ---------- Yürüme: yol izleme, yana çekilme, itilme ---------- */
  function move(a, dt) {
    let ux = 0;
    let uz = 0;
    let sp = 0;
    if (a.path) {
      const wp = a.path[a.pi];
      const dx = wp.x - a.x;
      const dz = wp.z - a.z;
      const d = Math.hypot(dx, dz);
      const last = a.pi === a.path.length - 1;
      if (d < (last ? (a.fig.front ? 0.18 : 0.07) : 0.3)) {
        a.pi++;
        if (a.pi >= a.path.length) { a.path = null; arrive(a); }
      } else {
        ux = dx / d; uz = dz / d;
        const turn = Math.abs(angDiff(a.r, Math.atan2(ux, uz)));
        sp = a.vmax * (last ? Math.min(1, d / 0.8 + 0.25) : 1) * Math.max(0.25, Math.cos(Math.min(turn, Math.PI / 2)));
      }
    }
    let slow = 1;
    let side = 0;
    let sepx = 0;
    let sepz = 0;
    let byPlayer = false;
    const look = 1.5;
    const mine = circlesOf(a);
    const consider = (o, player) => {
      for (const c of mine) {
        const rx = o.x - c.x;
        const rz = o.z - c.z;
        const dist = Math.hypot(rx, rz);
        const minD = c.r + o.r + 0.05;
        if (dist < minD + 0.25 && dist > 1e-4) { const k = (minD + 0.25 - dist) * 3; sepx -= (rx / dist) * k; sepz -= (rz / dist) * k; }
        if (sp > 0 && c === mine[0]) {
          const ahead = rx * ux + rz * uz;
          const lat = -rx * uz + rz * ux; // + : sağda
          if (ahead > 0 && ahead < look + minD && Math.abs(lat) < minD + 0.1) {
            const f = clamp((dist - minD) / 0.6, 0, 1);
            slow = Math.min(slow, player ? f : Math.max(f, 0.3));
            side += (lat > 0.04 ? -1 : 1) * (1 - ahead / (look + minD));
            if (player) byPlayer = true;
          }
        }
      }
    };
    pObs.forEach(o => consider(o, true));
    for (const b of agents) if (b !== a && b.st !== 'away') circlesOf(b).forEach(o => consider(o, false));
    side = clamp(side, -1, 1);
    let vx = ux * sp * slow + -uz * side * sp * 0.75 + sepx;
    let vz = uz * sp * slow + ux * side * sp * 0.75 + sepz;
    const vm = Math.hypot(vx, vz);
    const lim = Math.max(a.vmax * 1.5, 1.2);
    if (vm > lim) { vx *= lim / vm; vz *= lim / vm; }
    a.vx += (vx - a.vx) * Math.min(1, dt * 8);
    a.vz += (vz - a.vz) * Math.min(1, dt * 8);
    let nx = a.x + a.vx * dt;
    let nz = a.z + a.vz * dt;
    [nx, nz] = collide(solids, nx, nz, a.rad);
    if (a.fig.front) {
      const fo = a.fig.front.off * a.spec.scale;
      const fx = nx + Math.sin(a.r) * fo;
      const fz = nz + Math.cos(a.r) * fo;
      const [cx, cz] = collide(solids, fx, fz, a.fig.front.r);
      nx += cx - fx; nz += cz - fz;
      [nx, nz] = collide(solids, nx, nz, a.rad);
    }
    // Oyuncunun ve başkalarının içinden geçmez: kendisi itilir (oyuncu hiç durdurulmaz)
    const push = (o) => {
      for (const c of circlesOf(a, nx, nz)) {
        if (c.r === 0.2 && a.kid) continue; // çocuk kendi başına itilir
        const rx = c.x - o.x;
        const rz = c.z - o.z;
        const dist = Math.hypot(rx, rz);
        const minD = c.r + o.r;
        if (dist < minD && dist > 1e-4) { nx += (rx / dist) * (minD - dist); nz += (rz / dist) * (minD - dist); }
      }
    };
    pObs.forEach(push);
    for (const b of agents) if (b !== a && b.st !== 'away') circlesOf(b).forEach(push);
    [nx, nz] = collide(solids, nx, nz, a.rad);
    const moved = Math.hypot(nx - a.x, nz - a.z);
    a.x = nx;
    a.z = nz;
    a.moved += moved;
    a.fig.phase += moved * a.stride;
    if (sp > 0) {
      const want = Math.atan2(ux * sp + a.vx * 0.4, uz * sp + a.vz * 0.4);
      a.r += angDiff(a.r, want) * Math.min(1, dt * 6);
    }
    a.byPlayer = byPlayer;
    return moved;
  }

  function followKid(a, dt) {
    const k = a.kid;
    const o = a.kidOff;
    const tx = a.x + Math.cos(a.r) * o;
    const tz = a.z - Math.sin(a.r) * o;
    let nx = k.x + (tx - k.x) * Math.min(1, dt * 9);
    let nz = k.z + (tz - k.z) * Math.min(1, dt * 9);
    [nx, nz] = collide(solids, nx, nz, 0.19);
    for (const ob of pObs) {
      const rx = nx - ob.x;
      const rz = nz - ob.z;
      const dist = Math.hypot(rx, rz);
      const minD = 0.19 + ob.r;
      if (dist < minD && dist > 1e-4) { nx += (rx / dist) * (minD - dist); nz += (rz / dist) * (minD - dist); }
    }
    [nx, nz] = collide(solids, nx, nz, 0.19);
    const moved = Math.hypot(nx - k.x, nz - k.z);
    k.x = nx;
    k.z = nz;
    k.phase += moved * k.stride;
    k.r += angDiff(k.r, a.r) * Math.min(1, dt * 6);
    return moved;
  }

  /* ---------- Balonlar ---------- */
  function release(s) {
    if (s.a) { s.a.say = null; if (s.pid != null) { s.a.lastPid = s.pid; s.a.lastPidT = clock; } }
    s.a = null;
    s.el.classList.remove('is-on', 'is-hover', 'can-go');
  }

  function say(a, line, { force = false, dur } = {}) {
    if (!layer || !line) return false;
    if (a.say) release(a.say);
    let s = says.find(x => !x.a);
    if (!s) {
      if (!force) return false;
      s = says.reduce((p, q) => (p.until < q.until ? p : q));
      release(s);
    }
    s.a = a;
    s.pid = line.pid;
    s.until = clock + (dur ?? clamp(2.4 + line.text.length * 0.05, 3.4, 7));
    s.measured = false;
    s.gone = 0;
    fillSay(s.inn, line.segs);
    s.el.classList.toggle('can-go', line.pid != null && !preview);
    a.say = s;
    a.talk = clamp(0.5 + line.text.length * 0.028, 0.8, 2.2);
    if (line.pid != null) { a.lastPid = line.pid; a.lastPidT = clock; }
    lastSay = clock;
    return true;
  }

  function placeSays(quiet, dt) {
    const W = engine.canvas.clientWidth;
    const H = engine.canvas.clientHeight;
    const top = mobile ? 126 : 76;
    const bottom = H - (mobile ? 250 : 150);
    let prev = null;
    for (const s of says) {
      const a = s.a;
      if (!a) continue;
      if (quiet || clock > s.until || a.st === 'away') { release(s); continue; }
      v3.set(a.x, a.fig.top * a.spec.scale + 0.09, a.z).project(cam);
      let x = (v3.x * 0.5 + 0.5) * W;
      let y = (-v3.y * 0.5 + 0.5) * H;
      const vis = v3.z < 1 && v3.z > -1 && x > -30 && x < W + 30 && y > 10 && y < H + 30 && a.clear && a.d < TALK_D + 3;
      if (!vis) {
        s.el.classList.remove('is-on');
        s.gone += dt;
        if (s.gone > 1.4) release(s);
        continue;
      }
      s.gone = 0;
      if (!s.measured) { s.w = s.inn.offsetWidth; s.h = s.inn.offsetHeight + 8; s.measured = true; }
      const sc = clamp(4.4 / Math.max(0.5, a.d), 0.74, 1) * (preview ? clamp(W / 900, 0.7, 1) : 1);
      const hw = (s.w * sc) / 2;
      x = clamp(x, hw + 8, W - hw - 8);
      y = clamp(y, top + s.h * sc, Math.max(top + s.h * sc, bottom));
      // İki balon üst üste binmesin: sonraki yukarı kayar
      if (prev && Math.abs(prev.x - x) < (prev.w * prev.sc) / 2 + hw + 6 && Math.abs(prev.y - y) < Math.max(prev.h * prev.sc, s.h * sc) + 4) y = prev.y - prev.h * prev.sc - 6;
      s.x = x; s.y = y; s.sc = sc;
      s.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${sc.toFixed(3)})`;
      s.el.classList.add('is-on');
      prev = s;
    }
  }

  /** Söz sırası: rafın önünde duran, o ürünü konuşur; ara sıra genel bir söz */
  function schedule(quiet, dt) {
    genT -= dt;
    if (quiet || !layer) return;
    const busy = says.filter(s => s.a).length;
    if (busy >= MAX_SAY || clock - lastSay < SAY_GAP) return;
    let best = null;
    for (const a of agents) {
      if (a.st !== 'browse' || a.talked || !a.goal?.h || a.talkCd > 0 || a.say) continue;
      if (a.t < 0.5 || a.t > a.lookT + 1.4) continue;
      if (a.d > TALK_D || !a.vis || !a.clear) continue;
      if (says.some(s => s.a && s.pid === a.goal.h.id)) continue;
      if (!best || a.d < best.d) best = a;
    }
    if (best) {
      best.talked = true;
      best.talkCd = 9 + rnd() * 6;
      if (say(best, productLine(best.goal.h, { mem, tip, rnd }))) best.addr = 2.4;
      return;
    }
    if (genT > 0) return;
    genT = 16 + rnd() * 14;
    const idle = agents.filter(a => (a.st === 'walk' || a.st === 'think' || (a.st === 'browse' && !a.goal?.h)) && !a.say && a.talkCd <= 0 && a.vis && a.clear && a.d < TALK_D - 2);
    if (idle.length && rnd() < 0.6) {
      const a = idle[Math.floor(rnd() * idle.length)];
      a.talkCd = 12;
      say(a, generalLine({ mem, tip, rnd }));
    }
  }

  /* ---------- Bir müşterinin karesi ---------- */
  const pose = { phase: 0, walk: 0, lean: 0, twist: 0, headYaw: 0, headPitch: 0, headRoll: 0, blink: false, mouth: 0, heldL: 0, heldR: 0, fill: 0, reach: 0, reachSide: 'L', reachA: 1.2, wave: 0, waveSide: 'L', t: 0, sway: 0 };
  const camF = new THREE.Vector3();

  function step(a, dt, quiet) {
    a.t += dt;
    a.talkCd = Math.max(0, a.talkCd - dt);
    a.greetCd = Math.max(0, a.greetCd - dt);
    a.talk = Math.max(0, a.talk - dt);
    a.wave = Math.max(0, a.wave - dt);
    a.addr = Math.max(0, a.addr - dt);
    a.d = Math.hypot(a.x - px, a.z - pz);
    const R = reactOf(a, dt);

    if (a.st === 'away') {
      if (a.t > a.wait && gates.length) {
        const g = gates[Math.floor(rnd() * gates.length)];
        const x = g.x + (rnd() - 0.5) * 1.2;
        if (!seenAt(x, g.z) && free(x, g.z)) spawn(a, x, g.z);
        else a.wait = a.t + 1.5;
      }
      return;
    }

    // Durum (dansı izlerken durur, oyuncuya döner)
    if (R) a.r += angDiff(a.r, Math.atan2(px - a.x, pz - a.z)) * Math.min(1, dt * 4);
    else if (a.st === 'think' && a.t >= a.wait) think(a);
    else if (a.st === 'walk') {
      a.progT += dt;
      if (a.progT > 1.2) {
        // İleri geri titreyip yerinde sayan da takılmış sayılır (yol uzunluğu değil yer değiştirme)
        a.stuck = Math.hypot(a.x - a.cx0, a.z - a.cz0) < 0.12 ? a.stuck + 1 : 0;
        a.cx0 = a.x;
        a.cz0 = a.z;
        a.progT = 0;
        const g = a.goal;
        if (a.stuck && g?.kind === 'shelf' && Math.hypot(g.x - a.x, g.z - a.z) < 0.6) { a.path = null; arrive(a); }
        else if (a.stuck === 2 && g) { if (!goTo(a, g)) a.stuck = 3; }
        if (a.stuck >= 3) giveWay(a);
      }
      a.waitP = a.byPlayer ? a.waitP + dt : 0;
      if (a.waitP > 2.4) giveWay(a);
    } else if (a.st === 'browse' || a.st === 'pay') {
      // Oyuncu dibine gelirse yer açar
      const near = Math.min(...pObs.map(o => Math.hypot(o.x - a.x, o.z - a.z) - o.r - a.rad));
      a.nearP = near < 0.35 ? a.nearP + dt : 0;
      if (a.nearP > 0.35) giveWay(a);
    } else if (a.st === 'leave') {
      if (a.d > 16 || !seenAt(a.x, a.z)) { goAway(a); return; }
    }
    // Uzun süre yerinden kıpırdayamayan müşteri, görünmüyorsa çıkıp sonra yeniden girer
    if (!R && (a.st === 'walk' || a.st === 'think' || a.st === 'leave')) {
      if (Math.hypot(a.x - a.ax0, a.z - a.az0) > 0.5) { a.ax0 = a.x; a.az0 = a.z; a.stuckT = 0; } else a.stuckT += dt;
      if (a.stuckT > 9 && !seenAt(a.x, a.z)) { goAway(a); return; }
    } else { a.ax0 = a.x; a.az0 = a.z; a.stuckT = 0; }

    // Hareket (yavaş cihazda da duvardan geçmesin: 0,05 sn'lik adımlar)
    const vmBefore = a.moved;
    if (!R) for (let left = dt; left > 1e-4; left -= 0.05) move(a, Math.min(0.05, left));
    const speed = (a.moved - vmBefore) / Math.max(dt, 1e-4);

    // Raf önünde: rafa dön, bak, uzan, al, sepete koy
    let reach = 0;
    let held = 0;
    let twist = 0;
    let headYaw = 0;
    let headPitch = 0;
    let lean = 0;
    let reachSide = a.fig.reach === 'side' ? 'L' : a.fig.reach;
    let reachA = 1.2;
    const g = a.goal;
    if (R) {
      headPitch = -0.06;
    } else if (a.st === 'browse' && g) {
      const faceR = a.along ?? g.face;
      a.r += angDiff(a.r, faceR) * Math.min(1, dt * 5);
      const toShelf = angDiff(a.r, g.face);
      if (a.along != null) { twist = clamp(toShelf, -0.6, 0.6); reachSide = toShelf > 0 ? 'L' : 'R'; }
      headYaw = clamp(toShelf - twist, -0.7, 0.7) + (reduced ? 0 : Math.sin(a.t * 1.3 + a.i) * 0.22 * (a.t < a.lookT ? 1 : 0.3));
      const headY = (a.fig.top - 0.2) * a.spec.scale;
      headPitch = clamp(Math.atan2(headY - g.shelfY, 0.75), -0.45, 0.5);
      const shY = SH_Y * a.spec.scale;
      reachA = clamp(Math.atan2(0.68, shY - g.shelfY), 0.5, 2.6);
      if (a.take && a.t > a.lookT) {
        const u = a.t - a.lookT;
        reach = u < 0.6 ? ease(u / 0.6) : u < 0.95 ? 1 : u < 1.6 ? 1 - ease((u - 0.95) / 0.65) : 0;
        held = u > 0.75 && u < 1.6 ? 1 : 0;
        lean = reach * 0.12;
        if (u >= 1.6 && !a.put) { a.put = true; a.fill = Math.min(1, a.fill + 0.3); }
      }
      if (a.t > a.endT && (!a.say || a.t > a.endT + 3)) endVisit(a);
    } else if (a.st === 'pay' && g) {
      a.r += angDiff(a.r, g.face) * Math.min(1, dt * 5);
      if (a.fig.reach && a.fig.reach !== 'side') {
        reach = a.t > 0.6 && a.t < 2.4 ? ease(Math.min(1, (a.t - 0.6) / 0.4, (2.4 - a.t) / 0.4)) : 0;
        reachA = 1.25;
      }
      headPitch = 0.15;
      if (a.t > 3.6) { payBusy = null; a.visits = a.maxVisits; a.st = 'think'; a.t = 0; a.wait = 0.2; a.goal = null; }
    } else if (a.st === 'think' || a.st === 'leave') {
      headYaw = reduced ? 0 : Math.sin(a.t * 0.7 + a.i * 2) * 0.35;
    }

    // Görünürlük
    const h = a.fig.top * a.spec.scale;
    a.vis = inView(a.x, h * 0.6, a.z, 0.9);
    a.clearT -= dt;
    if (a.clearT <= 0) { a.clearT = 0.25; a.clear = clearTo(a.x, a.z); }

    // Yakından bakınca selam (el sallar, "Merhaba!")
    camF.set(-Math.sin(engine.yaw) * Math.cos(engine.pitch), Math.sin(engine.pitch), -Math.cos(engine.yaw) * Math.cos(engine.pitch));
    const lookAt = a.d < 2.9 && a.vis && !quiet && (() => {
      v3.set(a.x - px, h - 0.15 - EYE, a.z - pz).normalize();
      return v3.dot(camF) > 0.94;
    })();
    a.gaze = lookAt ? a.gaze + dt : 0;
    const willTalk = a.st === 'browse' && a.goal?.h && !a.talked; // önce ürünü konuşsun
    if (!R && a.gaze > 0.45 && !a.greetCd && !a.say && !willTalk && says.filter(s => s.a).length < MAX_SAY) {
      a.greetCd = 50 + rnd() * 30;
      a.wave = reduced ? 0 : 1.8;
      a.waveSide = a.spec.item === 'basket' || a.spec.item === 'bag' || a.spec.item === 'cane' ? (a.spec.side === 'L' ? 'R' : 'L') : a.spec.hold === 'L' ? 'R' : 'L';
      say(a, greetLine({ mem, sus: engine.sus }), { dur: 2.4 });
    }
    // Oyuncu yakındaysa ona bakar; ürünü anlatırken omzunun üstünden oyuncuya döner ("Bakın, ...")
    if (!R && ((a.d < 3.2 && (a.st !== 'browse' || a.wave > 0)) || (a.addr > 0 && a.d < 5.5))) {
      const want = angDiff(a.r, Math.atan2(px - a.x, pz - a.z));
      if (Math.abs(want) < 2.7) {
        twist = clamp(want * 0.45, -0.6, 0.6);
        headYaw = clamp(want - twist, -0.95, 0.95);
        headPitch = -0.1;
      }
    }

    // Gövde, vekil, gölge
    const m = a.fig.mesh;
    const show = a.d < HIDE_D && a.d > 0.42;
    m.visible = show;
    m.position.set(a.x, 0, a.z);
    m.rotation.y = a.r;
    const pr = a.fig.proxy;
    pr.position.set(a.x + Math.sin(a.r) * pr.userData.off, 0, a.z + Math.cos(a.r) * pr.userData.off);
    pr.rotation.y = a.r;

    const animate = show && a.d < ANIM_D && a.vis;
    a.fig.walk += (clamp(speed / Math.max(0.3, a.vmax * 0.8), 0, 1) - a.fig.walk) * Math.min(1, dt * 7);
    a.headYaw += (headYaw - a.headYaw) * Math.min(1, dt * 5);
    a.headPitch += (headPitch - a.headPitch) * Math.min(1, dt * 4);
    a.twist += (twist - a.twist) * Math.min(1, dt * 4);
    a.reach = reach;
    a.held = held;
    a.lean += (lean - a.lean) * Math.min(1, dt * 6);
    if (animate) {
      blinkOf(a.fig, dt);
      Object.assign(pose, {
        phase: a.fig.phase, walk: a.fig.walk * (reduced ? 0.7 : 1), lean: a.lean, twist: a.twist,
        headYaw: a.headYaw, headPitch: a.headPitch, headRoll: reduced ? 0 : Math.sin(clock * 0.8 + a.i) * 0.03,
        blink: a.fig.blink > 0, mouth: a.talk > 0 ? (reduced ? 0.6 : 0.35 + 0.65 * Math.abs(Math.sin(clock * 12 + a.i))) : 0,
        heldL: reachSide === 'L' ? held : 0, heldR: reachSide === 'R' ? held : 0, fill: a.fill,
        reach, reachSide, reachA, wave: a.wave > 0 ? ease(clamp(Math.min(a.wave * 3.2, (1.8 - a.wave) * 4), 0, 1)) : 0,
        waveSide: a.waveSide || 'L', t: clock, sway: reduced ? 0 : Math.sin(clock * 0.6 + a.i) * 0.012 * (1 - a.fig.walk),
      });
      poseFigure(a.fig, pose);
      if (R) reactPose(a.fig, R, R.kind === 'join');
    }

    if (a.kid) {
      const kMoved = followKid(a, dt);
      const k = a.kid;
      k.mesh.visible = show && Math.hypot(k.x - px, k.z - pz) > 0.42;
      k.mesh.position.set(k.x, 0, k.z);
      k.mesh.rotation.y = k.r;
      k.proxy.position.set(k.x, 0, k.z);
      k.proxy.rotation.y = k.r;
      k.walk += (clamp(kMoved / Math.max(dt, 1e-4) / 0.6, 0, 1) - k.walk) * Math.min(1, dt * 7);
      if (animate) {
        blinkOf(k, dt);
        const up = a.st === 'browse' ? -0.3 : -0.12; // rafa ya da annesine bakar
        Object.assign(pose, {
          phase: k.phase, walk: k.walk * (reduced ? 0.7 : 1), lean: 0, twist: 0, headYaw: a.st === 'browse' ? clamp(angDiff(k.r, a.goal?.face ?? k.r), -0.8, 0.8) : (reduced ? 0 : Math.sin(clock * 0.9) * 0.3),
          headPitch: up, headRoll: 0, blink: k.blink > 0, mouth: 0, heldL: 0, heldR: 0, fill: 0, reach: 0, wave: 0, sway: 0, horn: R?.kidJoin ? 0 : hornOf(k, dt),
        });
        poseFigure(k, pose);
        if (R) reactPose(k, R, R.kidJoin);
      }
    }
  }

  /** Kaynana zırlatan: birkaç saniyede bir üfler (kâğıt açılır, yakındaysa sesi duyulur) */
  function hornOf(k, dt) {
    if (!xmas || reduced) return 0;
    k.hornIn = (k.hornIn ?? 2 + rnd() * 3) - dt;
    if (k.hornIn <= 0) {
      k.hornT = 1.1;
      k.hornIn = 3.5 + rnd() * 4.5;
      if (k.mesh.visible && clock - hornAt > 7 && Math.hypot(k.x - engine.pos.x, k.z - engine.pos.y) < 5.5) { hornAt = clock; engine.sound?.play('horn'); }
    }
    k.hornT = Math.max(0, (k.hornT || 0) - dt);
    return k.hornT > 0 ? clamp(Math.min((1.1 - k.hornT) / 0.12, k.hornT / 0.28), 0, 1) : 0;
  }

  function blinkOf(f, dt) {
    f.blinkIn -= dt;
    if (f.blinkIn <= 0) { f.blink = 0.14; f.blinkIn = 2.2 + rnd() * 3.4; }
    f.blink = Math.max(0, f.blink - dt);
  }

  function spawn(a, x, z) {
    a.x = x; a.z = z; a.vx = 0; a.vz = 0;
    a.r = Math.atan2(mid.x - x, mid.z - z);
    a.st = 'think'; a.t = 0; a.wait = 0.2;
    a.visits = 0; a.maxVisits = 4 + Math.floor(rnd() * 4); a.recent = []; a.fill = 0.15;
    a.goal = null; a.path = null;
    if (a.kid) { a.kid.x = x + Math.cos(a.r) * a.kidOff; a.kid.z = z - Math.sin(a.r) * a.kidOff; a.kid.r = a.r; }
  }

  /* ---------- Başlangıç: biri meydandan girer, ötekiler içeride alışverişte ---------- */
  agents.forEach((a, i) => {
    if (i === 0 && gates.length) {
      const g = gates[0];
      spawn(a, g.x, g.z);
      return;
    }
    token = 0;
    const g = pickGoal(a);
    if (g) {
      a.x = g.x; a.z = g.z; a.r = g.face; a.goal = g;
      arrive(a);
      a.t = rnd() * 1.5;
      if (a.kid) { a.kid.x = a.x + Math.cos(a.r) * a.kidOff; a.kid.z = a.z - Math.sin(a.r) * a.kidOff; a.kid.r = a.r; }
    } else if (gates.length) spawn(a, gates[i % gates.length].x, gates[i % gates.length].z);
    else { a.st = 'away'; a.wait = 999; a.fig.mesh.visible = false; }
  });
  token = 0;

  /* ---------- Kare ---------- */
  function update(dt) {
    clock += dt;
    token = 0;
    setPlayer();
    cam.updateWorldMatrix(true, false);
    pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    frustum.setFromProjectionMatrix(pm);
    // Anons sürerken müşteriler susar (anons altta, Announcer.jsx)
    annT -= dt;
    if (annT <= 0) { annT = 0.4; ann = !!host?.querySelector('.s3-ann:not(.is-out)'); }
    const mode = engine.mode;
    const dancing = mode === 'dance';
    const quiet = ann || engine.paused || (mode !== 'walk' && mode !== 'preview' && !dancing);
    watchDance();
    for (const a of agents) step(a, dt, quiet || dancing);
    schedule(quiet || dancing, dt);
    placeSays(quiet, dt);
    if (mode !== 'walk' || engine.paused || !engine.hover?.inside) hover(null);
    else if (hoverA && engine.hover) engine.hover.dirty = true; // müşteri imlecin altından yürüyüp gidebilir
    // Gölgeler
    let n = 0;
    for (const f of figures) {
      const a = f.proxy.userData.agent;
      const kidOf = a.kid === f;
      const away = a.st === 'away' || !f.mesh.visible;
      const x = kidOf ? f.x : a.x;
      const z = kidOf ? f.z : a.z;
      const r = kidOf ? f.r : a.r;
      const s = f.spec.scale;
      const fw = f.front ? 0.32 * s : 0;
      pos3.set(x + Math.sin(r) * fw, 0.006, z + Math.cos(r) * fw);
      qt.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, r);
      sc3.set(away ? 1e-4 : 0.72 * s, 1, away ? 1e-4 : (f.front ? 1.5 : 0.62) * s);
      shadows.setMatrixAt(n++, mt.compose(pos3, qt, sc3));
    }
    shadows.instanceMatrix.needsUpdate = true;
    if (halo.visible && hoverA) halo.position.set(hoverA.x, 0.012, hoverA.z);
  }

  /** Dansın başlangıcı, ta-da alkışı ve bitişi */
  function watchDance() {
    const sh = engine.danceShow;
    if (sh && sh !== watched) { watched = sh; applauded = false; castDance(sh); }
    if (!watched) return;
    const live = sh === watched;
    if (live && !applauded && sh.ending < 0 && sh.danceT >= DANCE_S) {
      applauded = true;
      if (agents.some(a => a.react && clock >= a.react.start)) engine.sound?.play('applause');
    }
    // Dans bitti ya da yarıda kesildi: herkes biraz arayla işine döner
    if (!live || sh.ending >= 0) {
      for (const a of agents) if (a.react && a.react.until === Infinity) a.react.until = clock + 0.25 + rnd() * 0.5;
      watched = null;
    }
  }

  /* ---------- Seçme: tıklayınca o ürüne yol tarifi ---------- */
  let hoverA = null;
  function hit(h) {
    const a = h.object.userData.agent;
    if (!a || a.st === 'away' || h.distance > 18 || !a.clear) return null;
    return { kind: 'crowd', a, pid: pidOf(a) };
  }

  function bubbleHit(cx, cy) {
    if (preview) return null;
    const r = engine.canvas.getBoundingClientRect();
    const x = cx - r.left;
    const y = cy - r.top;
    for (const s of says) {
      if (!s.a || s.pid == null || !s.el.classList.contains('is-on')) continue;
      const w = s.w * s.sc;
      const hh = s.h * s.sc;
      if (x > s.x - w / 2 && x < s.x + w / 2 && y > s.y - hh && y < s.y) return { kind: 'crowd', a: s.a, pid: s.pid, say: s };
    }
    return null;
  }

  function hover(hh, x, y) {
    says.forEach(s => s.el.classList.toggle('is-hover', !!hh && s.a === hh.a && s.pid != null));
    if (!hh) {
      hoverA = null;
      halo.visible = false;
      tipEl?.classList.remove('is-on');
      return;
    }
    hoverA = hh.a;
    const fig = hh.a.fig;
    halo.visible = true;
    const sz = (fig.front ? 1.25 : 0.9) * hh.a.spec.scale;
    halo.scale.set(sz, 1, sz);
    halo.position.set(hh.a.x, 0.012, hh.a.z);
    // Balonu açık değilse ürünün adı ve fiyatı imlecin yanında
    const m = hh.pid != null && !hh.a.say ? markOf.get(hh.pid) : null;
    if (!m) { tipEl?.classList.remove('is-on'); return; }
    const tipHost = engine.o?.tipEl?.parentElement || host;
    if (!tipEl && tipHost) {
      tipEl = document.createElement('div');
      tipEl.className = 's3-tip';
      tipEl.setAttribute('aria-hidden', 'true');
      tipHost.appendChild(tipEl);
    }
    if (!tipEl) return;
    if (tipEl.dataset.pid !== String(hh.pid)) {
      tipEl.dataset.pid = String(hh.pid);
      tipEl.replaceChildren();
      const b = document.createElement('b');
      b.textContent = m.h.name;
      const row = document.createElement('span');
      row.className = 's3-tip-price';
      if (m.h.kind === 'indirim') { const s = document.createElement('s'); s.textContent = money(m.h.old, m.h.sym); row.append(s); }
      const e = document.createElement('em');
      e.textContent = money(m.h.price, m.h.sym);
      const sm = document.createElement('small');
      sm.textContent = 'Yerini göster';
      row.append(e, sm);
      tipEl.append(b, row);
    }
    tipEl.style.transform = `translate(${Math.round(x + 16)}px, ${Math.round(y + 18)}px)`;
    tipEl.classList.add('is-on');
  }

  function pick(hh) {
    const a = hh.a;
    hover(null);
    engine.sound?.play('ui');
    const pid = hh.pid ?? pidOf(a);
    if (pid != null && layout.where?.has(pid)) {
      engine.routeTo(pid);
      const m = markOf.get(pid);
      if (m && a.say?.pid !== pid) say(a, productLine(m.h, { mem, tip, rnd }), { force: true });
    } else if (!a.say) {
      a.wave = reduced ? 0 : 1.8;
      a.waveSide = a.spec.item === 'basket' || a.spec.item === 'bag' || a.spec.item === 'cane' ? (a.spec.side === 'L' ? 'R' : 'L') : 'L';
      say(a, greetLine({ mem, sus: engine.sus }), { force: true, dur: 2.4 });
    }
  }

  /** Kapı gibi plana özgü şeyler için: fn(x, z) doğru olan bir müşteri var mı */
  const some = (fn) => agents.some(a => a.st !== 'away' && fn(a.x, a.z));

  function dispose() {
    engine.scene?.remove(group);
    figures.forEach(f => { f.mesh.geometry.dispose(); f.mesh.skeleton.dispose(); });
    mat.dispose();
    proxyGeo.dispose();
    proxyMat.dispose();
    shGeo.dispose();
    shadows.material.dispose();
    shadows.dispose();
    shTex.dispose();
    halo.geometry.dispose();
    halo.material.dispose();
    haloTex.dispose();
    layer?.remove();
    tipEl?.remove();
    tipEl = null;
  }

  const pickables = figures.map(f => f.proxy);
  return { group, pickables, update, hit, bubbleHit, hover, pick, some, dispose, agents, holdPay };
}
