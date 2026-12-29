import { money } from './highlights';

/*
 * Gezen müşterilerin sözleri. Bilgi yalnızca highlights.js'in gerçek verisinden (indirim, fiyat, yeni, az kalan);
 * tepki geneldir ("Bundan alayım."). Ürün adı verideki gibi yazılır, ardına ek getirilmez (ünlü uyumu bozulmasın).
 * Market görünümünde tepkiler sektörden bağımsızdır; manav görünümünde meyve-sebze dili serbesttir.
 *
 * Dönen söz: { pid (ürünsüzse null), segs: [{ t, k }], text }
 *   k: '' düz | 'b' kalın (ürün adı, fiyat) | 'deal' yeni fiyat (turuncu) | 'old' eski fiyat (çizili)
 */

const S = (t, k = '') => ({ t, k });
const nb = (t) => t.replace(/ /g, '\u00a0'); // fiyat satır sonunda bölünmesin
const tl = (n, sym) => nb(money(n, sym));
const num = (n) => Number(n).toLocaleString('tr-TR', { maximumFractionDigits: 2 });

/** Sözler arası hafıza: aynı kalıp, tepki ve genel cümle art arda gelmez */
export const newLineMemory = () => ({ tpls: [], reacts: [], general: [], greet: 0 });

const remember = (list, v, n) => { list.unshift(v); list.length = Math.min(list.length, n); };

/** Son kullanılanları dinlendirerek seçer */
function pick(keys, recent, rnd) {
  let pool = keys.filter(k => !recent.includes(k));
  if (!pool.length) pool = keys.filter(k => k !== recent[0]);
  if (!pool.length) pool = keys;
  return pool[Math.floor(rnd() * pool.length)];
}

/* ---------- Bilgi kalıpları (gerçek veri) ---------- */

function infoOf(h) {
  const name = S(h.name, 'b');
  const price = S(tl(h.price, h.sym), 'b');
  if (h.kind === 'indirim') {
    const now = S(tl(h.price, h.sym), 'deal');
    const was = S(tl(h.old, h.sym), 'old');
    const out = {
      i2: [name, S(': '), was, S(' yerine '), now, S('.')],
      i3: [S('Bakın, '), name, S(' şimdi '), now, S('.')],
    };
    if (h.pct >= 1) {
      out.i1 = [S('Aa, '), name, S(` %${h.pct} indirimde!`)];
      out.i4 = [S('Şuna bak, '), name, S(` %${h.pct} düşmüş!`)];
      out.i5 = [name, S(` %${h.pct} indirimli, `), now, S('.')];
    }
    return out;
  }
  if (h.kind === 'fiyat') {
    // Fiyatın yönü bilinmez: eski fiyat yeniden yüksekse "düşmüş", değilse yalnızca "güncellenmiş"
    if (h.old != null && h.old > h.price) return { f0: [name, S(' fiyatı düşmüş: '), S(tl(h.old, h.sym), 'old'), S(' yerine '), S(tl(h.price, h.sym), 'deal'), S('.')] };
    return {
      f1: [name, S(' fiyatı güncellenmiş: '), price, S('.')],
      f2: [S('Bakalım, '), name, S(' artık '), price, S('.')],
      f3: [S('Fiyatı güncellenmiş: '), name, S(', '), price, S('.')],
    };
  }
  if (h.kind === 'yeni') {
    return {
      y1: [S('Yeni gelmiş bu: '), name, S('.')],
      y2: [name, S(' yeni gelmiş, '), price, S('.')],
      y3: [S('Aa, '), name, S(' yeni gelmiş!')],
    };
  }
  if (h.kind === 'az') {
    const n = h.p?.stokMiktari;
    if (!(n > 0)) return {};
    return {
      a1: [name, S(`: son ${num(n)} kalmış!`)],
      a2: [S('Acele etmeli, '), name, S(` son ${num(n)} kalmış.`)],
    };
  }
  return {};
}

/* ---------- Tepkiler (genel) ---------- */

const REACT = {
  market: {
    indirim: ['Bundan alayım.', 'Kaçırmayayım.', 'Tam zamanında.', 'Listeye ekliyorum.', 'Siparişe ekleyeyim.', 'Stok yapmanın tam zamanı.'],
    fiyat: ['Not alayım.', 'Listeyi güncelleyeyim.', 'Bir bakayım.', 'Hesabı yeniden yapayım.'],
    yeni: ['Bir bakayım.', 'Denemek lazım.', 'Önce bir tane alayım.', 'Listeye ekleyeyim.'],
    az: ['Hemen alayım.', 'Bitmeden alayım.', 'Kaçırmayayım.'],
  },
  manav: {
    indirim: ['Bundan alayım.', 'Tam mevsimi.', 'Çok taze görünüyor.', 'Kaçırmam bunu.', 'Mis gibi.'],
    fiyat: ['Not alayım.', 'Bir bakayım.', 'Listeyi güncelleyeyim.'],
    yeni: ['Bir tadına bakalım.', 'Çok taze görünüyor.', 'Denemek lazım.'],
    az: ['Bitmeden alayım.', 'Hemen alayım.'],
  },
};

/** Birime göre tepki: market "İki koli yazayım.", manav "Bir kilo tartayım." */
function unitReacts(h, tip) {
  const u = String(h.unit || '').toLocaleLowerCase('tr-TR');
  if (h.kind === 'fiyat' || h.kind === 'az') return [];
  if (/koli/.test(u)) return ['İki koli yazayım.'];
  if (tip !== 'manav') return [];
  if (/\bkg\b|kilo/.test(u)) return ['Bir kilo tartayım.', 'İki kilo alayım.'];
  if (/bağ/.test(u)) return ['İki bağ alayım.'];
  return [];
}

/** Ürün hakkında söz: önce bilgi, sonra kısa tepki */
export function productLine(h, { mem, tip = 'market', rnd = Math.random } = {}) {
  const tpls = infoOf(h);
  const keys = Object.keys(tpls);
  if (!keys.length) return null;
  const key = pick(keys, mem.tpls, rnd);
  remember(mem.tpls, key, 3);
  const set = REACT[tip === 'manav' ? 'manav' : 'market'][h.kind] || [];
  const extra = unitReacts(h, tip);
  const pool = [...set, ...extra, ...extra]; // birime uyan tepki biraz daha sık
  const react = pool.length ? pick([...new Set(pool)], mem.reacts, rnd) : '';
  if (react) remember(mem.reacts, react, 4);
  const segs = react ? [...tpls[key], S(` ${react}`, 'r')] : tpls[key];
  return { pid: h.id, segs, text: segs.map(s => s.t).join('') };
}

/* ---------- Ürün iddiası içermeyen genel sözler ---------- */

const GENERAL = {
  market: ['Listede ne kalmıştı?', 'Şuraya da bir bakayım.', 'Kasaya geçmeden bir tur daha.', 'Raflar ne kadar düzenli.', 'Aradığımı buldum sanırım.', 'Bugün işler hızlı bitsin.'],
  manav: ['Pazar havası var burada.', 'Listede ne kalmıştı?', 'Şu tezgâha da bakayım.', 'Akşama salata yapayım.', 'Her şey ne kadar renkli.'],
};

export function generalLine({ mem, tip = 'market', rnd = Math.random } = {}) {
  const list = GENERAL[tip === 'manav' ? 'manav' : 'market'];
  const t = pick(list, mem.general, rnd);
  remember(mem.general, t, 3);
  return { pid: null, segs: [S(t)], text: t };
}

/** Süse göre tebrik: [ilk, sonrakiler] (müşteriler, kasiyer) */
export const FEST_SOZ = {
  yilbasi: ['Mutlu yıllar!', 'İyi yıllar!'],
  ramazan: ['Bayramınız mübarek olsun!', 'İyi bayramlar!'],
  nisan23: ['Bayramınız kutlu olsun!', 'İyi bayramlar!'],
  ekim29: ['Bayramınız kutlu olsun!', 'İyi bayramlar!'],
};

/** Oyuncu yakından bakınca: çoğunlukla "Merhaba!"; Yılbaşında ve bayramlarda tebrik (sus: engine.sus) */
export function greetLine({ mem, sus = null }) {
  const n = mem.greet++;
  const f = FEST_SOZ[sus];
  const t = n % 3 === 2 ? 'İyi alışverişler!' : f ? f[n % 3 ? 1 : 0] : 'Merhaba!';
  return { pid: null, segs: [S(t)], text: t };
}
