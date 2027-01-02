import { computePricing, fmtNum, resolveActivePriceList } from './pricing.js';

/*
 * Sepet: { [ürünId]: { [birimAnahtarı]: miktar } }
 * Birim anahtarı: özel fiyat satırının id'si, özel fiyat yoksa 'b'.
 * Fiyatlar sepette saklanmaz; her açılışta güncel ürün verisinden yeniden hesaplanır.
 */
export const unitKeyOf = (ozelFiyat) => (ozelFiyat && ozelFiyat.id != null ? String(ozelFiyat.id) : 'b');
export const VIRTUAL_BASE_KEY = '__adet__';

/**
 * Ürünün sayısal stok sınırı (temel birim cinsinden):
 * - inStock === false → 0 (satılamaz)
 * - stokMiktari NULL / boş → Infinity (sınırsız)
 * - sayısal değer → max(0, stokMiktari)
 */
export function productStockLimit(p) {
  if (!p || p.inStock === false) return 0;
  if (p.stokMiktari === null || p.stokMiktari === undefined || p.stokMiktari === '') return Infinity;
  const n = Number(p.stokMiktari);
  return Number.isFinite(n) ? Math.max(0, Math.round(n * 1000) / 1000) : Infinity;
}

/** Verilen çarpanlı birim (ör. Koli ×20) mevcut stoka en az 1 adet sığıyor mu? */
export function unitFitsStock(p, carpan = 1) {
  const limit = productStockLimit(p);
  if (!Number.isFinite(limit)) return true;
  const c = Number(carpan) > 0 ? Number(carpan) : 1;
  return c > 1 ? limit + 1e-9 >= c : limit > 0;
}

export function buildUnitCarpanMap(p, ozelList) {
  const map = new Map();
  const list = Array.isArray(ozelList) && ozelList.length > 0 ? ozelList : null;
  if (list) {
    list.forEach((f) => {
      const c = parseFloat(f.carpan) > 0 ? parseFloat(f.carpan) : 1;
      map.set(unitKeyOf(f), c);
    });
  }
  map.set('b', parseFloat(p?.carpan) > 0 ? parseFloat(p.carpan) : 1);
  map.set(VIRTUAL_BASE_KEY, 1);
  return map;
}

/**
 * Belirli bir birim satırı için sepete konulabilecek en fazla miktar (diğer birimlerdeki mevcut sepet miktarını düşerek).
 * Çarpan > 1 (Koli/Paket/Teneke vb.) ise tam sayıya aşağı yuvarlanır; çarpan <= 1 ise ondalıklı (Kg) desteklenir.
 */
export function maxQtyForUnit({ p, unitKey, carpan = 1, cartUnits = null, unitCarpanMap = null }) {
  const limit = productStockLimit(p);
  if (!Number.isFinite(limit)) return Infinity;
  const c = Number(carpan) > 0 ? Number(carpan) : 1;
  let usedByOthers = 0;
  if (cartUnits && typeof cartUnits === 'object') {
    for (const [k, q] of Object.entries(cartUnits)) {
      if (k === unitKey) continue;
      const n = Number(q) || 0;
      if (n <= 0) continue;
      const oc = unitCarpanMap ? (unitCarpanMap.get(k) || 1) : 1;
      usedByOthers += n * oc;
    }
  }
  const rem = Math.max(0, Math.round((limit - usedByOthers) * 1000) / 1000);
  if (c > 1) return Math.floor((rem + 1e-9) / c);
  return rem;
}

export const cartStorageKey = (customerId) => `cp2_cart_${customerId}`;

export function readCart(customerId) {
  try {
    const raw = JSON.parse(localStorage.getItem(cartStorageKey(customerId)) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

export function writeCart(customerId, cart) {
  try { localStorage.setItem(cartStorageKey(customerId), JSON.stringify(cart)); } catch { /* depolama dolu */ }
}

// Miktarı ayarla (0 → kaldır); değişmeyen ürünlerin nesnesi aynı kalır (kartlar gereksiz çizilmesin)
export function setQty(cart, pid, unitKey, qty) {
  const n = Math.round(Math.max(0, Number(qty) || 0) * 1000) / 1000;
  const cur = { ...(cart[pid] || {}) };
  if (n > 0) cur[unitKey] = n; else delete cur[unitKey];
  const next = { ...cart };
  if (Object.keys(cur).length) next[pid] = cur; else delete next[pid];
  return next;
}

/*
 * KDV: oran ve "fiyat KDV dahil mi" yönetici panelinde her fiyat satırı için ayrı girilir; aynı sepette
 * KDV dahil ve KDV hariç fiyatlı ürünler bulunabilir. Satır, kartta görünen fiyatla (girildiği gibi) durur;
 * toplam her satırı KDV dahile çevirerek bulunur. Oranı girilmemiş üründe KDV bilinmez: fiyat olduğu gibi alınır.
 */
export function lineKdv(pr) {
  if (pr?.kdvOrani == null || pr.kdvDahil == null) return null;
  const rate = parseFloat(pr.kdvOrani);
  if (!Number.isFinite(rate) || rate < 0) return null;
  return { rate, dahil: !!pr.kdvDahil };
}

/** KDV oranı yazımı: 20 → "20", 1.5 → "1,5" */
export const fmtRate = (r) => String(Math.round(Number(r) * 100) / 100).replace('.', ',');

/** Satırın KDV etiketi, kartla aynı: "%20 KDV hariç" / "%1 KDV dahil" */
export const kdvLabel = (l) => (l.kdvRate != null ? `%${fmtRate(l.kdvRate)} KDV ${l.kdvDahil ? 'dahil' : 'hariç'}` : '');

const r2 = (n) => Math.round(n * 100) / 100;

// Sepetteki her satırın güncel fiyatı ve kazancı
export function buildLines({ cart, productById, ozelFiyatlar, hasFiyatTanimi = false, discount, categories, markalar, order }) {
  const lines = [];
  Object.entries(cart).forEach(([pid, units]) => {
    const p = productById.get(Number(pid));
    const { list, isCustomList } = p ? resolveActivePriceList(p, ozelFiyatlar, hasFiyatTanimi) : { list: null, isCustomList: false };
    const unitCarpanMap = p ? buildUnitCarpanMap(p, list) : null;
    const stockLimit = p ? productStockLimit(p) : 0;
    let totalUsedBase = 0;
    if (p && units) {
      Object.entries(units).forEach(([uk, q]) => {
        const n = Number(q) || 0;
        if (n > 0) totalUsedBase += n * (unitCarpanMap?.get(uk) || 1);
      });
    }
    const prodOverStock = Number.isFinite(stockLimit) && totalUsedBase > stockLimit + 1e-9;

    Object.entries(units).forEach(([unitKey, qty]) => {
      if (!p) { lines.push({ key: `${pid}|${unitKey}`, pid: Number(pid), unitKey, qty, missing: true }); return; }
      const isVirtualBase = unitKey === VIRTUAL_BASE_KEY;
      const rawRow = list ? (isVirtualBase ? list[0] : (list.find(f => String(f.id) === unitKey) || list[0])) : null;
      const ozelFiyat = isVirtualBase
        ? (rawRow ? { ...rawRow, carpan: 1, birim_adi: 'Adet' } : { id: VIRTUAL_BASE_KEY, carpan: 1, birim_adi: 'Adet', fiyat: p.price })
        : rawRow;
      const pr = computePricing({ p, ozelFiyat, isCustomList, defaultList: p.fiyatlar, discount, categories, markalar, order });
      const unit = isVirtualBase ? 'Adet' : (ozelFiyat?.birim_adi || pr.unit || 'Kg');
      const listPrice = pr.showCrossed ? pr.crossed : pr.finalPrice;
      const total = qty * pr.finalPrice;
      const listTotal = qty * listPrice;
      const kdv = lineKdv(pr);
      const toKdvli = kdv && !kdv.dahil ? 1 + kdv.rate / 100 : 1;
      const toHaric = kdv && kdv.dahil ? 1 / (1 + kdv.rate / 100) : 1;
      const maxQty = maxQtyForUnit({ p, unitKey, carpan: pr.carpan, cartUnits: units, unitCarpanMap });
      lines.push({
        key: `${pid}|${unitKey}`, pid: p.id, unitKey, qty, p, pr, unit,
        price: pr.finalPrice, listPrice,
        total, listTotal,
        saving: qty * Math.max(0, listPrice - pr.finalPrice),
        kdvRate: kdv ? kdv.rate : null, kdvDahil: kdv ? kdv.dahil : null,
        totalKdvli: total * toKdvli, listKdvli: listTotal * toKdvli, totalHaric: total * toHaric,
        kur: pr.isTRY ? 1 : (pr.kur || 1),
        missing: !p.inStock,
        maxQty,
        overStock: prodOverStock,
        stockLimit: Number.isFinite(stockLimit) ? stockLimit : null,
      });
    });
  });
  return lines;
}

/*
 * Sepet özeti, TL. total = ödenecek tutar (KDV dahil); listTotal ve saving de KDV dahil.
 * kdv: oranlara göre KDV tutarları; haric: KDV hariç tutar. Gösterilen satırlar kuruşu kuruşuna toplansın diye
 * KDV'ler yuvarlanır, KDV hariç tutar toplamdan bunlar düşülerek bulunur.
 */
export function summarize(lines) {
  const ok = lines.filter(l => !l.missing);
  const total = ok.reduce((s, l) => s + l.totalKdvli * l.kur, 0);
  const listTotal = ok.reduce((s, l) => s + l.listKdvli * l.kur, 0);
  const byRate = new Map();
  ok.forEach(l => {
    if (l.kdvRate > 0) byRate.set(l.kdvRate, (byRate.get(l.kdvRate) || 0) + (l.totalKdvli - l.totalHaric) * l.kur);
  });
  const kdv = [...byRate].sort((a, b) => a[0] - b[0]).map(([rate, amount]) => ({ rate, amount: r2(amount) }));
  const haric = r2(r2(total) - kdv.reduce((s, k) => s + k.amount, 0));
  return {
    total, listTotal, saving: listTotal - total, count: ok.length, hasForeign: ok.some(l => l.kur !== 1),
    hasKdv: ok.some(l => l.kdvRate != null), haric, kdv,
  };
}

export const fmtQty = (n) => Number(n).toLocaleString('tr-TR', { maximumFractionDigits: 3 });
export const parseQty = (s) => {
  const n = parseFloat(String(s).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};

// "0555 123 45 67" / "+90 555..." / "555..." → "905551234567"
export function normalizeWhatsApp(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = '9' + d;
  if (d.length === 10 && d.startsWith('5')) d = '90' + d;
  return d.length >= 10 ? d : '';
}

// WhatsApp mesajı (*kalın*, _italik_ biçimleriyle)
export function whatsappText({ no, siteName, customer, lines, sum, note }) {
  const ok = lines.filter(l => !l.missing);
  const rows = ok.map(l => {
    const u = l.unit.toLocaleLowerCase('tr-TR');
    const deal = l.saving > 0 ? ' _(indirimli)_' : '';
    const kdv = l.kdvRate != null && !l.kdvDahil ? ` _(+KDV %${fmtRate(l.kdvRate)})_` : '';
    return `• ${l.p.name} — ${fmtQty(l.qty)} ${u} × ${fmtNum(l.price)} ${l.pr.sembol} = *${fmtNum(l.total)} ${l.pr.sembol}*${deal}${kdv}`;
  });
  const who = [customer.name, customer.phone].filter(Boolean).join(' · ');
  return [
    `🧺 *${siteName} · Yeni sipariş #${no}*`,
    who ? `👤 ${who}` : null,
    '',
    ...rows,
    '',
    sum.saving > 0.004 ? `Liste fiyatı: ~${fmtNum(sum.listTotal)} ₺~` : null,
    sum.saving > 0.004 ? `İndirim: −${fmtNum(sum.saving)} ₺` : null,
    ...(sum.hasKdv ? [`KDV hariç: ${fmtNum(sum.haric)} ₺`, ...sum.kdv.map(k => `KDV %${fmtRate(k.rate)}: ${fmtNum(k.amount)} ₺`)] : []),
    `*Toplam${sum.hasKdv ? ' (KDV dahil)' : ''}: ${fmtNum(sum.total)} ₺*`,
    note ? `\n📝 Not: ${note}` : null,
  ].filter(x => x !== null).join('\n');
}
