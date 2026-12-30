import * as THREE from 'three';
import { DIM } from './layout';
import { buildFigure, poseFigure, BN } from './crowdFigures';

/*
 * Kapının solundaki karşılayıcı (Yılbaşında Noel Baba, bayramlarda bayrak sallayan ya da şeker ikram eden).
 * Oyuncu yaklaştıkça ona döner, başıyla izler; 7,5 metreye girince selam verir: balon, ses, el sallama.
 * Balon, müşteri balonlarıyla aynı görünümde (.s3-crowd > .s3-say). Elindeki nesne ve kol duruşu temanın işi (o.hold).
 */

export const GREETER = { x: -(DIM.DOOR_W / 2 + 1.35), z: 1.3 };
export const greeterSolid = () => ({ x0: GREETER.x - 0.95, x1: GREETER.x + 0.36, z0: GREETER.z - 0.4, z1: GREETER.z + 0.38, kind: 'person' });

const _v = new THREE.Vector3();
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const angDiff = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * e: StoreEngine. o: {
 *   spec: figür (crowdFigures), mat: malzeme, scale,
 *   line(leaving, n) → [kalın, devamı]: selam sözü (n: kaçıncı selam),
 *   sound: selamda çalınan ses, laugh: girerken güler mi, waveSide: selamda sallanan el ('L' | 'R'),
 *   hold(f, t, S): poz sonrası kol ve eldeki nesne (isteğe bağlı)
 * }
 * Dönen: { f, mesh, update(dt, t), dispose() }
 */
export function makeGreeter(e, { spec, mat, scale = 1, line, sound = null, laugh = true, waveSide = 'L', hold = null }) {
  const { mobile, reduced } = e;
  const f = buildFigure(spec, mat);
  f.mesh.scale.setScalar(scale);
  f.mesh.position.set(GREETER.x, 0, GREETER.z);
  f.mesh.frustumCulled = false;
  const baseYaw = Math.atan2(0 - GREETER.x, 7 - GREETER.z);

  const host = e.canvas.parentElement;
  const layer = host && !e.edit && !e.watching ? document.createElement('div') : null; // Canlı Pano'da balon yok
  let bub = null;
  if (layer) {
    layer.className = 's3-crowd';
    layer.setAttribute('aria-hidden', 'true');
    const el = document.createElement('div');
    el.className = 's3-say';
    const inn = document.createElement('div');
    inn.className = 's3-say-in';
    el.appendChild(inn);
    layer.appendChild(el);
    host.appendChild(layer);
    bub = { el, inn, until: 0, w: 0, h: 0 };
  }
  const S = { yaw: baseYaw, head: 0, pitch: 0, wave: 0, laugh: 0, talk: 0, cool: 1.2, blink: 0, blinkIn: 2, greeted: 0 };
  const pose = { phase: 0, walk: 0, lean: 0, twist: 0, headYaw: 0, headPitch: 0, headRoll: 0, blink: false, mouth: 0, heldL: 0, heldR: 0, fill: 0, reach: 0, reachSide: 'L', reachA: 1.2, wave: 0, waveSide, t: 0, sway: 0 };

  const greet = (t) => {
    const leaving = Math.cos(e.yaw) < -0.2; // dışarı bakıyor: mağazadan çıkıyor
    S.greeted++;
    S.wave = 2.2;
    S.laugh = leaving || !laugh ? 0 : 1.3;
    S.talk = 1.5;
    if (sound) e.sound?.play(sound);
    if (!bub) return;
    const [big, rest] = line(leaving, S.greeted);
    const b = document.createElement('b');
    b.textContent = big;
    bub.inn.replaceChildren(b, rest ? ` ${rest}` : '');
    bub.until = t + 4.2;
    bub.w = 0;
  };
  const place = (t, d) => {
    if (!bub) return;
    const busy = e.mode === 'kasa' || e.paused || e.mode === 'edit';
    if (busy || t > bub.until || d > 16) { bub.el.classList.remove('is-on'); return; }
    const W = e.canvas.clientWidth;
    const H = e.canvas.clientHeight;
    _v.set(GREETER.x, f.top * scale + 0.1, GREETER.z).project(e.camera);
    if (_v.z > 1 || _v.z < -1) { bub.el.classList.remove('is-on'); return; }
    if (!bub.w) { bub.w = bub.inn.offsetWidth; bub.h = bub.inn.offsetHeight + 8; }
    const x = clamp((_v.x * 0.5 + 0.5) * W, bub.w / 2 + 8, W - bub.w / 2 - 8);
    const y = clamp((-_v.y * 0.5 + 0.5) * H, (mobile ? 126 : 76) + bub.h, H - 40);
    bub.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    bub.el.classList.add('is-on');
  };

  const update = (dt, t) => {
    const dx = e.pos.x - GREETER.x;
    const dz = e.pos.y - GREETER.z;
    const d = Math.hypot(dx, dz);
    const near = !e.edit && !e.watching && d < 10 && e.pos.y > 0.2;
    if (d > 40 && !near) { if (bub) bub.el.classList.remove('is-on'); return; }
    const want = near ? Math.atan2(dx, dz) : baseYaw;
    const tgt = baseYaw + clamp(angDiff(want - baseYaw), -0.6, 0.6);
    S.yaw += angDiff(tgt - S.yaw) * Math.min(1, dt * 2);
    const hd = near ? clamp(angDiff(want - S.yaw), -0.85, 0.85) : (reduced ? 0 : Math.sin(t * 0.45) * 0.3);
    S.head += (hd - S.head) * Math.min(1, dt * 4);
    const hp = near ? clamp(-Math.atan2(DIM.EYE - 1.6 * scale, Math.max(1, d)), -0.2, 0.25) : 0.05;
    S.pitch += (hp - S.pitch) * Math.min(1, dt * 3);
    S.cool -= dt;
    if (near && d < 7.5 && S.cool <= 0 && e.mode !== 'kasa') { greet(t); S.cool = 24; }
    S.wave = Math.max(0, S.wave - dt);
    S.laugh = Math.max(0, S.laugh - dt);
    S.talk = Math.max(0, S.talk - dt);
    S.blinkIn -= dt;
    if (S.blinkIn <= 0) { S.blink = 0.14; S.blinkIn = 2.4 + Math.random() * 3; }
    S.blink = Math.max(0, S.blink - dt);
    const lk = reduced ? 0 : Math.min(1, S.laugh * 3);
    const wk = S.wave > 0 ? Math.min(1, Math.min(S.wave * 3, (2.2 - S.wave) * 4)) : 0;
    Object.assign(pose, {
      lean: -0.05 * lk, headYaw: S.head, headPitch: S.pitch - 0.14 * lk, headRoll: reduced ? 0 : Math.sin(t * 0.9) * 0.04,
      blink: S.blink > 0, mouth: S.talk > 0 ? 0.35 + 0.35 * Math.sin(t * 17) : 0, wave: reduced ? 0 : wk, t,
      sway: reduced ? 0 : Math.sin(t * 1.2) * 0.03,
    });
    poseFigure(f, pose);
    f.bones[BN.hips].position.y += Math.abs(Math.sin(t * 11)) * 0.022 * lk;
    hold?.(f, t, S);
    f.mesh.rotation.y = S.yaw;
    place(t, d);
  };

  return { f, mesh: f.mesh, update, dispose: () => layer?.remove() };
}
