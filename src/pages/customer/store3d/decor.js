import * as THREE from 'three';
import { DIM, toWorld, yawOf } from './layout';
import { rayFree } from './nav';
import * as art from './art';
import { canvasTex, quad, mergeAll, buildAtlas } from './world';
import { aisleBrands, money } from './highlights';
import { toAisle } from './xf';
import { TREE, buildTree, xmasHeaderCanvas } from './xmas';

/*
 * Mağazanın canlı süsü: içeride ışıklı mağaza adı, duvar afişleri, tavandan asılı kampanya afişleri, LED kayan yazı,
 * girişte fırsat adası, sepet yığını, reyon panosu, saksılar, yerde karşılama yazısı, kasada yürüyen bant, duvarda
 * marka şeridi, raf uçlarında ve tabelaların altında marka logoları (config.markaLogo).
 * Yılbaşında (o.xmas) fırsat adasının yerinde süslü Noel ağacı; fırsat ürünleri ağacın kaidesinde dizili (xmas.js).
 * Hepsi gerçek veriden (highlights.js): uydurma ürün ya da fiyat yok. Reyon tabelaları (world.js), afişler ve
 * adadaki ürünler tıklanır: tabela → o reyona yürü, ürün → yol tarifi.
 * Durağan parçalar malzemeye göre birleştirilir; her karede yalnız LED kaydırma, bant ve ada tabelası döner.
 */

const EYE = DIM.EYE;
const box = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
const cyl = (r0, r1, h, x, y, z, seg = 12) => { const g = new THREE.CylinderGeometry(r0, r1, h, seg); g.translate(x, y, z); return g; };
/** Yere yatık dörtgen: u → +x, v → -z (yazının üstü mağazanın içine bakar) */
const flat = (cx, y, cz, w, d) => { const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); g.translate(cx, y, cz); return g; };
/** x yönünde yatay çubuk */
const rodX = (len, r, x, y, z) => { const g = new THREE.CylinderGeometry(r, r, len, 8); g.rotateZ(Math.PI / 2); g.translate(x, y, z); return g; };

const LED = { rows: 24, cols: 176, cw: 2048, speed: 30 };
const LED_C = { name: '#ffb43a', old: '#c98a34', price: '#ffe8ad', tag: '#ff6b1f' };

/** Fırsat adasında gösterilecekler: indirim varsa yalnız indirimler, yoksa yeni / fiyatı değişen ürünler */
function islandItems(highlights, where, max) {
  const on = highlights.filter(h => where?.has(h.id));
  const by = (k) => on.filter(h => h.kind === k);
  let list = by('indirim');
  let kind = 'indirim';
  if (!list.length) { list = by('yeni'); kind = 'yeni'; }
  if (!list.length) { list = by('fiyat'); kind = 'fiyat'; }
  if (!list.length) return { kind: null, list: [] };
  list = [...list.filter(h => h.p?.image), ...list.filter(h => !h.p?.image)].slice(0, max);
  return { kind, list };
}

// Saksı türleri: gövde yarıçapı (katı engel) ve boy (Stüdyo'da seçim kutusu)
export const PLANT = { bush: { r: 0.27, h: 1.25 }, blade: { r: 0.22, h: 1.05 }, agac: { r: 0.3, h: 2.15 } };
export const ISLAND_S = 1.8;
export const BASKET = { w: 0.52, d: 0.4, h: 0.55 };
/** Reyon panosu: çerçeveli pano ve iki ayak; boyu reyon sayısına göre (pano 1,9 m genişlikte) */
export const panoSize = (n) => { const dh = 1.9 * (art.directoryHeight(n) / 1024); return { w: 1.96, d: 0.14, dh, h: 0.5 + dh + 0.03 }; };
/** Döndürülebilen öğenin zemindeki eni ve boyu: tek çeyrek turda yer değiştirir */
export const turned = (w, d, r) => ((r || 0) % 2 ? [d, w] : [w, d]);
const POSTER_Y = { o: 1.72, b: 1.52 };

/** Afişin duvardaki yeri: d (L sol, R sağ, B arka), u (duvar boyunca); duvarın içinde kalır */
export function posterAt(bounds, d, u, w) {
  const m = w / 2 + 0.35;
  if (d === 'B') { const x = Math.max(bounds.minX + m, Math.min(bounds.maxX - m, u)); return { d, u: x, x, z: bounds.minZ, nx: 0, nz: 1 }; }
  const z = Math.max(bounds.minZ + m, Math.min(-0.6 - m, u));
  return { d, u: z, x: d === 'L' ? bounds.minX : bounds.maxX, z, nx: d === 'L' ? 1 : -1, nz: 0 };
}

/** Afiş ölçüsü: boyut (o normal, b büyük) */
export const posterSize = (boyut, mobile) => {
  const PW = boyut === 'b' ? 1.6 : (mobile ? 1.1 : 1.2);
  return { w: PW, h: PW * (art.POSTER.h / art.POSTER.w), y: POSTER_Y[boyut] || POSTER_Y.o };
};

/** Katı engeller bir dikdörtgenle çakışıyor mu; mağazanın içinde mi */
const rectFree = (layout, r, extra = []) => {
  const { bounds } = layout;
  if (r.x0 < bounds.minX + 0.05 || r.x1 > bounds.maxX - 0.05 || r.z0 < bounds.minZ + 0.05 || r.z1 > -0.35) return false;
  return ![...layout.solids, ...extra].some(s => s.kind !== 'planter' && s.kind !== 'wall' && r.x0 < s.x1 && r.x1 > s.x0 && r.z0 < s.z1 && r.z1 > s.z0);
};

/**
 * Dekorun planı: yerleri ve katı engelleri (motor çarpışmaya ve yol bulmaya ekler). Saf hesap, sahne kurmaz.
 * highlights değişmedikçe aynı sonucu verir. duzen (config.duzen): Mağaza Stüdyosu'nda taşınan ada, sepet, reyon panosu,
 * saksılar, afişler; boş alanlar varsayılan yerlerinde. Sepet ve pano döndürülebilir (r: çeyrek tur). Bir şeyin üstüne
 * düşen öğe (reyon sonradan büyüdüyse) yerine konamazsa ada, sepet ve pano varsayılan yere döner, saksı konmaz.
 */
export function decorPlan(layout, highlights = [], { mobile = false, duzen = null, afis = true, xmas = false } = {}) {
  const { bounds } = layout;
  const hw = DIM.DOOR_W / 2;
  const D = duzen || {};
  const solids = [];
  const rectOf = (x, z, w, d) => ({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
  const isl = islandItems(highlights, layout.where, mobile ? 6 : 8);
  let island = null;
  if (isl.list.length || xmas) { // Yılbaşında ağaç ürün olmasa da kurulur
    const def = { x: Math.max(bounds.minX + 2.2, -4.4), z: -4.5 };
    const tries = [D.ada, def].filter(Boolean);
    // varsayılan yer de doluysa ön koridorda boş bir yer aranır
    for (let dz = 0; dz < 6; dz += 0.5) for (const dx of [0, -1, 1, -2, 2, -3, 3]) tries.push({ x: def.x + dx, z: def.z + dz });
    const ok = tries.find(t => rectFree(layout, rectOf(t.x, t.z, ISLAND_S, ISLAND_S)));
    if (ok) {
      island = { x: ok.x, z: ok.z, s: ISLAND_S, moved: !!D.ada && ok === D.ada };
      solids.push({ ...rectOf(island.x, island.z, ISLAND_S, ISLAND_S), kind: 'decor', id: 'ada' });
    }
  }
  const bDef = { x: hw + 1.0, z: -0.62 };
  const bPick = [D.sepet, bDef].filter(Boolean).find(t => rectFree(layout, rectOf(t.x, t.z, ...turned(BASKET.w, BASKET.d, t.r)), solids)) || bDef;
  const baskets = { x: bPick.x, z: bPick.z, r: bPick.r || 0 };
  solids.push({ ...rectOf(baskets.x, baskets.z, ...turned(BASKET.w, BASKET.d, baskets.r)), kind: 'decor', id: 'sepet' });

  // Reyon panosu: varsayılanı kapının solunda, girişe bakar
  const PS = panoSize(layout.aisles.length);
  const pDef = { x: -(hw + 2.5), z: -2.4 };
  const pPick = [D.pano, pDef].filter(Boolean).find(t => rectFree(layout, rectOf(t.x, t.z, ...turned(PS.w, PS.d, t.r)), solids)) || pDef;
  const pano = { x: pPick.x, z: pPick.z, r: pPick.r || 0, ...PS };
  solids.push({ ...rectOf(pano.x, pano.z, ...turned(PS.w, PS.d, pano.r)), kind: 'decor', id: 'pano' });

  let plants;
  if (Array.isArray(D.saksi)) {
    // mağaza sonradan daraldıysa duvar dışında kalan saksı en yakın duvarın dibine gelir
    const cl = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    plants = D.saksi.map((s, i) => {
      const kind = PLANT[s.t] ? s.t : 'bush', r = PLANT[kind].r + 0.07;
      return { x: cl(s.x, bounds.minX + r, bounds.maxX - r), z: cl(s.z, bounds.minZ + r, -0.36 - r), kind, i };
    });
  }
  else {
    plants = [
      { x: -(hw + 0.95), z: -0.62, kind: 'blade' },
      { x: bounds.minX + 0.75, z: -0.75, kind: 'bush' },
      { x: bounds.maxX - 0.75, z: -0.75, kind: 'bush' },
    ];
    if (!mobile) plants.push({ x: bounds.minX + 0.75, z: -7.0, kind: 'blade' }, { x: bounds.maxX - 0.75, z: -7.0, kind: 'blade' });
    if (island) plants.push({ x: island.x - 1.55, z: island.z + 0.9, kind: 'bush' });
    plants.forEach((p, i) => { p.i = i; });
  }
  plants = plants.filter(p => {
    const r = PLANT[p.kind].r;
    const rect = rectOf(p.x, p.z, r * 2, r * 2);
    if (!rectFree(layout, rect, solids)) return false;
    solids.push({ ...rect, kind: 'decor', id: `s:${p.i}` });
    return true;
  });

  // Duvar afişleri: Stüdyo'da yerleştirildiyse o liste, yoksa iki yan duvarda eşit aralıklı yerler
  let posters = [];
  if (afis) {
    if (Array.isArray(D.afis)) {
      posters = D.afis.map((f, i) => {
        const sz = posterSize(f.boyut, mobile);
        return { ...posterAt(bounds, f.d, f.u, sz.w), ...sz, pid: f.pid, cerceve: f.cerceve, boyut: f.boyut, i };
      });
    } else {
      const sz = posterSize('o', mobile);
      const step = mobile ? 8.8 : 4.4;
      for (let z = -3.75; z > bounds.minZ + 1.4 && posters.length < (mobile ? 8 : 18); z -= step) {
        posters.push({ ...posterAt(bounds, 'L', z, sz.w), ...sz, pid: null, cerceve: 'lacivert', boyut: 'o', i: posters.length });
        posters.push({ ...posterAt(bounds, 'R', z, sz.w), ...sz, pid: null, cerceve: 'lacivert', boyut: 'o', i: posters.length });
      }
    }
  }
  return { island, isl, baskets, pano, plants, posters, solids };
}

/**
 * o: { highlights, siteName, logoImg, config, mobile, reduced, dv, cut(url, max) → Promise<kesim|null>, signs (world.js reyon tabelaları) }
 * Dönen: { group, pickables, hit(h, kind, engine), hover(hit, x, y, engine), pick(hit, engine), update(dt, t, engine), dispose }
 */
export function buildDecor(layout, o = {}) {
  const { highlights = [], siteName = '', logoImg = null, mobile = false, reduced = false, dv = {}, cut } = o;
  const show = o.config?.goster || {};
  const { bounds, checkout, aisles } = layout;
  const hw = DIM.DOOR_W / 2;
  // Motor planı bir kez hesaplar (çarpışma için de kullanır); yoksa burada
  const plan = o.plan || decorPlan(layout, highlights, { mobile, duzen: o.config?.duzen, afis: show.afis !== false, xmas: !!o.xmas });
  const group = new THREE.Group();
  const aniso = mobile ? 2 : 8;
  const live = { alive: true };
  const pickables = [];
  const extraTex = [];
  const jobs = []; // görsel yükleme işleri: karede en çok ikisi başlar (açılışta takılma olmasın)
  const atlases = [];
  const nameOf = siteName || 'Bostan';
  const where = layout.where;

  const std = (p) => new THREE.MeshStandardMaterial(p);
  const M = {
    white: std({ color: 0xfbfcfe, roughness: 0.5, metalness: 0.03 }),
    metal: std({ color: 0xd9dee8, roughness: 0.3, metalness: 0.6 }),
    frame: std({ color: 0x2c3560, roughness: 0.45, metalness: 0.2 }),
    dark: std({ color: 0x1b2030, roughness: 0.5, metalness: 0.25 }),
    deal: std({ color: art.C.deal, roughness: 0.45 }),
    wood: std({ color: 0xd8b98d, roughness: 0.85 }),
    woodDark: std({ color: 0xb8955f, roughness: 0.9 }),
    pot: std({ color: 0xeee8de, roughness: 0.7 }),
    potDark: std({ color: 0x3a4256, roughness: 0.6 }),
    soil: std({ color: 0x5b4636, roughness: 1 }),
    leaf: std({ color: 0x4f8a5a, roughness: 0.8, flatShading: true }),
    leafLight: std({ color: 0x79ac6f, roughness: 0.8, flatShading: true }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xfff3da, toneMapped: false }),
  };
  const G = Object.fromEntries(Object.keys(M).map(k => [k, []]));
  const add = (k, g) => G[k].push(g);
  const basic = (map, extra = {}) => new THREE.MeshBasicMaterial({ map, toneMapped: false, ...extra });

  /* ---------- Görsel yükleme (motorun kesim önbelleği) ---------- */
  const load = (url, max) => new Promise(res => { if (!url || !cut) { res(null); return; } jobs.push({ url, max, res }); });
  const dvImg = dv?.url ? load(dv.url, 256) : null;
  const imageOf = (p, max) => (p?.image ? load(p.image, max) : (dvImg || Promise.resolve(null)));

  /* ---------- Tıklanabilir öğeler ---------- */
  const tipOfAisle = (a) => ({ title: `${a.num}. Reyon · ${a.label}`, sub: 'Oraya yürü' });
  const tipOfProd = (h) => ({ title: h.name, old: h.kind === 'indirim' && h.old ? money(h.old, h.sym) : null, price: money(h.price, h.sym), sub: 'Tıkla: yol tarifi' });

  /* ---------- 1) Işıklı mağaza adı: ön koridorun üstünde asılı kanal harfler ---------- */
  {
    const { canvas, letter } = art.nameSignCanvas(nameOf, { logo: logoImg || null });
    const t = canvasTex(canvas, { aniso });
    extraTex.push(t);
    let h = 0.52 / letter;
    let w = h * (canvas.width / canvas.height);
    const maxW = Math.min(8.6, (bounds.maxX - bounds.minX) * 0.42);
    if (w > maxW) { h *= maxW / w; w = maxW; }
    const y = Math.min(DIM.CEIL - h / 2 - 0.12, 3.98);
    const z = -6.3;
    const mat = basic(t, { transparent: true, depthWrite: false });
    const m = new THREE.Mesh(mergeAll([quad(0, y, z + 0.05, 0, 1, w, h), quad(0, y, z - 0.05, 0, -1, w, h)]), mat);
    m.renderOrder = 2;
    group.add(m);
    // ince alüminyum taşıyıcı ve tavana askılar
    add('metal', box(w * 0.86, 0.05, 0.05, 0, y - h * 0.06, z));
    [-0.36, 0.36].forEach(k => add('metal', cyl(0.007, 0.007, DIM.CEIL - y, k * w, (DIM.CEIL + y) / 2, z, 6)));
  }

  /* ---------- 2) Afişler: duvarlarda çerçeveli, ön koridorda tavandan asılı (tek atlas, tek çizim) ---------- */
  const PA = art.POSTER;
  const bannerSlots = [];
  if (show.afis !== false) {
    const bx = mobile ? [8.75] : [8.75, 12.25];
    bx.forEach(x => [-1, 1].forEach(sg => { if (x < bounds.maxX - 1.6) bannerSlots.push({ x: sg * x, z: -5.9 }); }));
  }
  // Stüdyo'da ürünü seçilmiş afiş: öne çıkanlardaysa onun bilgisi, değilse rafın etiket bilgisinden (uydurma yok)
  const pidKey = new Map([...where.keys()].map(k => [String(k), k]));
  const fixedItem = (pid) => {
    const id = pid == null ? undefined : pidKey.get(String(pid));
    if (id === undefined) return null;
    const h = highlights.find(x => x.id === id);
    if (h) return { type: 'prod', h };
    const p = o.products?.get?.(id);
    const d = p && o.describe ? o.describe(p) : null;
    if (!d || !(d.price > 0)) return null;
    const deal = d.crossed != null && d.crossed > d.price;
    return { type: 'prod', h: { id, p, name: p.name, brand: p.markaAd || '', price: d.price, sym: d.sym || '₺', unit: d.unit || '', kind: deal ? 'indirim' : 'urun', old: deal ? d.crossed : null, pct: deal ? Math.round((1 - d.price / d.crossed) * 100) : 0 } };
  };
  const posterSlots = plan.posters.map(s => ({ s, fixed: fixedItem(s.pid) }));
  const autoSlots = posterSlots.filter(x => !x.fixed).length;
  // Afiş öğeleri: öne çıkan ürünler (görseli olanlar önce), azsa markalar, sonra reyonlar; boş çerçeve kalmaz
  const faceItems = [];
  if (autoSlots || bannerSlots.length) {
    const taken = new Set(posterSlots.filter(x => x.fixed).map(x => x.fixed.h.id));
    let prods = highlights.filter(h => where.has(h.id) && !taken.has(h.id));
    // Adadaki ürünler yeterince çoksa afişlerde tekrar etmez
    const isl = new Set(plan.isl.list.map(h => h.id));
    if (prods.length - isl.size >= autoSlots + bannerSlots.length * 2) prods = prods.filter(h => !isl.has(h.id));
    [...prods.filter(h => h.p?.image), ...prods.filter(h => !h.p?.image)].forEach(h => faceItems.push({ type: 'prod', h }));
    const need = autoSlots + bannerSlots.length * 2;
    if (faceItems.length < need) {
      const brands = new Map();
      aisles.forEach(a => a.products.forEach(({ p }) => {
        if (!p.markaAd) return;
        const b = brands.get(p.markaAd) || { brand: p.markaAd, logo: p.markaGorsel || null, count: 0, per: new Map() };
        b.count++;
        if (!b.logo && p.markaGorsel) b.logo = p.markaGorsel;
        b.per.set(a.idx, (b.per.get(a.idx) || 0) + 1);
        brands.set(p.markaAd, b);
      }));
      [...brands.values()].sort((p, q) => (!!q.logo - !!p.logo) || q.count - p.count).forEach(b => {
        const ai = [...b.per.entries()].sort((p, q) => q[1] - p[1])[0][0];
        faceItems.push({ type: 'brand', ...b, a: aisles[ai] });
      });
      [...aisles].sort((p, q) => q.products.length - p.products.length).forEach(a => faceItems.push({ type: 'aisle', a }));
    }
  }
  const banners = bannerSlots.slice(0, Math.floor(faceItems.length / 2));
  // Afişler: ürünü seçilmiş olan kendi ürünüyle, kalanlar sıradaki öğeyle; öğe kalmazsa o afiş konmaz
  let qi = banners.length * 2;
  const posters = posterSlots.map(x => ({ s: x.s, it: x.fixed || faceItems[qi++] || null })).filter(x => x.it);
  const nFaces = banners.length * 2 + posters.length;
  if (nFaces) {
    const cw = mobile ? 208 : PA.w;
    const ch = Math.round(cw * (PA.h / PA.w));
    const at = buildAtlas(nFaces, cw, ch, mobile ? 1024 : 2048);
    const tex = canvasTex(at.canvas, { aniso });
    const atl = { tex, dirty: true, last: -1 };
    atlases.push(atl);
    const qs = [];
    const items = [];
    const draw = (i, it, img) => {
      const { x, y } = at.rect(i);
      if (it.type === 'prod') art.drawPoster(at.ctx, x, y, cw, ch, it.h, img);
      else if (it.type === 'brand') art.drawBrandPoster(at.ctx, x, y, cw, ch, { brand: it.brand, count: it.count, aisle: it.a }, img);
      else art.drawAislePoster(at.ctx, x, y, cw, ch, { num: it.a.num, label: it.a.label, count: it.a.products.length }, img || []);
      atl.dirty = true;
    };
    const fill = (i, it) => {
      draw(i, it, null);
      let p;
      if (it.type === 'prod') p = imageOf(it.h.p, 256);
      else if (it.type === 'brand') p = it.logo ? load(it.logo, 256) : null;
      else p = Promise.all(it.a.products.filter(pr => pr.p.image).slice(0, 4).map(pr => load(pr.p.image, 160)));
      p?.then(img => { if (live.alive && img && (!Array.isArray(img) || img.some(Boolean))) draw(i, it, img); });
    };
    const itemFor = (it, glow) => (it.type === 'prod'
      ? { act: { type: 'route', pid: it.h.id }, tip: tipOfProd(it.h), glow }
      : { act: { type: 'aisle', i: it.a.idx }, tip: it.type === 'brand' ? { title: it.brand, sub: `${it.count} ürün · Reyon ${it.a.num} — oraya yürü` } : tipOfAisle(it.a), glow });
    let fi = 0;
    // Asılı afişler: iki yüzü ayrı ürün; üst ve alt alüminyum çubuk, tavana iki askı
    const BW = 1.1;
    const BH = BW * (PA.h / PA.w);
    const byTop = 4.3;
    banners.forEach(b => {
      const yc = byTop - BH / 2;
      [1, -1].forEach(n => {
        const it = faceItems[fi];
        fill(fi, it);
        qs.push(quad(b.x, yc, b.z + n * 0.006, 0, n, BW, BH, at.uv(fi)));
        items.push(itemFor(it, { x: b.x, y: yc, z: b.z + n * 0.01, nx: 0, nz: n, w: BW, h: BH, aspect: 'poster', high: true }));
        fi++;
      });
      add('metal', rodX(BW + 0.08, 0.014, b.x, byTop + 0.012, b.z));
      add('metal', rodX(BW + 0.06, 0.012, b.x, byTop - BH - 0.01, b.z));
      [-1, 1].forEach(sg => add('metal', cyl(0.005, 0.005, DIM.CEIL - byTop, b.x + sg * BW * 0.4, (DIM.CEIL + byTop) / 2, b.z, 5)));
    });
    // Duvar afişleri: ince çerçeve (Stüdyo'da rengi seçilir), arkasında yumuşak gölge, üstünde afiş lambası.
    // Yan duvardakiler z boyunca, arka duvardakiler x boyunca uzanır: kutular duvarın yönüne göre kurulur
    const FRAME = { lacivert: 'frame', ahsap: 'wood', beyaz: 'white', siyah: 'dark' };
    const shadowQ = [];
    posters.forEach(({ s, it }) => {
      fill(fi, it);
      const { nx, nz, w: pw, h: ph, y: yc } = s;
      const onB = nz !== 0;
      // duvar boyunca (al), yükseklik (h), duvardan dışarı (out) ölçülü kutu; merkezi duvar boyunca ox, dışarı oo
      const wbox = (al, h, out, ox, y, oo) => (onB ? box(al, h, out, s.x + ox, y, s.z + nz * oo) : box(out, h, al, s.x + nx * oo, y, s.z + ox));
      qs.push(quad(s.x + nx * 0.034, yc, s.z + nz * 0.034, nx, nz, pw, ph, at.uv(fi)));
      items.push(itemFor(it, { x: s.x + nx * 0.04, y: yc, z: s.z + nz * 0.04, nx, nz, w: pw + 0.07, h: ph + 0.07, aspect: 'poster' }));
      fi++;
      const t = 0.035;
      const d = 0.05;
      const fk = FRAME[s.cerceve] || 'frame';
      add(fk, wbox(pw + 2 * t, t, d, 0, yc + ph / 2 + t / 2, d / 2));
      add(fk, wbox(pw + 2 * t, t, d, 0, yc - ph / 2 - t / 2, d / 2));
      add(fk, wbox(t, ph, d, -pw / 2 - t / 2, yc, d / 2));
      add(fk, wbox(t, ph, d, pw / 2 + t / 2, yc, d / 2));
      shadowQ.push(quad(s.x + nx * 0.004, yc - 0.06, s.z + nz * 0.004, nx, nz, pw * 1.72, ph * 1.51));
      // afiş lambası: duvardan çıkan kol ve sıcak ışık çubuğu
      const ly = yc + ph / 2 + 0.2;
      add('frame', wbox(0.022, 0.022, 0.24, -pw * 0.22, ly, 0.12));
      add('frame', wbox(0.022, 0.022, 0.24, pw * 0.22, ly, 0.12));
      add('frame', wbox(pw * 0.62, 0.05, 0.07, 0, ly - 0.01, 0.25));
      add('lamp', wbox(pw * 0.58, 0.008, 0.05, 0, ly - 0.036, 0.25));
    });
    if (shadowQ.length) {
      const st = canvasTex(art.softRectCanvas(), { mip: false });
      const sm = new THREE.Mesh(mergeAll(shadowQ), basic(st, { transparent: true, depthWrite: false }));
      group.add(sm);
    }
    const m = new THREE.Mesh(mergeAll(qs), basic(tex));
    m.userData = { kind: 'decor', items, maxD: 30 };
    group.add(m);
    pickables.push(m);
  }

  /* ---------- 3) LED kayan yazı: kasanın üstünde ve giriş kapısının iç üstünde (tek yazı, iki pano) ---------- */
  let led = null;
  if (show.ledYazi !== false) {
    const on = highlights.filter(h => h.kind === 'indirim');
    const list = on.length ? on : highlights.filter(h => h.kind === 'fiyat' || h.kind === 'yeni');
    const sep = [{ gap: 26 }, { text: '•', color: LED_C.tag }, { gap: 26 }];
    const msgs = list.map(h => {
      if (h.kind === 'indirim') {
        return [{ text: h.name, color: LED_C.name }, { gap: 16 }, { text: money(h.old, h.sym), color: LED_C.old }, { text: ' → ', color: LED_C.name },
          { text: money(h.price, h.sym), color: LED_C.price }, { gap: 16 }, { text: `%${h.pct} İNDİRİM`, color: LED_C.tag }, ...sep];
      }
      return [{ text: h.name, color: LED_C.name }, { gap: 16 }, { text: money(h.price, h.sym), color: LED_C.price }, { gap: 16 },
        { text: h.kind === 'yeni' ? 'YENİ ÜRÜN' : 'FİYATI GÜNCELLENDİ', color: LED_C.tag }, ...sep];
    });
    if (!msgs.length) msgs.push([{ text: nameOf, color: LED_C.price }, ...sep, { text: 'Hoş geldiniz', color: LED_C.name }, ...sep]);
    const canvas = art.makeCanvas(LED.cw, LED.rows);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    const meas = (parts) => {
      ctx.font = `800 ${Math.round(LED.rows * 0.7)}px ${art.FONT}`;
      return parts.reduce((w, p) => w + (p.gap || ctx.measureText(p.text).width), 0);
    };
    let qi = 0;
    const fillFrom = (x0) => {
      let x = x0;
      for (let guard = 0; guard < 40; guard++) {
        const parts = msgs[qi % msgs.length];
        const w = meas(parts);
        if (x + w > LED.cw - 2 && x > x0) break;
        x += art.drawLedText(ctx, Math.round(x), LED.rows, parts, LED.cw - x - 2);
        qi++;
        if (x >= LED.cw - 40) break;
      }
      return Math.min(LED.cw, Math.round(x));
    };
    const uni = { map: { value: tex }, cells: { value: new THREE.Vector2(LED.cols, LED.rows) }, offset: { value: 0 }, cw: { value: LED.cw } };
    const mat = new THREE.ShaderMaterial({
      uniforms: uni,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform sampler2D map; uniform vec2 cells; uniform float offset; uniform float cw; varying vec2 vUv;
        void main() {
          vec2 g = vUv * cells;
          vec2 cell = floor(g);
          vec2 f = fract(g) - 0.5;
          vec4 c = texture2D(map, vec2((cell.x + offset + 0.5) / cw, (cell.y + 0.5) / cells.y));
          float d = length(f);
          float w = max(fwidth(g.x), fwidth(g.y));
          float dotM = 1.0 - smoothstep(0.33 - w, 0.33 + w, d);
          float far = clamp(w * 1.6 - 0.45, 0.0, 1.0);
          float m = mix(dotM, 0.34, far);
          vec3 led = mix(vec3(0.17, 0.11, 0.07), c.rgb, c.a);
          float halo = c.a * exp(-d * d * 6.0) * 0.5 * (1.0 - far);
          gl_FragColor = vec4(mix(vec3(0.04, 0.04, 0.055), led, m) + c.rgb * halo, 1.0);
        }`,
    });
    const lw = 2.6;
    const lh = lw * (LED.rows / LED.cols);
    const ky = 3.3;
    const fy = 3.66;
    const qs = [
      quad(checkout.x, ky, checkout.z + 0.046, 0, 1, lw, lh),
      quad(checkout.x, ky, checkout.z - 0.046, 0, -1, lw, lh),
      quad(0, fy, -0.07, 0, -1, lw * 2, lh * 2),
    ];
    const lm = new THREE.Mesh(mergeAll(qs), mat);
    group.add(lm);
    add('dark', box(lw + 0.12, lh + 0.12, 0.08, checkout.x, ky, checkout.z));
    add('dark', box(lw * 2 + 0.16, lh * 2 + 0.16, 0.06, 0, fy, -0.03));
    led = { ctx, canvas, tex, uni, off: 0, end: 0 };
    ctx.clearRect(0, 0, LED.cw, LED.rows);
    led.end = fillFrom(Math.round(LED.cols * 0.45));
    led.step = (dt) => {
      led.off += dt * LED.speed;
      if (led.off + LED.cols >= led.end) {
        // Görünen kısım tuvalin başına taşınır, arkasına sıradaki yazılar eklenir: kayma kesintisiz sürer
        const sh = Math.floor(led.off);
        const keep = Math.max(0, led.end - sh);
        const img = keep ? ctx.getImageData(sh, 0, keep, LED.rows) : null;
        ctx.clearRect(0, 0, LED.cw, LED.rows);
        if (img) ctx.putImageData(img, 0, 0);
        led.off -= sh;
        led.end = fillFrom(keep);
        tex.needsUpdate = true;
      }
      uni.offset.value = Math.floor(led.off);
    };
  }

  /* ---------- 4) Giriş fırsat adası: palet, üç basamaklı stant, ürünler ve fiyat kartları, dönen başlık ---------- */
  /*            Yılbaşında: Noel ağacı, ürünler kaidenin alt basamağında çember olup dışa bakar, başlık ağacın üstünde ---------- */
  let islandSpin = null;
  let tree = null;
  if (plan.island && o.xmas) {
    const I = plan.island;
    tree = buildTree({ x: I.x, z: I.z, reduced, mobile });
    group.add(tree.group);
  }
  if (plan.island && (!o.xmas || plan.isl.list.length)) {
    const I = plan.island;
    const { kind, list } = plan.isl;
    const CW = 128;
    const CH = 160;
    const TW = 192;
    const TH = 88;
    const cols = Math.max(1, Math.min(8, list.length));
    const rowsP = Math.ceil(list.length / cols);
    const tcols = Math.min(5, list.length);
    const rowsT = Math.ceil(list.length / tcols);
    const canvas = art.makeCanvas(Math.max(cols * CW, tcols * TW), rowsP * CH + rowsT * TH);
    const ctx = canvas.getContext('2d');
    const tex = canvasTex(canvas, { aniso });
    const atl = { tex, dirty: true, last: -1 };
    atlases.push(atl);
    const cellP = (i) => ({ x: (i % cols) * CW, y: Math.floor(i / cols) * CH });
    const cellT = (i) => ({ x: (i % tcols) * TW, y: rowsP * CH + Math.floor(i / tcols) * TH });
    const uvOf = (r, w, h) => [r.x / canvas.width, 1 - (r.y + h) / canvas.height, (r.x + w) / canvas.width, 1 - r.y / canvas.height];
    list.forEach((h, i) => {
      const r = cellP(i);
      ctx.fillStyle = '#e7eaf3';
      ctx.fillRect(r.x + 18, r.y + 44, CW - 36, CH - 50);
      const t = cellT(i);
      art.drawDealTag(ctx, t.x, t.y, TW, TH, h);
      imageOf(h.p, 192).then(c => {
        if (!live.alive) return;
        ctx.clearRect(r.x, r.y, CW, CH);
        if (c) art.drawFitted(ctx, c.canvas, r.x, r.y, CW, CH, 6);
        else art.drawCarton(ctx, r.x, r.y, CW, CH, h.name, art.nameHue(h.name), dv?.kind || 'kutu');
        atl.dirty = true;
      });
    });
    const tiers = [{ s: 1.7, y0: 0.15, y1: 0.45, n: 4 }, { s: 1.14, y0: 0.45, y1: 0.75, n: 3 }, { s: 0.6, y0: 0.75, y1: 1.05, n: 1 }];
    const qs = [];
    const items = [];
    const IW = 0.27;
    const IH = 0.34;
    let k = 0;
    const sides = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    if (tree) {
      // Sekiz ürün: köşegenler (hediye paketleri) aralarda kalır
      for (let i = 0; i < 8; i++) {
        const h = list[i % list.length];
        const li = list.indexOf(h);
        const a = ((i + 0.5) / 8) * Math.PI * 2;
        const nx = Math.sin(a);
        const nz = Math.cos(a);
        const cx = I.x + nx * TREE.ring;
        const cz = I.z + nz * TREE.ring;
        qs.push(quad(cx, TREE.base + IH / 2 + 0.004, cz, nx, nz, IW, IH, uvOf(cellP(li), CW, CH)));
        items.push({ act: { type: 'route', pid: h.id }, tip: tipOfProd(h), glow: { x: cx + nx * 0.01, y: TREE.base + IH / 2, z: cz + nz * 0.01, nx, nz, w: IW * 1.1, h: IH * 1.08, aspect: 'deal' } });
        const tw = 0.24;
        qs.push(quad(I.x + nx * 0.897, TREE.base / 2, I.z + nz * 0.897, nx, nz, tw, tw * (TH / TW), uvOf(cellT(li), TW, TH)));
        items.push(items[items.length - 1]);
      }
    }
    if (!tree) tiers.forEach((T, ti) => {
      add('white', box(T.s, T.y1 - T.y0, T.s, I.x, (T.y0 + T.y1) / 2, I.z));
      add('deal', box(T.s + 0.012, 0.035, T.s + 0.012, I.x, T.y1 - 0.0205, I.z)); // üstü beyazın 3 mm altında: yalnız kenar şeridi görünür
      sides.forEach(([sx, sz]) => {
        const px = -sz;
        const pz = sx;
        for (let j = 0; j < T.n; j++) {
          const h = list[k % list.length];
          const li = list.indexOf(h);
          k++;
          // ürünler bir üst basamağın önünde durur, köşelerde birbirine girmez
          const inset = ti === 2 ? 0.16 : (ti === 0 ? 0.13 : 0.12);
          const spread = T.s / 2 - inset - IW / 2 - 0.02;
          const along = T.n === 1 ? 0 : (j / (T.n - 1) - 0.5) * 2 * spread;
          const cx = I.x + sx * (T.s / 2 - inset) + px * along;
          const cz = I.z + sz * (T.s / 2 - inset) + pz * along;
          const glow = (x, y, z, w, hh) => ({ x, y, z, nx: sx, nz: sz, w, h: hh, aspect: 'deal' });
          qs.push(quad(cx, T.y1 + IH / 2 + 0.004, cz, sx, sz, IW, IH, uvOf(cellP(li), CW, CH)));
          items.push({ act: { type: 'route', pid: h.id }, tip: tipOfProd(h), glow: glow(cx + sx * 0.01, T.y1 + IH / 2, cz + sz * 0.01, IW * 1.1, IH * 1.08) });
          const tw = Math.min(0.26, (T.s - 0.2) / T.n - 0.02);
          const th = tw * (TH / TW);
          if (ti === 0) {
            // En alt basamak: etiket basamağın ön yüzünde (önünde bir şey yok)
            const ex = I.x + sx * (T.s / 2 + 0.008) + px * along;
            const ez = I.z + sz * (T.s / 2 + 0.008) + pz * along;
            qs.push(quad(ex, (T.y0 + T.y1) / 2 - 0.02, ez, sx, sz, tw, th, uvOf(cellT(li), TW, TH)));
          } else {
            // Üst basamaklar: ön yüzlerini alt basamağın ürünleri kapatır; etiket ürünün dibinde, basamağın ön
            // kenarında hafif geriye yatık fiyat standı olarak durur
            const lean = 0.35;
            const d = T.s / 2 - 0.035 - (th / 2) * Math.sin(lean);
            const g = quad(0, 0, 0, 0, 1, tw, th, uvOf(cellT(li), TW, TH));
            g.rotateX(-lean);
            g.rotateY(Math.atan2(sx, sz));
            g.translate(I.x + sx * d + px * along, T.y1 + 0.003 + (th / 2) * Math.cos(lean), I.z + sz * d + pz * along);
            qs.push(g);
          }
          items.push(items[items.length - 1]);
        }
      });
    });
    const dm = new THREE.Mesh(mergeAll(qs), basic(tex, { alphaTest: 0.5 }));
    dm.userData = { kind: 'decor', items, maxD: 14 };
    group.add(dm);
    pickables.push(dm);
    // Palet: üst tahtalar, takozlar, alt tahtalar
    const P = 1.8;
    if (!tree) {
      for (let i = 0; i < 5; i++) add('wood', box(P, 0.022, 0.26, I.x, 0.139, I.z - P / 2 + 0.13 + i * ((P - 0.26) / 4)));
      [-1, 0, 1].forEach(a => [-1, 0, 1].forEach(b => add('woodDark', box(0.16, 0.085, 0.16, I.x + a * (P / 2 - 0.08), 0.0855, I.z + b * (P / 2 - 0.08)))));
      [-1, 0, 1].forEach(a => add('wood', box(0.2, 0.022, P, I.x + a * (P / 2 - 0.1), 0.032, I.z)));
      // Başlık direği
      add('metal', cyl(0.022, 0.022, 1.32, I.x, 1.05 + 0.66, I.z, 10));
    }
    // Başlık: yavaşça dönen çift yüzlü pano (Yılbaşında ağacın üstünde, tavandan asılı)
    const sub = kind === 'indirim'
      ? (() => { const ps = list.map(h => h.pct); const lo = Math.min(...ps); const hi = Math.max(...ps); return lo === hi ? `%${hi} İndirim` : `%${lo} – %${hi} İndirim`; })()
      : `${list.length} ürün`;
    const title = tree
      ? (kind === 'indirim' ? 'Yılbaşı Fırsatları' : kind === 'yeni' ? 'Yılbaşı Yenileri' : 'Yılbaşı Seçkisi')
      : kind === 'indirim' ? 'Fırsat Köşesi' : kind === 'yeni' ? 'Yeni Ürünler' : 'Fiyatı Güncellenenler';
    const ht = canvasTex(tree ? xmasHeaderCanvas(title, sub) : art.dealHeaderCanvas(title, sub), { aniso, once: true });
    const hm = basic(ht);
    const HW = 1.12;
    const HH = HW * (360 / 768);
    const spin = new THREE.Group();
    spin.add(new THREE.Mesh(mergeAll([quad(0, 0, 0.026, 0, 1, HW, HH), quad(0, 0, -0.026, 0, -1, HW, HH)]), hm));
    spin.add(new THREE.Mesh(box(HW + 0.03, HH + 0.03, 0.045, 0, 0, 0), tree ? M.frame : M.deal));
    const sy = tree ? 3.62 : 2.38 + HH / 2;
    if (tree) spin.add(new THREE.Mesh(mergeAll([-1, 1].map(s => cyl(0.006, 0.006, DIM.CEIL - sy - HH / 2, s * HW * 0.36, (DIM.CEIL - sy + HH / 2) / 2, 0, 5))), M.metal));
    spin.position.set(I.x, sy, I.z);
    spin.rotation.y = Math.PI / 4;
    group.add(spin);
    islandSpin = spin;
    // Üstünde üç sarkıt lamba (ağaçta yok: yıldız ve ışıklar yeter)
    if (!tree) [0, 1, 2].forEach(i => {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      const lx = I.x + Math.cos(a) * 0.62;
      const lz = I.z + Math.sin(a) * 0.62;
      const shade = new THREE.SphereGeometry(0.2, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2);
      shade.translate(lx, 3.42, lz);
      add('frame', shade);
      add('lamp', cyl(0.17, 0.17, 0.01, lx, 3.418, lz, 18));
      add('metal', cyl(0.005, 0.005, DIM.CEIL - 3.62, lx, (DIM.CEIL + 3.62) / 2, lz, 5));
    });
  }

  /* ---------- 5) Sepet yığını, reyon panosu, saksılar, temas gölgeleri ---------- */
  {
    const B = plan.baskets;
    const bt = canvasTex(art.basketCanvas(), { repeat: true });
    bt.repeat.set(4, 1);
    const parts = [];
    const handles = [];
    // yerelde (0, 0) kurulur, döndürülüp yerine taşınır
    const bmx = new THREE.Matrix4().makeRotationY((B.r || 0) * Math.PI / 2).setPosition(B.x, 0, B.z);
    for (let i = 0; i < 6; i++) {
      const y0 = i * 0.055;
      const g = new THREE.CylinderGeometry(0.31, 0.23, 0.22, 4, 1, true);
      g.rotateY(Math.PI / 4);
      g.scale(1, 1, 0.72);
      g.translate(0, y0 + 0.11, 0);
      parts.push(g.applyMatrix4(bmx));
      if (i === 5) {
        const bot = new THREE.PlaneGeometry(0.33, 0.24);
        bot.rotateX(-Math.PI / 2);
        bot.translate(0, y0 + 0.005, 0);
        parts.push(bot.applyMatrix4(bmx));
      }
      [-1, 1].forEach(sg => {
        const hnd = new THREE.TorusGeometry(0.11, 0.008, 5, 12, Math.PI);
        hnd.rotateX(sg * 1.25);
        hnd.translate(0, y0 + 0.222, sg * 0.15);
        handles.push(hnd.applyMatrix4(bmx));
      });
    }
    group.add(new THREE.Mesh(mergeAll(parts), new THREE.MeshStandardMaterial({ color: 0x6b7cf0, map: bt, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5 })));
    group.add(new THREE.Mesh(mergeAll(handles), M.dark));

    // Reyon panosu: numaralı reyon listesi, beyaz çerçeve, iki ayak; yerelde ön yüzü +z'ye bakar
    {
      const P = plan.pano;
      const dir = art.directoryCanvas(aisles, siteName);
      const dw = 1.9;
      const dh = P.dh;
      const dY = 0.5 + dh / 2;
      const pm = new THREE.Matrix4().makeRotationY(P.r * Math.PI / 2).setPosition(P.x, 0, P.z);
      const pt = canvasTex(dir, { aniso, once: true });
      extraTex.push(pt);
      group.add(new THREE.Mesh(quad(0, dY, 0.032, 0, 1, dw, dh).applyMatrix4(pm), basic(pt)));
      add('white', box(dw + 0.06, dh + 0.06, 0.05, 0, dY, 0).applyMatrix4(pm));
      add('metal', box(0.06, dY, 0.06, -dw / 2 + 0.2, dY / 2, -0.04).applyMatrix4(pm));
      add('metal', box(0.06, dY, 0.06, dw / 2 - 0.2, dY / 2, -0.04).applyMatrix4(pm));
    }

    plan.plants.forEach((p) => {
      const n = p.i;
      const big = p.kind === 'bush';
      const tree = p.kind === 'agac';
      const r = PLANT[p.kind].r;
      const ph = tree ? 0.52 : big ? 0.5 : 0.44;
      add(n % 2 ? 'potDark' : 'pot', cyl(r, r * 0.78, ph, p.x, ph / 2, p.z, 20));
      add('soil', cyl(r * 0.92, r * 0.92, 0.01, p.x, ph - 0.03, p.z, 16));
      let seed = 17 + n * 13;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      if (tree) {
        // küçük ağaç (fikus): ince gövde, tepede yuvarlak yaprak kümesi
        add('woodDark', cyl(0.035, 0.045, 1.05, p.x, ph + 0.5, p.z, 8));
        for (let i = 0; i < 9; i++) {
          const a = rnd() * Math.PI * 2;
          const rr = 0.06 + rnd() * 0.2;
          const g = new THREE.IcosahedronGeometry(0.2 + rnd() * 0.12, 1);
          g.translate(p.x + Math.cos(a) * rr, ph + 1.05 + rnd() * 0.5, p.z + Math.sin(a) * rr);
          add(i % 2 ? 'leaf' : 'leafLight', g);
        }
      } else if (big) {
        for (let i = 0; i < 6; i++) {
          const a = rnd() * Math.PI * 2;
          const rr = 0.08 + rnd() * 0.14;
          const g = new THREE.IcosahedronGeometry(0.2 + rnd() * 0.1, 1);
          g.translate(p.x + Math.cos(a) * rr, ph + 0.25 + rnd() * 0.45, p.z + Math.sin(a) * rr);
          add(i % 2 ? 'leaf' : 'leafLight', g);
        }
      } else {
        for (let i = 0; i < 11; i++) {
          const hgt = 0.5 + rnd() * 0.45;
          const g = new THREE.ConeGeometry(0.05, hgt, 4);
          g.scale(1, 1, 0.28);
          g.translate(0, hgt / 2, 0);
          g.rotateZ((rnd() - 0.5) * 0.5);
          g.rotateY(rnd() * Math.PI * 2);
          g.translate(p.x + (rnd() - 0.5) * 0.18, ph - 0.03, p.z + (rnd() - 0.5) * 0.18);
          add(i % 3 ? 'leaf' : 'leafLight', g);
        }
      }
    });

    const sh = [];
    if (plan.island) sh.push(flat(plan.island.x, 0.003, plan.island.z, 2.7, 2.7));
    sh.push(flat(B.x, 0.003, B.z, ...turned(0.8, 0.65, B.r)));
    plan.plants.forEach(p => sh.push(flat(p.x, 0.003, p.z, 0.85, 0.85)));
    const bm = new THREE.Mesh(mergeAll(sh), basic(canvasTex(art.blobCanvas(), { mip: false }), { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
    bm.renderOrder = 1;
    group.add(bm);
  }

  /* ---------- 6) Yerde karşılama yazısı, kasada yürüyen bant, duvarda marka şeridi ---------- */
  {
    const wt = canvasTex(art.welcomeCanvas(siteName), { aniso, once: true });
    const wm = new THREE.Mesh(flat(0, 0.004, -1.75, 2.9, 2.9 * (360 / 1024)), basic(wt, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
    wm.renderOrder = 1;
    group.add(wm);
  }
  let belt = null;
  {
    const t = canvasTex(art.beltCanvas(), { repeat: true });
    t.repeat.set(1, 1.46 / 0.36);
    const g = new THREE.PlaneGeometry(0.46, 1.46);
    g.rotateX(-Math.PI / 2);
    g.rotateY(Math.PI / 2);
    g.translate(checkout.x - 0.32, 0.958, checkout.z);
    group.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, roughness: 0.75 })));
    belt = t;
  }
  const ML = o.config?.markaLogo || {};
  if (ML.giris !== false) {
    const seen = new Map();
    aisles.forEach(a => a.products.forEach(({ p }) => { if (p.markaGorsel && !seen.has(p.markaGorsel)) seen.set(p.markaGorsel, p.markaAd || ''); }));
    const logos = [...seen.entries()].slice(0, mobile ? 4 : 8);
    const wx = Math.max(hw + 1.4, Math.min(8, bounds.maxX - 0.8));
    const per = Math.max(1, Math.floor((wx - hw - 0.9) / 1.2));
    if (logos.length) {
      const TW = 256;
      const TH = 144;
      const at = buildAtlas(logos.length, TW, TH, 1024);
      const tex = canvasTex(at.canvas, { aniso });
      const atl = { tex, dirty: true, last: -1 };
      atlases.push(atl);
      const qs = [];
      const left = logos.slice(0, Math.min(per, Math.ceil(logos.length / 2)));
      const right = logos.slice(left.length, left.length + per);
      const tw = 1.0;
      const th = tw * (TH / TW);
      const mid = (hw + 0.6 + wx) / 2;
      [[left, -1], [right, 1]].forEach(([arr, sg]) => arr.forEach((_, j) => {
        const i = sg < 0 ? j : left.length + j;
        const x = sg * (mid + (j - (arr.length - 1) / 2) * 1.2 * sg);
        qs.push(quad(x, 3.74, -0.012, 0, -1, tw, th, at.uv(i)));
      }));
      logos.forEach(([url, name], i) => {
        const r = at.rect(i);
        art.drawBrandTile(at.ctx, r.x, r.y, TW, TH, null, name);
        load(url, 256).then(c => { if (live.alive && c) { art.drawBrandTile(at.ctx, r.x, r.y, TW, TH, c, name); atl.dirty = true; } });
      });
      group.add(new THREE.Mesh(mergeAll(qs), basic(tex, { transparent: true })));
    }
  }

  /* ---------- 7) Marka logoları: raf uçlarındaki mavi panoda ve reyon tabelasının altındaki şeritte ---------- */
  // Reyonun en çok ürünü olan logolu markaları; raf ucunda o yüzün markaları (yoksa reyonunkiler). Tek atlas, tek çizim.
  if (ML.uc !== false || ML.tabela === true) {
    const TW = 256;
    const TH = 144;
    const cells = new Map(); // logo adresi → { i, name }
    const MAXC = mobile ? 48 : 96;
    const cellOf = (b) => {
      if (!cells.has(b.logo)) { if (cells.size >= MAXC) return -1; cells.set(b.logo, { i: cells.size, name: b.name }); }
      return cells.get(b.logo).i;
    };
    const cards = [];
    aisles.forEach(a => {
      const all = aisleBrands(a);
      if (!all.length) return;
      if (ML.uc !== false) {
        ['L', 'R'].forEach(side => {
          const own = aisleBrands(a, side);
          const pick = (own.length ? own : all).slice(0, 2);
          const nx = side === 'L' ? 1 : -1;
          const cx = (side === 'L' ? a.xc - DIM.AISLE_W / 2 : a.xc + DIM.AISLE_W / 2) - nx * 0.25;
          const ys = pick.length === 1 ? [0.6] : [0.75, 0.46]; // panelin alt yarısı (ad üst yarıda)
          pick.forEach((b, k) => {
            const i = cellOf(b);
            if (i < 0) return;
            cards.push({ a, i, x: cx, y: ys[k], z: a.zf + 0.038, nz: 1, w: 0.38 });
            cards.push({ a, i, x: cx, y: ys[k], z: a.zb - 0.038, nz: -1, w: 0.38 });
          });
        });
      }
      if (ML.tabela === true) {
        const pick = all.slice(0, 4).map(b => ({ b, i: cellOf(b) })).filter(x => x.i >= 0);
        if (!pick.length) return;
        const cw = 0.4;
        const gap = 0.05;
        const SH = 0.3;
        const W = Math.max(0.9, pick.length * cw + (pick.length + 1) * gap);
        const sz = a.zf - 0.45;
        const yc = 3.2 - 0.278 - 0.06 - SH / 2; // tabelanın altında, arada iki kısa askı
        add('white', toAisle(box(W, SH, 0.026, a.xc, yc, sz), a));
        [-1, 1].forEach(sg => add('metal', toAisle(cyl(0.006, 0.006, 0.07, a.xc + sg * (W / 2 - 0.12), yc + SH / 2 + 0.035, sz, 5), a)));
        pick.forEach(({ i }, k) => {
          const x = a.xc + (k - (pick.length - 1) / 2) * (cw + gap);
          cards.push({ a, i, x, y: yc, z: sz + 0.015, nz: 1, w: cw });
          cards.push({ a, i, x, y: yc, z: sz - 0.015, nz: -1, w: cw });
        });
      }
    });
    if (cards.length) {
      const at = buildAtlas(cells.size, TW, TH, 2048);
      const tex = canvasTex(at.canvas, { aniso });
      const atl = { tex, dirty: true, last: -1 };
      atlases.push(atl);
      const qs = cards.map(c => toAisle(quad(c.x, c.y, c.z, 0, c.nz, c.w, c.w * (TH / TW), at.uv(c.i)), c.a));
      cells.forEach(({ i, name }, url) => {
        const r = at.rect(i);
        art.drawBrandTile(at.ctx, r.x, r.y, TW, TH, null, name);
        load(url, 256).then(c => { if (live.alive && c) { art.drawBrandTile(at.ctx, r.x, r.y, TW, TH, c, name); atl.dirty = true; } });
      });
      group.add(new THREE.Mesh(mergeAll(qs), basic(tex, { transparent: true })));
    }
  }

  /* ---------- Birleştir ---------- */
  Object.entries(G).forEach(([key, list]) => { if (list.length) group.add(new THREE.Mesh(mergeAll(list), M[key])); });

  /* ---------- Üstüne gelme: ışıltılı çerçeve ve ipucu ---------- */
  const glows = {};
  const glowFor = (aspect, ratio) => {
    if (!glows[aspect]) {
      const { canvas, margin } = art.glowCanvas(ratio);
      const t = canvasTex(canvas, { mip: false });
      glows[aspect] = { t, margin };
    }
    return glows[aspect];
  };
  const glowMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), basic(null, { transparent: true, depthWrite: false }));
  glowMesh.visible = false;
  glowMesh.renderOrder = 3;
  group.add(glowMesh);
  const placeGlow = (gl, engine) => {
    if (!gl) { glowMesh.visible = false; return; }
    const ratio = gl.w / gl.h;
    const gf = glowFor(gl.aspect, ratio);
    if (glowMesh.material.map !== gf.t) { glowMesh.material.map = gf.t; glowMesh.material.needsUpdate = true; }
    let { nx, nz } = gl;
    // Çift yüzlü tabela: bakan tarafa (reyon döndürülmüşse tabela x'e bakar)
    if (gl.both && engine && (engine.pos.x - gl.x) * nx + (engine.pos.y - gl.z) * nz < 0) { nx = -nx; nz = -nz; }
    glowMesh.position.set(gl.x + nx * 0.03, gl.y, gl.z + nz * 0.03);
    glowMesh.rotation.set(0, Math.atan2(nx, nz), 0);
    glowMesh.scale.set(gl.w + 2 * gf.margin * gl.h, gl.h * (1 + 2 * gf.margin), 1);
    glowMesh.visible = true;
  };

  let tipEl = null;
  let tipFor = null;
  const hover = (hit, x, y, engine) => {
    if (!hit) {
      if (tipEl) tipEl.classList.remove('is-on');
      tipFor = null;
      glowMesh.visible = false;
      return;
    }
    placeGlow(hit.glow, engine);
    if (!tipEl) {
      const host = engine?.o?.tipEl?.parentElement;
      if (!host) return;
      tipEl = document.createElement('div');
      tipEl.className = 's3-tip';
      tipEl.setAttribute('aria-hidden', 'true');
      host.appendChild(tipEl);
    }
    if (tipFor !== hit.tip) {
      tipFor = hit.tip;
      const t = hit.tip;
      tipEl.replaceChildren();
      const b = document.createElement('b');
      b.textContent = t.title;
      const row = document.createElement('span');
      row.className = 's3-tip-price';
      if (t.old) { const s = document.createElement('s'); s.textContent = t.old; row.append(s); }
      if (t.price) { const e = document.createElement('em'); e.textContent = t.price; row.append(e); }
      if (t.sub) { const sm = document.createElement('small'); sm.textContent = t.sub; row.append(sm); }
      tipEl.append(b, row);
    }
    tipEl.style.transform = `translate(${Math.round(x + 16)}px, ${Math.round(y + 18)}px)`;
    tipEl.classList.add('is-on');
  };

  /** Rafların arkasında kalan alçak öğe tıklanmasın (tabela ve asılı afiş yüksekte, onlara bakılmaz) */
  const hidden = (engine, gl) => {
    if (!engine || gl.high) return false;
    const dx = gl.x - engine.pos.x;
    const dz = gl.z - engine.pos.y;
    const L = Math.hypot(dx, dz);
    if (L < 0.6) return false;
    const t = rayFree(layout.solids, engine.pos.x, engine.pos.y, dx / L, dz / L, L);
    if (t >= L - 0.4) return false;
    return EYE + (gl.y - EYE) * (t / L) < DIM.GON_H + 0.1;
  };

  const hit = (h, kind, engine) => {
    if (kind === 'sign') {
      const a = aisles[h.object.userData.aisleOf?.(h.faceIndex)];
      if (!a || h.distance > 45) return null;
      const [gx, gz] = toWorld(a, a.xc, a.zf - 0.45 + 0.03);
      const th = yawOf(a);
      const nx = Math.round(Math.sin(th));
      const nz = Math.round(Math.cos(th));
      return { kind: 'decor', act: { type: 'aisle', i: a.idx }, tip: tipOfAisle(a), glow: { x: gx, y: 3.2, z: gz, nx, nz, w: 1.94, h: 0.6, aspect: 'sign', both: true, high: true } };
    }
    const ud = h.object.userData;
    const it = ud.items?.[Math.floor(h.faceIndex / 2)];
    if (!it || h.distance > (ud.maxD || 20) || hidden(engine, it.glow)) return null;
    return { kind: 'decor', act: it.act, tip: it.tip, glow: it.glow };
  };

  const pick = (hit2, engine) => {
    hover(null);
    const a = hit2.act;
    engine.sound?.play('ui');
    if (a.type === 'aisle') engine.walkToAisle(a.i);
    else if (a.type === 'route') engine.routeTo(a.pid);
  };
  if (o.signs) pickables.push(o.signs);

  /* ---------- Döngü ---------- */
  const update = (dt, t) => {
    for (let n = 0; n < 2 && jobs.length; n++) {
      const j = jobs.shift();
      cut(j.url, j.max).then(j.res, () => j.res(null));
    }
    for (const a of atlases) {
      if (a.dirty && t - a.last > 0.4) { a.tex.needsUpdate = true; a.dirty = false; a.last = t; }
    }
    led?.step(dt);
    if (belt && !reduced) belt.offset.y += dt * 0.35;
    if (islandSpin && !reduced) islandSpin.rotation.y += dt * 0.45;
    tree?.update(dt, t);
  };

  const dispose = () => {
    live.alive = false;
    jobs.length = 0;
    tipEl?.remove();
    tipEl = null;
    Object.values(glows).forEach(g => g.t.dispose());
    extraTex.forEach(t => t.dispose());
  };

  return { group, pickables, hit, hover, pick, update, dispose };
}
