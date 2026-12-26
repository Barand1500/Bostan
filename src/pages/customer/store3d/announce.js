import { money } from './highlights';

/*
 * Mağaza anonsları: highlights.js'in gerçek verisinden kısa, doğal Türkçe cümleler. Uydurma bilgi yok.
 * Ürün adına ek getirilmez (ünlü uyumu bozulmasın): ad hep noktalama ya da ayrı bir kelimeyle biter.
 *
 * Dönen anons: { kind, pid (ürünsüzse null), segs: [{ t, k }], text }
 *   k: '' düz | 'b' kalın (ürün adı, sayı) | 'deal' yeni fiyat (turuncu) | 'old' eski fiyat (çizili)
 */

const S = (t, k = '') => ({ t, k });
// Fiyat ve reyon numarası satır sonunda bölünmez ("30." bir satırda, "reyonda" ötekinde kalmasın)
const nb = (t) => t.replace(/ /g, '\u00a0');
const tl = (n, sym) => nb(money(n, sym));

// Sıra: indirim ağırlıklı; arada yeni ürün, fiyat haberi, az kalan ve genel duyuru
const ROTA = ['indirim', 'yeni', 'genel', 'indirim', 'fiyat', 'genel', 'indirim', 'az', 'genel'];
const PRODUCT_KINDS = ['indirim', 'yeni', 'fiyat', 'az'];

/** Anonslar arası hafıza: aynı ürün ve aynı kalıp art arda gelmez */
export const newAnnounceMemory = () => ({ count: 0, recent: [], tpls: [], lastKind: '', saidCart: -99, cartN: 0, saidWelcome: false, genel: 0 });

// buildHighlights en fazla 60 öğe verir (önem sırasıyla). Bir türün sayısı ancak liste dolmadıysa
// ya da listenin sonu o türden daha önemsiz bir türe ulaştıysa doğrudur; değilse sayı söylenmez.
const RANK = { indirim: 0, fiyat: 1, yeni: 2, az: 3 };
const exact = (ctx, kind) => {
  const h = ctx.highlights;
  return h.length < 60 || RANK[h[h.length - 1].kind] > RANK[kind];
};

// Son kullanılan kalıplar bir süre dinlenir
const freshOf = (keys, mem) => {
  const a = keys.filter(k => !mem.tpls.includes(k));
  if (a.length) return a;
  const b = keys.filter(k => k !== mem.tpls[0]);
  return b.length ? b : keys;
};

const aisleNo = (layout, pid) => {
  const hit = layout?.where?.get(pid);
  return hit ? layout.aisles[hit.a]?.num : null;
};

/* ---------- Ürün kalıpları ---------- */

function indirim(h, n, ctx) {
  const name = S(h.name, 'b');
  const now = S(tl(h.price, h.sym), 'deal');
  const was = S(tl(h.old, h.sym), 'old');
  const out = {
    i1: [S('Değerli müşterilerimiz, '), name, S(` şimdi %${h.pct} indirimli: `), was, S(' yerine '), now, S('.')],
    i2: [S('Kaçırmayın! '), name, S(': '), was, S(' yerine yalnızca '), now, S('.')],
    i3: [S('İndirim haberi: '), name, S(`, %${h.pct} indirimle `), now, S('. Ürün '), S(nb(`${n}. reyonda`), 'b'), S('.')],
  };
  if (!(h.pct >= 1)) { delete out.i1; delete out.i3; }
  // Manav çarşısı: pazarcı ağzıyla bir kalıp daha
  if (ctx.layout?.street) out.p1 = [S('Gel vatandaş gel! '), name, S(' '), was, S(' değil, '), now, S('!')];
  // Aynı markanın birden çok indirimli ürünü varsa marka adıyla duyurulur (sayı yalnızca kesinse söylenir)
  if (h.brand) {
    const k = ctx.highlights.filter(x => x.kind === 'indirim' && x.brand === h.brand).length;
    if (k >= 2) {
      out.i4 = [S('Değerli müşterilerimiz, '), S(h.brand, 'b'), S(' ürünlerinde indirim var. Örneğin '), name, S(': '), was, S(' yerine '), now, S('.')];
      if (exact(ctx, 'indirim')) out.i5 = [S(h.brand, 'b'), S(' markasında '), S(nb(`${k} üründe`), 'b'), S(' indirim var. '), name, S(' şimdi '), now, S('.')];
    }
  }
  return out;
}

const yeni = (h, n, ctx) => ({
  y1: [S('Yeni geldi: '), S(h.name, 'b'), S('. '), S(nb(`${n}. reyonda`), 'b'), S(' sizi bekliyor.')],
  y2: [S('Raflarımıza yeni eklendi: '), S(h.name, 'b'), S(', '), S(tl(h.price, h.sym), 'b'), S('. Ürün '), S(nb(`${n}. reyonda`), 'b'), S('.')],
  y3: [S('Değerli müşterilerimiz, '), S(h.name, 'b'), S(' artık raflarımızda. Yerini '), S(nb(`${n}. reyonda`), 'b'), S(' bulabilirsiniz.')],
  ...(ctx.layout?.street ? { p2: [S('Buyurun, yeni geldi! '), S(h.name, 'b'), S(', '), S(tl(h.price, h.sym), 'b'), S('. '), S(nb(`${n}. reyonda`), 'b'), S('.')] } : {}),
});

const fiyat = (h, n) => ({
  f1: [S('Fiyat güncellemesi: '), S(h.name, 'b'), S(' artık '), S(tl(h.price, h.sym), 'b'), S('.')],
  f2: [S('Bilginize, '), S(h.name, 'b'), S(' için fiyat güncellendi. Yeni fiyat '), S(tl(h.price, h.sym), 'b'), S(', ürün '), S(nb(`${n}. reyonda`), 'b'), S('.')],
});

const az = (h, n) => ({
  a1: [S('Stoklarda azaldı: '), S(h.name, 'b'), S('. Tükenmeden '), S(nb(`${n}. reyona`), 'b'), S(' uğrayabilirsiniz.')],
  a2: [S('Haber verelim, '), S(h.name, 'b'), S(' stoklarda azaldı. Ürün '), S(nb(`${n}. reyonda`), 'b'), S('.')],
});

const BUILD = { indirim, yeni, fiyat, az };

/* ---------- Genel duyurular ---------- */

function genel(ctx, mem) {
  const { highlights, cartCount, siteName, layout } = ctx;
  const side = (layout?.checkout?.x ?? 1) >= 0 ? 'sağında' : 'solunda';
  // Çarşıda kasa sokağın sonunda (street.js)
  const kasa = layout?.street ? 'kasamız çarşının sonunda' : `kasamız girişin ${side}`;
  if (cartCount > 0 && mem.count - mem.saidCart >= 3) {
    const k = S(nb(`${cartCount} kalem`), 'b');
    mem.saidCart = mem.count;
    return mem.cartN++ % 2
      ? { tpl: 'g-kasa2', segs: [S('Arabanızda '), k, S(` var. Siparişinizi tamamlamak için ${kasa}.`)] }
      : { tpl: 'g-kasa', segs: [S(`Alışverişinizi tamamladıysanız ${kasa}. Arabanızda `), k, S(' var.')] };
  }
  const deals = highlights.filter(h => h.kind === 'indirim').length;
  const news = highlights.filter(h => h.kind === 'yeni').length;
  const opts = [];
  if (!mem.saidWelcome) {
    opts.push({ tpl: 'g-hos', segs: siteName
      ? [S(siteName, 'b'), S(' mağazasına hoş geldiniz. İyi alışverişler dileriz.')]
      : [S('Mağazamıza hoş geldiniz. İyi alışverişler dileriz.')] });
  }
  if (deals >= 2) {
    opts.push({ tpl: 'g-indirim', segs: !exact(ctx, 'indirim')
      ? [S('Pek çok üründe indirim var. Raflarda üstü çizili fiyatlara göz atın.')]
      : [S('Şu anda '), S(nb(`${deals} üründe`), 'b'), S(' indirim var. Raflarda üstü çizili fiyatlara göz atın.')] });
  }
  if (news >= 2 && exact(ctx, 'yeni')) opts.push({ tpl: 'g-yeni', segs: [S('Son iki haftada '), S(nb(`${news} yeni ürün`), 'b'), S(' raflarımıza eklendi.')] });
  opts.push({ tpl: 'g-ara', segs: [S('Aradığınızı bulamadınız mı? Üstteki aramaya ürünün adını ya da kodunu yazın, sizi rafına götürelim.')] });
  const keep = freshOf(opts.map(o => o.tpl), mem);
  const fresh = opts.filter(o => keep.includes(o.tpl));
  const o = fresh[mem.genel++ % fresh.length];
  if (o.tpl === 'g-hos') mem.saidWelcome = true;
  return o;
}

/* ---------- Manav çarşısı: reyon ve raf yerine tezgah ---------- */
const PAZAR = [
  [/reyonda/g, 'tezgahta'], [/reyona/g, 'tezgaha'], [/Raflarımıza/g, 'Tezgahlarımıza'], [/raflarımızda/g, 'tezgahlarımızda'],
  [/raflarımıza/g, 'tezgahlarımıza'], [/Raflarda/g, 'Tezgahlarda'], [/rafına/g, 'tezgahına'], [/ mağazasına/g, ' çarşısına'],
  [/Mağazamıza/g, 'Çarşımıza'],
];
const pazar = (seg) => ({ ...seg, t: PAZAR.reduce((t, [a, b]) => t.replace(a, b), seg.t) });

/* ---------- Seçim ---------- */

function productAnn(kind, ctx, mem) {
  const { highlights, layout, rnd } = ctx;
  const all = highlights.filter(h => h.kind === kind && aisleNo(layout, h.id));
  // Son anılanlar bir süre dinlenir; ürün azsa yalnızca bir önceki tekrar edilmez
  let pool = all.filter(h => !mem.recent.includes(h.id));
  if (!pool.length) pool = all.filter(h => h.id !== mem.recent[0]);
  if (!pool.length) return null;
  // Öne çıkanlar önem sırasında: ilk birkaçından biri, her seferinde aynısı değil
  const h = pool[Math.floor(rnd() * Math.min(6, pool.length))];
  const tpls = BUILD[kind](h, aisleNo(layout, h.id), ctx);
  const keys = Object.keys(tpls);
  const fresh = freshOf(keys, mem);
  const tpl = fresh[Math.floor(rnd() * fresh.length)];
  return { tpl, pid: h.id, segs: tpls[tpl] };
}

/**
 * Sıradaki anons. ctx: { highlights, layout, siteName, cartCount, rnd }; mem: newAnnounceMemory().
 * force: belirli bir tür ('indirim' | 'yeni' | 'fiyat' | 'az' | 'genel'), yoksa sıradaki.
 */
export function makeAnnouncement(ctx, mem, force) {
  const c = { rnd: Math.random, highlights: [], ...ctx };
  // Sırası gelen tür yoksa başka bir ürün haberi; genel duyuru art arda gelmez
  const slot = mem.count === 0 ? 'indirim' : ROTA[mem.count % ROTA.length];
  let order;
  if (force) order = [force];
  else if (slot === 'genel' && mem.lastKind !== 'genel') order = ['genel', ...PRODUCT_KINDS];
  else order = [...new Set([slot === 'genel' ? 'indirim' : slot, ...PRODUCT_KINDS, 'genel'])];
  let a = null;
  let kind = null;
  for (const k of order) {
    a = PRODUCT_KINDS.includes(k) ? productAnn(k, c, mem) : genel(c, mem);
    if (a) { kind = k; break; }
  }
  if (!a) return null;
  mem.count += 1;
  mem.tpls = [a.tpl, ...mem.tpls].slice(0, 4);
  mem.lastKind = kind;
  if (a.pid != null) mem.recent = [a.pid, ...mem.recent].slice(0, 8);
  const segs = c.layout?.street ? a.segs.map(pazar) : a.segs;
  return { kind, pid: a.pid ?? null, segs, text: segs.map(s => s.t).join('') };
}
