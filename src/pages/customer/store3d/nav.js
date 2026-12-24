import { DIM } from './layout';

/*
 * Yürüme: çarpışma ve yol bulma.
 *   Çarpışma: oyuncu bir daire; katı kutulardan (raf, duvar, kasa, saksı) dışarı itilir, duvar boyunca kayar.
 *   Yol bulma: zemin 0,35 m'lik ızgaraya bölünür, engeller oyuncunun yarıçapı kadar şişirilir; A* ile yol
 *   bulunur, sonra görüş hattıyla gereksiz köşeler atılır (yerdeki yol tarifi çizgisi düz ve temiz akar).
 */
export const RADIUS = 0.32;

export function collide(solids, x, z, r = RADIUS) {
  let px = x;
  let pz = z;
  for (let pass = 0; pass < 2; pass++) {
    for (const s of solids) {
      if (px < s.x0 - r || px > s.x1 + r || pz < s.z0 - r || pz > s.z1 + r) continue;
      const cx = Math.max(s.x0, Math.min(px, s.x1));
      const cz = Math.max(s.z0, Math.min(pz, s.z1));
      const dx = px - cx;
      const dz = pz - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        px = cx + (dx / d) * r;
        pz = cz + (dz / d) * r;
      } else {
        // Merkez kutunun içinde: en yakın kenardan çıkar
        const opts = [[s.x0 - r - px, 0], [s.x1 + r - px, 0], [0, s.z0 - r - pz], [0, s.z1 + r - pz]];
        opts.sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1]));
        px += opts[0][0];
        pz += opts[0][1];
      }
    }
  }
  return [px, pz];
}

/** (x,z)'den (dx,dz) yönünde ilk katı kutuya uzaklık (en çok max); araba rafa girmesin diye */
export function rayFree(solids, x, z, dx, dz, max) {
  let best = max;
  for (const s of solids) {
    let t0 = 0;
    let t1 = best;
    if (Math.abs(dx) < 1e-9) { if (x < s.x0 || x > s.x1) continue; } else {
      let a = (s.x0 - x) / dx;
      let b = (s.x1 - x) / dx;
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    }
    if (Math.abs(dz) < 1e-9) { if (z < s.z0 || z > s.z1) continue; } else {
      let a = (s.z0 - z) / dz;
      let b = (s.z1 - z) / dz;
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    }
    if (t0 <= t1 && t0 < best) best = t0;
  }
  return best;
}

class Heap {
  constructor(score) { this.a = []; this.score = score; }
  get size() { return this.a.length; }
  push(v) {
    const a = this.a;
    a.push(v);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.score[a[p]] <= this.score[a[i]]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && this.score[a[l]] < this.score[a[m]]) m = l;
        if (r < a.length && this.score[a[r]] < this.score[a[m]]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

export function buildNav(layout, cell = 0.35) {
  const { bounds, plaza, solids } = layout;
  const { DOOR_W } = DIM;
  const ox = Math.min(bounds.minX, plaza.x0) - 1;
  const oz = bounds.minZ - 1;
  const w = Math.ceil((Math.max(bounds.maxX, plaza.x1) + 1 - ox) / cell);
  const h = Math.ceil((plaza.z1 + 1 - oz) / cell);
  const blocked = new Uint8Array(w * h);
  const r = RADIUS + 0.04;

  for (let gz = 0; gz < h; gz++) {
    for (let gx = 0; gx < w; gx++) {
      const x = ox + (gx + 0.5) * cell;
      const z = oz + (gz + 0.5) * cell;
      const inside = x > bounds.minX && x < bounds.maxX && z > bounds.minZ && z < 0;
      const outside = x > plaza.x0 && x < plaza.x1 && z > 0.3 && z < plaza.z1;
      const door = Math.abs(x) < DOOR_W / 2 && z >= -0.01 && z <= 0.31;
      let free = inside || outside || door;
      if (free) {
        for (const s of solids) {
          if (x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r) { free = false; break; }
        }
      }
      if (!free) blocked[gz * w + gx] = 1;
    }
  }

  const toCell = (x, z) => [Math.floor((x - ox) / cell), Math.floor((z - oz) / cell)];
  const ok = (gx, gz) => gx >= 0 && gz >= 0 && gx < w && gz < h && !blocked[gz * w + gx];
  const center = (gx, gz) => ({ x: ox + (gx + 0.5) * cell, z: oz + (gz + 0.5) * cell });

  // En yakın boş göz (hedef rafın içine düştüyse koridora çekilir)
  const nearestFree = (gx, gz) => {
    if (ok(gx, gz)) return [gx, gz];
    for (let rad = 1; rad < 40; rad++) {
      let best = null;
      let bd = Infinity;
      for (let dz = -rad; dz <= rad; dz++) {
        for (let dx = -rad; dx <= rad; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== rad || !ok(gx + dx, gz + dz)) continue;
          const d = dx * dx + dz * dz;
          if (d < bd) { bd = d; best = [gx + dx, gz + dz]; }
        }
      }
      if (best) return best;
    }
    return null;
  };

  const los = (a, b) => {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    const steps = Math.ceil(len / (cell * 0.5));
    for (let i = 1; i < steps; i++) {
      const [gx, gz] = toCell(a.x + (dx * i) / steps, a.z + (dz * i) / steps);
      if (!ok(gx, gz)) return false;
    }
    return true;
  };

  const g = new Float32Array(w * h);
  const f = new Float32Array(w * h);
  const from = new Int32Array(w * h);
  const stamp = new Uint32Array(w * h);
  let run = 0;
  const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];

  /** a → b yolu: [{x, z}, ...] (ilk nokta a'nın kendisi değil, ilk dönüş noktası) ya da null */
  const find = (ax, az, bx, bz) => {
    const s = nearestFree(...toCell(ax, az));
    const t = nearestFree(...toCell(bx, bz));
    if (!s || !t) return null;
    run += 1;
    const si = s[1] * w + s[0];
    const ti = t[1] * w + t[0];
    const hfn = (i) => {
      const dx = Math.abs((i % w) - t[0]);
      const dz = Math.abs(Math.floor(i / w) - t[1]);
      return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
    };
    stamp[si] = run; g[si] = 0; f[si] = hfn(si); from[si] = -1;
    const heap = new Heap(f);
    heap.push(si);
    const closed = new Set();
    let found = false;
    while (heap.size) {
      const cur = heap.pop();
      if (cur === ti) { found = true; break; }
      if (closed.has(cur)) continue;
      closed.add(cur);
      const cx = cur % w;
      const cz = Math.floor(cur / w);
      for (const [dx, dz, cost] of DIRS) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (!ok(nx, nz)) continue;
        if (dx && dz && (!ok(cx + dx, cz) || !ok(cx, cz + dz))) continue;  // köşeden kesme
        const ni = nz * w + nx;
        const ng = g[cur] + cost;
        if (stamp[ni] === run && ng >= g[ni]) continue;
        stamp[ni] = run; g[ni] = ng; f[ni] = ng + hfn(ni); from[ni] = cur;
        heap.push(ni);
      }
    }
    if (!found) return null;
    const raw = [];
    for (let i = ti; i !== -1; i = from[i]) raw.unshift(center(i % w, Math.floor(i / w)));
    raw[raw.length - 1] = ok(...toCell(bx, bz)) ? { x: bx, z: bz } : raw[raw.length - 1];
    // Görüş hattıyla sadeleştir
    const out = [];
    let anchor = { x: ax, z: az };
    let i = 0;
    while (i < raw.length) {
      let j = raw.length - 1;
      while (j > i && !los(anchor, raw[j])) j -= 1;
      out.push(raw[j]);
      anchor = raw[j];
      i = j + 1;
    }
    return out;
  };

  return { find, cell, ox, oz, w, h, blocked };
}
