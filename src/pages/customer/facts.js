import { computePricing, fmtNum, timeAgo } from './pricing';
import { unitKeyOf } from './cart';
import { resolveGorselUrl } from '../../utils/gorselUrl';

/*
 * Ürün künyesi yardımcıları: ad içindeki boyut bilgisini ayırma, ikonlu bilgi kalemleri, KDV metni.
 * Ürün adları olduğu gibi gösterilir; harf büyüklüğüne dokunulmaz (Türkçe küçültme "AYCICEK"i bozar).
 */

const UNITS = 'KG|KGR|GR|G|MG|LT|L|ML|CL|CC|CM|MM|MT|M|LI|Lİ|LU|LÜ|LIK|LİK|LUK|LÜK|ADET|AD|PK|PKT|PAKET|KOLI|KOLİ|YP|YAPRAK|MIKRON|MİKRON|W|V|AH|INC|İNÇ';
const NUM = '\\d+(?:[.,]\\d+)?(?:[xX*]\\d+(?:[.,]\\d+)?)?';
const SIZE_GLUED = new RegExp(`^${NUM}(?:${UNITS})\\.?$`);   // 150GR, 6X200ML
const SIZE_NUM = new RegExp(`^${NUM}$`);                        // 5  (ardından LT gelirse)
const UNIT_ONLY = new RegExp(`^(?:${UNITS})\\.?$`);

/**
 * "ABALI AYCICEK YAGI 5 LT PET (4)" → { base: 'ABALI AYCICEK YAGI', size: '5 LT PET (4)' }
 * Yalnızca sayı + bilinen birim görürse böler; emin değilse adı olduğu gibi bırakır. Metin asla atılmaz.
 */
export function splitName(name) {
  const full = String(name || '').trim();
  const words = full.split(/\s+/);
  for (let i = 1; i < words.length; i++) {
    const w = words[i].toLocaleUpperCase('tr-TR');
    const next = i + 1 < words.length ? words[i + 1].toLocaleUpperCase('tr-TR') : '';
    if (SIZE_GLUED.test(w) || (SIZE_NUM.test(w) && UNIT_ONLY.test(next))) {
      return { base: words.slice(0, i).join(' '), size: words.slice(i).join(' ') };
    }
  }
  return { base: full, size: '' };
}

// Tekli birim seçiliyken farklı paket boyları arasında tahmin yapma.
function packCount(p, pr, selected, list) {
  const valid = n => Number.isInteger(n) && n > 0;
  const explicit = Number(selected?.koli_ici_adet);
  if (valid(explicit)) return explicit;
  if (valid(pr.carpan) && pr.carpan > 1) return pr.carpan;
  const productCount = Number(p.koliIciAdet);
  if (valid(productCount)) return productCount;
  for (const rows of [list, p.fiyatlar]) {
    const counts = new Set((rows || [])
      .filter(row => /^koli$/i.test(fold(row.birim_adi || '').trim()))
      .map(row => Number(row.koli_ici_adet || row.carpan))
      .filter(n => valid(n) && n > 1));
    if (counts.size) return counts.size === 1 ? [...counts][0] : null;
  }
  return null;
}

const trimNum = (n) => {
  const v = parseFloat(n);
  return Number.isFinite(v) ? String(Math.round(v * 1000) / 1000).replace('.', ',') : '';
};

const fmtWeight = (gr) => {
  const n = Number(gr);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n >= 1000) return `${(n / 1000).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} kg`;
  return `${trimNum(n)} gr`;
};

/**
 * Yöneticinin açtığı alanlardan dolu olanlar. k: ikon anahtarı (CSS maskesi), v: kısa değer, label: tam ad.
 * Sıra, alıcının okuma sırasıdır: koli içi, stok, gramaj, kod, barkod, güncelleme.
 */
export function buildFacts({ p, pr, gorunum, barkod, gramaj, updated, showUnitMode = false, selected, list }) {
  const out = [];
  if (gorunum.koli_ici_adet) {
    const count = packCount(p, pr, selected, list) ?? 1;
    if (count) out.push({ k: 'koli', label: 'Koli İçi Adet', v: `×${count}`, plain: `${count} adet` });
  }
  if (gorunum.stok_miktari && p.stokMiktari > 0) out.push({ k: 'stok', label: 'Stok/Envanter', v: `${trimNum(p.stokMiktari)} stokta`, plain: trimNum(p.stokMiktari) });
  if (gorunum.adet_gr && gramaj > 0) {
    const grVal = (!showUnitMode && pr.carpan > 1) ? gramaj * pr.carpan : gramaj;
    out.push({ k: 'gr', label: 'Gramaj', v: fmtWeight(grVal) });
  }
  if (gorunum.stok_kodu && p.stokKodu) out.push({ k: 'kod', label: 'Ürün Kodu', v: String(p.stokKodu), copy: true });
  if (gorunum.barkod && barkod) out.push({ k: 'barkod', label: 'Barkod', v: String(barkod), copy: true });
  if (gorunum.son_guncelleme && updated) out.push({ k: 'tarih', label: 'Fiyat Güncellendi', v: updated });
  return out;
}

/** Liste satırında sütun gibi hizalanan sabit yuvalar (alan açıksa, değer boş olsa da yer tutar) */
export const LIST_SLOTS = [
  { k: 'kod', on: 'stok_kodu' },
  { k: 'barkod', on: 'barkod' },
  { k: 'stok', on: 'stok_miktari' },
];

/**
 * KDV: fiyatın hemen altında kısa hali; karşı tutar (hariç / dahil) yalnızca listede ve künyede.
 * dahil → "KDV dahil (%1)" · hariç → "+ %20 KDV"
 */
export function kdvInfo(pr, on, baseAmount = pr.finalPrice) {
  if (!on || pr.kdvOrani == null || pr.kdvDahil == null) return null;
  const rate = parseFloat(pr.kdvOrani);
  if (Number.isNaN(rate)) return null;
  const r = trimNum(rate);
  const short = pr.kdvDahil ? `KDV Dahil (%${r})` : `+ %${r} KDV`;
  let other = '';
  if (rate > 0 && baseAmount > 0) {
    const n = pr.kdvDahil ? baseAmount / (1 + rate / 100) : baseAmount * (1 + rate / 100);
    other = `${pr.kdvDahil ? 'hariç' : 'dahil'} ${fmtNum(n)} ${pr.sembol || '₺'}`;
  }
  return { short, other, rate: r, dahil: !!pr.kdvDahil };
}

/**
 * Bir ürünün (seçili birimiyle) ekranda gösterilecek her şeyi: fiyat, künye kalemleri, KDV, sepet anahtarı.
 * Kart, liste satırı ve künye sayfası aynı hesabı kullanır.
 */
export function describeProduct({ p, ozelList, unitIdx = 0, isCustomList = false, defaultList = null, discount, categories, markalar, order, gorunum, quietDeal }) {
  const list = Array.isArray(ozelList) && ozelList.length > 0 ? ozelList : null;
  const ozelFiyat = list ? (list[unitIdx] || list[0]) : null;
  // Tek satır varsa seçici çıkmaz; 2+ satır varsa müşteriye birim seçici gösterilir
  const multi = !!list && list.length > 1;
  const pr = computePricing({ p, ozelFiyat, isCustomList, defaultList: defaultList || p.fiyatlar, discount, categories, markalar, order });
  const barkod = ozelFiyat?.barkod || p.barkod;
  const gramaj = ozelFiyat?.adet_gr != null ? parseFloat(ozelFiyat.adet_gr) : p.adetGr;
  const updated = timeAgo(p.lastPriceChange);
  const unitName = (multi ? (ozelFiyat?.birim_adi || pr.unit) : pr.unit) || 'Kg';
  const showUnitMode = gorunum?.fiyat_gosterim !== 'koli' && pr.carpan > 1;
  const dispFinal = showUnitMode ? pr.finalUnitPrice : pr.finalPrice;
  const dispCrossed = showUnitMode ? pr.crossedUnitPrice : pr.crossed;
  const dispUnitLabel = showUnitMode
    ? (String(unitName || '').trim().toLocaleLowerCase('tr-TR') === 'koli' ? 'adet' : 'birim')
    : unitName.toLocaleLowerCase('tr-TR');
  const tl = pr.isTRY ? null : Math.round(dispFinal * pr.kur * 100) / 100;
  const carpanInfo = pr.carpan > 1
    ? (showUnitMode
      ? `${unitName} (×${trimNum(pr.carpan)}) · ${fmtNum(pr.finalPrice)} ${pr.sembol}`
      : `×${trimNum(pr.carpan)} · ${fmtNum(pr.finalUnitPrice)} ${pr.sembol}/birim`)
    : '';
  // Hesabın geneline indirim varsa rozet ve renk yok, yalnızca üstü çizili fiyat
  const loud = pr.showCrossed || (pr.hasDeal && !quietDeal);
  const dealLabel = loud ? (pr.badgeLabel ? `−${pr.badgeLabel}` : 'Size Özel') : '';
  return {
    list, ozelFiyat, multi, pr, barkod, gramaj, updated, tl, carpanInfo, loud, dealLabel, unitName,
    showUnitMode, dispFinal, dispCrossed, dispUnitLabel,
    unitKey: unitKeyOf(ozelFiyat),
    facts: buildFacts({ p, pr, gorunum, barkod, gramaj, updated, showUnitMode, selected: ozelFiyat, list }),
    kdv: kdvInfo(pr, gorunum.kdv, dispFinal),
  };
}

/**
 * Varsayılan görsel (Ayarlar → Firma): resmi olmayan üründe yöneticinin seçtiği görsel gösterilir.
 *   'ozel' → yüklenen resim (ürün resmi gibi davranır) · 'kutu' → paket çizimi · 'elma' → elma çizimi
 */
export function defaultVisual(siteSettings) {
  const tip = siteSettings?.varsayilan_gorsel_tipi || 'elma';
  if (tip === 'ozel' && siteSettings?.varsayilan_gorsel_url) return { url: resolveGorselUrl(siteSettings.varsayilan_gorsel_url) };
  return { kind: tip === 'elma' ? 'elma' : 'kutu' };
}

/** Reyon adı için iki harfli monogram: "Golda & Ova" → "GO", "Fo" → "FO" */
export function monogram(name) {
  const words = String(name || '').split(/[\s&/.,\-+]+/).filter(Boolean);
  const s = words.length > 1 ? words[0].charAt(0) + words[1].charAt(0) : (words[0] || '?').slice(0, 2);
  return s.toLocaleUpperCase('tr-TR');
}

/** Arama için harf katlama: yazımda Türkçe harf kullanılmamış adlar da bulunsun (ı/i, ş/s, ç/c, ğ/g, ö/o, ü/u) */
export function fold(s) {
  return String(s || '').toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ü/g, 'u')
    .replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u');
}
