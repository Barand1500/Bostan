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
 * Bir ürünün müşteriye gösterilecek fiyatı.
 * ozelFiyat: müşterinin fiyat listesindeki (seçili birim) satır ya da null.
 */
export function computePricing({ p, ozelFiyat, discount, categories, markalar, order }) {
  // Para birimi her zaman ürünün para birimi
  const sembol = p.pbSembol;
  const kisaAd = p.pbKisaAd;
  const kur = p.pbKur;
  const isTRY = !kisaAd || kisaAd === 'TRY';

  // Özel fiyat farklı para birimindeyse ürünün para birimine çevrilir
  const effectivePrice = ozelFiyat
    ? (() => {
        const tutar = ozelFiyat.fiyat * ozelFiyat.carpan;
        const ozelKur = parseFloat(ozelFiyat.kur) || 1;
        const urunKur = p.pbKur || 1;
        if (ozelFiyat.para_birimi_id === p.para_birimi_id) return Math.max(0, tutar);
        const tl = ozelFiyat.para_birimi_id === 1 ? tutar : tutar * ozelKur;
        return Math.max(0, p.para_birimi_id === 1 ? tl : tl / urunKur);
      })()
    : p.price;

  const unit = ozelFiyat ? (ozelFiyat.birim_adi || p.unit) : p.unit;
  const kdvOrani = ozelFiyat ? (ozelFiyat.kdv_oran != null ? ozelFiyat.kdv_oran : p.kdvOrani) : p.kdvOrani;
  const kdvDahil = ozelFiyat ? (ozelFiyat.kdv_dahil != null ? !!ozelFiyat.kdv_dahil : p.kdvDahil) : p.kdvDahil;

  // Fiyat listesi iskontosu (ürüne özel)
  const fiyatIskontoOrani = ozelFiyat && ozelFiyat.iskonto_orani ? parseFloat(ozelFiyat.iskonto_orani) : 0;
  const fiyatIskontoTipi = ozelFiyat ? (ozelFiyat.iskonto_tipi || 'oran') : 'oran';

  // Kademeli iskonto (özel fiyat yoksa): ürün → kategori → marka → müşteri (sıra ayarlanabilir)
  let cascade = 0;
  let cascadeTipi = 'oran';
  if (!ozelFiyat) {
    for (const level of order || DEFAULT_ORDER) {
      if (level === 'urun' && calcIskontoEfektif(p.iskontoOrani, p.iskontoTipi || 'oran') > 0) {
        cascade = calcIskontoEfektif(p.iskontoOrani, p.iskontoTipi || 'oran');
        cascadeTipi = p.iskontoTipi || 'oran';
        break;
      } else if (level === 'kategori') {
        const catId = p.categoryIds?.[0];
        const cat = catId && categories ? categories.find(c => c.id === catId) : null;
        if (calcIskontoEfektif(cat?.iskontoOrani, cat?.iskontoTipi || 'oran') > 0) {
          cascade = calcIskontoEfektif(cat.iskontoOrani, cat.iskontoTipi || 'oran');
          cascadeTipi = cat.iskontoTipi || 'oran';
          break;
        }
      } else if (level === 'marka') {
        const marka = markalar ? markalar.find(m => m.id === p.markaId) : null;
        if (calcIskontoEfektif(marka?.iskontoOrani, marka?.iskontoTipi || 'oran') > 0) {
          cascade = calcIskontoEfektif(marka.iskontoOrani, marka.iskontoTipi || 'oran');
          cascadeTipi = marka.iskontoTipi || 'oran';
          break;
        }
      } else if (level === 'musteri' && discount > 0) {
        cascade = discount;
        cascadeTipi = 'oran';
        break;
      }
    }
  }

  const effDiscount = ozelFiyat ? fiyatIskontoOrani : cascade;
  const effTipi = ozelFiyat ? fiyatIskontoTipi : cascadeTipi;
  const finalPrice = effTipi === 'tutar'
    ? Math.max(0, effectivePrice - effDiscount)
    : Math.max(0, effectivePrice * (1 - effDiscount / 100));

  // Özel fiyatta rozet her zaman orijinal ürün fiyatına göre %
  const totalPct = (ozelFiyat && p.price > 0 && finalPrice < p.price) ? Math.round((p.price - finalPrice) / p.price * 100) : 0;
  const badge = ozelFiyat ? totalPct : effDiscount;
  const isOzel = !!ozelFiyat;
  const crossed = isOzel ? p.price : effectivePrice; // üstü çizili fiyat
  const badgeLabel = badge > 0
    ? ((isOzel || effTipi !== 'tutar') ? `%${badge}` : `${badge} ${sembol || '₺'}`)
    : '';

  return {
    sembol: sembol || '₺', kisaAd, kur: kur || 1, isTRY, unit, kdvOrani, kdvDahil,
    finalPrice, crossed, showCrossed: (isOzel || effDiscount > 0) && crossed > finalPrice + 0.0049,
    isOzel, hasDeal: isOzel || effDiscount > 0, badge, badgeLabel,
  };
}

/** Sıralama için TL karşılığı (eski applySorting içindeki tlPrice ile aynı) */
export function sortPriceTL({ p, ozelList, discount, categories, markalar, hasFiyatTanimi }) {
  const ozelFiyat = Array.isArray(ozelList) && ozelList.length > 0 ? ozelList[0] : null;
  const basePrice = ozelFiyat ? Math.max(0, ozelFiyat.fiyat * ozelFiyat.carpan) : p.price;
  let effDiscount;
  let effTipi;
  if (ozelFiyat) {
    effDiscount = ozelFiyat.iskonto_orani ? parseFloat(ozelFiyat.iskonto_orani) : 0;
    effTipi = ozelFiyat.iskonto_tipi || 'oran';
  } else if (p.iskontoOrani != null && p.iskontoOrani > 0) {
    effDiscount = p.iskontoOrani;
    effTipi = p.iskontoTipi || 'oran';
  } else {
    const catId = p.categoryIds?.[0];
    const cat = catId ? categories.find(c => c.id === catId) : null;
    if (cat?.iskontoOrani > 0) {
      effDiscount = cat.iskontoOrani;
      effTipi = cat.iskontoTipi || 'oran';
    } else {
      const marka = markalar.find(m => m.id === p.markaId);
      if (marka?.iskontoOrani > 0) {
        effDiscount = marka.iskontoOrani;
        effTipi = marka.iskontoTipi || 'oran';
      } else {
        effDiscount = hasFiyatTanimi ? 0 : discount;
        effTipi = 'oran';
      }
    }
  }
  const discounted = effTipi === 'tutar' ? Math.max(0, basePrice - effDiscount) : Math.max(0, basePrice * (1 - effDiscount / 100));
  const kur = ozelFiyat ? (parseFloat(ozelFiyat.kur) || 1) : (p.pbKur || 1);
  return discounted * kur;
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
