import * as THREE from 'three';
import { DIM } from './layout';

/*
 * Raftaki ürünlerin 3B paketleri. Her ürün, fotoğrafının siluetinden çıkarılan bir gövdedir:
 *   - Biçim: yuvarlak (şişe, teneke, kavanoz), kutu ya da poşet. Önce ada bakılır (LT, TENEKE, POŞET, KUTU…),
 *     sonra fotoğrafın silueti (boyunlu mu, dikdörtgen mi) son kararı verir.
 *   - Gövde, siluetin 12 yükseklikteki genişliğiyle kurulur (şişenin boynu, kavanozun kapağı birebir oturur).
 *   - Fotoğraf gövdenin önüne düz izdüşümle yapışır; yanlara ve üste fotoğrafın kenar renkleri uzar,
 *     yan yüzler hafif gölgelenir. Önden bakınca ürün, fotoğrafın kendisi gibi görünür.
 *   - Yer varsa arkaya doğru 2-3 sıra dizilir; öndeki alınınca arkadaki görünür.
 *   - Raf doluluğu stoğa göre (stockFrac): stok azaldıkça ürünün son yüzleri boşalır; yüzde kaç olduğu kademelidir,
 *     tam stok miktarı rafa yansımaz (müşteri ekranında stok miktarı gizli olabilir).
 * Bir koridordaki bütün ürünler iki InstancedMesh ile çizilir (ince ve kaba gövde). Biçim gölgelendiricide
 * hesaplanır: tek geometri, örnek başına siluet bilgisi. Seçme için görünmez, ucuz bir vekil (ön yüz + orta kanat).
 */

export const PICK_TRIS = 4;                 // seçme vekili: ürün başına üçgen sayısı
const NP = 12;                              // siluet örneği
const FRONT = 0.045;                        // ürünün önü, raf kenarından bu kadar içeride
const AVAIL = 0.42;                         // rafta arkaya doğru kullanılabilir derinlik
const GAP = 0.012;                          // arka arkaya ürünler arası
const RECT = new Float32Array(NP).fill(1);
export const PAR = { round: [2, 1], box: [7, 0], bag: [3, 2] };   // süperelips üssü, derinlik kipi

/* ---------- Biçim: ad ve siluet ---------- */

const fold = (s) => String(s || '').toLocaleUpperCase('tr-TR')
  .replace(/Ş/g, 'S').replace(/İ/g, 'I').replace(/Ğ/g, 'G').replace(/Ü/g, 'U').replace(/Ö/g, 'O').replace(/Ç/g, 'C');

/** Ürün adından paket biçimi (bulunamazsa null) */
export function formByName(name) {
  const s = ` ${fold(name).replace(/[^A-Z0-9,.]+/g, ' ')} `;
  if (/ (TENEKE|TNK|KONSERVE|KAVANOZ) /.test(s)) return 'round';
  if (/ (KUTU|KOLI) /.test(s)) return 'box';
  if (/ (POSET|PAKET|CUVAL|TORBA) /.test(s)) return 'bag';
  if (/ (\d+([.,]\d+)? ?(LT|L|ML|CL)|PET|SISE|CAM) /.test(s)) return 'round';
  return null;
}

/** Kesilmiş görselin silueti: yüksekliğe göre genişlik, boyun, omuz, doluluk (görselde saklanır) */
export function shapeOf(cut) {
  if (!cut) return null;
  if (cut.shape !== undefined) return cut.shape;
  let sh;
  try {
    const c = cut.canvas;
    const w = c.width;
    const h = c.height;
    const d = c.getContext('2d').getImageData(0, 0, w, h).data;
    const rowW = new Float32Array(h);
    let max = 1;
    let opaque = 0;
    for (let y = 0; y < h; y++) {
      let a = -1;
      let b = -1;
      for (let x = 0; x < w; x++) {
        if (d[(y * w + x) * 4 + 3] > 110) { if (a < 0) a = x; b = x; opaque++; }
      }
      rowW[y] = a < 0 ? 0 : b - a + 1;
      if (rowW[y] > max) max = rowW[y];
    }
    const at = (f) => {
      const y = Math.round(f * (h - 1));
      let s = 0;
      let n = 0;
      for (let k = Math.max(0, y - 1); k <= Math.min(h - 1, y + 1); k++) { s += rowW[k]; n++; }
      return s / n / max;
    };
    const prof = new Float32Array(NP);
    for (let k = 0; k < NP; k++) prof[k] = Math.max(0.07, Math.min(1, at(1 - k / (NP - 1))));
    const band = [0.06, 0.08, 0.1, 0.12, 0.14].map(at).sort((p, q) => p - q);
    let shoulder = 1;
    for (let y = 0; y < h; y++) if (rowW[y] >= max * 0.9) { shoulder = y / Math.max(1, h - 1); break; }
    sh = { prof, neck: band[2], shoulder, fill: opaque / (w * h) };
  } catch { sh = null; }
  cut.shape = sh;
  return sh;
}

function decide(byName, sh) {
  if (!sh) return byName || 'box';
  if (sh.fill > 0.975) return byName === 'bag' ? 'bag' : 'box';   // dikdörtgen: kutu ya da zeminli fotoğraf
  if (sh.neck < 0.62 && sh.shoulder > 0.2) return 'round';         // boyunlu: şişe
  if (byName) return byName;
  if (sh.neck < 0.9 && sh.shoulder < 0.34) return 'round';         // dar kapaklı: kavanoz
  return 'box';
}

/* ---------- Ürün bilgisi (hücredeki dikdörtgen, ölçü, renk) ---------- */

function makeItem(form, rect, prof, rgb, cell) {
  const w = ((rect[2] - rect[0]) / cell.w) * DIM.ITEM_W;
  const h = ((rect[3] - rect[1]) / cell.h) * DIM.ITEM_H;
  const d = form === 'round' ? w : form === 'bag' ? Math.min(0.13, Math.max(0.05, w * 0.42)) : Math.min(0.24, Math.max(0.07, w * 0.68));
  let lo = 1;
  let hi = 0;
  for (let k = 0; k < NP; k++) { lo = Math.min(lo, prof[k]); hi = Math.max(hi, prof[k]); }
  const coarse = form !== 'bag' && hi - lo < 0.08;
  // kaba gövde için düz siluet (ortanca genişlik); uzaktan da bununla çizilir
  const flat = new Float32Array(NP).fill([...prof].sort((x, y) => x - y)[NP >> 1]);
  const color = new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
  return { form, rect, prof: coarse ? flat : prof, flat, w, h, d, coarse, color };
}

/** drawFitted ile aynı hesap: görselin hücredeki yeri */
function fitRect(cell, sw, sh, pad) {
  const k = Math.min((cell.w - pad * 2) / sw, (cell.h - pad * 2) / sh);
  const dw = sw * k;
  const dh = sh * k;
  return [(cell.w - dw) / 2, cell.h - pad - dh, (cell.w + dw) / 2, cell.h - pad];
}

/** Görsel yüklenmeden: hücredeki gri yer tutucu */
export function itemPlaceholder(name, cell) {
  return makeItem(formByName(name) || 'box', [16, 40, cell.w - 16, cell.h - 6], RECT, [231, 234, 243], cell);
}

/** Kesilmiş fotoğraf (drawFitted ile hücreye çizildi); force: biçim zorla (varsayılan görsel: kutu) */
export function itemFromCut(name, cut, cell, pad, force = null) {
  const sh = shapeOf(cut);
  const rect = fitRect(cell, cut.canvas.width, cut.canvas.height, pad);
  return makeItem(force || decide(formByName(name), sh), rect, force ? RECT : sh?.prof || RECT, cut.avg || [200, 205, 220], cell);
}

const APPLE = new Float32Array([0.5, 0.82, 0.96, 1, 0.98, 0.9, 0.74, 0.5, 0.22, 0.12, 0.1, 0.08]);

/** Görselsiz ürün: art.drawCarton'ın çizdiği koli ya da elma */
export function itemCarton(name, cell, rgb, kind) {
  if (kind === 'elma') {
    const r = Math.min(cell.w, cell.h) * 0.32;
    const my = cell.h - r - 6;
    return makeItem('round', [cell.w / 2 - r * 1.22, my - r * 1.2, cell.w / 2 + r * 1.22, my + r * 0.8], APPLE, rgb || [229, 72, 77], cell);
  }
  const bw = cell.w * 0.86;
  const bh = cell.h * 0.74;
  return makeItem('box', [(cell.w - bw) / 2, cell.h - bh - 4, (cell.w + bw) / 2, cell.h - 4], RECT, rgb || [210, 214, 226], cell);
}

/* ---------- Gövde: halkalar (gölgelendirici biçimlendirir) ---------- */

export function ringGeo(M, H) {
  const pos = [];
  const top = [];
  const idx = [];
  for (let j = 0; j <= H; j++) {
    for (let i = 0; i <= M; i++) {
      const th = (i / M) * Math.PI * 2;
      pos.push(Math.cos(th), j / H, Math.sin(th));
      top.push(0);
    }
  }
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < M; i++) {
      const a = j * (M + 1) + i;
      const c = a + M + 1;
      idx.push(a, c, c + 1, a, c + 1, a + 1);
    }
  }
  // üst kapak: ayrı halka + merkez (düz, yukarı bakar)
  const base = pos.length / 3;
  for (let i = 0; i <= M; i++) {
    const th = (i / M) * Math.PI * 2;
    pos.push(Math.cos(th), 1, Math.sin(th));
    top.push(1);
  }
  pos.push(0, 1, 0);
  top.push(1);
  const ctr = base + M + 1;
  for (let i = 0; i < M; i++) idx.push(base + i + 1, base + i, ctr);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('pkTop', new THREE.Float32BufferAttribute(top, 1));
  g.setIndex(idx);
  return g;
}

const VERT_HEAD = /* glsl */`
attribute float pkTop;
attribute vec4 pkCell;
attribute vec4 pkP0;
attribute vec4 pkP1;
attribute vec4 pkP2;
attribute vec4 pkPar;
varying vec2 vPkUv;
varying vec4 vPkCell;
varying float vPkShade;
varying float vPkFront;
varying float vPkRow;
varying float vPkGlint;
varying float vPkCut;
`;

const VERT_BODY = /* glsl */`
float pkT = position.y;
float pkF = clamp(pkT, 0.0, 1.0) * 11.0;
int pkK = int(min(floor(pkF), 10.0));
float pkFr = pkF - float(pkK);
float pkPr[12] = float[12](pkP0.x, pkP0.y, pkP0.z, pkP0.w, pkP1.x, pkP1.y, pkP1.z, pkP1.w, pkP2.x, pkP2.y, pkP2.z, pkP2.w);
float pkR = mix(pkPr[pkK], pkPr[pkK + 1], pkFr);
float pkSl = (pkPr[pkK + 1] - pkPr[pkK]) * 11.0;
vec2 pkCs = position.xz;
float pkE = 2.0 / pkPar.x;
vec2 pkSe = sign(pkCs) * pow(abs(pkCs) + 1e-6, vec2(pkE));
float pkSin = max(sin(3.14159 * pkT), 0.0);
float pkPil = 0.16 + 0.84 * pow(pkSin + 1e-4, 0.45);
float pkRd = pkPar.z > 1.5 ? pkPil : (pkPar.z > 0.5 ? pkR : 1.0);
vec3 transformed = vec3(pkSe.x * pkRd * 0.5, pkT, pkSe.y * pkR * 0.5);
#ifdef USE_INSTANCING
vec3 pkS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
#else
vec3 pkS = vec3(1.0);
#endif
vec2 pkN2 = normalize(sign(pkCs) * pow(abs(pkCs) + 1e-6, vec2(2.0 - pkE)) / vec2(max(pkRd * pkS.x, 1e-4), max(pkR * pkS.z, 1e-4)) + 1e-6);
float pkPilSl = 0.84 * 0.45 * pow(pkSin + 1e-4, -0.55) * cos(3.14159 * pkT) * 3.14159;
float pkDd = (pkPar.z > 1.5 ? pkPilSl : (pkPar.z > 0.5 ? pkSl : 0.0)) * 0.5 * pkS.x / max(pkS.y, 1e-4);
float pkDw = pkSl * 0.5 * pkS.z / max(pkS.y, 1e-4);
vec3 pkN = normalize(vec3(pkN2.x, -(abs(pkN2.x) * clamp(pkDd, -4.0, 4.0) + abs(pkN2.y) * clamp(pkDw, -4.0, 4.0)), pkN2.y));
if (pkTop > 0.5) pkN = vec3(0.0, 1.0, 0.0);
float pkLam = max(dot(pkN, normalize(vec3(0.5, 0.8, 0.33))), 0.0);
vPkRow = pkPar.y;
vPkShade = (0.5 + 0.56 * pkLam) * pkPar.y;
vPkFront = pkTop > 0.5 ? 0.0 : pkN.x;
vPkUv = vec2(0.5 - transformed.z, pkT);
vPkCell = pkCell;
vPkCut = pkPar.w;
vPkGlint = (pkPar.z > 0.5 && pkPar.z < 1.5) ? pow(max(dot(vec3(pkN.x, pkN.y, abs(pkN.z)), normalize(vec3(0.42, 0.34, 0.84))), 0.0), 14.0) * 0.32 * pkPar.y : 0.0;
`;

const FRAG_HEAD = /* glsl */`
uniform sampler2D pkMap;
varying vec2 vPkUv;
varying vec4 vPkCell;
varying float vPkShade;
varying float vPkFront;
varying float vPkRow;
varying float vPkGlint;
varying float vPkCut;
`;

const FRAG_BODY = /* glsl */`
vec2 pkQ = vec2(0.5 + (vPkUv.x - 0.5) * 0.93, clamp(vPkUv.y, 0.015, 0.985));
vec4 pkTx = texture2D(pkMap, mix(vPkCell.xy, vPkCell.zw, pkQ));
if (vPkCut > 0.5 && pkTx.a < 0.5) discard; // uzak: kaba gövde fotoğrafın siluetiyle kesilir
float pkHas = smoothstep(0.25, 0.75, pkTx.a);
vec3 pkCol = mix(diffuseColor.rgb, pkTx.rgb * diffuse, pkHas);
float pkLit = mix(vPkShade, vPkRow, smoothstep(0.62, 0.96, vPkFront));
diffuseColor.rgb = pkCol * pkLit + vPkGlint;
`;

export function packMaterial(tex, tint) {
  const m = new THREE.MeshBasicMaterial({ color: tint, toneMapped: false });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.pkMap = { value: tex };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
      .replace('#include <begin_vertex>', VERT_BODY);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_HEAD}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_BODY}`);
  };
  return m;
}

export function instanced(geo, mat, cap) {
  const ia = (n) => new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, cap) * n), n);
  ['pkCell', 'pkP0', 'pkP1', 'pkP2', 'pkPar'].forEach(k => geo.setAttribute(k, ia(4)));
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, cap));
  mesh.instanceColor = ia(3);
  mesh.count = 0;
  return mesh;
}

/* ---------- Stoğa göre doluluk ---------- */

/**
 * Ürünün raf doluluğu (0-1]: stok bilinmiyorsa dolu. Kademeler "Stokta Az" eşiğiyle (highlights.js, 5) uyumlu.
 * Stokta işaretli ama miktarı 0 ya da eksi: tek ürün kalmış gibi.
 */
export function stockFrac(p) {
  const s = p?.stokMiktari;
  if (s == null || !Number.isFinite(s)) return 1;
  if (s <= 0) return 0.01;
  if (s <= 5) return 0.25;
  if (s <= 20) return 0.5;
  if (s <= 50) return 0.75;
  return 1;
}

/**
 * Ürünün k. yüzündeki sıra sayısı (n: ürünün yüz sayısı, rows: o yüze sığan sıra). Yüzler sırayla dolar: ilk yüz her
 * zaman dolu, sondakiler boşalır; kesirli kalan yüz yarım derinlikte. Tek yüzlü üründe doluluk derinliğe yansır.
 */
export function facingFill(frac, k, n, rows) {
  if (frac >= 1) return rows;
  const u = frac * n;
  if (k >= Math.max(1, Math.ceil(u - 1e-6))) return 0;
  const part = u - k;
  return part >= 1 ? rows : Math.max(1, Math.round(part * rows));
}

/* ---------- Bir koridorun paketleri ---------- */

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const Q_L = new THREE.Quaternion();
const Q_R = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
export const ROW_SHADE = [1, 0.84, 0.72];

/**
 * o: { a: koridor, tex: ürün atlası dokusu, cellXY(pi) → hücrenin atlastaki köşesi (piksel),
 *      size: [atlas genişliği, yüksekliği], items: ürün bilgileri (pi sırasıyla), mobile, cold }
 * Dönen: { group, pick (seçme vekili), quadSlot, slotQuad, setItem, setHidden, setLod, update, dispose }
 * setLod(1): uzak koridor; tek sıra, hepsi kaba gövde (üçgen sayısı düşer)
 */
export function createRack({ a, tex, cellXY, size, items, mobile = false, cold = false }) {
  const maxRows = mobile ? 2 : 3;
  const quadSlot = [];
  const slotQuad = [];
  a.slots.forEach((s, si) => {
    if (a.products[s.pi].p.inStock === false) { slotQuad.push(-1); return; }
    slotQuad.push(quadSlot.length);
    quadSlot.push(si);
  });
  // Her yüzün ürün içindeki sırası (k), ürünün yüz sayısı (n) ve stok doluluğu
  const fillOf = quadSlot.map(si => {
    const pr = a.products[a.slots[si].pi];
    return { k: pr.slots.indexOf(si), n: pr.slots.length, frac: stockFrac(pr.p) };
  });
  const cap = quadSlot.length * maxRows;
  const mat = packMaterial(tex, cold ? 0xe4eeff : 0xffffff);
  const fine = instanced(ringGeo(10, 8), mat, cap);
  const coarse = instanced(ringGeo(14, 1), mat, cap);
  const group = new THREE.Group();
  // Görünmeyecek kadar uzaktaysa çizilmez: koridorun kutusu
  const zc = (a.zf + a.zb) / 2;
  const sphere = new THREE.Sphere(new THREE.Vector3(a.xc, 1.1, zc), Math.hypot(DIM.AISLE_W / 2 + DIM.FACE_D, 1.3, (a.zf - a.zb) / 2) + 0.4);
  [fine, coarse].forEach(m => { m.boundingSphere = sphere; m.frustumCulled = true; group.add(m); });

  // Seçme vekili: ürün başına ön yüz ve ortadan geçen kanat (yandan bakınca da doğru ürün seçilsin)
  const nq = quadSlot.length;
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nq * 8 * 3), 3));
  const pidx = [];
  for (let q = 0; q < nq; q++) { const b = q * 8; pidx.push(b, b + 1, b + 2, b, b + 2, b + 3, b + 4, b + 5, b + 6, b + 4, b + 6, b + 7); }
  pg.setIndex(pidx);
  const pick = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  pick.visible = false;
  group.add(pick);

  const hidden = new Set();
  let dirty = true;
  let lod = 0;
  const rowsOf = (it) => Math.max(1, Math.min(maxRows, Math.floor((AVAIL + GAP) / (it.d + GAP))));

  function write(M, it, s, r, far) {
    const i = M.n++;
    const g = M.mesh.geometry;
    const nx = s.nx;
    const xc = s.faceX - nx * (FRONT + it.d / 2 + r * (it.d + GAP));
    _p.set(xc, s.y + 0.001, s.z);
    _q.copy(nx > 0 ? Q_L : Q_R);
    _s.set(it.d, it.h, it.w);
    _m.compose(_p, _q, _s);
    M.mesh.setMatrixAt(i, _m);
    M.mesh.instanceColor.setXYZ(i, it.color.r, it.color.g, it.color.b);
    const [cx, cy] = cellXY(s.pi);
    const [W, H] = size;
    g.attributes.pkCell.setXYZW(i, (cx + it.rect[0]) / W, 1 - (cy + it.rect[3]) / H, (cx + it.rect[2]) / W, 1 - (cy + it.rect[1]) / H);
    const p = far || M.mesh === coarse ? it.flat : it.prof;
    g.attributes.pkP0.setXYZW(i, p[0], p[1], p[2], p[3]);
    g.attributes.pkP1.setXYZW(i, p[4], p[5], p[6], p[7]);
    g.attributes.pkP2.setXYZW(i, p[8], p[9], p[10], p[11]);
    const par = PAR[it.form] || PAR.box;
    g.attributes.pkPar.setXYZW(i, par[0], ROW_SHADE[r], par[1], far && !it.coarse ? 1 : 0);
  }

  function rebuild() {
    dirty = false;
    const F = { mesh: fine, n: 0 };
    const C = { mesh: coarse, n: 0 };
    const pp = pg.attributes.position.array;
    quadSlot.forEach((si, q) => {
      const s = a.slots[si];
      const it = items[s.pi];
      const fo = fillOf[q];
      const rows = facingFill(fo.frac, fo.k, fo.n, lod ? 1 : rowsOf(it));
      const M = it.coarse || lod ? C : F;
      for (let r = 0; r < rows; r++) {
        if (r === 0 && hidden.has(si)) continue;
        write(M, it, s, r, lod > 0);
      }
      // vekil: ön yüz (x = ön, z boyunca genişlik) ve kanat (z = orta, x boyunca derinlik)
      const xf = s.faceX - s.nx * FRONT;
      const xb = s.faceX - s.nx * (FRONT + Math.min(AVAIL, rows * (it.d + GAP)));
      const y0 = s.y;
      const y1 = s.y + (rows ? it.h : 0); // boş yüz seçilmez (vekil yassılır)
      const hw = it.w / 2;
      const o = q * 24;
      const v = [xf, y0, s.z - hw, xf, y0, s.z + hw, xf, y1, s.z + hw, xf, y1, s.z - hw,
        xb, y0, s.z, xf, y0, s.z, xf, y1, s.z, xb, y1, s.z];
      for (let k = 0; k < 24; k++) pp[o + k] = v[k];
    });
    for (const M of [F, C]) {
      M.mesh.count = M.n;
      const g = M.mesh.geometry;
      M.mesh.instanceMatrix.needsUpdate = true;
      M.mesh.instanceColor.needsUpdate = true;
      ['pkCell', 'pkP0', 'pkP1', 'pkP2', 'pkPar'].forEach(k => { g.attributes[k].needsUpdate = true; });
    }
    pg.attributes.position.needsUpdate = true;
    pg.computeBoundingSphere();
  }
  rebuild();

  return {
    group, pick, quadSlot, slotQuad,
    setItem(pi, it) { items[pi] = it; dirty = true; },
    setHidden(si, v) { if (v) hidden.add(si); else hidden.delete(si); rebuild(); },
    setLod(v) { if (v === lod) return false; lod = v; dirty = true; return true; },
    update() { if (dirty) rebuild(); },
    dispose() {
      group.removeFromParent();
      fine.geometry.dispose();
      coarse.geometry.dispose();
      fine.dispose();
      coarse.dispose();
      mat.dispose();
      pg.dispose();
      pick.material.dispose();
    },
  };
}
