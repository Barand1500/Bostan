import * as XLSX from 'xlsx';
import CFB from 'cfb';

// ── Saf JS RFC 1321 MD5 (Tarayıcı ve Node.js uyumlu) ─────────────────────────
function md5Bytes(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const len = bytes.length;
  const bitLen = len * 8;
  const paddedLen = Math.ceil((len + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(paddedLen - 8, bitLen >>> 0, true);
  dv.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000), true);

  const s = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5,  9, 14, 20, 5,  9, 14, 20, 5,  9, 14, 20, 5,  9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let off = 0; off < paddedLen; off += 64) {
    const M = new Uint32Array(16);
    for (let j = 0; j < 16; j++) M[j] = dv.getUint32(off + j * 4, true);

    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }

      const tmp = (A + F + K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + ((tmp << s[i]) | (tmp >>> (32 - s[i])))) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outDv = new DataView(out.buffer);
  outDv.setUint32(0, a0, true);
  outDv.setUint32(4, b0, true);
  outDv.setUint32(8, c0, true);
  outDv.setUint32(12, d0, true);
  return out;
}

function makeRc4(key) {
  const S = new Uint8Array(256);
  for (let i = 0; i < 256; i++) S[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + S[i] + key[i % key.length]) & 255;
    const t = S[i]; S[i] = S[j]; S[j] = t;
  }
  let i = 0;
  j = 0;
  return () => {
    i = (i + 1) & 255;
    j = (j + S[i]) & 255;
    const t = S[i]; S[i] = S[j]; S[j] = t;
    return S[(S[i] + S[j]) & 255];
  };
}

function concatBytes(...arrays) {
  const total = arrays.reduce((acc, a) => acc + a.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const a of arrays) {
    out.set(a, off);
    off += a.length;
  }
  return out;
}

function utf16LeBytes(str) {
  const out = new Uint8Array(str.length * 2);
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    out[i * 2] = code & 0xff;
    out[i * 2 + 1] = (code >>> 8) & 0xff;
  }
  return out;
}

function bytesEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

// ── MS-XLS Varsayılan Salt-Okunur Şifreleme ("VelvetSweatshop") Çözücü ─────────
function decodeDefaultEncryptedXls(uint8) {
  // OLE CFB başlık kontrolü
  if (uint8.length < 8 || uint8[0] !== 0xd0 || uint8[1] !== 0xcf || uint8[2] !== 0x11 || uint8[3] !== 0xe0) {
    return XLSX.read(uint8, { type: 'array' });
  }

  const cfb = CFB.read(uint8, { type: 'array' });
  const wbEntry = CFB.find(cfb, '/Workbook') || CFB.find(cfb, '/Book');
  if (!wbEntry || !wbEntry.content) {
    return XLSX.read(uint8, { type: 'array' });
  }

  const raw = wbEntry.content instanceof Uint8Array ? wbEntry.content : new Uint8Array(wbEntry.content);
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);

  let pos = 0;
  let filepassPos = -1;
  let encType = 0, vMajor = 0, vMinor = 0;
  let salt = null, encVerifier = null, encVerifierHash = null;

  while (pos + 4 <= raw.length) {
    const id = dv.getUint16(pos, true);
    const len = dv.getUint16(pos + 2, true);
    if (id === 0x002f && pos + 4 + len <= raw.length) {
      filepassPos = pos;
      encType = dv.getUint16(pos + 4, true);
      if (len >= 54 && encType === 1) {
        vMajor = dv.getUint16(pos + 6, true);
        vMinor = dv.getUint16(pos + 8, true);
        salt = raw.slice(pos + 10, pos + 26);
        encVerifier = raw.slice(pos + 26, pos + 42);
        encVerifierHash = raw.slice(pos + 42, pos + 58);
      }
      break;
    }
    pos += 4 + len;
  }

  // Şifresiz dosya
  if (filepassPos === -1) {
    return XLSX.read(uint8, { type: 'array' });
  }

  // RC4 v1.1 dışındaki şifrelemeler desteklenmez
  if (encType !== 1 || vMajor !== 1 || vMinor !== 1 || !salt) {
    throw new Error('Bu Excel dosyası açılış şifresi ile korunuyor. Lütfen şifresiz bir kopya yükleyin.');
  }

  // Microsoft standart varsayılan anahtar: "VelvetSweatshop"
  const h0 = md5Bytes(utf16LeBytes('VelvetSweatshop')).slice(0, 5);
  const parts16 = [];
  for (let i = 0; i < 16; i++) parts16.push(h0, salt);
  const h1 = md5Bytes(concatBytes(...parts16)).slice(0, 5);

  const blk0 = new Uint8Array(4);
  const key0 = md5Bytes(concatBytes(h1, blk0));
  const rc4Check = makeRc4(key0);
  const decCheck = new Uint8Array(32);
  const verPair = concatBytes(encVerifier, encVerifierHash);
  for (let i = 0; i < 32; i++) decCheck[i] = verPair[i] ^ rc4Check();

  const verifier = decCheck.slice(0, 16);
  const verifierHash = decCheck.slice(16, 32);
  if (!bytesEqual(md5Bytes(verifier), verifierHash)) {
    throw new Error('Bu Excel dosyası açılış şifresi ile korunuyor. Lütfen şifresiz bir kopya yükleyin.');
  }

  // Tüm 1024-byte blokların RC4 akışını oluştur
  const out = new Uint8Array(raw);
  const outDv = new DataView(out.buffer, out.byteOffset, out.byteLength);
  const numBlocks = Math.ceil(out.length / 1024);
  const keystream = new Uint8Array(out.length);
  for (let blk = 0; blk < numBlocks; blk++) {
    const blkBuf = new Uint8Array(4);
    new DataView(blkBuf.buffer).setUint32(0, blk, true);
    const rc4 = makeRc4(md5Bytes(concatBytes(h1, blkBuf)));
    const start = blk * 1024;
    const end = Math.min(start + 1024, out.length);
    for (let k = start; k < end; k++) keystream[k] = rc4();
  }

  // BIFF8 kayıtlarını çöz (BOF, FILEPASS, INTERFACEHDR, INTERFACEEND ve BOUNDSHEET ilk 4 byte hariç)
  const unencryptedRecs = new Set([0x0809, 0x002f, 0x00e1, 0x00e2]);
  pos = 0;
  while (pos + 4 <= out.length) {
    const id = outDv.getUint16(pos, true);
    const len = outDv.getUint16(pos + 2, true);
    if (pos > filepassPos && !unencryptedRecs.has(id)) {
      const startOff = id === 0x0085 ? 4 : 0;
      for (let k = startOff; k < len; k++) {
        if (pos + 4 + k < out.length) out[pos + 4 + k] ^= keystream[pos + 4 + k];
      }
    }
    if (id === 0x002f) {
      // SheetJS FILEPASS'ı atlasın ama BOUNDSHEET byte offset'leri korunsun
      outDv.setUint16(pos, 0x1337, true);
    }
    pos += 4 + len;
  }

  wbEntry.content = Array.from(out);
  const newBytes = CFB.write(cfb, { type: 'array' });
  return XLSX.read(newBytes, { type: 'array' });
}

// ── Yardımcı Normalize Fonksiyonları ──────────────────────────────────────────
const UNIT_MAP = {
  ADET: 'Adet',
  ADT: 'Adet',
  KG: 'Kg',
  KİLO: 'Kg',
  KILO: 'Kg',
  PKT: 'Paket',
  PAKET: 'Paket',
  KOLI: 'Koli',
  KOLİ: 'Koli',
  KOVA: 'Kova',
  TNK: 'Teneke',
  TENEKE: 'Teneke',
  POSET: 'Poşet',
  POŞET: 'Poşet',
  DEMET: 'Demet',
  KASA: 'Kasa',
  LT: 'Lt',
  LITRE: 'Lt',
  LİTRE: 'Lt',
};

export function normalizeUnit(raw) {
  const s = String(raw || '').trim();
  if (!s) return 'Adet';
  const upper = s.toLocaleUpperCase('tr-TR');
  if (UNIT_MAP[upper]) return UNIT_MAP[upper];
  return s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1).toLocaleLowerCase('tr-TR');
}

function clipStr(val, maxLen) {
  const s = String(val ?? '').trim();
  if (!s) return { value: null, clipped: false };
  if (s.length > maxLen) return { value: s.slice(0, maxLen), clipped: true };
  return { value: s, clipped: false };
}

function cleanBarcode(val) {
  let s;
  if (typeof val === 'number' && Number.isFinite(val) && Math.abs(val) < 1e15) {
    s = String(Math.round(val));
  } else {
    s = String(val ?? '').trim().replace(/\s+/g, '').replace(/\.0+$/, '');
  }
  if (!s || /^0+$/.test(s)) return null;
  return s.slice(0, 100);
}

function numOrNull(val) {
  if (val === '' || val === null || val === undefined) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  let s = String(val)
    .replace(/₺|\$|€|%|try|usd|eur|\btl\b/gi, '')
    .replace(/\s+/g, '')
    .trim();
  if (!s || !/^[+-]?\d[\d.,]*$/.test(s)) return null;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    const commaCount = (s.match(/,/g) || []).length;
    s = commaCount === 1 ? s.replace(',', '.') : s.replace(/,/g, '');
  } else if (lastDot !== -1) {
    const dotCount = (s.match(/\./g) || []).length;
    if (dotCount > 1) s = s.replace(/\./g, '');
  }
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

function roundNum(val, decimals = 3) {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function cleanPrice(val) {
  const isEmpty = val === '' || val === null || val === undefined || String(val).trim() === '';
  if (isEmpty) return { value: 0, fixed: false };
  const n = numOrNull(val);
  if (n === null || n < 0 || n > 99999999.99) return { value: 0, fixed: true };
  return { value: roundNum(n, 2), fixed: false };
}

function cleanKdv(val) {
  const isEmpty = val === '' || val === null || val === undefined || String(val).trim() === '';
  if (isEmpty) return { value: null, invalid: false };
  const n = numOrNull(val);
  if (n === null || n < 0 || n > 100) return { value: null, invalid: true };
  return { value: roundNum(n, 2), invalid: false };
}

function cleanPosDec(val, max = 99999999.99) {
  const n = numOrNull(val);
  if (n === null || n <= 0 || n > max) return null;
  return roundNum(n, 2);
}

function cleanStockQty(val) {
  const n = numOrNull(val);
  if (n === null || Math.abs(n) > 999999999.999) return null;
  return roundNum(n, 3);
}

function cleanIskonto(val) {
  const raw = String(val ?? '').trim().replace(/^%+|%+$/g, '').replace(/\s+/g, '').replace(/,/g, '.');
  if (!raw || !/^\d+(\.\d+)?(\+\d+(\.\d+)?)*$/.test(raw)) return null;
  const parts = raw.split('+').map(p => roundNum(parseFloat(p), 2));
  if (!parts.some(n => n > 0)) return null;
  return parts.join('+');
}

function parseIskontoWithWarn(val) {
  const raw = String(val ?? '').trim();
  if (!raw) return { value: null, invalid: false };
  const cleaned = cleanIskonto(val);
  if (cleaned !== null) return { value: cleaned, invalid: false };
  const zeroCheck = raw.replace(/^%+|%+$/g, '').replace(/\s+/g, '').replace(/,/g, '.');
  if (/^0+(\.0+)?(\+0+(\.0+)?)*$/.test(zeroCheck)) return { value: null, invalid: false };
  return { value: null, invalid: true };
}

function buildWarnings({ invalidIskCount, invalidKdvCount, invalidPriceCount, clippedTextCount, skippedEmptyCount }) {
  const warnings = [];
  if (invalidPriceCount > 0) warnings.push(`${invalidPriceCount} satırda geçersiz/negatif fiyat 0 yapıldı`);
  if (invalidKdvCount > 0) warnings.push(`${invalidKdvCount} satırda geçersiz KDV (0-100 dışı) yoksayıldı`);
  if (invalidIskCount > 0) warnings.push(`${invalidIskCount} satırda geçersiz iskonto yoksayıldı`);
  if (clippedTextCount > 0) warnings.push(`${clippedTextCount} satırda uzun metin kırpıldı`);
  if (skippedEmptyCount > 0) warnings.push(`${skippedEmptyCount} boş ürün satırı atlandı`);
  return warnings;
}

function normHdr(val) {
  return String(val || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('tr-TR');
}

function findHeaderCols(hdrRow) {
  const normCells = hdrRow.map(normHdr);
  const findIdx = (pred) => normCells.findIndex(pred);
  return {
    stokKodu: findIdx(h => h.includes('stok kodu')),
    urunAdi: findIdx(h => h.includes('ürün adı') || h === 'ad' || h.includes('malzeme açıklaması')),
    aciklama: findIdx(h => h === 'açıklama' || h.includes('ürün açıklaması')),
    barkod: findIdx(h => h.includes('barkod')),
    koliIci: findIdx(h => h.includes('koli içi') || h.includes('koli ici')),
    carpan: findIdx(h => h === 'çarpan' || h === 'carpan' || h.includes('çarpan')),
    adetGr: findIdx(h => h.includes('adet gr') || h.includes('adet / gr') || h.includes('gramaj')),
    kdv: findIdx(h => h === 'kdv' || h.startsWith('kdv ')),
    kdvDahil: findIdx(h => h === 'kdv dahil'),
    listeFiyati: findIdx(h => (h.includes('liste fiyatı') || h.includes('liste satış fiyatı')) && !h.includes('hariç') && !h.includes('haric') && !h.includes('net')),
    fiyatFlat: findIdx(h => h === 'fiyat' || h === 'satış fiyatı'),
    isk: findIdx(h => h === 'isk' || h.startsWith('isk.') || h.startsWith('isk ') || h.includes('iskonto')),
    stokMiktari: findIdx(h => h.includes('stok miktarı') || h.includes('stok mik')),
    stokDurumu: findIdx(h => h === 'stok durumu' || h === 'stok'),
    birim: findIdx(h => h === 'birim' || h === 'code'),
    marka: findIdx(h => h === 'marka'),
    anaKategori: findIdx(h => h === 'ana kategori' || h === 'kategori'),
    altKategori: findIdx(h => h === 'alt kategori'),
  };
}

// ── Çok Sayfalı Katalog (.xls fiyat listesi) & Tek Sayfalı Excel Parser ───────
export function parseExcelArrayBuffer(arrayBuffer) {
  const uint8 = new Uint8Array(arrayBuffer);
  const wb = decodeDefaultEncryptedXls(uint8);

  if (!wb.SheetNames || wb.SheetNames.length === 0) {
    throw new Error('Excel dosyasında hiç sayfa bulunamadı.');
  }

  const sheetMeta = new Map();
  if (Array.isArray(wb.Workbook?.Sheets)) {
    for (const s of wb.Workbook.Sheets) {
      sheetMeta.set(s.name, s);
    }
  }

  // Çok sayfalı katalog tespiti: 'boş' veya 'INDEX' sayfası varsa ya da 2+ sayfada 'Stok Kodu'/'Ürün Adı' varsa
  const hasCatalogMarker = wb.SheetNames.includes('boş') || wb.SheetNames.includes('INDEX');
  let catalogHeaderSheets = 0;
  for (const name of wb.SheetNames) {
    if (name === 'boş' || name === 'INDEX') continue;
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' });
    const hasHdr = rows.slice(0, 5).some(r => r.some(c => /stok kodu/i.test(String(c))) && r.some(c => /ürün adı/i.test(String(c))));
    if (hasHdr) catalogHeaderSheets++;
  }

  const isMultiSheetCatalog = hasCatalogMarker || catalogHeaderSheets >= 2;

  if (isMultiSheetCatalog) {
    return parseMultiSheetCatalog(wb, sheetMeta);
  }
  return parseSingleSheet(wb);
}

function parseMultiSheetCatalog(wb, sheetMeta) {
  // 1. Gizli 'boş' sayfasından birim ve yedek alan haritasını kur
  const bosMap = new Map();
  if (wb.Sheets['boş']) {
    const bosRows = XLSX.utils.sheet_to_json(wb.Sheets['boş'], { header: 1, defval: '' });
    for (let i = 1; i < bosRows.length; i++) {
      const r = bosRows[i];
      const code = String(r[1] ?? '').trim();
      if (!code) continue;
      bosMap.set(code, {
        birim: r[8] ? normalizeUnit(r[8]) : null,
        barkod: cleanBarcode(r[7]),
        kdv: numOrNull(r[2]),
        fiyat: numOrNull(r[5]),
        stok: numOrNull(r[6]),
      });
    }
  }

  const items = [];
  const seenCodes = new Set();
  let duplicateCount = 0;
  let zeroPriceCount = 0;
  let processedSheets = 0;
  let invalidIskCount = 0;
  let invalidKdvCount = 0;
  let invalidPriceCount = 0;
  let clippedTextCount = 0;
  const skippedEmptyCount = 0;

  const brandSet = new Set();
  const catSet = new Set();
  const unitSet = new Set();
  const kdvSet = new Set();

  for (const sheetName of wb.SheetNames) {
    if (sheetName === 'boş' || sheetName === 'INDEX') continue;
    const meta = sheetMeta.get(sheetName);
    if (meta && meta.Hidden) continue;

    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: '' });
    const hdrIdx = rows.findIndex(r =>
      r.some(c => /stok kodu/i.test(String(c))) && r.some(c => /ürün adı/i.test(String(c)))
    );
    if (hdrIdx === -1) continue;

    processedSheets++;
    const cols = findHeaderCols(rows[hdrIdx]);
    const brandName = sheetName.trim();
    let currentSubcat = null;

    for (let i = hdrIdx + 1; i < rows.length; i++) {
      const r = rows[i];
      const rawCode = cols.stokKodu >= 0 ? String(r[cols.stokKodu] ?? '').trim() : '';
      const rawName = cols.urunAdi >= 0 ? String(r[cols.urunAdi] ?? '').trim() : '';

      if (!rawCode && !rawName) continue;
      if (/^NOT:?$/i.test(rawCode)) continue;

      // Alt kategori ara başlığı (Stok Kodu sütununda başlık var, Ürün Adı boş)
      if (rawCode && !rawName) {
        if (!/^not\b/i.test(rawCode)) {
          currentSubcat = rawCode;
        }
        continue;
      }

      if (!rawName) continue;

      const codeClip = clipStr(rawCode, 100);
      const stokKodu = codeClip.value;
      if (stokKodu) {
        const codeUpper = stokKodu.toLocaleUpperCase('tr-TR');
        if (seenCodes.has(codeUpper)) {
          duplicateCount++;
          continue;
        }
        seenCodes.add(codeUpper);
      }

      const bosInfo = stokKodu ? bosMap.get(stokKodu) : null;

      const barkod = (cols.barkod >= 0 ? cleanBarcode(r[cols.barkod]) : null) || bosInfo?.barkod || null;
      const aciklamaClip = cols.aciklama >= 0 ? clipStr(r[cols.aciklama], 500) : { value: null, clipped: false };
      const aciklama = aciklamaClip.value;
      const koliIciAdet = cols.koliIci >= 0 ? cleanPosDec(r[cols.koliIci]) : null;
      const carpanVal = cols.carpan >= 0 ? cleanPosDec(r[cols.carpan]) : null;
      const adetGr = cols.adetGr >= 0 ? cleanPosDec(r[cols.adetGr]) : null;

      let kdvOrani = null;
      if (cols.kdv >= 0) {
        const kd = cleanKdv(r[cols.kdv]);
        kdvOrani = kd.value;
        if (kd.invalid) invalidKdvCount++;
      }
      if (kdvOrani === null && bosInfo?.kdv != null) {
        const bk = cleanKdv(bosInfo.kdv);
        kdvOrani = bk.value;
      }
      const kdvDahil = kdvOrani !== null ? 1 : null;

      let fiyat = 0;
      if (cols.listeFiyati >= 0) {
        const fp = cleanPrice(r[cols.listeFiyati]);
        fiyat = fp.value;
        if (fp.fixed) invalidPriceCount++;
      }
      if (fiyat === 0 && bosInfo?.fiyat != null) {
        const bf = cleanPrice(bosInfo.fiyat);
        if (bf.value > 0) fiyat = bf.value;
      }
      if (fiyat === 0) zeroPriceCount++;

      let iskontoOrani = null;
      if (cols.isk >= 0) {
        const isk = parseIskontoWithWarn(r[cols.isk]);
        iskontoOrani = isk.value;
        if (isk.invalid) invalidIskCount++;
      }
      const iskontoTipi = iskontoOrani ? 'oran' : null;

      let stokMiktari = cols.stokMiktari >= 0 ? cleanStockQty(r[cols.stokMiktari]) : null;
      if (stokMiktari === null && bosInfo?.stok != null) stokMiktari = cleanStockQty(bosInfo.stok);

      const rawUnit = (cols.birim >= 0 && String(r[cols.birim] ?? '').trim())
        ? normalizeUnit(r[cols.birim])
        : (bosInfo?.birim || 'Adet');
      const unitClip = clipStr(rawUnit, 50);
      const birimAdi = unitClip.value || 'Adet';

      const nameClip = clipStr(rawName.toLocaleUpperCase('tr-TR'), 255);
      const urunAdi = nameClip.value;
      const brandClip = clipStr(brandName, 100);
      const safeBrandName = brandClip.value || 'Markasız';
      const subcatClip = clipStr(currentSubcat, 100);
      const safeSubcat = subcatClip.value;
      if (codeClip.clipped || aciklamaClip.clipped || unitClip.clipped || nameClip.clipped || brandClip.clipped || subcatClip.clipped) {
        clippedTextCount++;
      }

      brandSet.add(safeBrandName);
      catSet.add(safeBrandName);
      if (safeSubcat) catSet.add(`${safeBrandName} › ${safeSubcat}`);
      unitSet.add(birimAdi);
      if (kdvOrani !== null) kdvSet.add(kdvOrani);

      items.push({
        _sheetName: sheetName,
        _rowIdx: i,
        stok_kodu: stokKodu,
        urun_adi: urunAdi,
        barkod,
        aciklama,
        fiyat,
        birim_adi: birimAdi,
        marka_adi: safeBrandName,
        ana_kategori: safeBrandName,
        alt_kategori: safeSubcat,
        koli_ici_adet: koliIciAdet,
        carpan: carpanVal,
        adet_gr: adetGr,
        kdv_orani: kdvOrani,
        kdv_dahil: kdvDahil,
        iskonto_orani: iskontoOrani,
        iskonto_tipi: iskontoTipi,
        stok_miktari: stokMiktari,
        stok_durumu: stokMiktari !== null ? stokMiktari > 0 : true,
        para_birimi_id: 1,
      });
    }
  }

  return {
    items,
    mode: 'catalog',
    sheetCount: processedSheets,
    duplicateCount,
    zeroPriceCount,
    brands: [...brandSet],
    categories: [...catSet],
    units: [...unitSet],
    kdvRates: [...kdvSet].sort((a, b) => a - b),
    warnings: buildWarnings({ invalidIskCount, invalidKdvCount, invalidPriceCount, clippedTextCount, skippedEmptyCount }),
  };
}

function parseSingleSheet(wb) {
  const ws = wb.Sheets[wb.SheetNames[0]];
  const data = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
  if (data.length < 2) {
    throw new Error('Dosyada hiç veri bulunamadı.');
  }

  const checkFullTemplate = (c) => c.urunAdi >= 0 && (
    c.stokKodu >= 0 || c.barkod >= 0 || c.birim >= 0 || c.marka >= 0 ||
    c.anaKategori >= 0 || c.koliIci >= 0 || c.adetGr >= 0 || c.kdv >= 0 ||
    c.fiyatFlat >= 0 || c.listeFiyati >= 0
  );

  let headerRowIdx = 0;
  let cols = findHeaderCols(data[0]);
  let isFullTemplate = checkFullTemplate(cols);
  if (!isFullTemplate) {
    const maxScan = Math.min(10, data.length);
    for (let rIdx = 1; rIdx < maxScan; rIdx++) {
      const cand = findHeaderCols(data[rIdx]);
      if (checkFullTemplate(cand)) {
        headerRowIdx = rIdx;
        cols = cand;
        isFullTemplate = true;
        break;
      }
    }
  }

  const items = [];
  const seenCodes = new Set();
  let duplicateCount = 0;
  let zeroPriceCount = 0;
  let invalidIskCount = 0;
  let invalidKdvCount = 0;
  let invalidPriceCount = 0;
  let clippedTextCount = 0;
  let skippedEmptyCount = 0;
  const brandSet = new Set();
  const catSet = new Set();
  const unitSet = new Set();
  const kdvSet = new Set();

  for (let i = headerRowIdx + 1; i < data.length; i++) {
    const r = data[i];
    if (!isFullTemplate) {
      // Eski 2 sütunlu şablon (A = Ürün Adı, B = Fiyat)
      const nameRaw = String(r[0] || '').trim().toLocaleUpperCase('tr-TR');
      if (!nameRaw) continue;
      const nameClip = clipStr(nameRaw, 255);
      if (nameClip.clipped) clippedTextCount++;
      const fp = cleanPrice(r[1]);
      if (fp.fixed) invalidPriceCount++;
      if (fp.value === 0) zeroPriceCount++;
      unitSet.add('Kg');
      items.push({
        _sheetName: wb.SheetNames[0],
        _rowIdx: i,
        stok_kodu: null,
        urun_adi: nameClip.value,
        barkod: null,
        aciklama: null,
        fiyat: fp.value,
        birim_adi: 'Kg',
        marka_adi: null,
        ana_kategori: null,
        alt_kategori: null,
        koli_ici_adet: null,
        adet_gr: null,
        kdv_orani: null,
        kdv_dahil: null,
        iskonto_orani: null,
        iskonto_tipi: null,
        stok_miktari: null,
        stok_durumu: true,
        para_birimi_id: 1,
      });
      continue;
    }

    const rowHasAnyContent = r.some(c => String(c ?? '').trim() !== '');
    if (!rowHasAnyContent) continue;

    const rawName = String(r[cols.urunAdi] ?? '').trim();
    if (!rawName) {
      skippedEmptyCount++;
      continue;
    }
    const nameClip = clipStr(rawName.toLocaleUpperCase('tr-TR'), 255);
    const urunAdi = nameClip.value;

    const codeClip = cols.stokKodu >= 0 ? clipStr(r[cols.stokKodu], 100) : { value: null, clipped: false };
    const stokKodu = codeClip.value;
    if (stokKodu) {
      const codeUpper = stokKodu.toLocaleUpperCase('tr-TR');
      if (seenCodes.has(codeUpper)) {
        duplicateCount++;
        continue;
      }
      seenCodes.add(codeUpper);
    }

    const priceIdx = cols.fiyatFlat >= 0 ? cols.fiyatFlat : cols.listeFiyati;
    const fp = priceIdx >= 0 ? cleanPrice(r[priceIdx]) : { value: 0, fixed: false };
    const fiyat = fp.value;
    if (fp.fixed) invalidPriceCount++;
    if (fiyat === 0) zeroPriceCount++;

    const rawUnit = cols.birim >= 0 && String(r[cols.birim] ?? '').trim()
      ? normalizeUnit(r[cols.birim])
      : 'Kg';
    const unitClip = clipStr(rawUnit, 50);
    const birimAdi = unitClip.value || 'Kg';

    const barkod = cols.barkod >= 0 ? cleanBarcode(r[cols.barkod]) : null;
    const aciklamaClip = cols.aciklama >= 0 ? clipStr(r[cols.aciklama], 500) : { value: null, clipped: false };
    const markaClip = cols.marka >= 0 ? clipStr(r[cols.marka], 100) : { value: null, clipped: false };
    const anaKatClip = cols.anaKategori >= 0 ? clipStr(r[cols.anaKategori], 100) : { value: null, clipped: false };
    const altKatClip = cols.altKategori >= 0 ? clipStr(r[cols.altKategori], 100) : { value: null, clipped: false };

    const aciklama = aciklamaClip.value;
    const markaAdi = markaClip.value;
    const anaKat = anaKatClip.value;
    const altKat = altKatClip.value;

    if (nameClip.clipped || codeClip.clipped || unitClip.clipped || aciklamaClip.clipped || markaClip.clipped || anaKatClip.clipped || altKatClip.clipped) {
      clippedTextCount++;
    }

    const koliIciAdet = cols.koliIci >= 0 ? cleanPosDec(r[cols.koliIci]) : null;
    const carpanVal = cols.carpan >= 0 ? cleanPosDec(r[cols.carpan]) : null;
    const adetGr = cols.adetGr >= 0 ? cleanPosDec(r[cols.adetGr]) : null;

    let kdvOrani = null;
    if (cols.kdv >= 0) {
      const kd = cleanKdv(r[cols.kdv]);
      kdvOrani = kd.value;
      if (kd.invalid) invalidKdvCount++;
    }

    let kdvDahil = null;
    if (kdvOrani !== null) {
      if (cols.kdvDahil >= 0) {
        const kdStr = normHdr(r[cols.kdvDahil]);
        kdvDahil = (kdStr === '0' || kdStr === 'hayır' || kdStr === 'hayir' || kdStr === 'hariç' || kdStr === 'haric') ? 0 : 1;
      } else {
        kdvDahil = 1;
      }
    }

    let iskontoOrani = null;
    if (cols.isk >= 0) {
      const isk = parseIskontoWithWarn(r[cols.isk]);
      iskontoOrani = isk.value;
      if (isk.invalid) invalidIskCount++;
    }
    const iskontoTipi = iskontoOrani ? 'oran' : null;

    const stokMiktari = cols.stokMiktari >= 0 ? cleanStockQty(r[cols.stokMiktari]) : null;
    let stokDurumu = true;
    if (cols.stokDurumu >= 0 && String(r[cols.stokDurumu] ?? '').trim() !== '') {
      const sd = normHdr(r[cols.stokDurumu]);
      stokDurumu = !(sd === '0' || sd === 'yok' || sd === 'hayır' || sd === 'hayir' || sd === 'false');
    } else if (stokMiktari !== null) {
      stokDurumu = stokMiktari > 0;
    }

    if (markaAdi) brandSet.add(markaAdi);
    if (anaKat) catSet.add(anaKat);
    if (anaKat && altKat) catSet.add(`${anaKat} › ${altKat}`);
    unitSet.add(birimAdi);
    if (kdvOrani !== null) kdvSet.add(kdvOrani);

    items.push({
      _sheetName: wb.SheetNames[0],
      _rowIdx: i,
      stok_kodu: stokKodu,
      urun_adi: urunAdi,
      barkod,
      aciklama,
      fiyat,
      birim_adi: birimAdi,
      marka_adi: markaAdi,
      ana_kategori: anaKat,
      alt_kategori: altKat,
      koli_ici_adet: koliIciAdet,
      carpan: carpanVal,
      adet_gr: adetGr,
      kdv_orani: kdvOrani,
      kdv_dahil: kdvDahil,
      iskonto_orani: iskontoOrani,
      iskonto_tipi: iskontoTipi,
      stok_miktari: stokMiktari,
      stok_durumu: stokDurumu,
      para_birimi_id: 1,
    });
  }

  return {
    items,
    mode: isFullTemplate ? 'full' : 'simple',
    sheetCount: 1,
    duplicateCount,
    zeroPriceCount,
    brands: [...brandSet],
    categories: [...catSet],
    units: [...unitSet],
    kdvRates: [...kdvSet].sort((a, b) => a - b),
    warnings: buildWarnings({ invalidIskCount, invalidKdvCount, invalidPriceCount, clippedTextCount, skippedEmptyCount }),
  };
}

export function downloadSampleTemplate() {
  const wb = XLSX.utils.book_new();
  const sampleData = [
    ['Stok Kodu', 'Ürün Adı', 'Barkod', 'Açıklama', 'Fiyat', 'Birim', 'Marka', 'Kategori', 'Alt Kategori', 'Koli İçi Adet', 'Adet Gr', 'KDV', 'KDV Dahil', 'İskonto', 'Stok Miktarı'],
    ['153040035', 'COLORADO KETCAP 550 GR X 12', '8696362800314', '', 60, 'Adet', 'COLORADO', 'COLORADO', 'Ketçap & Mayonez', 12, 550, 1, 'Dahil', '', 15],
    ['153280308', 'NILCO FIX ELDE BULASIK 5 KG', '', 'Elde Bulaşık Yıkama Ürünü', 225, 'Adet', 'Nilco', 'Nilco', 'Mutfak Hijyen Ürünleri', 1, 5000, 20, 'Dahil', 5, 10],
    ['153010002', 'Y.O. TOST BLOK KASAR PEYNIRI', '8690931008507', '', 345, 'Kg', 'Yörükoğlu', 'Yörükoğlu', 'Kaşar Peynirler', 1, 2000, 1, 'Dahil', '', 66],
  ];
  const ws = XLSX.utils.aoa_to_sheet(sampleData);
  ws['!cols'] = [
    { wch: 14 }, { wch: 32 }, { wch: 16 }, { wch: 24 }, { wch: 10 },
    { wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 22 }, { wch: 14 },
    { wch: 10 }, { wch: 8 }, { wch: 10 }, { wch: 10 }, { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Urunler');
  XLSX.writeFile(wb, 'ornek_urun_sablonu.xlsx');
}

function bytesToBase64(bytes) {
  const Buf = globalThis.Buffer;
  if (Buf && typeof Buf.from === 'function') {
    return Buf.from(bytes).toString('base64');
  }
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function normalizeImageMime(ext) {
  const e = String(ext || '').toLowerCase().replace(/^\./, '');
  if (e === 'png') return 'image/png';
  if (e === 'webp') return 'image/webp';
  if (e === 'gif') return 'image/gif';
  return 'image/jpeg';
}

// .xlsx içindeki gömülü görselleri (sayfa + satır indeksine göre) çıkarır
async function extractXlsxImages(arrayBuffer) {
  const map = new Map();
  const u8 = new Uint8Array(arrayBuffer);
  // ZIP (XLSX) başlığı yoksa (.xls / .csv) görsel çıkarma atlanır
  if (u8.length < 4 || u8[0] !== 0x50 || u8[1] !== 0x4b || u8[2] !== 0x03 || u8[3] !== 0x04) {
    return map;
  }

  try {
    const { default: ExcelJS } = await import('exceljs');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(arrayBuffer);

    const dataUrlCache = new Map();
    const getMediaDataUrl = (imageId) => {
      if (dataUrlCache.has(imageId)) return dataUrlCache.get(imageId);
      const media = wb.getImage(imageId);
      if (!media || !media.buffer) {
        dataUrlCache.set(imageId, null);
        return null;
      }
      const bytes = media.buffer instanceof Uint8Array ? media.buffer : new Uint8Array(media.buffer);
      if (!bytes.length || bytes.length > 5 * 1024 * 1024) {
        dataUrlCache.set(imageId, null);
        return null;
      }
      const mime = normalizeImageMime(media.extension);
      const url = `data:${mime};base64,${bytesToBase64(bytes)}`;
      dataUrlCache.set(imageId, url);
      return url;
    };

    wb.eachSheet((ws) => {
      const imgs = typeof ws.getImages === 'function' ? ws.getImages() : [];
      for (const img of imgs) {
        const rawRow = img?.range?.tl?.nativeRow ?? img?.range?.tl?.row;
        if (rawRow == null || !Number.isFinite(Number(rawRow))) continue;
        const rowIdx = Math.floor(Number(rawRow));
        const key = `${ws.name}::${rowIdx}`;
        if (map.has(key)) continue;
        const dataUrl = getMediaDataUrl(img.imageId);
        if (dataUrl) map.set(key, dataUrl);
      }
    });
  } catch {
    // Görsel okunamazsa normal metin/fiyat aktarımı bozulmadan devam eder
  }

  return map;
}

export async function parseExcelWithImages(arrayBuffer) {
  const parsed = parseExcelArrayBuffer(arrayBuffer);
  const imgMap = await extractXlsxImages(arrayBuffer);
  let imageCount = 0;

  const items = parsed.items.map((item) => {
    const key = item._sheetName != null && item._rowIdx != null
      ? `${item._sheetName}::${item._rowIdx}`
      : null;
    const gorsel_data_url = key && imgMap.has(key) ? imgMap.get(key) : null;
    if (gorsel_data_url) imageCount++;
    const clean = { ...item };
    delete clean._sheetName;
    delete clean._rowIdx;
    if (gorsel_data_url) clean.gorsel_data_url = gorsel_data_url;
    return clean;
  });

  return { ...parsed, items, imageCount };
}
