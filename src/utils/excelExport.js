import { calcIskontoEfektif, isDahil, validImg } from '../pages/products/helpers.js';

export const EXPORT_COLUMNS = [
  { key: 'gorsel', label: 'Görsel', defaultOn: true },
  { key: 'stokKodu', label: 'Stok Kodu', defaultOn: true },
  { key: 'urunAdi', label: 'Ürün Adı', defaultOn: true },
  { key: 'barkod', label: 'Barkod', defaultOn: true },
  { key: 'aciklama', label: 'Açıklama', defaultOn: false },
  { key: 'fiyat', label: 'Fiyat', defaultOn: true },
  { key: 'toplamFiyat', label: 'Toplam Fiyat', defaultOn: true },
  { key: 'netFiyat', label: 'Net Fiyat', defaultOn: true },
  { key: 'paraBirimi', label: 'Para Birimi', defaultOn: true },
  { key: 'birim', label: 'Birim', defaultOn: true },
  { key: 'carpan', label: 'Çarpan', defaultOn: true },
  { key: 'marka', label: 'Marka', defaultOn: true },
  { key: 'kategori', label: 'Kategori', defaultOn: true },
  { key: 'altKategori', label: 'Alt Kategori', defaultOn: true },
  { key: 'koliIci', label: 'Koli İçi Adet', defaultOn: false },
  { key: 'adetGr', label: 'Adet Gr', defaultOn: false },
  { key: 'kdv', label: 'KDV', defaultOn: true },
  { key: 'kdvDahil', label: 'KDV Dahil', defaultOn: true },
  { key: 'iskonto', label: 'İskonto', defaultOn: true },
  { key: 'stokMiktari', label: 'Stok Miktarı', defaultOn: true },
  { key: 'stokDurumu', label: 'Stok Durumu', defaultOn: true },
];

export const ROUNDTRIP_COLUMN_KEYS = [
  'gorsel',
  'stokKodu',
  'urunAdi',
  'barkod',
  'aciklama',
  'fiyat',
  'paraBirimi',
  'birim',
  'carpan',
  'marka',
  'kategori',
  'altKategori',
  'koliIci',
  'adetGr',
  'kdv',
  'kdvDahil',
  'iskonto',
  'stokMiktari',
  'stokDurumu',
];

export const EXPORT_PRESETS = {
  all: {
    label: 'Tümü',
    keys: EXPORT_COLUMNS.map((c) => c.key),
  },
  priceList: {
    label: 'Fiyat Listesi',
    keys: ['gorsel', 'stokKodu', 'urunAdi', 'marka', 'kategori', 'birim', 'carpan', 'fiyat', 'toplamFiyat', 'netFiyat', 'paraBirimi', 'kdv', 'kdvDahil', 'iskonto'],
  },
  stockCount: {
    label: 'Stok Sayım',
    keys: ['stokKodu', 'urunAdi', 'barkod', 'marka', 'kategori', 'birim', 'stokMiktari', 'stokDurumu'],
  },
};

const COL_MAP = new Map(EXPORT_COLUMNS.map((c) => [c.key, c]));

function roundNum(val, decimals = 2) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '';
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

function resolveCategories(product, catIndex) {
  const ids = Array.isArray(product?.categoryIds) ? product.categoryIds : [];
  if (!ids.length || !catIndex?.byId) return { anaKategori: '', altKategori: '' };

  const cats = ids.map((id) => catIndex.byId.get(id)).filter(Boolean);
  if (!cats.length) return { anaKategori: '', altKategori: '' };

  const picked = cats.find((c) => c.parentId && catIndex.byId.has(c.parentId)) || cats[0];
  if (!picked.parentId || !catIndex.byId.has(picked.parentId)) {
    return { anaKategori: picked.name || '', altKategori: '' };
  }

  let root = picked;
  let guard = 0;
  while (root.parentId && catIndex.byId.has(root.parentId) && guard++ < 8) {
    root = catIndex.byId.get(root.parentId);
  }
  return {
    anaKategori: root.name || '',
    altKategori: picked.id === root.id ? '' : (picked.name || ''),
  };
}

function normalizePriceRows(product, customMap, fallbackToDefault) {
  if (customMap) {
    const customRows = Array.isArray(customMap[product.id]) ? customMap[product.id] : [];
    if (customRows.length > 0) return customRows;
    if (!fallbackToDefault) return [];
  }

  if (Array.isArray(product.fiyatlar) && product.fiyatlar.length > 0) {
    return product.fiyatlar;
  }

  return [{
    fiyat: product.price ?? 0,
    carpan: product.carpan ?? 1,
    birim_adi: product.unit || 'Adet',
    kisa_ad: product.pbKisaAd || 'TRY',
    kdv_oran: product.kdvOrani,
    kdv_dahil: product.kdvDahil,
    iskonto_orani: product.iskontoOrani,
    iskonto_tipi: product.iskontoTipi,
    barkod: product.barkod,
    adet_gr: product.adetGr,
    koli_ici_adet: product.koliIciAdet,
  }];
}

function extractRowValues(row, product, catInfo, stokMiktari, stokDurumu) {
  const carpan = parseFloat(row?.carpan) > 0 ? parseFloat(row.carpan) : 1;
  const unitPrice = Number.isFinite(parseFloat(row?.fiyat)) ? parseFloat(row.fiyat) : 0;
  const kdvRaw = row?.kdv_oran ?? row?.kdv_orani ?? product.kdvOrani;
  const kdv = kdvRaw !== null && kdvRaw !== undefined && kdvRaw !== '' && Number.isFinite(Number(kdvRaw))
    ? roundNum(kdvRaw, 2)
    : '';
  const kdvDahilRaw = row?.kdv_dahil ?? product.kdvDahil;
  const kdvDahil = kdv !== '' ? (isDahil(kdvDahilRaw) ? 'Dahil' : 'Hariç') : '';
  const barkod = row?.barkod || product.barkod || '';
  const adetGrRaw = row?.adet_gr ?? product.adetGr;
  const adetGr = adetGrRaw !== null && adetGrRaw !== undefined && adetGrRaw !== '' && Number(adetGrRaw) > 0
    ? roundNum(adetGrRaw, 2)
    : '';
  const koliRaw = row?.koli_ici_adet ?? product.koliIciAdet;
  const koliIci = koliRaw !== null && koliRaw !== undefined && koliRaw !== '' && Number(koliRaw) > 0
    ? roundNum(koliRaw, 2)
    : '';
  const iskonto = row?.iskonto_orani != null && String(row.iskonto_orani).trim() !== ''
    ? String(row.iskonto_orani).trim()
    : '';
  const iskontoTipi = row?.iskonto_tipi || product.iskontoTipi || 'oran';
  const toplam = unitPrice * carpan;
  const iskEff = calcIskontoEfektif(iskonto, iskontoTipi);
  const netRaw = iskEff != null && iskEff > 0 && toplam > 0
    ? (iskontoTipi === 'tutar' ? Math.max(0, toplam - iskEff) : Math.max(0, toplam * (1 - iskEff / 100)))
    : toplam;

  return {
    gorsel: '',
    stokKodu: product.stokKodu || '',
    urunAdi: product.name || '',
    barkod,
    aciklama: product.aciklama || '',
    fiyat: roundNum(unitPrice, 2),
    toplamFiyat: roundNum(toplam, 2),
    netFiyat: roundNum(netRaw, 2),
    paraBirimi: row?.kisa_ad || product.pbKisaAd || 'TRY',
    birim: row?.birim_adi || product.unit || 'Adet',
    carpan: roundNum(carpan, 3),
    marka: product.markaAd || '',
    kategori: catInfo.anaKategori,
    altKategori: catInfo.altKategori,
    koliIci,
    adetGr,
    kdv,
    kdvDahil,
    iskonto,
    stokMiktari,
    stokDurumu,
    _unitPrice: unitPrice,
  };
}

export function buildProductExportData({
  products = [],
  catIndex = null,
  customPriceMap = null,
  fallbackToDefault = true,
  mode = 'roundtrip',
  columnKeys = null,
  includeAllVariants = true,
  skipZeroPrice = false,
}) {
  const isRoundtrip = mode === 'roundtrip';
  const activeKeys = isRoundtrip
    ? ROUNDTRIP_COLUMN_KEYS
    : (Array.isArray(columnKeys) && columnKeys.length > 0
      ? columnKeys.filter((k) => COL_MAP.has(k))
      : EXPORT_COLUMNS.filter((c) => c.defaultOn).map((c) => c.key));

  const headers = activeKeys.map((k) => COL_MAP.get(k).label);
  const rows = [headers];
  const rowImages = [null]; // index 0 = başlık satırı
  const emitAllRows = isRoundtrip ? true : includeAllVariants;
  const wantImage = activeKeys.includes('gorsel');

  for (const p of products) {
    const priceRows = normalizePriceRows(p, customPriceMap, fallbackToDefault);
    if (priceRows.length === 0) continue;

    const catInfo = resolveCategories(p, catIndex);
    const stokMiktari = p.stokMiktari !== null && p.stokMiktari !== undefined && Number.isFinite(Number(p.stokMiktari))
      ? roundNum(p.stokMiktari, 3)
      : '';
    const stokDurumu = p.inStock ? 'Var' : 'Yok';
    const targetRows = emitAllRows ? priceRows : [priceRows[0]];
    const imgSrc = wantImage && validImg(p.image) ? p.image : null;

    for (const r of targetRows) {
      const vals = extractRowValues(r, p, catInfo, stokMiktari, stokDurumu);
      if (!isRoundtrip && skipZeroPrice && vals._unitPrice <= 0) continue;
      rows.push(activeKeys.map((k) => vals[k]));
      rowImages.push(imgSrc);
    }
  }

  return { activeKeys, headers, rows, rowImages };
}

export function buildProductExportRows(opts) {
  return buildProductExportData(opts).rows;
}

function slugifyFilePart(str) {
  return String(str || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32) || 'varsayilan';
}

function computeColWidths(aoa, activeKeys) {
  if (!aoa.length) return [];
  const colCount = aoa[0].length;
  const widths = new Array(colCount).fill(8);
  const sampleLimit = Math.min(aoa.length, 500);
  for (let r = 0; r < sampleLimit; r++) {
    const row = aoa[r];
    for (let c = 0; c < colCount; c++) {
      const len = String(row[c] ?? '').length;
      if (len + 2 > widths[c]) widths[c] = len + 2;
    }
  }
  return widths.map((w, idx) => {
    if (activeKeys[idx] === 'gorsel') return 11;
    return Math.min(Math.max(w, 8), 42);
  });
}

function extFromMimeOrUrl(mime, src) {
  const m = String(mime || '').toLowerCase();
  if (m.includes('png')) return 'png';
  if (m.includes('gif')) return 'gif';
  if (m.includes('jpeg') || m.includes('jpg')) return 'jpeg';
  const clean = String(src || '').split('?')[0].toLowerCase();
  if (clean.endsWith('.png')) return 'png';
  if (clean.endsWith('.gif')) return 'gif';
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'jpeg';
  return null;
}

function getImageDimensions(src) {
  return new Promise((resolve) => {
    const el = new Image();
    el.onload = () => resolve({ width: el.naturalWidth || el.width || 1, height: el.naturalHeight || el.height || 1, el });
    el.onerror = () => resolve({ width: 1, height: 1, el: null });
    el.src = src;
  });
}

// Ürün görselini orijinal çözünürlüğüyle ve piksel azaltmadan Excel için hazırlar
async function loadOriginalImageForExcel(src) {
  if (typeof document === 'undefined' || !src) return null;
  let objUrl = null;
  try {
    let blob;
    let mime = '';

    if (src.startsWith('data:image/')) {
      const m = src.match(/^data:(image\/[^;]+);base64,/i);
      mime = m ? m[1].toLowerCase() : '';
      const res = await fetch(src);
      blob = await res.blob();
    } else {
      const res = await fetch(src, { credentials: 'same-origin' });
      if (!res.ok) return null;
      blob = await res.blob();
      mime = (blob.type || '').toLowerCase();
    }

    if (!blob || !blob.size || (mime && !mime.startsWith('image/'))) return null;

    objUrl = URL.createObjectURL(blob);
    const { width, height, el } = await getImageDimensions(objUrl);
    const nativeExt = extFromMimeOrUrl(mime, src);

    // JPEG / PNG / GIF doğrudan orijinal baytlarıyla gömülür (sıfır kalite kaybı)
    if (nativeExt) {
      const buffer = new Uint8Array(await blob.arrayBuffer());
      return { buffer, extension: nativeExt, width, height };
    }

    // ExcelJS'in desteklemediği formatlar (ör. WebP) piksel küçültmeden orijinal boyutta PNG'ye çevrilir
    if (!el || !width || !height) return null;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(el, 0, 0, width, height);
    const outBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!outBlob) return null;
    const buffer = new Uint8Array(await outBlob.arrayBuffer());
    return { buffer, extension: 'png', width, height };
  } catch {
    return null;
  } finally {
    if (objUrl) URL.revokeObjectURL(objUrl);
  }
}

async function prepareImageCache(uniqueUrls, onProgress) {
  const cache = new Map();
  const total = uniqueUrls.length;
  if (total === 0) return cache;

  let cursor = 0;
  let done = 0;
  const concurrency = Math.min(8, total);

  const worker = async () => {
    while (cursor < total) {
      const idx = cursor++;
      const url = uniqueUrls[idx];
      const imgData = await loadOriginalImageForExcel(url);
      cache.set(url, imgData);
      done++;
      if (onProgress && (done === total || done % 5 === 0)) {
        onProgress({ phase: 'images', done, total });
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, worker));
  return cache;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportProductsToExcel({
  products = [],
  catIndex = null,
  customPriceMap = null,
  fallbackToDefault = true,
  mode = 'roundtrip',
  columnKeys = null,
  includeAllVariants = true,
  skipZeroPrice = false,
  listName = 'Varsayılan',
  isFiltered = false,
  onProgress = null,
}) {
  const { activeKeys, rows, rowImages } = buildProductExportData({
    products,
    catIndex,
    customPriceMap,
    fallbackToDefault,
    mode,
    columnKeys,
    includeAllVariants,
    skipZeroPrice,
  });

  const dataRowCount = Math.max(0, rows.length - 1);
  if (dataRowCount === 0) return { exportedRows: 0, embeddedImages: 0, filename: '' };

  const imgColIdx = activeKeys.indexOf('gorsel');
  const uniqueUrls = imgColIdx >= 0
    ? [...new Set(rowImages.slice(1).filter(Boolean))]
    : [];

  if (uniqueUrls.length > 0) {
    onProgress?.({ phase: 'images', done: 0, total: uniqueUrls.length });
  }
  const imageCache = await prepareImageCache(uniqueUrls, onProgress);

  onProgress?.({ phase: 'build', done: dataRowCount, total: dataRowCount });

  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();

  const sheetName = mode === 'custom' ? 'Ozel Liste' : 'Urunler';
  const ws = wb.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const colWidths = computeColWidths(rows, activeKeys);
  ws.columns = rows[0].map((header, idx) => ({
    header,
    key: activeKeys[idx],
    width: colWidths[idx],
  }));

  // Başlık satırı stili
  const headerRow = ws.getRow(1);
  headerRow.height = 24;
  headerRow.font = { bold: true, size: 11, color: { argb: 'FF1E293B' } };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
  headerRow.alignment = { vertical: 'middle', horizontal: 'left' };

  // Aynı görseli ExcelJS workbook'a yalnızca 1 kez ekle (dosya boyutunu korur)
  const wbImageIds = new Map();
  if (imgColIdx >= 0) {
    imageCache.forEach((info, url) => {
      if (info && info.buffer) {
        const id = wb.addImage({ buffer: info.buffer, extension: info.extension });
        wbImageIds.set(url, { id, width: info.width, height: info.height });
      }
    });
  }

  let embeddedImages = 0;
  const maxDisplayPx = 56;

  for (let i = 1; i < rows.length; i++) {
    const excelRow = ws.addRow(rows[i]);
    excelRow.alignment = { vertical: 'middle' };

    const imgUrl = rowImages[i];
    const imgMeta = imgUrl ? wbImageIds.get(imgUrl) : null;
    if (imgColIdx >= 0 && imgMeta) {
      excelRow.height = 50;
      const scale = Math.min(1, maxDisplayPx / Math.max(imgMeta.width, imgMeta.height));
      const drawW = Math.max(12, Math.round(imgMeta.width * scale));
      const drawH = Math.max(12, Math.round(imgMeta.height * scale));
      ws.addImage(imgMeta.id, {
        tl: { col: imgColIdx + 0.14, row: i + 0.08 },
        ext: { width: drawW, height: drawH },
      });
      embeddedImages++;
    } else {
      excelRow.height = 20;
    }
  }

  const outBuf = await wb.xlsx.writeBuffer();
  const blob = new Blob([outBuf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const today = new Date();
  const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const listSlug = slugifyFilePart(listName);
  const scopePart = isFiltered ? '_filtreli' : '';
  const modePart = mode === 'custom' ? '_ozel' : '';
  const filename = `stok_listesi_${listSlug}${scopePart}${modePart}_${dateStr}.xlsx`;

  downloadBlob(blob, filename);
  return { exportedRows: dataRowCount, embeddedImages, filename };
}
