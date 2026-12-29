import * as THREE from 'three';
import { buildFigure, poseFigure, BN } from './crowdFigures';
import { BPM, DANCE_TOTAL, dancePose } from './danceMoves';
import { rayFree } from './nav';
import { canvasTex } from './world';
import { peerWear } from './xmas';
import { specOf, blobCanvas } from './peers';

/*
 * Dans (O tuşu): kamera kişinin arkasına çekilir, kişi kendi bedenini görür. Beden dönüp kameraya bakar,
 * rastgele seçilen komik danslardan birini yapar, "ta-da" ile biter; kamera göze döner, her şey eski haline gelir.
 * Hareketler danceMoves.js'te; aynı pozlar Canlı Mağazada öteki müşterilerin bedeninde de oynar.
 */

const IN_S = 0.75;                 // kamera arkaya çekilir
const TURN_AT = 0.2;
const TURN_S = 0.6;                // beden kameraya döner
const OUT_S = 0.7;                 // kamera göze döner
const CAM_H = 1.85;
const LOOK_Y = 1.02;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (x) => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };
const lerp = (a, b, k) => a + (b - a) * k;

/* ---------- Kendi dansın: beden, kamera, müzik ---------- */

export default class DanceShow {
  /**
   * engine: StoreEngine (body, camera, solids, pos, yaw, pitch, xmas, sound, reduced, o.room)
   * idx: dans; onEnd(): bitince (kamera göze döndükten sonra)
   */
  constructor(engine, idx, { onEnd } = {}) {
    this.e = engine;
    this.idx = idx;
    this.onEnd = onEnd;
    this.t = 0;
    this.ending = -1; // erken bitirme: kameranın dönüşü başladığı an
    this.pitch0 = engine.pitch;
    const g = engine.o.room?.g ?? ((Math.random() * 256) | 0);
    const sp = { ...specOf(g), item: null };
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74, metalness: 0 });
    this.f = buildFigure(engine.xmas ? { ...sp, wear: peerWear(sp.hair, g) } : sp, this.mat);
    this.f.mesh.rotation.y = Math.PI; // sırtı kameraya: kişinin baktığı yöne bakar
    this.f.mesh.frustumCulled = false;
    this.shTex = canvasTex(blobCanvas(), { mip: false });
    this.sh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.78, 0.66).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: this.shTex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
    );
    this.sh.position.y = 0.006;
    this.sh.renderOrder = 1;
    this.group = new THREE.Group();
    this.group.add(this.f.mesh, this.sh);
    engine.body.add(this.group);
    this.pose = { phase: 0, walk: 0, lean: 0, twist: 0, headYaw: 0, headPitch: 0, headRoll: 0, blink: false, mouth: 0, heldL: 0, heldR: 0, fill: 0, reach: 0, reachSide: 'L', reachA: 1.2, wave: 0, waveSide: 'L', t: 0, sway: 0 };
    this.blinkIn = 1.4;
    this.blink = 0;
    this.pickView();
    this.stopMusic = engine.sound?.groove?.({ at: TURN_AT + TURN_S - 0.1, beats: 8, bpm: BPM }) || null;
  }

  /** Kameranın duracağı yön ve uzaklık: arkada yer yoksa yana; raf ve duvara girmez */
  pickView() {
    const e = this.e;
    const tries = [0, 0.75, -0.75, 1.5, -1.5, 2.3, -2.3];
    let best = { o: 0, free: 0 };
    for (const o of tries) {
      const a = e.yaw + o;
      const free = rayFree(e.solids, e.pos.x, e.pos.y, Math.sin(a), Math.cos(a), 3.2);
      if (free > best.free + 0.25) best = { o, free };
      if (free >= 2.9) break;
    }
    this.o = best.o;
    this.dist = clamp(best.free - 0.4, 1.15, 2.7);
  }

  /** Hareket tuşu ya da başka bir iş: kamera hemen göze dönmeye başlar */
  end() {
    if (this.ending < 0) {
      this.ending = this.t;
      this.stopMusic?.();
      this.stopMusic = null;
    }
  }

  get done() { return this.ending >= 0 && this.t - this.ending >= OUT_S; }

  /** Dansın kaçıncı saniyesi (dönüşten önce eksi); seyirci buna göre alkışlar (crowd.js) */
  get danceT() { return this.t - (TURN_AT + TURN_S); }

  update(dt) {
    const e = this.e;
    this.t += dt;
    const t = this.t;
    const full = IN_S + 0.1;
    const danceAt = TURN_AT + TURN_S;
    if (this.ending < 0 && t >= danceAt + DANCE_TOTAL) this.end();

    // Kamera: gözden kişinin arkasına (ya da yanına), dans boyunca yavaşça yay çizer
    const cIn = ease(t / IN_S);
    const cOut = this.ending >= 0 ? 1 - ease((t - this.ending) / OUT_S) : 1;
    const c = e.reduced ? (this.ending >= 0 ? 0 : 1) : Math.min(cIn, cOut); // azaltılmış hareket: kesme geçiş
    const drift = e.reduced ? 0 : 0.32 * Math.sin(clamp((t - full) / (DANCE_TOTAL + 0.6), 0, 1) * Math.PI - Math.PI / 2);
    const o = this.o + drift;
    const d = this.dist;
    const cam = e.camera;
    cam.position.set(Math.sin(o) * d * c, lerp(cam.position.y, CAM_H, c), Math.cos(o) * d * c);
    cam.rotation.y = o * c;
    cam.rotation.x = lerp(this.pitch0, -Math.atan2(CAM_H - LOOK_Y, d), c);

    // Beden: önce sırtı dönük, sonra küçük bir zıplamayla kameraya döner
    const turn = ease((t - TURN_AT) / TURN_S);
    this.f.mesh.rotation.y = lerp(Math.PI, this.o, turn);
    const p = this.pose;
    p.t = t;
    this.blinkIn -= dt;
    if (this.blinkIn <= 0) { this.blink = 0.14; this.blinkIn = 2 + Math.random() * 3; }
    this.blink = Math.max(0, this.blink - dt);
    p.blink = this.blink > 0;
    p.mouth = 0;
    poseFigure(this.f, p);
    const dt0 = t - danceAt;
    const k = e.reduced ? 0.6 : ease(dt0 / 0.25) * (this.ending >= 0 ? cOut : 1);
    dancePose(this.f, this.idx, clamp(dt0, 0, DANCE_TOTAL), k);
    if (turn > 0 && turn < 1) this.f.bones[BN.root].position.y += Math.sin(turn * Math.PI) * 0.08;
    // Kamera göze çok yaklaşınca beden gizlenir (kameranın içinden görünmesin)
    this.group.visible = d * c > 0.55;
  }

  dispose() {
    this.stopMusic?.();
    const e = this.e;
    e.body.remove(this.group);
    this.f.mesh.geometry.dispose();
    this.f.mesh.skeleton.dispose();
    this.mat.dispose();
    this.sh.geometry.dispose();
    this.sh.material.dispose();
    this.shTex.dispose();
    e.camera.position.set(0, e.camera.position.y, 0);
    e.camera.rotation.y = 0;
  }
}
