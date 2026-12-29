import * as THREE from 'three';
import { canvasTex } from './world';
import { makeCanvas } from './art';

/*
 * Süs modüllerinin ortak araçları (xmas.js, bayram.js): köşe renkli birleştirilebilir gövdeler, tohumlu rastgele,
 * yanıp sönen ampuller (örnekli küreler + tek parçacık bulutu ışıltı).
 */

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

/** Ölçek → dönüş → konum */
export function at(g, x = 0, y = 0, z = 0, r = [0, 0, 0], s = [1, 1, 1]) {
  _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(r[0], r[1], r[2])), _s.set(s[0], s[1], s[2]));
  return g.applyMatrix4(_m);
}

/** Köşe rengi: yalnız konum, normal, renk kalır (birleştirmede öznitelikler aynı olsun) */
export function tint(g, color) {
  const geo = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const n = geo.attributes.position.count;
  _c.set(color);
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

export const cyl = (r0, r1, h, seg = 12) => new THREE.CylinderGeometry(r0, r1, h, seg);
export const sph = (r, w = 10, h = 8) => new THREE.SphereGeometry(r, w, h);
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const vmat = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0, ...o });

export function seeded(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Hale dokusu (ampullerin ışıltısı) */
export function haloTex() {
  const c = makeCanvas(64, 64);
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return canvasTex(c, { mip: false, once: true });
}

/**
 * Yanıp sönen ampuller: örnekli küçük küreler ve çevrelerinde ışıltı (tek parçacık bulutu).
 * list: [{ x, y, z, c }]; dönen: { group, update(dt, t) }
 */
export function bulbs(list, { r = 0.026, halo = 0.2, reduced = false, chase = false } = {}) {
  const group = new THREE.Group();
  if (!list.length) return { group, update() {} };
  const geo = sph(r, 8, 6);
  geo.scale(1, 1.25, 1);
  const inst = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ toneMapped: false }), list.length);
  const pos = new Float32Array(list.length * 3);
  const col = new Float32Array(list.length * 3);
  const base = list.map((b, i) => {
    inst.setMatrixAt(i, _m.makeTranslation(b.x, b.y, b.z));
    inst.setColorAt(i, _c.set(b.c));
    pos.set([b.x, b.y, b.z], i * 3);
    const c = new THREE.Color(b.c);
    col.set([c.r, c.g, c.b], i * 3);
    return c;
  });
  inst.instanceMatrix.needsUpdate = true;
  inst.computeBoundingSphere();
  inst.raycast = () => {};
  group.add(inst);
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  pg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pts = new THREE.Points(pg, new THREE.PointsMaterial({ size: halo, map: haloTex(), vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  pts.raycast = () => {};
  group.add(pts);
  let acc = 1;
  const update = (dt, t) => {
    if (reduced) return;
    acc += dt;
    if (acc < 0.08) return;
    acc = 0;
    for (let i = 0; i < base.length; i++) {
      const k = chase
        ? 0.5 + 0.5 * Math.max(0, Math.sin(t * 2.2 - i * 0.55))
        : 0.6 + 0.4 * (0.5 + 0.5 * Math.sin(t * (1.1 + (i % 5) * 0.33) + i * 2.17));
      _c.copy(base[i]).multiplyScalar(k);
      inst.setColorAt(i, _c);
      col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
    }
    inst.instanceColor.needsUpdate = true;
    pg.attributes.color.needsUpdate = true;
  };
  return { group, update };
}
