import { computePricing, fmtNum, foldUnitKey, isBaseUnitMode, shouldShowUnitAsMain, timeAgo } from './pricing.js';
import { productStockLimit, unitFitsStock, unitKeyOf, VIRTUAL_BASE_KEY } from './cart.js';
import { resolveGorselUrl } from '../../utils/gorselUrl.js';

/*
 * Ürün künyesi yardımcıları: bilgi kalemleri, fiyat satırları, KDV metni.
 * Ürün adı yöneticinin yazdığı gibi, bölünmeden gösterilir ("10 KG" alt satıra ayrılmaz).
 */

/*
 * Koli Çarpanı: bir kolide kaç adet olduğu. Ürünün sabit bilgisidir, seçilen birime göre DEĞİŞMEZ
 * (Paket ×2 seçilince "Koli Çarpanı 2" yazmaz). Sırayla: satırdaki koli içi adet → ürünün koli içi adedi →
 * "Koli" birim satırının çarpanı. Farklı koli boyları varsa tahmin yapılmaz. Bilinmiyorsa (ya da 1 ise) gösterilmez.
 */
function packCount(p, selected, list) {
  const valid = n => Number.isInteger(n) && n > 1;
  const explicit = Number(selected?.koli_ici_adet);
  if (valid(explicit)) return explicit;
  const productCount = Number(p.koliIciAdet);
  if (valid(productCount)) return productCount;
  for (const rows of [list, p.fiyatlar]) {
    const counts = new Set((rows || [])
      .filter(row => /^koli$/i.test(fold(row.birim_adi || '').trim()))
      .map(row => Number(row.koli_ici_adet || row.carpan))
      .filter(valid));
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
 * Yöneticinin açtığı alanlardan dolu olanlar, künyedeki sırayla:
 * ürün kodu → barkod → koli içi adet → gramaj → (KDV satırları künyede) → stok → fiyat güncelleme.
 * Gramaj her zaman tek ürünün (adetin) gramajıdır; yanında koli içi adet durur.
 */
export function buildFacts({ p, gorunum, barkod, gramaj, updated, selected, list }) {
  const out = [];
  if (gorunum.stok_kodu && p.stokKodu) out.push({ k: 'kod', label: 'Ürün Kodu', v: String(p.stokKodu), copy: true });
  if (gorunum.barkod && barkod) out.push({ k: 'barkod', label: 'Barkod', v: String(barkod), copy: true });
  if (gorunum.koli_ici_adet) {
    const count = packCount(p, selected, list);
    if (count) out.push({ k: 'koli', label: 'Koli Çarpanı', v: `${count} adet`, n: count });
  }
  if (gorunum.adet_gr && gramaj > 0) out.push({ k: 'gr', label: 'Gramaj', v: fmtWeight(gramaj) });
  // "Stokta Yok" işaretli üründe stok sayısı yazılmaz (çelişmesin)
  if (gorunum.stok_miktari && p.inStock !== false && p.stokMiktari > 0) out.push({ k: 'stok', label: 'Stok / Envanter', v: trimNum(p.stokMiktari) });
  if (gorunum.son_guncelleme && updated) out.push({ k: 'tarih', label: 'Fiyat Güncellendi', v: updated });
  return out;
}

/**
 * Künye satırları, patronun sırasıyla: ürün kodu → barkod → koli çarpanı → gramaj → KDV oranı →
 * KDV hariç → KDV dahil → stok (→ fiyat güncelleme). Kartın arka yüzü ve ürün sayfası aynı listeyi gösterir.
 * İskonto varsa fiyat bölümü fiş gibi akar: KDV hariç / dahil (iskontosuz fiyat) → İndirim (oran ve tutar, koyu turuncu)
 * → Net Fiyat (KDV dahil, yeşil bant). İndirim yoksa KDV dahil fiyat yeşil bantta durur; stok mavi bantta.
 * Adlar patronun (2026-12-23): "İskontolu Fiyat değil Net Fiyat", "İskontonuz yerine İndirim", "Koli İçi yerine Koli Çarpanı".
 */
export function specRows(d, { withDate = false } = {}) {
  const by = new Map(d.facts.map(f => [f.k, f]));
  const per = d.priceMain.unit;
  const rows = [];
  const fact = (k, label) => { const f = by.get(k); if (f) rows.push({ k, label, v: f.v, copy: f.copy }); };
  // Etiketler Baş Harfleri Büyük (uygulamanın genel yazım kuralı)
  fact('kod', 'Ürün Kodu');
  fact('barkod', 'Barkod');
  fact('koli', 'Koli Çarpanı');
  fact('gr', 'Gramaj');
  const sym = d.pr.sembol || '₺';
  const money = (n) => `${fmtNum(n)} ${sym}`;
  const deal = d.priceMain.crossed != null;
  if (d.kdv) rows.push({ k: 'kdv', label: 'KDV Oranı', v: `%${d.kdv.rate}` });
  if (deal) {
    const list = d.kdvList;
    if (list) {
      rows.push({ k: 'kdvh', label: 'KDV Hariç Fiyat', short: 'KDV Hariç', v: money(list.haric), per });
      rows.push({ k: 'kdvd', label: 'KDV Dahil Fiyat', short: 'KDV Dahil', v: money(list.withKdv), per });
    } else {
      rows.push({ k: 'liste', label: 'Liste Fiyatı', v: money(d.priceMain.crossed), per });
    }
    const before = list ? list.withKdv : d.priceMain.crossed;
    const after = d.kdv ? d.kdv.withKdv : d.priceMain.n;
    const pct = String(d.pr.badgeLabel || '').startsWith('%') ? d.pr.badgeLabel : '';
    rows.push({ k: 'isk', label: 'İndirim', pct, v: money(Math.max(0, before - after)), per, deal: true });
    rows.push({ k: 'iskf', label: 'Net Fiyat', v: money(after), per, strong: true, final: true });
  } else if (d.kdv) {
    rows.push({ k: 'kdvh', label: 'KDV Hariç Fiyat', short: 'KDV Hariç', v: money(d.kdv.haric), per });
    rows.push({ k: 'kdvd', label: 'KDV Dahil Fiyat', short: 'KDV Dahil', v: money(d.kdv.withKdv), per, strong: true, final: true });
  }
  fact('stok', 'Stok');
  const st = rows.find(r => r.k === 'stok');
  if (st) st.stock = true;
  if (withDate) fact('tarih', 'Fiyat Güncellendi');
  return rows;
}

/**
 * KDV: fiyatın altında "%1 KDV dahil" / "%20 KDV hariç"; künyede oran, KDV hariç ve KDV dahil tutar ayrı satırlar.
 */
export function kdvInfo(pr, on, baseAmount = pr.finalPrice) {
  if (!on || pr.kdvOrani == null || pr.kdvDahil == null) return null;
  const rate = parseFloat(pr.kdvOrani);
  if (Number.isNaN(rate)) return null;
  const r = trimNum(rate);
  const dahil = !!pr.kdvDahil;
  const base = Number(baseAmount) || 0;
  const haric = dahil ? base / (1 + rate / 100) : base;
  const withKdv = dahil ? base : base * (1 + rate / 100);
  return { short: `%${r} KDV ${dahil ? 'dahil' : 'hariç'}`, rate: r, dahil, haric, withKdv, sembol: pr.sembol || '₺' };
}

/**
 * Bir ürünün (seçili birimiyle) ekranda gösterilecek her şeyi: fiyat satırları, künye kalemleri, KDV, sepet anahtarı.
 * Kart, liste satırı ve künye aynı hesabı kullanır.
 *
 * Fiyat satırları (yukarıdan aşağı): adet fiyatı (sade) → eski fiyat (üstü çizili) → satış fiyatı (belirgin).
 * Koli gibi çarpanlı birimde belirgin olan koli fiyatıdır; adet fiyatı üstte küçük durur.
 * Ayarlar → Fiyat gösterimi "Koli" ise adet satırı hiç çıkmaz.
 */
export function describeProduct({ p, ozelList, unitIdx = 0, isCustomList = false, defaultList = null, discount, categories, markalar, order, gorunum }) {
  const list = Array.isArray(ozelList) && ozelList.length > 0 ? ozelList : null;
  const ozelFiyat = list ? (list[unitIdx] || list[0]) : null;
  // Tek satır varsa seçici çıkmaz; 2+ satır varsa müşteriye birim seçici gösterilir
  const multi = !!list && list.length > 1;
  const pr = computePricing({ p, ozelFiyat, isCustomList, defaultList: defaultList || p.fiyatlar, discount, categories, markalar, order });
  const barkod = ozelFiyat?.barkod || p.barkod;
  const gramaj = ozelFiyat?.adet_gr != null ? parseFloat(ozelFiyat.adet_gr) : p.adetGr;
  const updated = timeAgo(p.lastPriceChange);
  const unitName = (multi ? (ozelFiyat?.birim_adi || pr.unit) : pr.unit) || 'Adet';
  const unitLow = String(unitName).trim().toLocaleLowerCase('tr-TR');
  const packed = pr.carpan > 1;
  const cp = trimNum(pr.carpan);
  // "Adet" birimi çarpanlıysa (6'lı paket gibi) birim adının yanına içindeki adet yazılır
  const mainUnit = packed && unitLow === 'adet' ? `${cp}'li adet` : unitLow;
  const cartUnit = mainUnit;
  const showUnitAsMain = !multi && packed && shouldShowUnitAsMain(list, pr, gorunum?.fiyat_gosterim);
  const priceMain = showUnitAsMain
    ? { n: pr.finalUnitPrice, crossed: pr.showCrossed ? pr.crossedUnitPrice : null, unit: 'adet', packed: false }
    : { n: pr.finalPrice, crossed: pr.showCrossed ? pr.crossed : null, unit: mainUnit, packed };
  const displayAmt = showUnitAsMain ? pr.finalUnitPrice : pr.finalPrice;
  const tl = pr.isTRY ? null : Math.round(displayAmt * pr.kur * 100) / 100;
  // Sepette ve künyede: "1 koli = 20 adet"
  const packInfo = packed ? `1 ${mainUnit} = ${cp} adet` : '';
  // Her indirim rozetiyle görünür; müşterinin bütün ürünlerdeki hesap indirimi de (kullanıcı, 2026-12-23:
  // "ürün kutularında görünsün"). Eksi işareti yok: etiketin önünde yeni fiyatı gösteren bir ok durur (bkz. Items → Off)
  const dealLabel = pr.showCrossed && pr.badgeLabel ? pr.badgeLabel : '';
  const stockLimit = productStockLimit(p);
  const fitsStock = unitFitsStock(p, pr.carpan);
  return {
    list, ozelFiyat, multi, pr, barkod, gramaj, updated, tl, dealLabel, unitName,
    cartUnit, priceMain, packInfo,
    stockLimit,
    unitFitsStock: fitsStock,
    unitKey: unitKeyOf(ozelFiyat),
    facts: buildFacts({ p, gorunum, barkod, gramaj, updated, selected: ozelFiyat, list }),
    kdv: kdvInfo(pr, gorunum.kdv, displayAmt),
    // İskontosuz (liste) fiyatın KDV dökümü: künyede iskontodan önceki satırlar; gösterilen fiyatla aynı tabanda (adet ya da koli)
    kdvList: priceMain.crossed != null ? kdvInfo(pr, gorunum.kdv, priceMain.crossed) : null,
  };
}

/**
 * describeUnits() çıktısından Ayarlar → Fiyat Gösterim Şekli'ne göre varsayılan birimi seçer.
 * Seçilen birim üründe yoksa ya da fiyatı boşsa (liste resolveActivePriceList ile ayıklanır) otomatik Adet/birim satırına düşer.
 */
export function pickDefaultUnit(ds, mode = 'birim') {
  if (!Array.isArray(ds) || ds.length === 0) return null;
  if (ds.length === 1) return ds[0];
  // Mevcut stoğa sığan birimler arasından seç (ör. Koli ×20 stoğu yetmiyorsa Adet/Poşet/Teneke gibi alt birime düş)
  const pool = ds.filter(x => x.unitFitsStock !== false);
  const cand = pool.length > 0 ? pool : ds;
  if (!isBaseUnitMode(mode)) {
    const target = foldUnitKey(mode);
    const exactPack = cand.find(x => foldUnitKey(x.unitName) === target && x.pr.carpan > 1);
    if (exactPack) return exactPack;
    const exactAny = cand.find(x => foldUnitKey(x.unitName) === target);
    if (exactAny) return exactAny;
  }
  return cand.find(x => x.pr.carpan <= 1 && foldUnitKey(x.unitName) === 'adet')
    || cand.find(x => x.pr.carpan <= 1)
    || cand[0];
}

/**
 * Ürünün bütün birim satırları (Adet, Koli…) küçük çarpandan büyüğe: üstte sade adet, altta belirgin koli.
 * Tek satırlı üründe tek eleman döner. Her elemanın idx'i özel listedeki sırasıdır (sepet anahtarı için).
 */
export function describeUnits(args) {
  const list = Array.isArray(args.ozelList) && args.ozelList.length > 0 ? args.ozelList : null;
  let units;
  if (!list || list.length < 2) {
    units = [{ ...describeProduct({ ...args, unitIdx: 0 }), idx: 0 }];
  } else {
    units = list
      .map((_, i) => ({ ...describeProduct({ ...args, unitIdx: i }), idx: i }))
      .sort((a, b) => a.pr.carpan - b.pr.carpan || a.idx - b.idx);
  }
  // Üründe sadece çarpanlı birim(ler) (ör. Koli ×120) varsa ve 0 < stok < çarpan ise otomatik Adet (×1) satılabilir olsun
  const limit = productStockLimit(args.p);
  if (args.p?.inStock !== false && limit > 0 && units.every(u => u.unitFitsStock === false)) {
    const src = units[0];
    const baseRow = src.ozelFiyat
      ? { ...src.ozelFiyat, carpan: 1, birim_adi: 'Adet' }
      : { id: VIRTUAL_BASE_KEY, carpan: 1, birim_adi: 'Adet', fiyat: args.p.price };
    const virtualAdet = {
      ...describeProduct({ ...args, ozelList: [baseRow], unitIdx: 0 }),
      idx: -1,
      unitKey: VIRTUAL_BASE_KEY,
      unitFitsStock: true,
      isVirtualBase: true,
    };
    return [virtualAdet, ...units];
  }
  return units;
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

/** Ürün adı yöneticinin yazdığı gibi; yalnızca "AYCA&OZISIK" gibi bitişik adlar & ve / sonrasından kırılabilir */
export const nameText = (name) => String(name || '').replace(/([&/])(?=\S)/g, '$1\u200b');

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
