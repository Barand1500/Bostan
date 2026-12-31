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

/*
 * Mağaza Stüdyosu (config.duzen.reyon): reyonlar elle de yerleştirilebilir. Bir reyonun kapladığı yer koridor ve iki
 * yanındaki raflardır (PITCH genişliğinde); iki reyon yan yana konunca rafları sırt sırta değer. Reyonun önü
 * FRONT_MAX'tan ileri gelemez (giriş, kasa ve giriş panosu önde kalır); reyonlar birbirinin içine giremez.
 *
 * Dönüş (r, çeyrek tur): reyon kendi ekseninde, döndürülmemiş haliyle kurulur (xc, zf, zb ve raf gözleri bu
 * "kanonik" çerçevededir: koridor z boyunca, ön uç +z'de). Dünyadaki yeri, ön ucun ortası (xc, zf) çevresinde
 * r × 90° dönmüş halidir (r = 1: ön uç +x'e bakar). r = 0'da kanonik ve dünya aynıdır. Dünyada konum gereken
 * her yer toWorld / rectW / slotAt / slotYaw ile çevirir; çizim modülleri geometriyi kanonik kurup döndürür.
 */
export const HALF = DIM.PITCH / 2;
export const FRONT_MAX = -3.0;
/** Kurye aracının ölçüleri (courier.js çizer; yükleme yeri plana göre bunlarla ayrılır) */
export const VAN = { len: 4.7, w: 1.96, h: 2.28 };
/** Cephe camının kapıdan uzak ucu (world.js camları buraya kadar çizer) */
export const glassEnd = (bounds) => Math.max(DIM.DOOR_W / 2 + 1.4, Math.min(8, bounds.maxX - 0.8));
export const GRID = 0.25;
/** Reyonun bölüm sayısı (derinliği): ürün sayısına göre */
export const secsOf = (count) => clamp(Math.ceil(count / (2 * PER_SEC)), DIM.MIN_SEC, DIM.MAX_SEC);

const ROT = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // çeyrek turun [cos, sin] değeri (Ry: x' = x·c + z·s, z' = -x·s + z·c)
/** Dönüşü 0-3 arasına getirir (kayıttaki bozuk değer 0 olur) */
export const rotOf = (r) => (((Math.round(Number(r) || 0) % 4) + 4) % 4);
/** Reyonun dünyadaki dönüş açısı (radyan) */
export const yawOf = (a) => ((a.rot || 0) * Math.PI) / 2;
/** Kanonik noktayı dünyaya çevirir; a: { xc, zf, rot } */
export function toWorld(a, x, z) {
  if (!a.rot) return [x, z];
  const [c, s] = ROT[a.rot];
  const dx = x - a.xc;
  const dz = z - a.zf;
  return [a.xc + dx * c + dz * s, a.zf - dx * s + dz * c];
}
/** Dünyadaki noktayı reyonun kanonik çerçevesine çevirir */
export function toLocal(a, x, z) {
  if (!a.rot) return [x, z];
  const [c, s] = ROT[a.rot];
  const dx = x - a.xc;
  const dz = z - a.zf;
  return [a.xc + dx * c - dz * s, a.zf + dx * s + dz * c];
}
/** Kanonik dikdörtgeni dünyaya çevirir (90°'lik dönüşte yine eksenlere paralel kalır); diğer alanları korur */
export function rectW(a, r) {
  if (!a.rot) return r;
  const [x0, z0] = toWorld(a, r.x0, r.z0);
  const [x1, z1] = toWorld(a, r.x1, r.z1);
  return { ...r, x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) };
}
/** Reyonun zemindeki dikdörtgeni (dünyada): ön ucun ortası (xc, zf), bölüm sayısı S, dönüş rot */
export const footOf = (xc, zf, S, rot = 0) => rectW({ xc, zf, rot }, { x0: xc - HALF, x1: xc + HALF, z0: zf - S * DIM.SEC_W, z1: zf });
/** Gözün dünyadaki noktası: ön yüzden rafın içine doğru off metre (manav kasasında dönüş yok, olduğu gibi) */
export const slotAt = (a, s, off = 0) => toWorld(a, s.faceX - s.nx * off, s.z);
/** Göze dönük bakış açısı: rafın önündeki müşterinin yönü; çerçeve ve eldeki ürün de bu açıyla döner */
export const slotYaw = (a, s) => (s.nx > 0 ? Math.PI / 2 : -Math.PI / 2) + yawOf(a);
/** İki dikdörtgen iç içe mi (değmek serbest) */
export const overlaps = (a, b, m = 0.01) => a.x0 < b.x1 - m && a.x1 > b.x0 + m && a.z0 < b.z1 - m && a.z1 > b.z0 + m;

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

/** Gözün kanonik yeri (reyon döndürülmüşse dünyadaki yeri slotAt verir) */
function slotPos(a, side, s, lv, j) {
  const { AISLE_W, SEC_W, SLOT_W, LEVELS } = DIM;
  const faceX = side === 'L' ? a.xc - AISLE_W / 2 : a.xc + AISLE_W / 2;
  const z = side === 'L' ? a.zf - s * SEC_W - (j + 0.5) * SLOT_W : a.zb + s * SEC_W + (j + 0.5) * SLOT_W;
  return { side, s, lv, j, faceX, nx: side === 'L' ? 1 : -1, z, y: LEVELS[lv] };
}

/** Otomatik yerleşim: reyonlar sıra sıra, her sıra girişe göre ortalı (Stüdyo kullanılmadıysa mağaza böyle kurulur) */
function autoRows(list, zStart) {
  const { SEC_W, PITCH, CROSS } = DIM;
  const n = list.length;
  const perRow = Math.max(1, Math.min(n, 12, Math.max(3, Math.ceil(Math.sqrt(n * 1.6)))));
  const out = [];
  let zFront = zStart;
  for (let i = 0; i < n; i += perRow) {
    const row = list.slice(i, i + perRow);
    const depth = Math.max(...row.map(g => g.S)) * SEC_W;
    const x0 = -((row.length - 1) * PITCH) / 2;
    row.forEach((g, j) => out.push({ g, xc: x0 + j * PITCH, zf: zFront, rot: 0 }));
    zFront -= depth + CROSS;
  }
  return { out, perRow };
}

/**
 * Reyonların yeri. place (config.duzen.reyon: { x, z, r }) boşsa otomatik sıralar. Doluysa elle yerleştirilenler
 * kaydedilen yerde ve yönde; yeri kaydedilmemiş (sonradan eklenen) reyonlar hepsinin arkasına yeni sıralar halinde
 * dizilir. Ürün sayısı artıp derinleşen bir reyon başkasının üstüne binerse arkaya kayar (mağaza hiçbir veriyle bozulmaz).
 */
export function placeAisles(groups, place) {
  const { PROM, CROSS } = DIM;
  const list = groups.map(g => ({ key: g.key, S: secsOf(g.items.length) }));
  const fixed = place && typeof place === 'object' ? place : {};
  const manual = list.filter(g => fixed[g.key]);
  if (!manual.length) {
    const { out, perRow } = autoRows(list, -PROM);
    return { pos: out.map(o => ({ xc: o.xc, zf: o.zf, S: o.g.S, rot: 0 })), perRow, manual: false };
  }
  const pos = new Array(list.length);
  const taken = [];
  // Önü FRONT_MAX'ı geçmesin (dönmüş reyonda ön ucun ortası dikdörtgenin önü değildir); yer doluysa arkaya kayar
  const fit = (xc, zf, S, rot) => {
    const lim = Math.floor((FRONT_MAX - footOf(0, 0, S, rot).z1) / GRID + 1e-9) * GRID;
    let z = Math.min(lim, Math.round(zf / GRID) * GRID);
    for (let guard = 0; guard < 800; guard++, z -= GRID) {
      const f = footOf(xc, z, S, rot);
      if (!taken.some(t => overlaps(f, t))) { taken.push(f); return z; }
    }
    taken.push(footOf(xc, z, S, rot));
    return z;
  };
  list.forEach((g, i) => {
    const p = fixed[g.key];
    if (!p) return;
    const rot = rotOf(p.r);
    const xc = Math.round(p.x / GRID) * GRID;
    pos[i] = { xc, zf: fit(xc, p.z, g.S, rot), S: g.S, rot };
  });
  const rest = list.map((g, i) => ({ ...g, i })).filter(g => !pos[g.i]);
  if (rest.length) {
    const back = Math.min(...pos.filter(Boolean).map(p => footOf(p.xc, p.zf, p.S, p.rot).z0)) - CROSS;
    autoRows(rest, Math.min(FRONT_MAX, back)).out.forEach(o => { pos[o.g.i] = { xc: o.xc, zf: fit(o.xc, o.zf, o.g.S, 0), S: o.g.S, rot: 0 }; });
  }
  return { pos, perRow: 0, manual: true };
}

/**
 * Plan: koridorlar, raf gözleri, katı engeller (raflar, duvarlar, kasa), sınırlar.
 * groups: groupAisles() çıktısı.
 * opts.cold: soğutucu dolap olacak kök kategori id'leri (Ayarlar > 3D Mağaza: reyon.soguk); reyona `cold` bayrağı
 * opts.pallets: dışta kalan rafların arkasında (yanında başka reyon yoksa) palet üstünde koliler (goster.koli)
 * opts.place: Mağaza Stüdyosu'nda elle verilen yerler (config.duzen.reyon); opts.shelf: kök kategori id → raf stili
 */
export function buildLayout(groups, { cold = [], pallets = true, place = null, shelf = null } = {}) {
  const { SLOTS, SEC_W, LEVELS, FACE_D, AISLE_W, SIDE, BACK, DOOR_W } = DIM;
  const placed = placeAisles(groups, place);
  // Sıra numarası: aynı ön çizgideki reyonlar bir sıra sayılır (ilk yüklenecek raflar ve önizleme turu için)
  const frontOf = (p) => Math.round(footOf(p.xc, p.zf, p.S, p.rot).z1 * 2) / 2;
  const fronts = [...new Set(placed.pos.map(frontOf))].sort((p, q) => q - p);

  const aisles = [];
  const solids = [];
  const where = new Map();   // ürün id → { a: koridor, slot: ilk göz }
  const coldIds = new Set((Array.isArray(cold) ? cold : []).map(String));
  const palletList = [];

  {
    groups.forEach((g, gi) => {
      const { xc, zf, S, rot } = placed.pos[gi];
      const a = {
        idx: aisles.length, num: aisles.length + 1, row: fronts.indexOf(frontOf(placed.pos[gi])), key: g.key, catId: g.catId, name: g.name, part: g.part, parts: g.parts,
        xc, zf, zb: zf - S * SEC_W, S, rot, products: [], slots: [], subMarks: [],
      };
      a.shelf = (g.catId != null && shelf?.[String(g.catId)]) || null; // Stüdyo: bu reyona özel raf stili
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
      a.shelfRects = [
        rectW(a, { x0: fl - FACE_D, x1: fl, z0: a.zb, z1: a.zf, kind: 'shelf' }),
        rectW(a, { x0: fr, x1: fr + FACE_D, z0: a.zb, z1: a.zf, kind: 'shelf' }),
      ];
      solids.push(...a.shelfRects);
      a.foot = footOf(a.xc, a.zf, a.S, a.rot);
      aisles.push(a);
    });
  }
  // Palet: dışta kalan rafın arkasına yaslı; yanında palet ve yürüme payı kadar boşluk yoksa (sırt sırta ya da dar aralık) konmaz.
  // Kanonik çerçevede hesaplanır, dünyaya çevrilir (yaw: paletin ve kolilerin dönüşü)
  if (pallets) {
    aisles.forEach(a => [-1, 1].forEach(sgn => {
      const back = a.xc + sgn * (AISLE_W / 2 + FACE_D);
      const strip = rectW(a, sgn < 0 ? { x0: back - 2.1, x1: back, z0: a.zb, z1: a.zf } : { x0: back, x1: back + 2.1, z0: a.zb, z1: a.zf });
      if (aisles.some(b => b !== a && overlaps(strip, b.foot))) return;
      const len = a.zf - a.zb;
      const n = Math.max(1, Math.floor(len / 2.6));
      for (let q = 0; q < n; q++) {
        const z = a.zf - (len * (q + 0.5)) / n;
        const x0 = sgn < 0 ? back - 0.06 - 0.8 : back + 0.06;
        const [wx, wz] = toWorld(a, x0 + 0.4, z);
        palletList.push({ x: wx, z: wz, w: 0.8, d: 1.2, side: sgn, a: a.idx, yaw: yawOf(a) });
        solids.push(rectW(a, { x0, x1: x0 + 0.8, z0: z - 0.6, z1: z + 0.6, kind: 'pallet' }));
      }
    }));
  }

  // Sınırlar: girişe göre simetrik (cephe ortada); reyonların çevresinde yan ve arka koridor payı
  const ext = aisles.length ? Math.max(...aisles.map(a => Math.max(Math.abs(a.foot.x0), Math.abs(a.foot.x1)))) : HALF;
  const halfW = Math.max(ext, HALF) + SIDE;
  const minZ = (aisles.length ? Math.min(...aisles.map(a => a.foot.z0)) : -DIM.PROM - DIM.MIN_SEC * SEC_W) - BACK;
  const bounds = { minX: -halfW, maxX: halfW, minZ, maxZ: 0 };
  const T = 0.3;
  solids.push({ x0: bounds.minX - T, x1: bounds.minX, z0: bounds.minZ - T, z1: T, kind: 'wall' });
  solids.push({ x0: bounds.maxX, x1: bounds.maxX + T, z0: bounds.minZ - T, z1: T, kind: 'wall' });
  solids.push({ x0: bounds.minX - T, x1: bounds.maxX + T, z0: bounds.minZ - T, z1: bounds.minZ, kind: 'wall' });
  solids.push({ x0: bounds.minX, x1: -DOOR_W / 2, z0: 0, z1: T, kind: 'wall' });
  solids.push({ x0: DOOR_W / 2, x1: bounds.maxX, z0: 0, z1: T, kind: 'wall' });

  // Dış meydan: girişin önü; yanlarda saksılı sınır. Sağ saksının cepheye yakın ucu yükleme yolu: kurye aracı buradan
  // girip çıkar (courier.js); yayaya bariyerle kapalı
  const plaza = { x0: -9, x1: 9, z0: T, z1: 15 };
  const dockZ1 = 3.6;
  solids.push({ x0: plaza.x0 - 0.6, x1: plaza.x0, z0: T, z1: plaza.z1, kind: 'planter' });
  solids.push({ x0: plaza.x1, x1: plaza.x1 + 0.6, z0: dockZ1, z1: plaza.z1, kind: 'planter' });
  solids.push({ x0: plaza.x0 - 0.6, x1: plaza.x1 + 0.6, z0: plaza.z1, z1: plaza.z1 + 0.6, kind: 'planter' });
  solids.push({ x0: plaza.x1, x1: plaza.x1 + 0.6, z0: T, z1: dockZ1, kind: 'gate' });

  // Kasa: girişin sağında, ön koridorda; tıklanınca sepet açılır
  const kx = Math.min(halfW - 2.4, DOOR_W / 2 + 4.2);
  const checkout = { x: kx, z: -2.6, w: 2.4, d: 0.8 };
  solids.push({ x0: kx - 1.2, x1: kx + 1.2, z0: -3.0, z1: -2.2, kind: 'checkout' });
  solids.push({ x0: kx + 0.25, x1: kx + 0.85, z0: -2.2, z1: -1.68, kind: 'person' }); // kasiyer

  // Yükleme yeri: araç camın önüne, kasadan bakınca kasiyerin ardında görünecek yere park eder (kapının önünü kapatmaz)
  const park = { z: 2.45, len: VAN.len, w: VAN.w };
  {
    const camX = kx - 0.12;
    const camZ = checkout.z - 1.85;
    const f = (park.z - camZ) / (0.15 - camZ);
    const seen = (x) => camX + (x - camX) * f;
    const mid = (seen(DOOR_W / 2 + 0.6) + seen(glassEnd(bounds))) / 2;
    park.x = Math.min(plaza.x1 - 0.8 - VAN.len / 2, Math.max(DOOR_W / 2 + 1.0 + VAN.len / 2, mid));
  }
  const dock = { x0: plaza.x1, x1: plaza.x1 + 0.6, z0: T, z1: dockZ1, park };

  return { dims: DIM, perRow: placed.perRow, manual: placed.manual, aisles, solids, bounds, plaza, checkout, dock, where, pallets: palletList };
}

/** Bir noktanın içinde olduğu koridor (yoksa -1): rafların arasında, ön ve arka uçlarda biraz pay */
export function aisleAt(layout, x, z) {
  if (layout.aisleAt) return layout.aisleAt(x, z); // manav çarşısı: sokak hesabı (street.js)
  const { AISLE_W, FACE_D } = DIM;
  for (const a of layout.aisles) {
    const [lx, lz] = toLocal(a, x, z);
    if (Math.abs(lx - a.xc) <= AISLE_W / 2 + FACE_D && lz <= a.zf + 1.4 && lz >= a.zb - 0.6) return a.idx;
  }
  return -1;
}

/** Kişinin mağazadaki yeri, insan diliyle: "Reyon 3 · Temizlik", "Kasada", "Mağazanın önünde" (Canlı Mağaza ve Canlı Pano) */
export function placeName(layout, x, z) {
  if (typeof x !== 'number') return 'Giriyor';
  const street = !!layout.street;
  const i = aisleAt(layout, x, z);
  if (i >= 0) { const a = layout.aisles[i]; return `${street ? 'Tezgah' : 'Reyon'} ${a.num} · ${a.label}`; }
  const k = layout.checkout;
  if (k && Math.hypot(x - k.x, z - k.z) < 2.8) return 'Kasada';
  if (!street && z > 0.4) return 'Mağazanın önünde';
  return street ? 'Çarşıda' : 'Mağazada';
}

/** Ürünün önünde durulacak yer ve bakış yönü (yaw, radyan; 0 = -z yönü) */
export function standFor(layout, pid) {
  const hit = layout.where.get(pid);
  if (!hit) return null;
  const a = layout.aisles[hit.a];
  const s = a.slots[hit.slot];
  const [x, z] = toWorld(a, s.standX ?? s.faceX + s.nx * 1.15, s.z); // manav kasası: tezgahın önündeki şerit
  return { x, z, yaw: slotYaw(a, s), aisle: a.idx, slot: hit.slot };
}

/**
 * Hazır dizilişler (Mağaza Stüdyosu): reyonların yeri ve yönü, fırsat köşesinin yeri; config.duzen yaması döner.
 * aisles: şu anki planın reyonları (key, S; sırası reyon numarası).
 *   klasik: otomatik sıralar (Stüdyo kullanılmamış hali)
 *   cadde : reyonlar iki blokta, ortada girişten arkaya geniş cadde; fırsat köşesi caddenin ortasında
 *   enine : reyonlar enine, ortadaki omurga koridoruna bakar; fırsat köşesi omurganın başında
 *   depo  : reyonlar arasında palet payı; toptan deposu havası (koliler açıksa aralarda palet yığınları)
 */
export function presetDuzen(kind, aisles) {
  const { SEC_W, PITCH, PROM, CROSS } = DIM;
  const n = aisles.length;
  const len = (a) => a.S * SEC_W;
  const perRow = Math.max(1, Math.min(n, 12, Math.max(3, Math.ceil(Math.sqrt(n * 1.6)))));
  const reyon = {};
  // yerler ızgarada (kayıtta ve placeAisles'ta kaymasın); sıralar arası geriye, sütunlar dışa yuvarlanır (ara koridor daralmaz)
  const back = (z) => Math.floor(z / GRID + 1e-9) * GRID;
  const out = (x) => Math.ceil(x / GRID - 1e-9) * GRID;
  if (kind === 'cadde') {
    const AV = 6;
    const k = Math.max(1, Math.ceil(perRow / 2)); // her yanda sütun
    let zf = -PROM;
    const rows = [];
    for (let i = 0; i < n; i += 2 * k) {
      const row = aisles.slice(i, i + 2 * k);
      const depth = Math.max(...row.map(len));
      // sırayla sol, sağ: numaralar caddenin iki yanına dağılır, küçük numara caddeye yakın
      row.forEach((a, j) => { reyon[a.key] = { x: (j % 2 ? 1 : -1) * (AV / 2 + HALF + Math.floor(j / 2) * PITCH), z: zf }; });
      rows.push({ zf, zb: zf - depth });
      zf = back(zf - depth - CROSS);
    }
    // fırsat köşesi: ortaya en yakın ara koridorun caddeyle kesiştiği yer (tek sıra varsa sıranın ortası)
    const mid = (rows[0].zf + rows[rows.length - 1].zb) / 2;
    const cross = rows.slice(0, -1).map(r => r.zb - CROSS / 2);
    const z = cross.length ? cross.reduce((p, q) => (Math.abs(q - mid) < Math.abs(p - mid) ? q : p)) : (rows[0].zf + rows[0].zb) / 2;
    return { reyon, ada: { x: 0, z: Math.round(z * 10) / 10 }, sepet: null, pano: null };
  }
  if (kind === 'enine') {
    const SP = 5; // omurga
    const side = Math.ceil(n / 2);
    const k = Math.max(1, Math.round(Math.sqrt(side / 4))); // her yanda sütun
    const m = Math.ceil(side / k);                          // sütunda sırt sırta reyon
    const lmax = Math.max(...aisles.map(len));
    aisles.forEach((a, i) => {
      const sg = i % 2 ? 1 : -1;
      const q = Math.floor(i / 2);
      const edge = out(SP / 2 + Math.floor(q / m) * (lmax + CROSS));
      // sol yandakiler +x'e (r 1), sağdakiler -x'e (r 3) bakar: ön uçları omurgada
      reyon[a.key] = { x: sg * edge, z: -PROM - HALF - (q % m) * PITCH, r: sg < 0 ? 1 : 3 };
    });
    return { reyon, ada: { x: 0, z: -PROM - HALF }, sepet: null, pano: null };
  }
  if (kind === 'depo') {
    const GAP = 2.5; // iki reyon arası: iki yanın paleti sığar (PITCH + GAP = 6 m, ızgarada)
    const per = Math.max(1, Math.min(n, 8, Math.max(2, Math.ceil(Math.sqrt(n * 1.1)))));
    let zf = -PROM;
    for (let i = 0; i < n; i += per) {
      const row = aisles.slice(i, i + per);
      const x0 = -((row.length - 1) * (PITCH + GAP)) / 2;
      row.forEach((a, j) => { reyon[a.key] = { x: x0 + j * (PITCH + GAP), z: zf }; });
      zf = back(zf - Math.max(...row.map(len)) - CROSS - 0.9);
    }
    return { reyon, ada: null, sepet: null, pano: null };
  }
  return { reyon: {}, ada: null, sepet: null, pano: null };
}
