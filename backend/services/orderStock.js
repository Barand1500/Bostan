/* Siparişten otomatik stok düşümü hesaplayıcısı (saf fonksiyon — backend ve testler paylaşır) */

const round3 = (n) => Math.round(n * 1000) / 1000;

/**
 * Verilen sipariş kalemleri ve mevcut ürün satırlarına göre hangi ürünün
 * stoğunun kaçtan kaça düşeceğini ve sıfırlanınca stok dışı yapılıp yapılmayacağını hesaplar.
 * - stok_miktari NULL olan ürünlere dokunmaz.
 * - Aynı ürün farklı birimlerle (ör. 1 Koli ×20 + 3 Adet ×1) sepetteyse toplamını düşer.
 * - Stok 0'ın altına düşmez (0'da sabitlenir).
 */
function calcOrderStockDeductions(kalemler, urunRows, { zeroToOutOfStock = true } = {}) {
  const totals = new Map();
  for (const k of (kalemler || [])) {
    const uid = Number(k.urunId);
    const miktar = Number(k.miktar);
    const carpan = Number(k.carpan) > 0 ? Number(k.carpan) : 1;
    if (!uid || !(miktar > 0)) continue;
    totals.set(uid, round3((totals.get(uid) || 0) + miktar * carpan));
  }

  const out = [];
  for (const u of (urunRows || [])) {
    const dusulen = totals.get(Number(u.id));
    if (!(dusulen > 0)) continue;
    if (u.stok_miktari === null || u.stok_miktari === undefined || u.stok_miktari === '') continue;
    const eskiStok = Number(u.stok_miktari);
    if (!Number.isFinite(eskiStok)) continue;
    const yeniStok = Math.max(0, round3(eskiStok - dusulen));
    const eskiDurum = u.stok_durumu ? 1 : 0;
    const yeniDurum = yeniStok <= 0 && zeroToOutOfStock ? 0 : eskiDurum;
    out.push({
      urunId: Number(u.id),
      ad: u.urun_adi || `#${u.id}`,
      eskiStok,
      yeniStok,
      dusulen,
      eskiDurum,
      yeniDurum,
      pasifOldu: eskiDurum === 1 && yeniDurum === 0,
    });
  }
  return out;
}

/**
 * Sipariş kalemlerinin mevcut stokları aşıp aşmadığını doğrular (her zaman zorunlu).
 * - stok_miktari NULL / boş olan ürünler sınırsız sayılır (stok_durumu = 1 olduğu sürece).
 * - stok_durumu = 0 olan ürünler her durumda reddedilir.
 * - Aynı ürün farklı birimlerle (ör. 1 Koli ×20 + 3 Adet ×1) sepetteyse toplamı (miktar × carpan) kontrol edilir.
 * Dönüş: yetersiz stok ihlalleri dizisi (boşsa sipariş geçerlidir).
 */
function validateOrderStock(kalemler, urunRows) {
  const totals = new Map();
  for (const k of (kalemler || [])) {
    const uid = Number(k.urunId);
    const miktar = Number(k.miktar);
    const carpan = Number(k.carpan) > 0 ? Number(k.carpan) : 1;
    if (!uid || !(miktar > 0)) continue;
    totals.set(uid, round3((totals.get(uid) || 0) + miktar * carpan));
  }

  const byId = new Map((urunRows || []).map((u) => [Number(u.id), u]));
  const violations = [];
  for (const [uid, istenen] of totals.entries()) {
    const u = byId.get(uid);
    if (!u) continue;
    const ad = u.urun_adi || `#${uid}`;
    if (!u.stok_durumu) {
      violations.push({ urunId: uid, ad, istenen, mevcut: 0, sebep: 'stok_yok' });
      continue;
    }
    if (u.stok_miktari === null || u.stok_miktari === undefined || u.stok_miktari === '') continue;
    const mevcut = Number(u.stok_miktari);
    if (!Number.isFinite(mevcut)) continue;
    if (istenen > mevcut + 1e-9) {
      violations.push({ urunId: uid, ad, istenen, mevcut: Math.max(0, round3(mevcut)), sebep: 'yetersiz' });
    }
  }
  return violations;
}

module.exports = { calcOrderStockDeductions, validateOrderStock };
