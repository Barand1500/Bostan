import { ancestorsOf, kidsOf } from '../useCatalog';

/*
 * 3D mağazanın planı (ölçüler metre). Saf hesap: three.js'e dokunmaz, testte de çalışır.
 *
 *   Giriş z = 0'daki cephededir; içerisi z < 0. Girişten sonra geniş bir ön koridor, arkasında sıra sıra reyonlar.
 *   Her ana reyon bir koridordur (çok ürünlüyse "Fo · 2" diye ikinci koridora taşar). Koridorun iki yanında
 *   tek yüzlü raf (gondol) durur; yan yana iki koridorun rafları sırt sırta değer.
 *   Ürünler raf gözlerine okuma sırasıyla dizilir: sol raf önden arkaya, sağ raf arkadan öne (koridorda
 *   yürüyüp geri dönen müşteri ürünleri sırayla görür). Raf az doluysa her ürün birkaç kez yan yana konur
 *   (gerçek marketteki gibi "cephe"); raf boş görünmez.
 */
export const DIM = {
  SLOT_W: 0.3,                              // bir ürün gözü
  SLOTS: 4,                                 // bölümde yan yana göz
  SEC_W: 1.2,                               // raf bölümü
  LEVELS: [0.16, 0.56, 0.96, 1.36, 1.76],   // raf tahtalarının üst yüzü
  ITEM_W: 0.27,
  ITEM_H: 0.34,
  FACE_D: 0.5,                              // tek yüzlü rafın derinliği
  GON_H: 2.1,
  AISLE_W: 2.5,                             // yürünen koridor
  PITCH: 3.5,                               // koridor merkezleri arası (AISLE_W + 2 × FACE_D)
  MIN_SEC: 2,
  MAX_SEC: 6,
  PROM: 7.5,                                // girişteki ön koridor
  CROSS: 3.6,                               // sıralar arası ara koridor
  SIDE: 3.6,
  BACK: 3.4,
  CEIL: 4.6,
  EYE: 1.58,
  DOOR_W: 3.2,
};

const PER_SEC = DIM.SLOTS * DIM.LEVELS.length;      // bir yüzde bir bölümün gözü (20)
const MAX_ITEMS = 2 * DIM.MAX_SEC * PER_SEC;          // bir koridora sığan ürün (240)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * Ürünleri ana reyonlara ayırır; reyon sırası katalogdakiyle aynı. Reyonsuz ürünler en sonda "Diğer ürünler".
 * opts (Ayarlar > 3D Mağaza, config.reyon): sira'daki kök kategoriler önce o sırayla, kalanlar katalog sırasıyla;
 * gizli'dekiler (ürünleriyle) 3D'de hiç yer almaz.
 */
export function groupAisles(products, kids, catById, { sira = [], gizli = [] } = {}) {
  const hide = new Set(gizli.map(String));
  const rank = new Map(sira.map((id, i) => [String(id), i]));
  const roots = kidsOf(kids, null)
    .filter(c => !hide.has(String(c.id)))
    .map((c, i) => ({ c, r: rank.has(String(c.id)) ? rank.get(String(c.id)) : sira.length + i }))
    .sort((a, b) => a.r - b.r)
    .map(x => x.c);
  const rootIds = new Set(roots.map(c => c.id));
  const buckets = new Map();
  for (const p of products) {
    const chain = ancestorsOf(catById, (p.categoryIds || [])[0]);
    if (chain[0] && hide.has(String(chain[0].id))) continue;
    const key = chain[0] && rootIds.has(chain[0].id) ? chain[0].id : 'x';
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push({ p, sub: chain[1] || null });
  }
  const order = roots.filter(r => buckets.has(r.id)).map(r => ({ cat: r, items: buckets.get(r.id) }));
  if (buckets.has('x')) order.push({ cat: null, items: buckets.get('x') });

  const subRank = (s) => (s ? (s.sira ?? 999999) : -1);
  const out = [];
  order.forEach(({ cat, items }) => {
    items.sort((a, b) => (subRank(a.sub) - subRank(b.sub))
      || String(a.sub?.name || '').localeCompare(String(b.sub?.name || ''), 'tr')
      || String(a.p.name).localeCompare(String(b.p.name), 'tr'));
    const parts = Math.ceil(items.length / MAX_ITEMS);
    for (let k = 0; k < parts; k++) {
      out.push({
        key: `${cat ? cat.id : 'x'}-${k}`, catId: cat ? cat.id : null, name: cat ? cat.name : 'Diğer ürünler',
        part: k + 1, parts, items: items.slice(k * MAX_ITEMS, (k + 1) * MAX_ITEMS),
      });
    }
  });
  return out;
}

function slotPos(a, side, s, lv, j) {
  const { AISLE_W, SEC_W, SLOT_W, LEVELS } = DIM;
  const faceX = side === 'L' ? a.xc - AISLE_W / 2 : a.xc + AISLE_W / 2;
  const z = side === 'L' ? a.zf - s * SEC_W - (j + 0.5) * SLOT_W : a.zb + s * SEC_W + (j + 0.5) * SLOT_W;
  return { side, s, lv, j, faceX, nx: side === 'L' ? 1 : -1, z, y: LEVELS[lv] };
}

/**
 * Plan: koridorlar, raf gözleri, katı engeller (raflar, duvarlar, kasa), sınırlar.
 * groups: groupAisles() çıktısı.
 * opts.cold: soğutucu dolap olacak kök kategori id'leri (Ayarlar > 3D Mağaza: reyon.soguk); reyona `cold` bayrağı
 * opts.pallets: sıra uçlarında, dış rafların arkasında palet üstünde koliler (goster.koli)
 */
export function buildLayout(groups, { cold = [], pallets = true } = {}) {
  const { SLOTS, SEC_W, LEVELS, FACE_D, AISLE_W, PITCH, MIN_SEC, MAX_SEC, PROM, CROSS, SIDE, BACK, DOOR_W } = DIM;
  const n = groups.length;
  const perRow = Math.max(1, Math.min(n, 12, Math.max(3, Math.ceil(Math.sqrt(n * 1.6)))));
  const rows = [];
  for (let i = 0; i < n; i += perRow) rows.push(groups.slice(i, i + perRow));

  const aisles = [];
  const solids = [];
  const where = new Map();   // ürün id → { a: koridor, slot: ilk göz }
  const coldIds = new Set((Array.isArray(cold) ? cold : []).map(String));
  const palletList = [];
  let zFront = -PROM;

  rows.forEach((row, r) => {
    const secs = row.map(g => clamp(Math.ceil(g.items.length / (2 * PER_SEC)), MIN_SEC, MAX_SEC));
    const depth = Math.max(...secs) * SEC_W;
    const x0 = -((row.length - 1) * PITCH) / 2;
    row.forEach((g, i) => {
      const S = secs[i];
      const a = {
        idx: aisles.length, num: aisles.length + 1, row: r, key: g.key, catId: g.catId, name: g.name, part: g.part, parts: g.parts,
        xc: x0 + i * PITCH, zf: zFront, zb: zFront - S * SEC_W, S, products: [], slots: [], subMarks: [],
      };
      a.label = g.parts > 1 ? `${g.name} · ${g.part}` : g.name;
      a.cold = g.catId != null && coldIds.has(String(g.catId));

      // Göz sırası: sol yüz, sonra sağ yüz; her bölümde üst raftan alta, soldan sağa
      const order = [];
      for (const side of ['L', 'R']) {
        for (let s = 0; s < S; s++) {
          for (let lv = LEVELS.length - 1; lv >= 0; lv--) for (let j = 0; j < SLOTS; j++) order.push([side, s, lv, j]);
        }
      }
      const k = g.items.length;
      const base = Math.floor(order.length / k);
      const extra = order.length - base * k;
      let cur = 0;
      g.items.forEach((it, pi) => {
        const f = base + (Math.floor(((pi + 1) * extra) / k) - Math.floor((pi * extra) / k));
        const prod = { p: it.p, sub: it.sub, pi, slots: [] };
        for (let q = 0; q < f && cur < order.length; q++) {
          const slot = slotPos(a, ...order[cur++]);
          slot.pid = it.p.id;
          slot.pi = pi;
          slot.first = q === 0;
          prod.slots.push(a.slots.length);
          a.slots.push(slot);
        }
        if (!where.has(it.p.id) && prod.slots.length) where.set(it.p.id, { a: a.idx, slot: prod.slots[0] });
        a.products.push(prod);
      });

      // Raf başlıkları: her yüzün her bölümünde, alt reyon değişince alt reyonun adı
      for (const side of ['L', 'R']) {
        let last = null;
        for (let s = 0; s < S; s++) {
          const first = a.slots.find(sl => sl.side === side && sl.s === s);
          const sub = first ? a.products[first.pi].sub : null;
          const name = sub ? sub.name : '';
          if (name && name !== last) a.subMarks.push({ side, s, name });
          last = name || last;
        }
      }

      const fl = a.xc - AISLE_W / 2;
      const fr = a.xc + AISLE_W / 2;
      solids.push({ x0: fl - FACE_D, x1: fl, z0: a.zb, z1: a.zf, kind: 'shelf' });
      solids.push({ x0: fr, x1: fr + FACE_D, z0: a.zb, z1: a.zf, kind: 'shelf' });
      aisles.push(a);
    });
    // Palet: sıranın iki ucunda, en dıştaki rafın arkasına yaslı (yan koridorda, yürüyüşü kapatmaz)
    if (pallets) {
      [aisles[aisles.length - row.length], aisles[aisles.length - 1]].forEach((a, k) => {
        const sgn = k === 0 ? -1 : 1;
        const back = a.xc + sgn * (AISLE_W / 2 + FACE_D);
        const len = a.zf - a.zb;
        const n = Math.max(1, Math.floor(len / 2.6));
        for (let q = 0; q < n; q++) {
          const z = a.zf - (len * (q + 0.5)) / n;
          const x0 = sgn < 0 ? back - 0.06 - 0.8 : back + 0.06;
          palletList.push({ x: x0 + 0.4, z, w: 0.8, d: 1.2, side: sgn, a: a.idx });
          solids.push({ x0, x1: x0 + 0.8, z0: z - 0.6, z1: z + 0.6, kind: 'pallet' });
        }
      });
    }
    zFront -= depth + CROSS;
  });

  const halfW = (perRow * PITCH) / 2 + SIDE;
  const bounds = { minX: -halfW, maxX: halfW, minZ: zFront + CROSS - BACK, maxZ: 0 };
  const T = 0.3;
  solids.push({ x0: bounds.minX - T, x1: bounds.minX, z0: bounds.minZ - T, z1: T, kind: 'wall' });
  solids.push({ x0: bounds.maxX, x1: bounds.maxX + T, z0: bounds.minZ - T, z1: T, kind: 'wall' });
  solids.push({ x0: bounds.minX - T, x1: bounds.maxX + T, z0: bounds.minZ - T, z1: bounds.minZ, kind: 'wall' });
  solids.push({ x0: bounds.minX, x1: -DOOR_W / 2, z0: 0, z1: T, kind: 'wall' });
  solids.push({ x0: DOOR_W / 2, x1: bounds.maxX, z0: 0, z1: T, kind: 'wall' });

  // Dış meydan: girişin önü; yanlarda saksılı sınır
  const plaza = { x0: -9, x1: 9, z0: T, z1: 15 };
  solids.push({ x0: plaza.x0 - 0.6, x1: plaza.x0, z0: T, z1: plaza.z1, kind: 'planter' });
  solids.push({ x0: plaza.x1, x1: plaza.x1 + 0.6, z0: T, z1: plaza.z1, kind: 'planter' });
  solids.push({ x0: plaza.x0 - 0.6, x1: plaza.x1 + 0.6, z0: plaza.z1, z1: plaza.z1 + 0.6, kind: 'planter' });

  // Kasa: girişin sağında, ön koridorda; tıklanınca sepet açılır
  const kx = Math.min(halfW - 2.4, DOOR_W / 2 + 4.2);
  const checkout = { x: kx, z: -2.6, w: 2.4, d: 0.8 };
  solids.push({ x0: kx - 1.2, x1: kx + 1.2, z0: -3.0, z1: -2.2, kind: 'checkout' });
  solids.push({ x0: kx + 0.25, x1: kx + 0.85, z0: -2.2, z1: -1.68, kind: 'person' }); // kasiyer

  return { dims: DIM, perRow, aisles, solids, bounds, plaza, checkout, where, pallets: palletList };
}

/** Bir noktanın içinde olduğu koridor (yoksa -1): rafların arasında, ön ve arka uçlarda biraz pay */
export function aisleAt(layout, x, z) {
  if (layout.aisleAt) return layout.aisleAt(x, z); // manav çarşısı: sokak hesabı (street.js)
  const { AISLE_W, FACE_D } = DIM;
  for (const a of layout.aisles) {
    if (Math.abs(x - a.xc) <= AISLE_W / 2 + FACE_D && z <= a.zf + 1.4 && z >= a.zb - 0.6) return a.idx;
  }
  return -1;
}

/** Ürünün önünde durulacak yer ve bakış yönü (yaw, radyan; 0 = -z yönü) */
export function standFor(layout, pid) {
  const hit = layout.where.get(pid);
  if (!hit) return null;
  const a = layout.aisles[hit.a];
  const s = a.slots[hit.slot];
  const x = s.standX ?? s.faceX + s.nx * 1.15; // manav kasası: tezgahın önündeki şerit
  return { x, z: s.z, yaw: s.nx > 0 ? Math.PI / 2 : -Math.PI / 2, aisle: a.idx, slot: hit.slot };
}
