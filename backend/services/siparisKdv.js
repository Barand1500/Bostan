/*
 * Sipariş tutarları ve KDV. Fiyat satırının KDV'si yönetici panelinde "dahil" ya da "hariç" girilir; aynı siparişte
 * ikisi birden bulunabilir. Kalem tutarı girildiği gibi saklanır (müşterinin kartta gördüğü fiyat); sipariş toplamı
 * her kalemi KDV dahile çevirerek bulunur. Oranı bilinmeyen kalemde KDV eklenmez, tutar olduğu gibi alınır.
 * Müşteri ekranındaki sepet özeti (src/pages/customer/cart.js → summarize) aynı hesabı yapar.
 */
const r2 = (n) => Math.round(n * 100) / 100;

/** İstemciden gelen KDV bilgisini temizler: oran 0–100 değilse KDV bilinmiyor sayılır; dahil/hariç verilmemişse dahil. */
function kdvAl(k) {
  const yok = { kdvOran: null, kdvDahil: null };
  if (!k || k.kdvOran == null || k.kdvOran === '') return yok;
  const oran = Number(k.kdvOran);
  if (!Number.isFinite(oran) || oran < 0 || oran > 100) return yok;
  return { kdvOran: oran, kdvDahil: !(k.kdvDahil === false || k.kdvDahil === 0 || k.kdvDahil === '0') };
}

/** Kalemin KDV dahil ve KDV hariç karşılıkları (kalemin kendi para biriminde). */
function kalemKdvli(k) {
  const bilinir = k.kdvOran != null;
  const dahileCevir = bilinir && !k.kdvDahil ? 1 + k.kdvOran / 100 : 1;
  const haricCevir = bilinir && k.kdvDahil ? 1 / (1 + k.kdvOran / 100) : 1;
  return {
    kdvliTutar: k.tutar * dahileCevir,
    haricTutar: k.tutar * haricCevir,
    kdvliKazanc: (k.kazanc || 0) * dahileCevir,
  };
}

/**
 * Sipariş özeti, TL: toplam ve kazanç KDV dahil. kdv: oranlara göre KDV tutarları; haric: KDV hariç tutar
 * (yazılan satırlar kuruşu kuruşuna toplansın diye toplamdan yuvarlanmış KDV'ler düşülerek bulunur).
 */
function siparisToplamlari(kalemler) {
  let toplam = 0;
  let kazanc = 0;
  let kdvVar = false;
  const oranlar = new Map();
  for (const k of kalemler) {
    const kur = Number(k.kur) > 0 ? Number(k.kur) : 1;
    const { kdvliTutar, haricTutar, kdvliKazanc } = kalemKdvli(k);
    toplam += kdvliTutar * kur;
    kazanc += kdvliKazanc * kur;
    if (k.kdvOran != null) {
      kdvVar = true;
      if (k.kdvOran > 0) oranlar.set(k.kdvOran, (oranlar.get(k.kdvOran) || 0) + (kdvliTutar - haricTutar) * kur);
    }
  }
  const kdv = [...oranlar].sort((a, b) => a[0] - b[0]).map(([oran, tutar]) => ({ oran, tutar: r2(tutar) }));
  const haric = r2(r2(toplam) - kdv.reduce((s, x) => s + x.tutar, 0));
  return { toplam, kazanc, kdvVar, haric, kdv };
}

/** KDV oranı yazımı: 20 → "20", 1.5 → "1,5" */
const oranYaz = (r) => String(r2(Number(r))).replace('.', ',');

module.exports = { kdvAl, kalemKdvli, siparisToplamlari, oranYaz };
