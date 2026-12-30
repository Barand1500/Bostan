/*
 * Sesle (ya da yazarak) verilen siparişi kalemlere ayırır. Saf fonksiyon: tarayıcıya, React'e bağlı değil.
 *
 *   "10 koli zuber yağ, beş adet vişne reçeli bir de iki buçuk kilo domates"
 *   → [{ qty: 10, unit: 'koli', words: [zuber, yağ] }, { qty: 5, unit: 'adet', ... }, { qty: 2.5, unit: 'kg', ... }]
 *
 * Miktar başta ("10 koli yağ") ya da sonda ("yağ 10 koli") olabilir. Rakam da yazıyla sayı da olur ("on beş", "yarım").
 * Ürün adındaki ölçü ("330 ml", "5 litrelik") miktar sayılmaz, ürün adına kalır. Her kalem metindeki yerini taşır
 * (start/end): ekranda söylenen cümlede hangi parçanın hangi kaleme dönüştüğü vurgulanır.
 */
import { fold } from '../facts';

const ONES = { sifir: 0, bir: 1, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9 };
const TENS = { on: 10, yirmi: 20, otuz: 30, kirk: 40, elli: 50, altmis: 60, yetmis: 70, seksen: 80, doksan: 90 };

/* Sipariş birimi: miktarın birimi. Anahtar katlanmış (ç→c) yazımdır; değer, fiyat satırındaki birimle eşleşen ad. */
const ORDER_UNITS = {
  koli: 'koli', adet: 'adet', tane: 'adet', paket: 'paket', pk: 'paket', kasa: 'kasa', cuval: 'cuval', bag: 'bag',
  demet: 'bag', duzine: 'duzine', deste: 'deste', sise: 'sise', kavanoz: 'kavanoz', teneke: 'teneke', bidon: 'bidon',
  balya: 'balya', rulo: 'rulo', kutu: 'kutu', torba: 'torba', file: 'file', tabla: 'tabla', kova: 'kova', varil: 'varil',
};
/* Ölçü: tek başına sipariş birimi de olabilir ("2 kilo domates") ama ürün adının ölçüsü de olabilir ("yağ 5 litre") */
const MEASURES = { kilo: 'kg', kg: 'kg', kilogram: 'kg', gram: 'g', gr: 'g', g: 'g', litre: 'lt', lt: 'lt', l: 'lt', ml: 'ml', cl: 'cl', cc: 'ml', mililitre: 'ml', ton: 'ton', metre: 'm', mt: 'm' };
// Birim sonrası Türkçe ekler: "kolisi", "koliyi", "kilosu", "paketten", "litrelik"
const UNIT_SUFFIX = ['', 'i', 'si', 'yi', 'u', 'su', 'yu', 'dan', 'den', 'tan', 'ten', 'lik', 'luk', 'da', 'de', 'ta', 'te', 'lar', 'ler'];
const SIZE_MARK = ['lik', 'luk']; // "5 litrelik", "330'luk": ürünün ölçüsü, miktar değil

/* Kalemi bitiren sözler ("ve", "bir de") ve ürün adı sayılmayan dolgu sözleri */
const SEP_WORDS = new Set(['ve', 'ayrica', 'sonra', 'arti', 'bide', 'birde', 'ile']);
const FILLER = new Set([
  'istiyorum', 'istiyoruz', 'isterim', 'lutfen', 'ekle', 'ekler', 'ekleyin', 'eklesene', 'misin', 'misiniz', 'olsun', 'gonder', 'yolla',
  'bana', 'bize', 'sepete', 'sepetime', 'siparis', 'siparisim', 'daha', 'tanesi', 'tanede', 'her', 'birinden', 'yaz', 'yazar', 'koy',
  'alalim', 'alayim', 'alacagim', 'getir', 'de', 'da', 'bu', 'tamam', 'evet', 'hayir', 'merhaba', 'gunler',
]);

function unitOf(f) {
  for (const [table, kind] of [[ORDER_UNITS, 'order'], [MEASURES, 'measure']]) {
    for (const key of Object.keys(table)) {
      if (!f.startsWith(key)) continue;
      const rest = f.slice(key.length);
      if (UNIT_SUFFIX.includes(rest)) return { unit: table[key], kind, size: SIZE_MARK.includes(rest) };
    }
  }
  return null;
}

/** Metni sözlere böler; her söz metindeki yerini bilir. Noktalama kalem ayırıcıdır. */
export function tokenize(text) {
  const out = [];
  const re = /(\d+(?:[.,]\d+)?)|([\p{L}\p{N}]+)|([,;.\n!?]+)/gu;
  let m;
  while ((m = re.exec(text))) {
    const raw = m[0];
    if (m[3]) { out.push({ raw, f: raw, start: m.index, end: m.index + raw.length, sep: true }); continue; }
    out.push({ raw, f: fold(raw), start: m.index, end: m.index + raw.length, digit: !!m[1] });
  }
  return out;
}

const numWord = (f) => (f in ONES ? ONES[f] : f in TENS ? TENS[f] : f === 'yuz' || f === 'bin' || f === 'yarim' || f === 'bucuk' ? f : null);

/** i'den başlayan sayıyı okur (rakam ya da yazıyla); { value, next } ya da null */
export function readNumber(toks, i) {
  const t = toks[i];
  if (!t || t.sep) return null;
  if (t.digit) {
    let value = parseFloat(t.raw.replace(',', '.'));
    let next = i + 1;
    if (toks[next]?.f === 'bucuk') { value += 0.5; next++; }
    return Number.isFinite(value) ? { value, next } : null;
  }
  if (numWord(t.f) == null) return null;
  // "bir de" ayırıcıdır, sayı değil
  if (t.f === 'bir' && (toks[i + 1]?.f === 'de' || toks[i + 1]?.f === 'da')) return null;
  let total = 0;
  let cur = 0;
  let j = i;
  let any = false;
  for (; j < toks.length; j++) {
    const w = toks[j];
    if (w.sep || w.digit) break;
    const v = numWord(w.f);
    if (v == null) break;
    if (v === 'yarim') { if (any) break; cur = 0.5; any = true; j++; break; }
    if (v === 'bucuk') { if (!any) break; cur += 0.5; j++; break; }
    if (v === 'yuz') { cur = (cur || 1) * 100; any = true; continue; }
    if (v === 'bin') { total += (cur || 1) * 1000; cur = 0; any = true; continue; }
    // "iki üç" gibi art arda birler iki ayrı sayıdır; onlar birlerle birleşir ("on beş")
    if (any && v < 10 && cur % 10 !== 0) break;
    if (any && v >= 10 && v < 100 && cur % 100 !== 0) break;
    cur += v;
    any = true;
  }
  return any ? { value: total + cur, next: j } : null;
}

/**
 * Metni kalemlere ayırır. Dönen kalem: { qty, unit, unitKind, words: [{ raw, f, opt }], mq, start, end, pStart, pEnd }
 * qty null ise kullanıcı miktar söylemedi (1 sayılır); unit null ise ürünün ilk birimi kullanılır.
 * opt: ölçü sözleri ("5", "litre"); eşleşmede zorunlu değil. mq: "domates 2 kilo" gibi hem miktar hem ölçü olabilen
 * söz: eşleşen ürünün adında bu sayı varsa ölçüdür, yoksa miktardır (matchItem karar verir).
 */
export function parseOrder(text) {
  const toks = tokenize(String(text || ''));
  const items = [];
  let cur = null;
  const fresh = (start) => ({ qty: null, unit: null, unitKind: null, mq: null, words: [], start, end: start, pStart: -1, pEnd: -1, qtyAfter: false });
  const close = () => {
    if (cur && cur.words.length) items.push(cur);
    cur = null;
  };
  // Ölçü sözleri eşleşme için sade yazılır: "beş litrelik" → "5 lt" (üründe "5 LT" yazar)
  const addSize = (from, num, u) => {
    addWord({ ...toks[from], raw: String(num.value), f: String(num.value), end: toks[num.next - 1].end }, true);
    if (u) addWord({ ...toks[num.next], raw: u.unit, f: u.unit }, true);
    else if (toks[num.next] && /^l[iu]k$/.test(toks[num.next].f)) addWord(toks[num.next], true);
  };
  const addWord = (t, opt = false) => {
    if (!cur) cur = fresh(t.start);
    if (cur.qtyAfter && !opt) { close(); cur = fresh(t.start); } // "yağ 10 koli reçel": miktardan sonra gelen söz yeni kalemdir
    cur.words.push({ raw: t.raw, f: t.f, opt });
    if (cur.pStart < 0) cur.pStart = t.start;
    cur.pEnd = t.end;
    cur.end = t.end;
  };

  for (let i = 0; i < toks.length;) {
    const t = toks[i];
    if (t.sep) { close(); i++; continue; }
    if (t.f === 'bir' && (toks[i + 1]?.f === 'de' || toks[i + 1]?.f === 'da')) { close(); i += 2; continue; }
    if (SEP_WORDS.has(t.f)) { close(); i++; continue; }

    const num = readNumber(toks, i);
    if (num) {
      const nt = toks[num.next] && !toks[num.next].sep ? toks[num.next] : null;
      const u = nt ? unitOf(nt.f) : null;
      const sizeMark = !!nt && /^l[iu]k$/.test(nt.f);
      const measure = u?.kind === 'measure';
      // Başta söylenen ölçü aslında ürünün ölçüsüymüş: "1 litre süt 12 tane" → 12 adet "1 litre süt"
      if (cur?.mTok && cur.words.length && u?.kind === 'order') {
        cur.words.unshift({ raw: String(cur.qty), f: String(cur.qty), opt: true }, { raw: cur.unit, f: cur.unit, opt: true });
        cur.mTok = null;
        cur.qty = num.value;
        cur.unit = u.unit;
        cur.unitKind = u.kind;
        cur.qtyAfter = true;
        cur.end = nt.end;
        i = num.next + 1;
        continue;
      }
      // Ölçüsü söylenmiş kalemin miktarı sonradan gelir: "zuber yağ 5 litre 10 koli"
      if (cur?.mq && cur.qty == null && u?.kind === 'order') {
        cur.qty = num.value;
        cur.unit = u.unit;
        cur.unitKind = u.kind;
        cur.end = nt.end;
        i = num.next + 1;
        continue;
      }
      // Ölçüden sonra ürün sözü geliyorsa ("... 2,5 kilo domates") yeni kalemin miktarıdır, öncekinin ölçüsü değil
      const after2 = toks[num.next + (u || sizeMark ? 1 : 0)];
      const newItemNext = !!after2 && !after2.sep && !SEP_WORDS.has(after2.f) && !FILLER.has(after2.f) && !readNumber(toks, num.next + 1);
      // Ürünün ölçüsü: "330 ml", "5 litrelik", "330'luk", ya da miktarı söylenmiş kalemde "5 litre"
      if (sizeMark || u?.size || (measure && (u.unit === 'ml' || u.unit === 'cl')) || (measure && cur?.words.length && cur.qty != null && !newItemNext)) {
        addSize(i, num, sizeMark ? null : u);
        i = num.next + (sizeMark || u ? 1 : 0);
        continue;
      }
      // "domates 2 kilo" / "yağ 5 litre": miktar da olabilir ölçü de; eşleşen ürün karar verir
      if (measure && cur?.words.length && cur.qty == null && !cur.mq && !newItemNext) {
        cur.mq = { qty: num.value, unit: u.unit };
        addSize(i, num, u);
        cur.qtyAfter = true;
        i = num.next + 1;
        continue;
      }
      // Miktar: kalemin başında ya da (ürün söylendikten sonra) sonunda
      if (!cur || (cur.words.length && (cur.qty != null || cur.qtyAfter))) { close(); cur = fresh(t.start); }
      const after = cur.words.length > 0;
      cur.qty = num.value;
      cur.end = toks[u ? num.next : num.next - 1].end;
      if (u) {
        cur.unit = u.unit;
        cur.unitKind = u.kind;
        if (measure && !after) cur.mTok = true;
      }
      i = num.next + (u ? 1 : 0);
      if (after) cur.qtyAfter = true;
      continue;
    }

    const u = unitOf(t.f);
    if (u?.kind === 'order' && t.f.length > 1 && !(cur?.unit)) {
      // Sayısız birim: "koli zuber yağ" (1 koli) ya da "yağdan koli"
      if (!cur) cur = fresh(t.start);
      cur.unit = u.unit;
      cur.unitKind = u.kind;
      cur.end = t.end;
      i++;
      continue;
    }
    if (FILLER.has(t.f)) { if (cur) cur.end = Math.max(cur.end, t.end); i++; continue; }
    addWord(t);
    i++;
  }
  close();
  return items;
}

/** Düzine ve deste adete çevrilir */
export function normalizeQty(qty, unit) {
  const n = qty == null ? 1 : qty;
  if (unit === 'duzine') return { qty: n * 12, unit: 'adet' };
  if (unit === 'deste') return { qty: n * 10, unit: 'adet' };
  return { qty: n, unit };
}

/** Fiyat satırındaki birim adının ("Koli", "KG", "Adet") katlanmış karşılığı */
export function canonUnit(name) {
  const f = fold(name).replace(/[^a-z]/g, '');
  if (!f) return null;
  if (ORDER_UNITS[f]) return ORDER_UNITS[f];
  if (MEASURES[f]) return MEASURES[f];
  const u = unitOf(f);
  return u ? u.unit : f;
}
