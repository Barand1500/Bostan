/*
 * Müşteri portalı fiyat hesapları.
 * Mantık eski CustomerPortal.jsx'ten (ProductItem + applySorting) birebir taşındı; yalnızca saf fonksiyona çevrildi.
 * Burayı değiştirirken müşterilerin gördüğü fiyat değişir — dikkat.
 */

// Bileşik iskonto ifadesini etkin tek değere çevirir: "20+20" → 36 (oran için) veya 40 (tutar için)
export const calcIskontoEfektif = (expr, tipi) => {
  if (expr == null || expr === '') return 0;
  const parts = String(expr).split('+').map(s => parseFloat(s.trim())).filter(n => !isNaN(n) && n > 0);
  if (parts.length === 0) return 0;
  if (tipi === 'tutar') return parts.reduce((s, n) => s + n, 0);
  return Math.round((1 - parts.reduce((prod, r) => prod * (1 - r / 100), 1)) * 10000) / 100;
};

// Müşteri iskontosu: "20+20" → 36, "10" → 10
export const parseDiscount = (text) => {
  const str = String(text || '0').trim();
  if (str.includes('+')) {
    const parts = str.split('+').map(p => parseFloat(p.trim())).filter(n => !isNaN(n) && n >= 0 && n <= 100);
    if (parts.length >= 2) {
      let remaining = 100;
      for (const p of parts) remaining = remaining * (1 - p / 100);
      return Math.round((100 - remaining) * 100) / 100;
    }
  }
  const n = parseFloat(str);
  return (!isNaN(n) && n >= 0) ? Math.min(n, 100) : 0;
};

const DEFAULT_ORDER = ['urun', 'kategori', 'marka', 'musteri'];
export const resolveIskontoOrder = (iskontoSirasi) => {
  if (!iskontoSirasi) return DEFAULT_ORDER;
  try {
    const arr = JSON.parse(iskontoSirasi);
    if (Array.isArray(arr) && arr.length === 4) return arr;
  } catch { /* varsayılan sıra */ }
  return DEFAULT_ORDER;
};

/**
 * Ürünün fiyat listesini seçer: özel liste (ör. BAYİ) varsa onu, yoksa Varsayılan satırlarını döner.
 */
/*
 * Fiyatı girilmemiş (boş ya da 0) birim satırı satılamaz: müşteriye seçenek olarak çıkmaz, varsayılan birim de olamaz.
 * Ör. panelde varsayılan "Koli" ama ürünün Koli fiyatı boş → o üründe Adet görünür.
 * Hiçbir satırın fiyatı yoksa liste olduğu gibi kalır. Aynı diziye hep aynı dizi döner (memo bozulmaz).
 */
const sellableCache = new WeakMap();
export function sellableRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return rows;
  let out = sellableCache.get(rows);
  if (!out) {
    const ok = rows.filter((r) => parseFloat(r?.fiyat) > 0);
    out = ok.length === rows.length || ok.length === 0 ? rows : ok;
    sellableCache.set(rows, out);
  }
  return out;
}

export function resolveActivePriceList(p, ozelFiyatlar, hasFiyatTanimi) {
  const custom = hasFiyatTanimi && Array.isArray(ozelFiyatlar?.[p.id]) && ozelFiyatlar[p.id].length > 0
    ? ozelFiyatlar[p.id]
    : null;
  if (custom) return { list: sellableRows(custom), isCustomList: true };
  const def = Array.isArray(p?.fiyatlar) && p.fiyatlar.length > 0 ? p.fiyatlar : null;
  return { list: sellableRows(def), isCustomList: false };
}

function findMatchingDefaultRow(defaultList, target) {
  if (!Array.isArray(defaultList) || defaultList.length === 0 || !target) return null;
  const tCarpan = parseFloat(target.carpan) > 0 ? parseFloat(target.carpan) : 1;
  const exact = defaultList.find((r) => Number(r.birim_id) === Number(target.birim_id) && Math.abs((parseFloat(r.carpan) || 1) - tCarpan) < 0.0001);
  if (exact) return exact;
  const sameUnit = defaultList.find((r) => Number(r.birim_id) === Number(target.birim_id));
  return sameUnit || defaultList[0];
}

/**
 * Bir ürünün müşteriye gösterilecek fiyatı (birim × çarpan esaslı).
 * ozelFiyat: seçili birim/fiyat satırı (Varsayılan veya özel liste) ya da null.
 * isCustomList: satır özel fiyat listesinden mi (BAYİ vb.) geliyor?
 */
export function computePricing({ p, ozelFiyat, isCustomList = false, defaultList = null, discount = 0, categories, markalar, order }) {
  const row = ozelFiyat || null;
  const sembol = row?.sembol || p.pbSembol || '₺';
  const kisaAd = row?.kisa_ad || p.pbKisaAd || 'TRY';
  const kur = parseFloat(row?.kur || p.pbKur) || 1;
  const isTRY = !kisaAd || kisaAd === 'TRY';
  const pbId = row?.para_birimi_id || p.para_birimi_id || 1;

  const carpan = Math.max(0.0001, parseFloat(row ? row.carpan : p.carpan) || 1);
  const unitPrice = Math.max(0, parseFloat(row ? row.fiyat : p.price) || 0);
  const effectivePrice = Math.max(0, unitPrice * carpan);

  const unit = (row ? row.birim_adi : p.unit) || p.unit || 'Adet';
  const kdvOrani = row ? (row.kdv_oran != null ? row.kdv_oran : null) : (p.kdvOrani ?? null);
  const kdvDahil = row ? (row.kdv_dahil != null ? !!row.kdv_dahil : (kdvOrani != null)) : !!p.kdvDahil;

  // Satır iskontosu (bileşik "20+10" destekli)
  const rowIskExpr = row ? row.iskonto_orani : p.iskontoOrani;
  const rowIskTipi = row ? (row.iskonto_tipi || 'oran') : (p.iskontoTipi || 'oran');
  const rowIskEff = calcIskontoEfektif(rowIskExpr, rowIskTipi);

  // Kademeli iskonto (Varsayılan listede): ürün → kategori → marka → müşteri (sıra ayarlanabilir)
  let cascade = 0;
  let cascadeTipi = 'oran';
  let cascadeFrom = null; // iskontonun geldiği yer: 'urun' | 'kategori' | 'marka' | 'musteri'
  if (!isCustomList) {
    for (const level of order || DEFAULT_ORDER) {
      if (level === 'urun' && rowIskEff > 0) {
        cascade = rowIskEff;
        cascadeTipi = rowIskTipi;
        cascadeFrom = 'urun';
        break;
      } else if (level === 'kategori') {
        const catId = p.categoryIds?.[0];
        const cat = catId && categories ? categories.find(c => c.id === catId) : null;
        if (calcIskontoEfektif(cat?.iskontoOrani, cat?.iskontoTipi || 'oran') > 0) {
          cascade = calcIskontoEfektif(cat.iskontoOrani, cat.iskontoTipi || 'oran');
          cascadeTipi = cat.iskontoTipi || 'oran';
          cascadeFrom = 'kategori';
          break;
        }
      } else if (level === 'marka') {
        const marka = markalar ? markalar.find(m => m.id === p.markaId) : null;
        if (calcIskontoEfektif(marka?.iskontoOrani, marka?.iskontoTipi || 'oran') > 0) {
          cascade = calcIskontoEfektif(marka.iskontoOrani, marka.iskontoTipi || 'oran');
          cascadeTipi = marka.iskontoTipi || 'oran';
          cascadeFrom = 'marka';
          break;
        }
      } else if (level === 'musteri' && discount > 0) {
        cascade = discount;
        cascadeTipi = 'oran';
        cascadeFrom = 'musteri';
        break;
      }
    }
  }

  const effDiscount = isCustomList ? rowIskEff : cascade;
  const effTipi = isCustomList ? rowIskTipi : cascadeTipi;
  const finalPrice = effTipi === 'tutar'
    ? Math.max(0, effectivePrice - effDiscount)
    : Math.max(0, effectivePrice * (1 - effDiscount / 100));

  // Karşılaştırma (üstü çizili) fiyatı
  let refPrice = effectivePrice;
  if (isCustomList) {
    const defRow = findMatchingDefaultRow(defaultList || p.fiyatlar, row);
    if (defRow) {
      const defTotal = (parseFloat(defRow.fiyat) || 0) * (parseFloat(defRow.carpan) > 0 ? parseFloat(defRow.carpan) : 1);
      const defPbId = defRow.para_birimi_id || 1;
      const defKur = parseFloat(defRow.kur) || 1;
      if (defPbId === pbId) refPrice = defTotal;
      else {
        const tl = defPbId === 1 ? defTotal : defTotal * defKur;
        refPrice = pbId === 1 ? tl : tl / kur;
      }
    } else {
      refPrice = (parseFloat(p.price) || 0) * (parseFloat(p.carpan) > 0 ? parseFloat(p.carpan) : 1);
    }
  }

  const totalPct = (isCustomList && refPrice > 0 && finalPrice < refPrice)
    ? Math.round((refPrice - finalPrice) / refPrice * 100)
    : 0;
  const badge = isCustomList ? totalPct : effDiscount;
  const crossed = isCustomList ? refPrice : effectivePrice;
  const badgeLabel = badge > 0
    ? ((isCustomList || effTipi !== 'tutar') ? `%${badge}` : `${badge} ${sembol}`)
    : '';

  return {
    sembol, kisaAd, kur, isTRY, unit, kdvOrani, kdvDahil,
    carpan, unitPrice, finalUnitPrice: carpan > 0 ? finalPrice / carpan : finalPrice,
    crossedUnitPrice: carpan > 0 ? crossed / carpan : crossed,
    finalPrice, crossed, showCrossed: (isCustomList || effDiscount > 0) && crossed > finalPrice + 0.0049,
    isOzel: isCustomList, hasDeal: isCustomList || effDiscount > 0, badge, badgeLabel,
    dealFrom: isCustomList ? 'liste' : cascadeFrom,
  };
}

export const foldUnitKey = (s) =>
  String(s || '')
    .trim()
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/â/g, 'a')
    .replace(/î/g, 'i')
    .replace(/û/g, 'u');

export const isBaseUnitMode = (mode) => {
  const k = foldUnitKey(mode);
  return !k || k === 'birim' || k === 'adet';
};

export const shouldShowUnitAsMain = (rawRows, pr, mode = 'birim') => {
  const rows = sellableRows(rawRows);
  const single = !Array.isArray(rows) || rows.length <= 1;
  if (!single || !(pr?.carpan > 1)) return false;
  if (isBaseUnitMode(mode)) return true;
  return foldUnitKey(pr?.unit) !== foldUnitKey(mode);
};

/**
 * Ayarlar → Fiyat Gösterim Şekli ('birim' | 'Adet' | 'Koli' | 'Paket' | 'Poşet'...) göre varsayılan fiyat satırını seçer.
 * Seçilen birim üründe yoksa ya da fiyatı boşsa otomatik Adet/birim satırına (veya en düşük çarpanlı satıra) düşer.
 */
export function pickDefaultUnitRow(rawRows, mode = 'birim') {
  const rows = sellableRows(rawRows);
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const carpanOf = (r) => (parseFloat(r?.carpan) > 0 ? parseFloat(r.carpan) : 1);

  if (!isBaseUnitMode(mode)) {
    const target = foldUnitKey(mode);
    const exactPack = rows.find((r) => foldUnitKey(r?.birim_adi) === target && carpanOf(r) > 1);
    if (exactPack) return exactPack;
    const exactAny = rows.find((r) => foldUnitKey(r?.birim_adi) === target);
    if (exactAny) return exactAny;
  }

  const adet = rows.find((r) => carpanOf(r) <= 1 && foldUnitKey(r?.birim_adi) === 'adet');
  if (adet) return adet;
  const base = rows.find((r) => carpanOf(r) <= 1);
  if (base) return base;
  let best = rows[0];
  for (let i = 1; i < rows.length; i++) {
    if (carpanOf(rows[i]) < carpanOf(best)) best = rows[i];
  }
  return best;
}

/*
 * Fiyata göre sıralama için TL karşılığı, ADET BAŞINA: koli fiyatı adet fiyatıyla karşılaştırılmaz
 * (bir üründe Koli, ötekinde Adet gösteriliyor olsa da). Varsayılan birimin net fiyatı ÷ çarpan × kur.
 */
export function sortPriceTL({ p, ozelList, isCustomList = false, defaultList = null, discount = 0, categories, markalar, order, hasFiyatTanimi, fiyatGosterim }) {
  const activeList = Array.isArray(ozelList) && ozelList.length > 0 ? ozelList : (Array.isArray(p?.fiyatlar) && p.fiyatlar.length > 0 ? p.fiyatlar : null);
  const ozelFiyat = activeList ? (fiyatGosterim ? pickDefaultUnitRow(activeList, fiyatGosterim) : activeList[0]) : null;
  const customFlag = isCustomList || (!!hasFiyatTanimi && Array.isArray(ozelList) && ozelList.length > 0 && ozelList !== sellableRows(p?.fiyatlar));
  const pr = computePricing({ p, ozelFiyat, isCustomList: customFlag, defaultList: defaultList || p?.fiyatlar, discount, categories, markalar, order });
  return pr.finalUnitPrice * (pr.kur || 1);
}

/* ---------- Biçimlendirme ---------- */

export const fmtNum = (n) => Number(n).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const formatPhoneDynamic = (val) => {
  let digits = val.replace(/\D/g, '');
  if (digits.startsWith('0')) {
    if (digits.length > 11) digits = digits.slice(0, 11);
    if (digits.length <= 4) return digits;
    if (digits.length <= 7) return `${digits.slice(0, 4)} ${digits.slice(4)}`;
    if (digits.length <= 9) return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
    return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7, 9)} ${digits.slice(9, 11)}`;
  }
  if (digits.length > 10) digits = digits.slice(0, 10);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  if (digits.length <= 8) return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 8)} ${digits.slice(8, 10)}`;
};

export const formatPhone = (val) => {
  if (!val) return '';
  let cleaned = ('' + val).replace(/\D/g, '');
  if (cleaned.length === 10 && cleaned.startsWith('5')) cleaned = '0' + cleaned;
  if (cleaned.length >= 11) return cleaned.slice(0, 11).replace(/(\d{4})(\d{3})(\d{2})(\d{2})/, '$1 $2 $3 $4');
  return formatPhoneDynamic(val);
};

// "3 dk önce", "2 saat önce", "dün", "12 Ara"
export function timeAgo(d) {
  if (!d) return null;
  const t = new Date(d).getTime();
  if (!Number.isFinite(t)) return null;
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return 'az önce';
  if (s < 3600) return `${Math.floor(s / 60)} dk önce`;
  if (s < 86400) return `${Math.floor(s / 3600)} saat önce`;
  if (s < 172800) return 'dün';
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} gün önce`;
  return new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

const SWATCHES = ['#e0482f', '#5b9a45', '#e8a51c', '#8a4fbf', '#ef7d2c', '#2f8f7a', '#c23a5b', '#3d6fb6'];
export const swatch = (name = '') => SWATCHES[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % SWATCHES.length];
