import { DIM } from './layout';

/*
 * Manav Çarşısı planı (Ayarlar > 3D Mağaza: tip = manav). Saf hesap: three.js'e dokunmaz.
 *
 *   İçeri girilmez: kemerin altından geçip açık hava çarşı sokağında yürünür. Her reyon sokağın bir yanında
 *   bir tezgahtır: önde üç basamak kasa (dökme ürün kasada yığın, paketli ürün kasada dizili), arkada dükkânın
 *   ağzında iki katlı raf (paketliler sığmazsa). Reyonlar sırayla iki yana dağılır (1. ve 2. reyon kemerin dibinde).
 *   Çok ürün varsa çarşı birkaç paralel sokak olur; ortadaki ara sokak ve arkadaki çapraz sokak birbirine bağlar.
 *   Kasa ve tartı ilk sokağın sonunda. Yan sokakların kemer tarafı saksılarla kapalıdır (çarşıdan çıkılmaz).
 *
 * buildLayout ile aynı arayüzü döndürür (motor, yol bulma, harita, arama ve tur değişmeden çalışır):
 *   { dims, perRow, aisles, solids, bounds, plaza, checkout, where, pallets } ve street: { ... }
 *   Tezgah (aisle): xc = önündeki yürüme şeridi, zf/zb = sokak boyunca uçları, stand = önünde durulacak yer,
 *   box = haritadaki dikdörtgen. Göz (slot): kind 'crate' (lv = basamak) ya da 'shelf'; heap = dökme yığın.
 *   aisleAt / distTo: motorun "hangi reyondayım" ve "yakındaki tezgahlar" sorularına sokak hesabıyla cevap.
 */

export const SD = {
  HS: 2.0,                        // sokağın yarı genişliği (tezgah önleri arası 4 m)
  CW: 0.5,                        // kasa genişliği (sokak boyunca)
  CD: 0.42,                       // kasa derinliği
  EDGE: 2.06,                     // ön kasanın önü (sokak ortasından)
  TIER_Y: [0.32, 0.59, 0.86],     // kasa tabanları (önden arkaya)
  HEAP_H: 0.2,                    // dökme kasa duvarı
  PACK_H: 0.085,                  // paketli kasa duvarı (alçak tepsi)
  SHELF_U: 3.46,                  // dükkân rafının önü
  SHELF_D: 0.36,
  SHELF_Y: [1.32, 1.74],          // raf tahtaları (üst yüz)
  SW: 0.3,                        // raf gözü
  FAC: 3.4,                       // dükkân cephesi
  OPEN_H: 2.7,                    // dükkân ağzının yüksekliği
  PAD: 0.12,                      // tezgahın iki ucunda boşluk
  GAP: 0.42,                      // dükkânlar arası taş ayak
  MINC: 4,
  MAXC: 14,
  MAXLEN: 34,                     // bir sokağın bir yanı (m)
  SP: 12.6,                       // sokaklar arası (merkezden merkeze)
  ALLEY: 3.6,                     // ara sokak
  BACK: 4.4,                      // sokak sonundaki meydan / çapraz sokak
  FRONT: 0.5,                     // kemerden ilk dükkâna
  STAND: 1.15,                    // tezgahın önünde durulan yer (kasa önünden)
  PK: 0.8,                        // paketli ürünlerin kasadaki ölçeği
  GATE: 3.6,                      // kemerin açıklığı
};

const fold = (s) => String(s || '').toLocaleUpperCase('tr-TR')
  .replace(/Ş/g, 'S').replace(/İ/g, 'I').replace(/Ğ/g, 'G').replace(/Ü/g, 'U').replace(/Ö/g, 'O').replace(/Ç/g, 'C');
const HEAP_UNITS = /^(KG|KILO|KILOGRAM|GR|GRAM|BAG|DEMET|DESTE)$/;

/** Kilo ya da bağ ile satılan ürün: kasada dökme yığın (ürünün birimi ya da fiyat satırlarından biri) */
export function isHeap(p) {
  const units = [p?.unit, ...(Array.isArray(p?.fiyatlar) ? p.fiyatlar.map(f => f.birim_adi) : [])];
  return units.some(u => HEAP_UNITS.test(fold(u).replace(/[^A-Z]/g, '')));
}

const shelfPer = (c) => Math.max(0, Math.floor((c * SD.CW - 0.16) / SD.SW));     // raf katında göz
const fits = (c, h, k) => 3 * c >= h && 3 * c + 2 * shelfPer(c) >= h + k;

/** Grupları tezgahlara böler: aynı reyonun parçaları birleşip tezgaha sığacak kadar yeniden bölünür */
function stallsOf(groups) {
  const merged = [];
  groups.forEach(g => {
    const last = merged[merged.length - 1];
    if (last && last.key0 === `${g.catId}` && last.name === g.name) last.items.push(...g.items);
    else merged.push({ key0: `${g.catId}`, catId: g.catId, name: g.name, items: [...g.items] });
  });
  const out = [];
  merged.forEach(m => {
    const chunks = [];
    let cur = [];
    let h = 0;
    let k = 0;
    m.items.forEach(it => {
      const heap = isHeap(it.p);
      if (cur.length && !fits(SD.MAXC, h + (heap ? 1 : 0), k + (heap ? 0 : 1))) { chunks.push(cur); cur = []; h = 0; k = 0; }
      cur.push({ ...it, heap });
      if (heap) h++; else k++;
    });
    if (cur.length) chunks.push(cur);
    chunks.forEach((items, i) => out.push({
      key: `${m.catId ?? 'x'}-m${i}`, catId: m.catId, name: m.name, part: i + 1, parts: chunks.length, items,
    }));
  });
  return out.map(st => {
    const h = st.items.filter(it => it.heap).length;
    const k = st.items.length - h;
    let c = SD.MINC;
    while (c < SD.MAXC && !fits(c, h, k)) c++;
    return { ...st, cols: c, len: c * SD.CW + 2 * SD.PAD };
  });
}

/**
 * Plan. groups: groupAisles() çıktısı.
 * opts.cold: camlı soğuk vitrin tezgahı olacak kök kategori id'leri; opts.pallets: kasa yığınları (goster.koli)
 */
export function buildStreetLayout(groups, { cold = [], pallets = true } = {}) {
  const S = SD;
  const coldIds = new Set((Array.isArray(cold) ? cold : []).map(String));
  const list = stallsOf(groups);
  const total = list.reduce((n, st) => n + st.len + S.GAP, 0);
  const nSt = Math.max(1, Math.ceil(total / (2 * S.MAXLEN)));
  // Sokaklar: 0 kemerin karşısında, diğerleri sırayla sağa ve sola
  const xs = Array.from({ length: nSt }, (_, i) => (i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2) * S.SP));

  // 1) Tezgahları sokaklara ve yanlara dağıt (kısa kalan yana). Sokak boyu, hepsi sığana dek biraz biraz uzatılır
  const lay = (target) => {
    const alley = nSt > 1 ? { z1: -(S.FRONT + Math.max(6, target * 0.45)) + S.ALLEY / 2 } : null;
    if (alley) alley.z0 = alley.z1 - S.ALLEY;
    const placed = [];
    let gi = 0;
    const streets = xs.map((x, si) => {
      const len = { L: S.FRONT, R: S.FRONT };
      for (;;) {
        if (gi >= list.length) break;
        const st = list[gi];
        const side = len.L <= len.R ? 'L' : 'R';
        let z0 = len[side];
        if (alley && -z0 > alley.z0 - 0.01 && -(z0 + st.len) < alley.z1 + 0.01) z0 = -alley.z0 + 0.2;
        if (nSt > 1 && z0 + st.len > target + 0.01 && placed.some(q => q.si === si)) break;
        gi++;
        placed.push({ st, si, side, zf: -z0, zb: -(z0 + st.len) });
        len[side] = z0 + st.len + S.GAP;
      }
      return { idx: si, x, len: Math.max(len.L, len.R) - S.GAP };
    });
    return gi >= list.length ? { alley, placed, streets } : null;
  };
  let plan = null;
  for (let t = total / (2 * nSt) + (nSt > 1 ? S.ALLEY : 0); !plan; t += 0.5) plan = lay(t);
  const { alley, placed, streets } = plan;
  const zEnd = -Math.max(S.FRONT + 6, ...streets.map(s => s.len)) - 0.4;
  const zBack = zEnd - S.BACK;

  // 2) Tezgahlar ve gözleri
  const aisles = [];
  const where = new Map();
  placed.forEach(({ st, si, side, zf, zb }) => {
    const xsC = streets[si].x;
    const sg = side === 'L' ? -1 : 1;
    const nx = -sg;
    const lane = xsC + sg * (S.HS - S.STAND);
    const a = {
      idx: aisles.length, num: aisles.length + 1, row: si, key: st.key, catId: st.catId, name: st.name, part: st.part, parts: st.parts,
      label: st.parts > 1 ? `${st.name} · ${st.part}` : st.name,
      xc: lane, zf, zb, S: st.cols, products: [], slots: [], subMarks: [],
      cold: st.catId != null && coldIds.has(String(st.catId)),
      street: si, side, sg, sx: xsC, cols: st.cols,
      box: { x0: Math.min(xsC + sg * S.HS, xsC + sg * S.FAC), x1: Math.max(xsC + sg * S.HS, xsC + sg * S.FAC), z0: zb, z1: zf },
      stand: { x: lane, z: (zf + zb) / 2, yaw: nx > 0 ? Math.PI / 2 : -Math.PI / 2 },
    };
    // Okuma sırası: tezgaha bakan için soldan sağa (sol yanda önden arkaya, sağ yanda arkadan öne)
    const colZ = (k) => zf - S.PAD - (k + 0.5) * S.CW;
    const cols = Array.from({ length: st.cols }, (_, k) => k);
    if (side === 'R') cols.reverse();
    const crate = [];
    for (let t = 0; t < 3; t++) cols.forEach(k => crate.push({ t, k }));
    const spl = shelfPer(st.cols);
    const shelfZ = (j) => zf - (st.len - spl * S.SW) / 2 - (j + 0.5) * S.SW;
    const sj = Array.from({ length: spl }, (_, j) => j);
    if (side === 'R') sj.reverse();
    const shelf = [];
    for (let lv = 1; lv >= 0; lv--) sj.forEach(j => shelf.push({ lv, j }));

    // Dökmeler kasaya; paketliler önce kalan kasalara, sonra rafa. Artan yer ürünlere çoğaltılarak dağılır (cephe)
    const heaps = st.items.filter(it => it.heap);
    const packs = st.items.filter(it => !it.heap);
    const inCrate = [...heaps, ...packs.slice(0, Math.max(0, crate.length - heaps.length))];
    const onShelf = packs.slice(inCrate.length - heaps.length);
    const spread = (items, n) => {
      const k = items.length;
      if (!k) return [];
      const base = Math.floor(n / k);
      const extra = n - base * k;
      return items.map((_, i) => base + (Math.floor(((i + 1) * extra) / k) - Math.floor((i * extra) / k)));
    };
    const fC = spread(inCrate, crate.length);
    const fS = spread(onShelf, onShelf.length ? shelf.length : 0);
    const prodOf = new Map();
    let pi = 0;
    [...inCrate, ...onShelf].forEach(it => { prodOf.set(it, pi); a.products.push({ p: it.p, sub: it.sub, pi, slots: [], heap: it.heap }); pi++; });
    const push = (it, slot, q) => {
      const ppi = prodOf.get(it);
      const pr = a.products[ppi];
      Object.assign(slot, { pid: it.p.id, pi: ppi, first: q === 0, standX: lane });
      pr.slots.push(a.slots.length);
      a.slots.push(slot);
    };
    let cur = 0;
    inCrate.forEach((it, i) => {
      for (let q = 0; q < fC[i]; q++) {
        const { t, k } = crate[cur++];
        const faceX = xsC + sg * (S.EDGE + t * S.CD);
        const h = it.heap ? S.HEAP_H : S.PACK_H;
        push(it, {
          side, s: k, lv: t, j: 0, kind: 'crate', heap: it.heap, faceX, nx, z: colZ(k), y: S.TIER_Y[t], ch: h,
          fw: S.CW * 0.92, fh: it.heap ? h + 0.1 : 0.32, fy: S.TIER_Y[t] + (it.heap ? h + 0.1 : 0.32) / 2 - 0.01,
        }, q);
      }
    });
    cur = 0;
    onShelf.forEach((it, i) => {
      for (let q = 0; q < fS[i]; q++) {
        const { lv, j } = shelf[cur++];
        push(it, {
          side, s: j, lv: 3 + lv, j, kind: 'shelf', heap: false, faceX: xsC + sg * S.SHELF_U, nx, z: shelfZ(j), y: S.SHELF_Y[lv],
          fw: DIM.ITEM_W * S.PK, fh: DIM.ITEM_H * S.PK, fy: S.SHELF_Y[lv] + (DIM.ITEM_H * S.PK) / 2,
        }, q);
      }
    });
    a.shelf = onShelf.length ? spl : 0;
    a.shelfZ = [shelfZ(0), shelfZ(Math.max(0, spl - 1))];
    a.products.forEach(pr => { if (!where.has(pr.p.id) && pr.slots.length) where.set(pr.p.id, { a: a.idx, slot: pr.slots[0] }); });
    aisles.push(a);
  });

  // 3) Katı engeller: her yanın tezgah + dükkân + bina şeridi (ara sokakta kesilir), kemer, saksılar, kasa
  const solids = [];
  const half = S.SP / 2;
  const minX = Math.min(...xs) - half;
  const maxX = Math.max(...xs) + half;
  const T = 0.3;
  streets.forEach(s => {
    [-1, 1].forEach(sg => {
      const x0 = sg < 0 ? s.x - half : s.x + S.HS;
      const x1 = sg < 0 ? s.x - S.HS : s.x + half;
      const segs = alley ? [[alley.z1, 0.3], [zEnd, alley.z0]] : [[zEnd, 0.3]];
      segs.forEach(([z0, z1]) => solids.push({ x0, x1, z0, z1, kind: 'stall' }));
    });
    // yan sokakların kemer tarafı: saksı sırası
    if (s.idx > 0) solids.push({ x0: s.x - S.HS, x1: s.x + S.HS, z0: -0.7, z1: 0.3, kind: 'planter' });
  });
  // ara sokak ve arka çapraz sokak dışı: sokaklar arasındaki bloklar yukarıda kapandı; dış duvarlar
  solids.push({ x0: minX - T, x1: minX, z0: zBack - T, z1: 0.3, kind: 'wall' });
  solids.push({ x0: maxX, x1: maxX + T, z0: zBack - T, z1: 0.3, kind: 'wall' });
  solids.push({ x0: minX - T, x1: maxX + T, z0: zBack - T, z1: zBack, kind: 'wall' });
  if (nSt === 1) {
    // tek sokak: sonundaki meydan sokaktan biraz geniş; yanları bina
    const w = S.FAC + 0.6;
    solids.push({ x0: minX, x1: -w, z0: zBack, z1: zEnd + 0.01, kind: 'wall' });
    solids.push({ x0: w, x1: maxX, z0: zBack, z1: zEnd + 0.01, kind: 'wall' });
  }
  // kemer: iki ayak; aradaki ön duvar
  const gw = S.GATE / 2;
  solids.push({ x0: -gw - 0.55, x1: -gw, z0: -0.25, z1: 0.35, kind: 'arch' });
  solids.push({ x0: gw, x1: gw + 0.55, z0: -0.25, z1: 0.35, kind: 'arch' });
  solids.push({ x0: minX, x1: -gw - 0.55, z0: 0, z1: T, kind: 'wall' });
  solids.push({ x0: gw + 0.55, x1: maxX, z0: 0, z1: T, kind: 'wall' });

  // Dış meydan: kemerin önü; yanlarda ve önde saksılı sınır
  const plaza = { x0: -9, x1: 9, z0: T, z1: 15 };
  solids.push({ x0: plaza.x0 - 0.6, x1: plaza.x0, z0: T, z1: plaza.z1, kind: 'planter' });
  solids.push({ x0: plaza.x1, x1: plaza.x1 + 0.6, z0: T, z1: plaza.z1, kind: 'planter' });
  solids.push({ x0: plaza.x0 - 0.6, x1: plaza.x1 + 0.6, z0: plaza.z1, z1: plaza.z1 + 0.6, kind: 'planter' });

  // Kasa: ilk sokağın sonunda, arka cepheye yaslı; müşteri sokak tarafından gelir
  const kz = zBack + 1.25;
  const checkout = { x: 0, z: kz, w: 2.4, d: 0.72, stand: { x: 0, z: kz + 1.32, yaw: 0 } };
  solids.push({ x0: -1.2, x1: 1.2, z0: kz - 0.36, z1: kz + 0.36, kind: 'checkout' });
  solids.push({ x0: -0.85, x1: -0.25, z0: kz - 0.95, z1: kz - 0.36, kind: 'person' });
  // Kasanın yanında istif kasalar ve saksı ağaçlar (goster.koli kapalıysa yalnız ağaçlar)
  const props = [];
  const sqW = nSt === 1 ? S.FAC + 0.6 : null;
  const px = sqW ? sqW - 0.7 : 3.4;
  props.push({ kind: 'tree', x: -px, z: zBack + 0.75 }, { kind: 'tree', x: px, z: zBack + 0.75 });
  if (pallets) props.push({ kind: 'stack', x: 2.15, z: zBack + 0.55, n: 4 }, { kind: 'stack', x: -2.2, z: zBack + 0.5, n: 3 });
  // Meydan: kemerin iki yanında fener direği, solda yüklü pazar arabası
  props.push({ kind: 'lamp', x: -3.3, z: 3.2 }, { kind: 'lamp', x: 3.3, z: 3.2 }, { kind: 'cart', x: -5.6, z: 4.8 });
  props.forEach(p => {
    const r = { tree: 0.42, lamp: 0.16, cart: 0.8 }[p.kind] || 0.34;
    solids.push({ x0: p.x - r, x1: p.x + r, z0: p.z - r, z1: p.z + r, kind: 'decor' });
  });

  const bounds = { minX, maxX, minZ: zBack, maxZ: 0 };
  const layout = {
    dims: DIM, perRow: aisles.filter(a => a.street === 0).length, aisles, solids, bounds, plaza, checkout, where, pallets: [],
    street: { S, streets, alley, zEnd, zBack, n: nSt, props, sq: sqW, koli: !!pallets },
  };

  /** Bulunulan tezgah: önce bakılan yan (sokak ortasına göre), yoksa karşı yan */
  layout.aisleAt = (x, z) => {
    const s = streets.reduce((b, q) => (Math.abs(q.x - x) < Math.abs(b.x - x) ? q : b), streets[0]);
    if (Math.abs(x - s.x) > S.HS + 0.6 || z > 0.4 || z < zEnd - 0.5) return -1;
    const near = x < s.x ? 'L' : 'R';
    let best = -1;
    let bd = 0.6;
    for (const side of [near, near === 'L' ? 'R' : 'L']) {
      for (const a of aisles) {
        if (a.street !== s.idx || a.side !== side) continue;
        const d = Math.max(a.zb - z, 0, z - a.zf);
        if (d < bd) { bd = d; best = a.idx; }
      }
      if (best >= 0) return best;
    }
    return -1;
  };
  /** Tezgaha uzaklık (ürün yükleme sırası): başka sokaktaki tezgah binaların ardında, uzak sayılır */
  layout.distTo = (a, x, z) => {
    const b = a.box;
    const d = Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));
    const own = Math.abs(x - a.sx) < S.HS + 0.8;
    return own ? d : d + 9;
  };
  layout.tour = tourStops(layout);
  return layout;
}

const face = (x, z, tx, tz) => Math.atan2(-(tx - x), -(tz - z));

/** Ayarlar önizlemesi durakları (preview.js): kemerin içinden genel bakış, iki tezgah, kasa, kemer, giriş */
function tourStops(layout) {
  const { aisles, checkout, street } = layout;
  const stops = [];
  stops.push({ id: 'genel', label: 'Genel Bakış', x: 1.1, z: -1.4, yaw: face(1.1, -1.4, -0.6, -16), pitch: 0.1, hold: 5, pan: 0.3 });
  const first = (side) => aisles.find(a => a.street === 0 && a.side === side);
  [first('L'), first('R')].forEach((a, k) => {
    if (!a) return;
    const z = Math.max(a.zb + 1.2, Math.min(a.zf - 1.2, (a.zf + a.zb) / 2));
    stops.push({ id: k ? 'reyon2' : 'reyon', label: 'Tezgah', x: a.sx + a.sg * 0.2, z, yaw: face(a.sx, z, a.sx + a.sg * 3, z - 1.2), pitch: -0.14, hold: 6, pan: 0.5 });
  });
  const k = checkout.stand;
  stops.push({ id: 'kasa', label: 'Kasa', x: k.x + 0.6, z: k.z + 1.4, yaw: face(k.x + 0.6, k.z + 1.4, checkout.x, checkout.z), pitch: -0.02, hold: 4.5, pan: 0.25 });
  stops.push({ id: 'cephe', label: 'Giriş Kemeri', x: 0, z: 9.2, yaw: 0, pitch: 0.16, hold: 4.5, pan: 0.2 });
  stops.push({ id: 'giris', label: 'Giriş', x: 0, z: -1.2, yaw: 0, pitch: 0.02, hold: 3.5, pan: 0.45 });
  if (street.n > 1 && street.alley) {
    const z = (street.alley.z0 + street.alley.z1) / 2;
    stops.splice(3, 0, { id: 'ara', label: 'Ara Sokak', x: 0, z, yaw: -Math.PI / 2, pitch: 0.05, hold: 4, pan: 0.4 });
  }
  return stops;
}
