import { computePricing, fmtNum, resolveActivePriceList } from './pricing.js';

/*
 * Sepet: { [ürünId]: { [birimAnahtarı]: miktar } }
 * Birim anahtarı: özel fiyat satırının id'si, özel fiyat yoksa 'b'.
 * Fiyatlar sepette saklanmaz; her açılışta güncel ürün verisinden yeniden hesaplanır.
 */
export const unitKeyOf = (ozelFiyat) => (ozelFiyat && ozelFiyat.id != null ? String(ozelFiyat.id) : 'b');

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

export const countItems = (cart) => Object.values(cart).reduce((s, u) => s + Object.keys(u).length, 0);

// Sepetteki her satırın güncel fiyatı ve kazancı
export function buildLines({ cart, productById, ozelFiyatlar, hasFiyatTanimi = false, discount, categories, markalar, order }) {
  const lines = [];
  Object.entries(cart).forEach(([pid, units]) => {
    const p = productById.get(Number(pid));
    Object.entries(units).forEach(([unitKey, qty]) => {
      if (!p) { lines.push({ key: `${pid}|${unitKey}`, pid: Number(pid), unitKey, qty, missing: true }); return; }
      const { list, isCustomList } = resolveActivePriceList(p, ozelFiyatlar, hasFiyatTanimi);
      const ozelFiyat = list ? (list.find(f => String(f.id) === unitKey) || list[0]) : null;
      const pr = computePricing({ p, ozelFiyat, isCustomList, defaultList: p.fiyatlar, discount, categories, markalar, order });
      const unit = (ozelFiyat?.birim_adi || pr.unit || 'Kg');
      const listPrice = pr.showCrossed ? pr.crossed : pr.finalPrice;
      lines.push({
        key: `${pid}|${unitKey}`, pid: p.id, unitKey, qty, p, pr, unit,
        price: pr.finalPrice, listPrice,
        total: qty * pr.finalPrice, listTotal: qty * listPrice,
        saving: qty * Math.max(0, listPrice - pr.finalPrice),
        kur: pr.isTRY ? 1 : (pr.kur || 1),
        missing: !p.inStock,
      });
    });
  });
  return lines;
}

export function summarize(lines) {
  const ok = lines.filter(l => !l.missing);
  const total = ok.reduce((s, l) => s + l.total * l.kur, 0);
  const listTotal = ok.reduce((s, l) => s + l.listTotal * l.kur, 0);
  return { total, listTotal, saving: listTotal - total, count: ok.length, hasForeign: ok.some(l => l.kur !== 1) };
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
    const deal = l.saving > 0 ? ' _(size özel)_' : '';
    return `• ${l.p.name} — ${fmtQty(l.qty)} ${u} × ${fmtNum(l.price)} ${l.pr.sembol} = *${fmtNum(l.total)} ${l.pr.sembol}*${deal}`;
  });
  const who = [customer.name, customer.phone].filter(Boolean).join(' · ');
  return [
    `🧺 *${siteName} · Yeni sipariş #${no}*`,
    who ? `👤 ${who}` : null,
    '',
    ...rows,
    '',
    sum.saving > 0.004 ? `Liste fiyatı: ~${fmtNum(sum.listTotal)} ₺~` : null,
    sum.saving > 0.004 ? `Size özel indirim: −${fmtNum(sum.saving)} ₺` : null,
    `*Toplam: ${fmtNum(sum.total)} ₺*`,
    note ? `\n📝 Not: ${note}` : null,
  ].filter(x => x !== null).join('\n');
}
