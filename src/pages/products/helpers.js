// Ürünler sayfası ortak yardımcıları (arayüzden bağımsız, saf işlevler)
export { foldTr } from '../../utils/turkishSearch.js';

export const validImg = (src) =>
  !!src && (src.startsWith('data:image/') || src.startsWith('http') || src.startsWith('/') || src.startsWith('blob:'));

export const lower = (s) => String(s ?? '').toLocaleLowerCase('tr-TR');

export const fmtMoney = (n, sembol) =>
  Number(n).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + (sembol || '₺');

export const fmtWeight = (gr) => {
  const n = Number(gr);
  if (!Number.isFinite(n) || n <= 0) return '';
  const rounded = Math.round(n * 100) / 100;
  if (rounded >= 1000) return `${(rounded / 1000).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} kg`;
  return `${rounded.toLocaleString('tr-TR', { maximumFractionDigits: 2 })} gr`;
};

export const fmtInputNum = (n, maxDecimals = 2) => {
  const num = Number(n);
  if (!Number.isFinite(num)) return '';
  const factor = 10 ** maxDecimals;
  const rounded = Math.round(num * factor) / factor;
  return String(rounded);
};

// kdv_dahil alanı sunucudan 1/0, yerelde true/false gelebilir
export const isDahil = (v) => v === 1 || v === true || v === '1';

// Ondalık sayı girişi: yalnızca rakam ve tek nokta
export const sanitizeDecimal = (val) => {
  let v = String(val).replace(',', '.').replace(/[^0-9.]/g, '');
  if ((v.match(/\./g) || []).length > 1) v = v.slice(0, -1);
  return v;
};

// İskonto girişi: "20+20" gibi bileşik ifadelere izin verir
export const sanitizeIskonto = (val) => String(val).replace(',', '.').replace(/[^0-9.+]/g, '');

// Bileşik iskonto ifadesini etkin tek değere çevirir: "20+20" → 36 (oran), tutar için toplar
export const calcIskontoEfektif = (expr, tipi) => {
  if (expr == null || expr === '') return null;
  const parts = String(expr).split('+').map((s) => parseFloat(s.trim())).filter((n) => !isNaN(n) && n >= 0);
  if (parts.length === 0) return null;
  if (tipi === 'tutar') return parts.reduce((s, n) => s + n, 0);
  return Math.round((1 - parts.reduce((prod, r) => prod * (1 - r / 100), 1)) * 10000) / 100;
};

// "20+20" → { text: "%36", full: "20+20 (%36)" } · "15" → { text: "%15" } · tutar: "10₺"
export const iskontoLabel = (expr, tipi) => {
  if (expr == null || expr === '') return null;
  const str = String(expr).trim();
  const parts = str.split('+').map((s) => s.trim()).filter((s) => s !== '' && !isNaN(parseFloat(s)));
  if (parts.length === 0) return null;
  if (parts.length > 1) {
    const eff = calcIskontoEfektif(str, tipi);
    return tipi === 'tutar'
      ? { text: `${eff}₺`, full: `${str} (${eff}₺)` }
      : { text: `%${eff}`, full: `${str} (%${eff})` };
  }
  return { text: tipi === 'tutar' ? `${parts[0]}₺` : `%${parts[0]}`, full: null };
};

// Ürün bazlı iskontolu net fiyat ve karşıt KDV (dahil <-> hariç) hesaplaması
export const calcPriceBreakdown = (price, iskontoOrani, iskontoTipi, kdvOrani, kdvDahil) => {
  const base = Number(price) || 0;
  const tip = iskontoTipi || 'oran';
  const eff = calcIskontoEfektif(iskontoOrani, tip);
  const hasDiscount = eff != null && eff > 0 && base > 0;
  const net = hasDiscount
    ? (tip === 'tutar' ? Math.max(0, base - eff) : Math.max(0, base * (1 - eff / 100)))
    : base;
  const kdv = kdvOrani !== null && kdvOrani !== undefined && kdvOrani !== '' ? parseFloat(kdvOrani) : null;
  let altLabel = null;
  let altPrice = null;
  if (kdv !== null && !isNaN(kdv) && kdv > 0 && net > 0) {
    const dahil = isDahil(kdvDahil);
    altLabel = dahil ? 'Hariç' : 'Dahil';
    altPrice = dahil ? net / (1 + kdv / 100) : net * (1 + kdv / 100);
  }
  return { base, net, hasDiscount, altLabel, altPrice };
};

export const numOrNull = (v) => (v === '' || v == null ? null : parseFloat(v));

export const bySira = (a, b) => {
  const sa = a.sira ?? 0;
  const sb = b.sira ?? 0;
  if (sa !== sb) return sa - sb;
  return String(a.name ?? '').localeCompare(String(b.name ?? ''), 'tr');
};

// Kategori ağacı dizini: sıralı düz liste, yol, alt kategori kümeleri
export function buildCategoryIndex(categories) {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const kids = new Map();
  categories.forEach((c) => {
    const key = c.parentId && byId.has(c.parentId) ? c.parentId : null;
    if (!kids.has(key)) kids.set(key, []);
    kids.get(key).push(c);
  });
  kids.forEach((list) => list.sort(bySira));

  const pathOf = (cat, depth = 0) => {
    const parent = cat.parentId ? byId.get(cat.parentId) : null;
    return parent && depth < 8 ? `${pathOf(parent, depth + 1)} › ${cat.name}` : cat.name;
  };

  const flat = [];
  const walk = (parentId, level) => {
    (kids.get(parentId) || []).forEach((c) => {
      if (level > 8) return;
      flat.push({ ...c, level, path: pathOf(c) });
      walk(c.id, level + 1);
    });
  };
  walk(null, 0);

  const descendants = (id) => {
    const out = new Set([id]);
    const stack = [id];
    while (stack.length) {
      const cur = stack.pop();
      (kids.get(cur) || []).forEach((c) => { if (!out.has(c.id)) { out.add(c.id); stack.push(c.id); } });
    }
    return out;
  };

  const topOf = (id) => {
    let cur = byId.get(id);
    let guard = 0;
    while (cur && cur.parentId && byId.has(cur.parentId) && guard++ < 8) cur = byId.get(cur.parentId);
    return cur || null;
  };

  return { byId, kids, pathOf, flat, descendants, topOf, top: kids.get(null) || [] };
}

// Ürünün gösterilecek "yaprak" kategorileri (üst kategorisi de listedeyse üst gizlenir)
export function leafCategories(categoryIds, byId) {
  return categoryIds
    .filter((cid) => {
      const cat = byId.get(cid);
      if (!cat) return false;
      if (!cat.parentId) return true;
      return !categoryIds.includes(cat.parentId);
    })
    .map((cid) => byId.get(cid));
}

export const fmtDateTime = (v) => {
  if (!v) return null;
  const d = new Date(v);
  if (isNaN(d)) return null;
  return d.toLocaleDateString('tr-TR') + ' ' + d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
};

export const PAGE_SIZES = [10, 20, 50];

// Tablo hücre dizini: ok tuşlarıyla gezinme için (satır:sütun)
export const COLS = { name: 1, kod: 2, barkod: 3, aciklama: 4, price: 5, kdv: 6, birim: 7, koli: 8, gr: 9, cats: 10, marka: 11, isk: 12, miktar: 13 };
const MAX_COL = 13;

export function focusCell(r, c) {
  const el = document.querySelector(`[data-cell="${r}:${c}"]`);
  if (el) { el.focus({ preventScroll: false }); return true; }
  return false;
}

export function moveCell(r, c, dr, dc) {
  if (dr < 0 && r === 0) { const el = document.querySelector('[data-add="name"]'); if (el) { el.focus(); return; } }
  if (dr) { focusCell(r + dr, c); return; }
  let nc = c + dc;
  while (nc >= 1 && nc <= MAX_COL) {
    if (focusCell(r, nc)) return;
    nc += dc;
  }
}

// Hücre türüne göre giriş temizleme
export const cleanByKind = (kind, v) => {
  if (kind === 'decimal') return sanitizeDecimal(v);
  if (kind === 'qty') return String(v).replace(',', '.').replace(/[^0-9.-]/g, '');
  if (kind === 'iskonto') return sanitizeIskonto(v);
  return v;
};

const fmtStockNum = (n) => Number(n).toLocaleString('tr-TR', { maximumFractionDigits: 2 });

/** Ürünün koli/paket çarpanını ve birim adını belirler */
export function getPackInfo(carpan, unitName, fiyatlar) {
  const c = parseFloat(carpan);
  if (Number.isFinite(c) && c > 1) {
    return { carpan: c, unit: unitName || 'Koli' };
  }
  if (Array.isArray(fiyatlar)) {
    const packRow = fiyatlar.find((f) => parseFloat(f?.carpan) > 1);
    if (packRow) {
      return { carpan: parseFloat(packRow.carpan), unit: packRow.birim_adi || 'Koli' };
    }
  }
  return { carpan: 1, unit: unitName || 'Adet' };
}

/** Adet stoğunun koli çarpanına tam bölünüp bölünmediğini kontrol eder */
export function calcStockPackCheck(qty, carpan, packUnit = 'Koli') {
  const q = parseFloat(qty);
  const c = parseFloat(carpan);
  if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(c) || c <= 1) return null;
  const fullPacks = Math.floor((q + 1e-9) / c);
  const remainder = Math.round((q - fullPacks * c) * 10000) / 10000;
  const exact = remainder < 1e-4;
  return {
    exact,
    fullPacks,
    remainder: exact ? 0 : remainder,
    packUnit,
    carpan: c,
    summary: exact
      ? `${fmtStockNum(fullPacks)} ${packUnit}`
      : `${fmtStockNum(fullPacks)} ${packUnit} + ${fmtStockNum(remainder)} Adet`,
    warning: exact
      ? null
      : `${fmtStockNum(q)} adet, ×${fmtStockNum(c)} (${packUnit}) çarpanına tam bölünmüyor (${fmtStockNum(fullPacks)} ${packUnit} + ${fmtStockNum(remainder)} Adet).`,
  };
}

/** Girilen stok değerini moda göre (adet / koli) adet cinsine çevirir */
export function resolveStockQty(rawVal, mode, packCarpan) {
  if (rawVal === '' || rawVal == null) return null;
  const n = parseFloat(String(rawVal).replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  const c = parseFloat(packCarpan);
  if (mode === 'koli' && Number.isFinite(c) && c > 1) {
    return Math.round(n * c * 100) / 100;
  }
  return n;
}

export function getBaseUnitDefaults(rows = [], product = null) {
  const list = Array.isArray(rows) ? rows : [];
  const refRow = list.find((r) => Math.abs((parseFloat(r?.carpan) || 1) - 1) < 0.0001) || list[0] || null;
  const refPrice = refRow != null ? parseFloat(refRow.fiyat) : NaN;
  const prodPrice = product != null ? parseFloat(product.price) : NaN;
  const unitPrice = Number.isFinite(refPrice) && refPrice >= 0
    ? refPrice
    : (Number.isFinite(prodPrice) && prodPrice >= 0 ? prodPrice : null);

  const refGr = refRow != null ? parseFloat(refRow.adet_gr) : NaN;
  const prodGr = product != null ? parseFloat(product.adetGr) : NaN;
  const unitGr = Number.isFinite(refGr) && refGr > 0
    ? refGr
    : (Number.isFinite(prodGr) && prodGr > 0 ? prodGr : null);

  const kdvOranId = refRow?.kdv_oran_id || product?.kdvOranId || '';
  const kdvDahil = refRow?.kdv_oran_id
    ? (refRow.kdv_dahil != null ? Number(refRow.kdv_dahil) : 1)
    : (product?.kdvOranId ? (isDahil(product.kdvDahil) ? 1 : 0) : null);

  return {
    unitPrice,
    unitGr,
    para_birimi_id: refRow?.para_birimi_id || product?.para_birimi_id || 1,
    kdv_oran_id: kdvOranId,
    kdv_dahil: kdvDahil,
  };
}

export const blankPriceForm = (units, base = null) => ({
  birim_id: units[0]?.id || 1,
  carpan: '1',
  fiyat: base?.unitPrice != null ? fmtInputNum(base.unitPrice, 2) : '',
  para_birimi_id: base?.para_birimi_id || 1,
  kdv_oran_id: base?.kdv_oran_id || '',
  kdv_dahil: base?.kdv_dahil ?? null,
  iskonto_tipi: 'oran',
  iskonto_orani: '',
  barkod: '',
  adet_gr: base?.unitGr != null && base.unitGr > 0 ? fmtInputNum(base.unitGr, 2) : '',
  _refUnitPrice: base?.unitPrice != null ? base.unitPrice : null,
  _refUnitGr: base?.unitGr != null && base.unitGr > 0 ? base.unitGr : null,
  _priceManual: false,
  _grManual: false,
});

export const formFromPriceRow = (f, base = null) => {
  const carpan = parseFloat(f.carpan) > 0 ? parseFloat(f.carpan) : 1;
  const rowUnitPrice = parseFloat(f.fiyat);
  const rowUnitGr = parseFloat(f.adet_gr);
  return {
    birim_id: f.birim_id,
    carpan: String(carpan),
    fiyat: Number.isFinite(rowUnitPrice) ? fmtInputNum(rowUnitPrice * carpan, 2) : '',
    para_birimi_id: f.para_birimi_id || 1,
    kdv_oran_id: f.kdv_oran_id || '',
    kdv_dahil: f.kdv_dahil != null ? Number(f.kdv_dahil) : (f.kdv_oran_id ? 1 : null),
    iskonto_tipi: f.iskonto_tipi || 'oran',
    iskonto_orani: f.iskonto_orani != null ? String(f.iskonto_orani) : '',
    barkod: f.barkod || '',
    adet_gr: Number.isFinite(rowUnitGr) && rowUnitGr > 0 ? fmtInputNum(rowUnitGr * carpan, 2) : '',
    _refUnitPrice: Number.isFinite(rowUnitPrice) && rowUnitPrice > 0 ? rowUnitPrice : (base?.unitPrice ?? null),
    _refUnitGr: Number.isFinite(rowUnitGr) && rowUnitGr > 0 ? rowUnitGr : (base?.unitGr ?? null),
    _priceManual: false,
    _grManual: false,
  };
};

export const applyCarpanToPriceForm = (prevForm, rawCarpan) => {
  const next = { ...prevForm, carpan: rawCarpan };
  const nextCarpan = parseFloat(String(rawCarpan).replace(',', '.'));
  if (!Number.isFinite(nextCarpan) || nextCarpan <= 0) return next;
  if (!prevForm._priceManual && prevForm._refUnitPrice != null) {
    next.fiyat = fmtInputNum(prevForm._refUnitPrice * nextCarpan, 2);
  }
  if (!prevForm._grManual && prevForm._refUnitGr != null && prevForm._refUnitGr > 0) {
    next.adet_gr = fmtInputNum(prevForm._refUnitGr * nextCarpan, 2);
  }
  return next;
};

export const priceFormToUnitPayload = (form) => {
  const carpan = parseFloat(String(form.carpan).replace(',', '.'));
  const totalFiyat = parseFloat(String(form.fiyat).replace(',', '.'));
  const validCarpan = Number.isFinite(carpan) && carpan > 0;
  const unitFiyat = validCarpan && Number.isFinite(totalFiyat)
    ? Math.round((totalFiyat / carpan) * 1e6) / 1e6
    : NaN;
  const hasGr = form.adet_gr !== '' && form.adet_gr != null;
  const totalGr = hasGr ? parseFloat(String(form.adet_gr).replace(',', '.')) : null;
  const unitGr = totalGr != null && Number.isFinite(totalGr) && validCarpan
    ? Math.round((totalGr / carpan) * 1e4) / 1e4
    : null;
  return { carpan, totalFiyat, unitFiyat, totalGr, unitGr };
};
