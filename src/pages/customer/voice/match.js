/*
 * Söylenen ürün adını katalogdaki ürünlerle bulanık eşleştirir. Saf fonksiyon: tarayıcıya, React'e bağlı değil.
 * Türkçe ekler ("yağı" → "yağ", "zuber'den"), ses tanımanın tek harflik hataları ve ölçü yazımları ("litre" = "LT",
 * "330ml" = "330 ML") tolere edilir. Sayılar birebir eşleşmelidir (330 ml ile 1 lt karışmasın).
 * Son siparişte ya da sepette olan ürün eşitlikte öne geçer: müşterinin "yağ" dediği çoğu zaman hep aldığı yağdır.
 */
import { fold } from '../facts';
import { canonUnit } from './parse';

const CANON = { litre: 'lt', l: 'lt', kilo: 'kg', kilogram: 'kg', gram: 'g', gr: 'g', grm: 'g', mililitre: 'ml', cc: 'ml', adet: 'ad', tane: 'ad' };
// Eşleşmede sayılmayan sözler: ekler (apostroftan sonra kalanlar) ve bağlaçlar
// ("su" bilerek yok: ürün adıdır)
const STOP = new Set(['lik', 'luk', 've', 'ile', 'x', 'den', 'dan', 'ten', 'tan', 'de', 'da', 'i', 'u', 'si', 'yi', 'nin', 'nun', 'in', 'un', 'e', 'a', 'ye', 'ya']);

export function tokensOf(s) {
  return fold(s)
    .replace(/(\d)([a-z])/g, '$1 $2')
    .replace(/([a-z])(\d)/g, '$1 $2')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map(w => CANON[w] || w)
    .filter(w => !STOP.has(w));
}

const isNum = (w) => /^\d/.test(w);
// Ürün adındaki ölçü sözleri ad uzunluğuna sayılmaz ("NOHUT 25 KG ÇUVAL" iki sözlük bir ad gibi tartılır)
const SIZE_TOK = new Set(['kg', 'g', 'lt', 'ml', 'cl', 'li', 'lu', 'ad', 'pet', 'cam', 'x']);

/** Sınırlı Levenshtein: max'ı aşınca erken çıkar */
function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < low) low = cur[j];
    }
    if (low > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** İki sözün benzerliği (0-1) */
export function tokSim(q, p) {
  if (q === p) return 1;
  if (isNum(q) || isNum(p)) return 0;
  const [s, l] = q.length <= p.length ? [q, p] : [p, q];
  if (s.length >= 3 && l.startsWith(s)) {
    // Türkçe ek farkı: "bal" → "bali" yakın, "bal" → "baligi" (balığı) uzak
    const d = l.length - s.length;
    if (d <= 1) return 0.9;
    if (d === 2) return 0.8;
    if (s.length >= 4 && d <= 4) return 0.7;
    return s.length >= 5 ? 0.55 : 0;
  }
  if (s.length >= 5 && lev(q, p, 1) <= 1) return 0.72;
  if (s.length >= 7 && lev(q, p, 2) <= 2) return 0.5;
  return 0;
}

/** Ürün dizini: her ürünün adı (ve markası) sözlere bölünmüş hali. Ürün listesi değişince yeniden kurulur. */
export function buildIndex(products, brandName = () => '') {
  return products.map(p => {
    const toks = tokensOf(`${p.name} ${brandName(p) || ''}`);
    return { p, toks, set: new Set(toks), words: toks.filter(w => !isNum(w) && !SIZE_TOK.has(w)).length || 1 };
  });
}

/**
 * Kalemin ürün adayları, en iyisi başta: [{ p, score, cover }]. boost: öne çıkacak ürün numaraları (son sipariş, sepet).
 * cover: söylenen sözlerin ne kadarı üründe karşılık buldu (0-1).
 */
export function candidates(item, index, boost = new Set(), limit = 5) {
  const need = [];
  const opt = [];
  item.words.forEach(w => (w.opt ? opt : need).push(...tokensOf(w.raw)));
  const q = need.length ? need : opt;
  if (!q.length) return [];
  const out = [];
  for (const e of index) {
    let sum = 0;
    let strong = false;
    let usedP = 0;
    const used = new Set();
    for (const w of q) {
      let best = 0;
      let at = null;
      for (const t of e.toks) {
        const s = tokSim(w, t);
        if (s > best) { best = s; at = t; }
        if (s === 1) break;
      }
      sum += best;
      if (best >= 0.72) strong = true;
      if (best >= 0.6 && at && !used.has(at)) { used.add(at); if (!isNum(at)) usedP++; }
    }
    if (!strong) continue;
    const cover = sum / q.length;
    if (cover < 0.5) continue;
    // Söylenen ölçü ("330 ml") üründe birebir varsa güçlü işarettir; sayı tutunca birim sözünden çok daha değerli
    const optHit = need.length ? opt.reduce((s, o) => s + (e.set.has(o) ? (isNum(o) ? 0.16 : 0.03) : 0), 0) : 0;
    // Söylenen birim ürün adında geçiyorsa ("2 çuval nohut" → "NOHUT 25 KG ÇUVAL") o ürün öne geçer
    const unitHit = item.unit && e.set.has(item.unit) ? 0.12 : 0;
    const score = cover + 0.2 * (Math.min(usedP, e.words) / e.words) + optHit + unitHit + (boost.has(e.p.id) ? 0.1 : 0) + (e.p.inStock === false ? -0.05 : 0);
    out.push({ p: e.p, score, cover });
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, limit);
}

/**
 * Kalemin sonucu: { status: 'ok' | 'choose' | 'none', options, pick }
 * ok: tek ve güçlü aday; choose: birden çok yakın aday (ilki seçili gelir, müşteri değiştirebilir); none: bulunamadı.
 */
export function matchItem(item, index, boost) {
  const options = candidates(item, index, boost);
  if (!options.length) return { status: 'none', options, pick: null };
  const [a, b] = options;
  const sure = a.cover >= 0.75 && (!b || a.score - b.score >= 0.1);
  return { status: sure ? 'ok' : 'choose', options: options.slice(0, 3), pick: a.p };
}

/**
 * Söylenen miktar ve birim seçilen ürüne uygulanır.
 * "domates 2 kilo": üründe 2 yoksa 2 kg'dır; "zuber yağ 5 litre": üründe 5 varsa yağın ölçüsüdür, miktar 1.
 * Birim ürünün fiyat satırlarında aranır (Koli, Adet, Kg); yoksa ilk satır seçilir, miss işaretlenir.
 * 500 gram, kiloyla satılan üründe 0,5 kg olur.
 * Dönen: { qty, row, miss }
 */
export function resolveQty(item, p, list) {
  let qty = item.qty;
  let unit = item.unit;
  if (item.mq && qty == null) {
    const sizeOfProduct = tokensOf(p.name).includes(String(Math.trunc(item.mq.qty)));
    if (!sizeOfProduct) { qty = item.mq.qty; unit = item.mq.unit; }
  }
  if (unit === 'duzine') { qty = (qty ?? 1) * 12; unit = 'adet'; }
  if (unit === 'deste') { qty = (qty ?? 1) * 10; unit = 'adet'; }
  qty = qty ?? 1;
  const rows = Array.isArray(list) ? list : [];
  if (!rows.length) return { qty, row: null, miss: !!unit && canonUnit(p.unit) !== unit };
  if (!unit) return { qty, row: rows[0], miss: false };
  const same = rows.find(f => canonUnit(f.birim_adi || p.unit) === unit);
  if (same) return { qty, row: same, miss: false };
  if (unit === 'g') {
    const kg = rows.find(f => canonUnit(f.birim_adi || p.unit) === 'kg');
    if (kg) return { qty: Math.round(qty) / 1000, row: kg, miss: false };
  }
  if (unit === 'kg') {
    const g = rows.find(f => canonUnit(f.birim_adi || p.unit) === 'g');
    if (g) return { qty: qty * 1000, row: g, miss: false };
  }
  return { qty, row: rows[0], miss: true };
}
