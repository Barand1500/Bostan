const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { kdvAl, kalemKdvli, siparisToplamlari } = require('../services/siparisKdv');

const loadCart = () => import(pathToFileURL(path.resolve(__dirname, '../../src/pages/customer/cart.js')).href);

// Tek satırlı (Adet) ürün: fiyat, KDV oranı, KDV dahil mi, isteğe bağlı satır iskontosu
const urun = (id, fiyat, kdvOran, kdvDahil, iskonto) => ({
  id, name: `U${id}`, inStock: true, price: fiyat, carpan: 1, unit: 'Adet', categoryIds: [], pbSembol: '₺', pbKisaAd: 'TRY', pbKur: 1,
  fiyatlar: [{
    id: id * 10, birim_id: 1, birim_adi: 'Adet', carpan: 1, fiyat, para_birimi_id: 1, sembol: '₺', kisa_ad: 'TRY', kur: 1,
    kdv_oran: kdvOran, kdv_dahil: kdvDahil, ...(iskonto ? { iskonto_tipi: 'oran', iskonto_orani: String(iskonto) } : {}),
  }],
});
const sepet = async (urunler, miktarlar) => {
  const { buildLines, summarize } = await loadCart();
  const cart = Object.fromEntries(urunler.map((p, i) => [p.id, { [p.id * 10]: miktarlar?.[i] ?? 1 }]));
  const lines = buildLines({ cart, productById: new Map(urunler.map(p => [p.id, p])), ozelFiyatlar: {}, hasFiyatTanimi: false, discount: 0, categories: [], markalar: [] });
  return { lines, sum: summarize(lines) };
};
const yakin = (a, b) => assert.ok(Math.abs(a - b) < 0.005, `${a} ≈ ${b}`);

test('Sepet: 120 TL KDV dahil + 100 TL KDV hariç (%20) → toplam 240, KDV hariç 200, KDV 40', async () => {
  const { lines, sum } = await sepet([urun(1, 120, 20, 1), urun(2, 100, 20, 0)]);
  // Satırlar kartta görünen fiyatla durur
  assert.equal(lines[0].total, 120);
  assert.equal(lines[1].total, 100);
  yakin(sum.total, 240);
  assert.equal(sum.haric, 200);
  assert.deepEqual(sum.kdv, [{ rate: 20, amount: 40 }]);
  assert.equal(sum.hasKdv, true);
});

test('Sepet: farklı oranlar ayrı satır; KDV hariç + KDV\'ler toplamı kuruşu kuruşuna verir', async () => {
  const { sum } = await sepet([urun(1, 33.33, 1, 1), urun(2, 17.77, 20, 0), urun(3, 9.99, 10, 1)], [3, 7, 11]);
  assert.deepEqual(sum.kdv.map(k => k.rate), [1, 10, 20]);
  const parcalar = Math.round((sum.haric + sum.kdv.reduce((s, k) => s + k.amount, 0)) * 100);
  assert.equal(parcalar, Math.round(sum.total * 100));
  yakin(sum.total, 33.33 * 3 + 17.77 * 7 * 1.2 + 9.99 * 11);
});

test('Sepet: KDV oranı girilmemiş ürün olduğu gibi alınır, KDV eklenmez', async () => {
  const { lines, sum } = await sepet([urun(1, 50, null, null), urun(2, 100, 20, 0)]);
  assert.equal(lines[0].kdvRate, null);
  yakin(sum.total, 170);
  assert.equal(sum.haric, 150);
  assert.deepEqual(sum.kdv, [{ rate: 20, amount: 20 }]);
  const { sum: kdvsiz } = await sepet([urun(1, 50, null, null)]);
  assert.equal(kdvsiz.hasKdv, false);
  assert.deepEqual(kdvsiz.kdv, []);
  yakin(kdvsiz.total, 50);
});

test('Sepet: indirim KDV dahil tabanda (KDV hariç 125 → %20 iskonto → 100; kazanç 30 TL KDV dahil)', async () => {
  const { lines, sum } = await sepet([urun(1, 125, 20, 0, 20)]);
  yakin(lines[0].total, 100);
  yakin(sum.listTotal, 150);
  yakin(sum.total, 120);
  yakin(sum.saving, 30);
});

test('Sipariş (backend): kdvAl istemci değerini temizler', () => {
  assert.deepEqual(kdvAl({ kdvOran: 20, kdvDahil: false }), { kdvOran: 20, kdvDahil: false });
  assert.deepEqual(kdvAl({ kdvOran: '10', kdvDahil: 0 }), { kdvOran: 10, kdvDahil: false });
  assert.deepEqual(kdvAl({ kdvOran: 1 }), { kdvOran: 1, kdvDahil: true });
  assert.deepEqual(kdvAl({ kdvOran: null, kdvDahil: true }), { kdvOran: null, kdvDahil: null });
  assert.deepEqual(kdvAl({ kdvOran: 150 }), { kdvOran: null, kdvDahil: null });
  assert.deepEqual(kdvAl({ kdvOran: 'abc' }), { kdvOran: null, kdvDahil: null });
  assert.deepEqual(kdvAl({}), { kdvOran: null, kdvDahil: null });
});

test('Sipariş (backend): dövizli KDV hariç kalem kurla çevrilir; kazanç KDV dahil', () => {
  const k = { tutar: 10, kazanc: 2, kur: 34.5, kdvOran: 20, kdvDahil: false };
  yakin(kalemKdvli(k).kdvliTutar, 12);
  const s = siparisToplamlari([k, { tutar: 120, kazanc: 0, kur: 1, kdvOran: 20, kdvDahil: true }]);
  yakin(s.toplam, 12 * 34.5 + 120);
  yakin(s.kazanc, 2 * 1.2 * 34.5);
  assert.equal(s.kdvVar, true);
  assert.deepEqual(s.kdv, [{ oran: 20, tutar: 89 }]);
  assert.equal(s.haric, 445);
});

test('Sepet ve sipariş aynı toplamı bulur (müşterinin gördüğü = kaydedilen)', async () => {
  const urunler = [urun(1, 12.5, 1, 1), urun(2, 48.9, 20, 0, 15), urun(3, 7.25, null, null), urun(4, 199, 10, 0), urun(5, 3.4, 20, 1, 5)];
  const { lines, sum } = await sepet(urunler, [4, 2, 10, 1, 25]);
  // Aynı fiyatlarla iki hesap aynı sonucu vermeli (siparişe giden fiyatın kuruşa yuvarlanması ayrı konu)
  const kalemler = lines.map(l => ({
    tutar: l.qty * l.price, kazanc: l.qty * (l.listPrice - l.price),
    kur: l.kur, ...kdvAl({ kdvOran: l.kdvRate, kdvDahil: l.kdvDahil }),
  }));
  const s = siparisToplamlari(kalemler);
  yakin(s.toplam, sum.total);
  yakin(s.kazanc, sum.saving);
  assert.equal(s.haric, sum.haric);
  assert.deepEqual(s.kdv.map(x => [x.oran, x.tutar]), sum.kdv.map(x => [x.rate, x.amount]));
});
