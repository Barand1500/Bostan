import * as THREE from 'three';
import * as art from './art';
import { BN, buildFigure, poseFigure } from './crowdFigures';
import { canvasTex } from './world';
import { blobCanvas } from './peers';
import { buildVehicle } from './courierVehicles';

/*
 * Siparişin yolculuğu: kasada sipariş gönderilince mağazanın kurye aracı yükleme yolundan gelip camın önüne park eder
 * (dörtlüler yanar); kepli kurye iner, mağazaya girer, kasiyerin yanından kese kâğıdını alır, araca yükler, binip
 * korna çalarak yola çıkar. Kasadan bakınca hepsi kasiyerin ardındaki camdan görünür.
 * Araç Ayarlar'dan seçilir (KURYELER, courierVehicles.js): vanlar ve kamyonet geri geri yanaşıp düz çıkar; motosiklet
 * önden gelir, kurye üstünde görünür, park yerinde dönüp gider.
 * Yalnız markette ve yalnız kendi ekranında olur (Canlı Pano'ya gitmez); müşteri kasadan ayrılsa da sürer.
 * display: Stüdyo ve ayar önizlemesinde araç yalnız park yerinde durur (kurye yok, sipariş almaz).
 * Bariyer, yol ve park yeri world.js'te (layout.dock); burada araç, kurye ve zamanlama.
 * engine: StoreEngine. Dönen: { group, kind, ready(), take(bag), update(dt), near(fn), reset(), dispose() }
 */

const SPEC = {
  key: 'kurye', scale: 1.04, skin: '#d9a27c', hair: 'cap', hairC: '#2b211c', capC: art.C.acc, capBand: '#ffffff',
  top: art.C.accDeep, sleeve: art.C.accDeep, bottom: '#2d3450', shoes: '#1f2433',
};
const WALK = 2.0;           // m/sn: tempolu kurye yürüyüşü
const STRIDE = (Math.PI * 2) / 1.2;
const BAR_UP = 1.45;
const TURN_R = 0.9;         // motosikletin dönüş yarıçapı (m)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => t * t * (3 - 2 * t);
const easeOut = (t) => 1 - (1 - t) ** 2.4;
const angDiff = (a, b) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};
const lerpXZ = (o, a, b, u) => { o.x = a.x + (b.x - a.x) * u; o.z = a.z + (b.z - a.z) * u; };

export function buildCourier(engine, kind, { display = false } = {}) {
  const dock = engine.layout.dock;
  const K = engine.layout.checkout;
  const group = new THREE.Group();
  group.name = 'courier';
  const veh = buildVehicle(kind, { siteName: engine.o.siteName, logoImg: engine.o.logoImg, aniso: engine.mobile ? 2 : 4 });
  group.add(veh.group);
  const S = veh.spots;
  const H0 = veh.forward ? -Math.PI / 2 : Math.PI / 2; // önden gelen -x'e, geri geri gelen +x'e bakar
  const fmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 });
  const f = buildFigure(SPEC, fmat);
  f.mesh.scale.setScalar(SPEC.scale);
  f.mesh.frustumCulled = false;
  f.mesh.raycast = () => {};
  f.mesh.visible = false;
  group.add(f.mesh);
  const fshTex = canvasTex(blobCanvas(), { mip: false });
  const fshMat = new THREE.MeshBasicMaterial({ map: fshTex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const fsh = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.68).rotateX(-Math.PI / 2), fshMat);
  fsh.renderOrder = 1;
  fsh.raycast = () => {};
  fsh.visible = false;
  group.add(fsh);

  const pose = { phase: 0, walk: 0, lean: 0, twist: 0, headYaw: 0, headPitch: 0, headRoll: 0, blink: false, mouth: 0, heldL: 0, heldR: 0, fill: 0, reach: 0, reachSide: 'L', reachA: 1.2, wave: 0, waveSide: 'R', t: 0, sway: 0 };
  const V = { x: 0, z: 0, h: H0, speed: 0, settle: 0, blink: false, solid: null, cab: 0, load: 0, wps: [] };
  const C = { x: 0, z: 0, r: 0, path: [], walk: 0, phase: 0, carry: 0, blinkIn: 2, blinkT: 0, on: false, ride: false, from: null, walking: false, thud: false, honk: false };
  let step = 'off';
  let t = 0;
  let clock = 0;
  let bag = null;
  let bagFrom = null;
  let bagS = 1;
  let bar = 0;
  let barTo = 0;
  let revT = 0;
  const v3 = new THREE.Vector3();

  const park = () => dock.park;
  // Aracın yerel noktası → dünya (ileri yerel +z; V.h: aracın dünyadaki yönü)
  const vw = (lx, lz) => {
    const c = Math.cos(V.h);
    const s = Math.sin(V.h);
    return { x: V.x + lx * c + lz * s, z: V.z - lx * s + lz * c };
  };
  const vAng = ([dx, dz]) => { const p = vw(dx, dz); return Math.atan2(p.x - V.x, p.z - V.z); };
  const angTo = (p) => Math.atan2(p.x - C.x, p.z - C.z);
  const near = () => Math.hypot(V.x - engine.pos.x, V.z - engine.pos.y) < 22;
  const play = (name) => { if (name && near()) engine.sound?.play(name); };

  function setSolid(on) {
    const arr = engine.solids;
    if (V.solid) { const i = arr.indexOf(V.solid); if (i >= 0) arr.splice(i, 1); V.solid = null; }
    if (on) {
      V.solid = { x0: V.x - veh.len / 2, x1: V.x + veh.len / 2, z0: V.z - veh.w / 2, z1: V.z + veh.w / 2, kind: 'van' };
      arr.push(V.solid);
    }
  }

  /** Kasada kese kâğıdını alacağı yer: kasiyerin yanında, tezgâhın arkası; yolu olan ilk aday */
  function pickSpot(from) {
    const cands = [[1.3, 0.95], [1.5, 1.2], [1.1, 1.3], [1.75, 0.7], [1.6, -0.85]];
    for (const [dx, dz] of cands) {
      const x = K.x + dx;
      const z = K.z + dz;
      const p = engine.nav?.find(from.x, from.z, x, z);
      if (p && p.length) return { x, z, path: p };
    }
    return null;
  }

  function walkPath(dt) {
    let left = WALK * dt;
    while (left > 0 && C.path.length) {
      const p = C.path[0];
      const dx = p.x - C.x;
      const dz = p.z - C.z;
      const d = Math.hypot(dx, dz);
      if (d < 1e-3) { C.path.shift(); continue; }
      const st = Math.min(left, d);
      C.x += (dx / d) * st;
      C.z += (dz / d) * st;
      C.r += angDiff(C.r, Math.atan2(dx, dz)) * Math.min(1, dt * 10);
      left -= st;
      if (st >= d) C.path.shift();
    }
  }

  const faceTo = (a, dt, k = 7) => { C.r += angDiff(C.r, a) * Math.min(1, dt * k); };
  const go = (s) => { step = s; t = 0; };
  const pathTo = (p) => {
    const path = engine.nav?.find(C.x, C.z, p.x, p.z);
    return path && path.length ? path.slice() : [p];
  };
  const seatAt = () => vw(veh.ride.seat[0], veh.ride.seat[2]);

  /** Elindeki torbanın yeri: kucağında, göğsünün önünde */
  function carryAt(out) {
    const s = SPEC.scale;
    return out.set(C.x + Math.sin(C.r) * 0.3 * s, 0.76 * s, C.z + Math.cos(C.r) * 0.3 * s);
  }

  function placeVehicle() {
    veh.group.position.set(V.x, 0, V.z);
    veh.group.rotation.y = V.h;
  }

  /** Stüdyo ve önizleme: araç park yerinde, kapılar kapalı */
  function showParked() {
    if (!dock) return;
    const P = park();
    V.h = H0;
    V.x = P.x;
    V.z = P.z;
    veh.doors(0, 0);
    placeVehicle();
    veh.group.visible = true;
  }

  function ready() { return !display && step === 'off' && !!dock && !!engine.world?.barrier && !engine.reduced; }

  /** Kasadaki kese kâğıdını kurye alır (sahneye taşınır, kasa gösterisi bitse de kalır); olmazsa false */
  function take(g) {
    if (!ready() || !g) return false;
    bag = g;
    group.attach(bag);
    bagS = bag.scale.x;
    V.h = H0;
    V.x = dock.x1 + (veh.forward ? 10 : 6) + veh.len / 2;
    V.z = park().z;
    V.speed = 0;
    V.cab = 0;
    V.load = 0;
    veh.doors(0, 0);
    placeVehicle();
    veh.group.visible = true;
    C.carry = 0;
    // Motosiklette kurye baştan üstünde
    if (veh.ride) { C.on = true; C.ride = true; C.r = V.h; }
    barTo = 1;
    revT = 0.2;
    go('arrive');
    return true;
  }

  function hideCourier() {
    C.on = false;
    C.ride = false;
    f.mesh.visible = false;
    fsh.visible = false;
  }

  function finishAll() {
    hideCourier();
    veh.group.visible = false;
    setSolid(false);
    barTo = 0;
    if (bag) { engine.disposeTree(bag); bag = null; }
    C.from = null;
    C.walking = false;
    step = 'off';
  }

  /** Motosiklet park yerinden döner: önce meydana doğru kavis, sonra yola */
  function leaveWaypoints(P) {
    return [
      { x: P.x - 1.5, z: P.z + 0.9 }, { x: P.x - 0.5, z: P.z + 2.0 }, { x: P.x + 1.6, z: P.z + 1.7 },
      { x: dock.x0 - 1.4, z: P.z }, { x: dock.x1 + 120, z: P.z },
    ];
  }

  function leave(P) {
    C.thud = false;
    C.honk = false;
    C.from = null;
    setSolid(false);
    barTo = 1;
    V.speed = 0;
    V.wps = veh.forward ? leaveWaypoints(P) : [];
    go('leave');
  }

  function update(dt) {
    clock += dt;
    // Bariyer: kol yavaşça kalkar, iner
    if (bar !== barTo) {
      bar = barTo > bar ? Math.min(barTo, bar + dt / 1.1) : Math.max(barTo, bar - dt / 1.3);
      const arm = engine.world?.barrier?.arm;
      if (arm) arm.rotation.x = ease(bar) * BAR_UP;
    }
    if (step === 'off') return;
    t += dt;
    const P = park();
    const x0 = V.x;
    const z0 = V.z;

    if (step === 'arrive') {
      // Geri geri (bip bip) ya da önden gelir, park yerinde durur
      const T = veh.forward ? 4.2 : 5.4;
      const xs = dock.x1 + (veh.forward ? 10 : 6) + veh.len / 2;
      const u = clamp((t - 0.35) / T, 0, 1);
      V.x = xs + (P.x - xs) * easeOut(u);
      revT -= dt;
      if (revT <= 0 && u < 1 && veh.sounds.arrive) { revT = 0.9; play(veh.sounds.arrive); }
      if (V.x + veh.len / 2 < dock.x0 - 0.4) barTo = 0;
      if (u >= 1) { V.settle = 1; setSolid(true); V.blink = true; go('out'); }
    } else if (step === 'out') {
      // Vanda şoför kapısı açılır, kurye iner; motosikletten yana adım atar; sonra mağazaya yürür
      if (veh.ride) {
        if (!C.from) { C.ride = false; C.from = seatAt(); }
        if (!C.walking) lerpXZ(C, C.from, vw(...S.cab), ease(clamp(t / 0.45, 0, 1)));
      } else {
        V.cab = clamp(t / 0.45, 0, 1) * (t < 1.0 ? 1 : clamp(1 - (t - 1.0) / 0.35, 0, 1));
        if (t >= 0.38 && !C.on) {
          const p = vw(...S.cab);
          const b = vw(...S.board);
          C.x = p.x; C.z = p.z; C.r = Math.atan2(p.x - b.x, p.z - b.z); C.on = true; C.walk = 0;
        }
        if (t >= 1.35 && !C.thud) { C.thud = true; play('thud'); }
      }
      if (C.on && !C.walking && t >= (veh.ride ? 0.5 : 0.55)) {
        const d = vw(...S.step);
        const spot = pickSpot(d);
        if (!spot) { finishAll(); return; }
        C.path = [d, ...spot.path];
        C.walking = true;
      }
      if (C.walking) {
        walkPath(dt);
        if (!C.path.length && t > 1.4) { C.thud = false; C.from = null; C.walking = false; go('pick'); }
      }
    } else if (step === 'pick') {
      // Kese kâğıdına döner, alır, kucaklar
      if (bag) faceTo(angTo(bag.position), dt);
      if (t >= 0.25 && bag && !bagFrom) { bagFrom = bag.position.clone(); play('pick'); }
      if (bagFrom && bag) {
        const u = clamp((t - 0.25) / 0.55, 0, 1);
        carryAt(v3);
        bag.position.lerpVectors(bagFrom, v3, ease(u));
        bag.position.y += Math.sin(Math.PI * u) * 0.16;
        bag.rotation.y += angDiff(bag.rotation.y, C.r) * Math.min(1, dt * 6);
        C.carry = ease(clamp((t - 0.2) / 0.4, 0, 1));
      }
      if (t >= 1.05) {
        bagFrom = null;
        C.path = pathTo(vw(...S.load));
        go('back');
      }
    } else if (step === 'back') {
      walkPath(dt);
      if (!C.path.length) go('load');
    } else if (step === 'load') {
      // Yük kapısı (sürgü, kepenk, kutu kapağı) açılır, torba içeri, kapanır
      faceTo(vAng(S.face), dt);
      V.load = t < 2.0 ? clamp((t - 0.15) / 0.7, 0, 1) : clamp(1 - (t - 2.0) / 0.55, 0, 1);
      if (t >= 0.85 && bag && !bagFrom) bagFrom = bag.position.clone();
      if (bagFrom && bag) {
        const u = clamp((t - 0.85) / 0.6, 0, 1);
        const [lx, ly, lz] = S.into;
        const inV = vw(lx, lz);
        v3.set(inV.x, ly, inV.z);
        bag.position.lerpVectors(bagFrom, v3, ease(u));
        bag.position.y += Math.sin(Math.PI * u) * 0.12;
        bag.scale.setScalar(bagS * (1 + (S.bagScale - 1) * ease(u)));
        C.carry = 1 - ease(u);
        if (u >= 1 && bag.visible) { bag.visible = false; play('drop'); }
      }
      if (t >= 2.45 && !C.thud) { C.thud = true; play(veh.ride ? null : 'thud'); }
      if (t >= 2.7) {
        C.thud = false;
        bagFrom = null;
        C.path = pathTo(vw(...S.step));
        go('toCab');
      }
    } else if (step === 'toCab') {
      walkPath(dt);
      if (!C.path.length) go('board');
    } else if (step === 'board') {
      // Biner (vanda kapı kapanır, kurye görünmez; motosiklette selede kalır), korna, yola çıkar
      if (veh.ride) {
        faceTo(V.h, dt);
        if (!C.from) C.from = { x: C.x, z: C.z };
        const u = ease(clamp(t / 0.5, 0, 1));
        lerpXZ(C, C.from, seatAt(), u);
        if (u >= 1) C.ride = true;
        if (t >= 0.8 && !C.honk) { C.honk = true; V.blink = false; play(veh.sounds.horn); }
        if (t >= 1.3) leave(P);
      } else {
        const b = vw(...S.board);
        faceTo(angTo(b), dt);
        V.cab = t < 0.9 ? clamp(t / 0.4, 0, 1) : clamp(1 - (t - 0.9) / 0.3, 0, 1);
        if (t >= 0.45 && t < 0.85) lerpXZ(C, C, b, Math.min(1, (t - 0.45) / 0.4));
        if (t >= 0.8 && C.on) hideCourier();
        if (t >= 1.2 && !C.thud) { C.thud = true; play('thud'); }
        if (t >= 1.75 && !C.honk) { C.honk = true; V.blink = false; play(veh.sounds.horn); }
        if (t >= 2.2) leave(P);
      }
    } else if (step === 'leave') {
      if (veh.forward) {
        // Kavisle döner: yönü hedef noktaya, en fazla TURN_R yarıçapıyla çevirir
        const wp = V.wps[0];
        const vmax = V.wps.length > 2 ? 2.6 : 7.5;
        if (t > 0.2) V.speed = Math.min(vmax, V.speed + dt * 2.4);
        const k = (V.speed / TURN_R) * dt;
        V.h += clamp(angDiff(V.h, Math.atan2(wp.x - V.x, wp.z - V.z)), -k, k);
        V.x += Math.sin(V.h) * V.speed * dt;
        V.z += Math.cos(V.h) * V.speed * dt;
        if (V.wps.length > 1 && Math.hypot(wp.x - V.x, wp.z - V.z) < 0.6) V.wps.shift();
      } else {
        if (t > 0.6) V.speed = Math.min(7.5, V.speed + dt * 2.3);
        V.x += V.speed * dt;
      }
      if (V.x - veh.len / 2 > dock.x1 + 0.6) barTo = 0;
      if (V.x > dock.x1 + 95) { finishAll(); return; }
    }

    // Araç: konum, tekerler (ileri gidilen yol kadar), durunca hafif yaylanma, dörtlüler, kapılar
    placeVehicle();
    const fwd = (V.x - x0) * Math.sin(V.h) + (V.z - z0) * Math.cos(V.h);
    veh.wheels.forEach(w => { w.rotation.x += fwd / veh.wheelR; });
    V.settle = Math.max(0, V.settle - dt * 1.8);
    veh.body.rotation.x = Math.sin(V.settle * 14) * 0.012 * V.settle;
    const on = V.blink && Math.sin(clock * Math.PI * 2 * 1.4) > 0;
    veh.blinkMat.color.set(on ? 0xffb347 : 0x8a5a2e);
    veh.doors(V.cab, V.load);

    // Kurye: yürüyüş, kucakta torba; motosiklette selede oturur
    if (!C.on) return;
    if (C.ride) {
      const p = seatAt();
      C.x = p.x;
      C.z = p.z;
      C.r = V.h;
    }
    const moving = C.walking || step === 'back' || step === 'toCab';
    const speed = moving && C.path.length ? WALK : 0;
    C.walk += (clamp(speed / 1.6, 0, 1) - C.walk) * Math.min(1, dt * 8);
    C.phase += speed * STRIDE * dt;
    C.blinkIn -= dt;
    if (C.blinkIn <= 0) { C.blinkT = 0.14; C.blinkIn = 2.2 + Math.random() * 3; }
    C.blinkT = Math.max(0, C.blinkT - dt);
    f.mesh.visible = true;
    fsh.visible = !C.ride;
    f.mesh.position.set(C.x, C.ride ? veh.ride.seat[1] : 0, C.z);
    f.mesh.rotation.y = C.r;
    fsh.position.set(C.x, 0.006, C.z);
    Object.assign(pose, { phase: C.phase, walk: C.ride ? 0 : C.walk, blink: C.blinkT > 0, t: clock, lean: C.ride ? 0.12 : C.carry * 0.06 });
    poseFigure(f, pose);
    if (C.ride) {
      // Oturuş: bacaklar öne ve aşağı (ayaklar basamakta), kollar gidona
      f.bones[BN.legL].rotation.x = -0.8;
      f.bones[BN.legR].rotation.x = -0.8;
      for (const [bn, sg] of [[BN.armL, 1], [BN.armR, -1]]) f.bones[bn].rotation.set(-1.25, 0, sg * 0.22);
    } else if (C.carry > 0) {
      // İki kolla kucaklar: kollar öne, biraz içeri
      for (const [bn, sg] of [[BN.armL, 1], [BN.armR, -1]]) {
        const a = f.bones[bn].rotation;
        a.x += (-1.0 - a.x) * C.carry;
        a.z += (-sg * 0.16 - a.z) * C.carry;
      }
    }
    if (bag && C.carry > 0.99 && !bagFrom) {
      carryAt(bag.position);
      bag.position.y += Math.abs(Math.sin(C.phase)) * 0.012 * C.walk;
      bag.rotation.y = C.r;
    }
  }

  /** Kapı açılsın diye: kurye kapıya yakın mı */
  function nearFn(fn) { return C.on && fn(C.x, C.z); }

  function reset() {
    if (step !== 'off') finishAll();
    if (display) showParked();
    bar = 0;
    barTo = 0;
  }

  function dispose() {
    if (step !== 'off') finishAll();
    setSolid(false);
    veh.dispose();
    group.remove(f.mesh, fsh);
    f.mesh.geometry.dispose();
    f.mesh.skeleton?.dispose();
    fmat.dispose();
    fsh.geometry.dispose();
    fshMat.dispose();
    fshTex.dispose();
    group.removeFromParent();
  }

  if (display) showParked();

  return {
    group, kind, ready, take, update, near: nearFn, reset, dispose,
    get busy() { return step !== 'off'; },
    get state() { return { step, van: V.x, x: C.x, z: C.z, on: C.on, h: V.h }; },
  };
}
