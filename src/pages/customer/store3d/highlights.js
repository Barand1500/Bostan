/*
 * Öne çıkan ürünler: LED kayan yazı, duvar afişleri, anonslar ve (sonra) gezen müşteriler buradan beslenir.
 * Yalnızca gerçek veri: indirim, son günlerde fiyatı değişen, yeni eklenen, stoğu azalan. Uydurma cümle yok.
 *
 * describe(p) → { name, unit, price, crossed (eski fiyat ya da null), deal, kdv, sym, out } (Store3D'deki raf etiketi bilgisi)
 */

const DAY = 86400000;
const ts = (v) => { const t = v ? new Date(v).getTime() : NaN; return Number.isFinite(t) ? t : 0; };

/**
 * Dönen öğe: { id, p, name, brand, kind, price, old, pct, sym, unit, at }
 *   kind: 'indirim' (eski fiyat üstü çizili) | 'fiyat' (son 10 günde fiyatı değişti) | 'yeni' (son 14 günde eklendi) | 'az' (stok az)
 * Her ürün en önemli tek türle bir kez yer alır; liste önem sırasına göre dizilir.
 */
export function buildHighlights(products, describe, { now = Date.now(), max = 60 } = {}) {
  const out = [];
  for (const p of products || []) {
    if (!p || p.inStock === false) continue;
    let d;
    try { d = describe(p); } catch { continue; }
    if (!d || !(d.price > 0)) continue;
    const base = { id: p.id, p, name: p.name, brand: p.markaAd || '', price: d.price, sym: d.sym || '₺', unit: d.unit || '' };
    if (d.crossed != null && d.crossed > d.price) {
      out.push({ ...base, kind: 'indirim', old: d.crossed, pct: Math.round((1 - d.price / d.crossed) * 100), at: ts(p.lastPriceChange), score: 3 });
      continue;
    }
    const changed = ts(p.lastPriceChange);
    if (changed && now - changed < 10 * DAY) { out.push({ ...base, kind: 'fiyat', old: null, pct: 0, at: changed, score: 2 }); continue; }
    const created = ts(p.createdAt);
    if (created && now - created < 14 * DAY) { out.push({ ...base, kind: 'yeni', old: null, pct: 0, at: created, score: 1.5 }); continue; }
    if (p.stokMiktari != null && p.stokMiktari > 0 && p.stokMiktari <= 5) out.push({ ...base, kind: 'az', old: null, pct: 0, at: 0, score: 1 });
  }
  out.sort((a, b) => (b.score - a.score) || (b.pct - a.pct) || (b.at - a.at));
  return out.slice(0, max);
}

/**
 * Reyonun logolu markaları: o reyondaki ürün sayısına göre (raf uçlarında ve tabelanın altında gösterilir).
 * side: 'L' ya da 'R' verilirse yalnız o yüzdeki ürünler. Dönen: [{ name, logo, n }]
 */
export function aisleBrands(a, side = null) {
  const m = new Map();
  a.products.forEach(pr => {
    const p = pr.p;
    if (!p?.markaAd || !p.markaGorsel) return;
    if (side && !pr.slots.some(si => a.slots[si]?.side === side)) return;
    const b = m.get(p.markaAd) || { name: p.markaAd, logo: p.markaGorsel, n: 0 };
    b.n++;
    m.set(p.markaAd, b);
  });
  return [...m.values()].sort((x, y) => (y.n - x.n) || x.name.localeCompare(y.name, 'tr'));
}

/** Para biçimi: 1.234,50 ₺ */
export const money = (n, sym = '₺') => `${Number(n || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${sym}`;
