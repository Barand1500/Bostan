const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

async function loadModules() {
  const pricing = await import(pathToFileURL(path.resolve(__dirname, '../../src/pages/customer/pricing.js')).href);
  const cart = await import(pathToFileURL(path.resolve(__dirname, '../../src/pages/customer/cart.js')).href);
  return { ...pricing, ...cart };
}

test('Ayran tek satir Koli (carpan=20, fiyat=8): secici yok, fiyat 160 TL', async () => {
  const { computePricing, resolveActivePriceList } = await loadModules();
  const koliRow = { id: 10, birim_id: 2, birim_adi: 'Koli', carpan: 20, fiyat: 8, para_birimi_id: 1, sembol: '₺', kisa_ad: 'TRY', kur: 1 };
  const p = { id: 1, name: 'AYRAN', price: 8, carpan: 20, unit: 'Koli', fiyatlar: [koliRow], categoryIds: [], pbSembol: '₺', pbKisaAd: 'TRY', pbKur: 1 };

  const active = resolveActivePriceList(p, {}, false);
  assert.equal(active.list.length, 1);
  assert.equal(active.isCustomList, false);

  const pr = computePricing({ p, ozelFiyat: active.list[0], isCustomList: active.isCustomList, defaultList: p.fiyatlar, discount: 0 });
  assert.equal(pr.finalPrice, 160);
  assert.equal(pr.carpan, 20);
  assert.equal(pr.unitPrice, 8);
  assert.equal(pr.finalUnitPrice, 8);
  assert.equal(pr.unit, 'Koli');
});

test('Ayran cift satir Adet (x1, 8) + Koli (x20, 8): ayri sepet satirlari ve dogru toplam', async () => {
  const { buildLines, summarize } = await loadModules();
  const adetRow = { id: 11, birim_id: 1, birim_adi: 'Adet', carpan: 1, fiyat: 8, para_birimi_id: 1, sembol: '₺', kisa_ad: 'TRY', kur: 1 };
  const koliRow = { id: 12, birim_id: 2, birim_adi: 'Koli', carpan: 20, fiyat: 8, para_birimi_id: 1, sembol: '₺', kisa_ad: 'TRY', kur: 1 };
  const p = { id: 1, name: 'AYRAN', inStock: true, price: 8, carpan: 1, unit: 'Adet', fiyatlar: [adetRow, koliRow], categoryIds: [], pbSembol: '₺', pbKisaAd: 'TRY', pbKur: 1 };

  const cart = { 1: { 11: 5, 12: 2 } };
  const lines = buildLines({ cart, productById: new Map([[1, p]]), ozelFiyatlar: {}, hasFiyatTanimi: false, discount: 0, categories: [], markalar: [] });
  assert.equal(lines.length, 2);
  const adetLine = lines.find((l) => l.unit === 'Adet');
  const koliLine = lines.find((l) => l.unit === 'Koli');
  assert.equal(adetLine.price, 8);
  assert.equal(adetLine.total, 40);
  assert.equal(koliLine.price, 160);
  assert.equal(koliLine.total, 320);
  assert.equal(summarize(lines).total, 360);
});

test('Varsayilan listede %10 musteri iskontosu carpanli Koli fiyatina uygulanir (160 -> 144)', async () => {
  const { computePricing } = await loadModules();
  const koliRow = { id: 20, birim_id: 2, birim_adi: 'Koli', carpan: 20, fiyat: 8, para_birimi_id: 1, sembol: '₺', kisa_ad: 'TRY', kur: 1 };
  const p = { id: 2, name: 'AYRAN', price: 8, carpan: 20, unit: 'Koli', fiyatlar: [koliRow], categoryIds: [], pbSembol: '₺', pbKisaAd: 'TRY', pbKur: 1 };

  const pr = computePricing({ p, ozelFiyat: koliRow, isCustomList: false, defaultList: p.fiyatlar, discount: 10, categories: [], markalar: [] });
  assert.equal(pr.finalPrice, 144);
  assert.equal(pr.crossed, 160);
  assert.equal(pr.showCrossed, true);
  assert.equal(pr.badge, 10);
});

test('Bilesik iskonto "20+10" (%28) fiyatlar satirinda dogru uygulanir (160 -> 115.20)', async () => {
  const { computePricing } = await loadModules();
  const koliRow = { id: 30, birim_id: 2, birim_adi: 'Koli', carpan: 20, fiyat: 8, iskonto_tipi: 'oran', iskonto_orani: '20+10', para_birimi_id: 1, sembol: '₺', kisa_ad: 'TRY', kur: 1 };
  const p = { id: 3, name: 'AYRAN', price: 8, carpan: 20, unit: 'Koli', fiyatlar: [koliRow], categoryIds: [], pbSembol: '₺', pbKisaAd: 'TRY', pbKur: 1 };

  const pr = computePricing({ p, ozelFiyat: koliRow, isCustomList: false, defaultList: p.fiyatlar, discount: 0, categories: [], markalar: [] });
  assert.ok(Math.abs(pr.finalPrice - 115.2) < 0.001);
  assert.equal(pr.badge, 28);
  assert.equal(pr.showCrossed, true);
});

test('Ayran iskontolu (%5): birim 7.60 (ustu cizili 8.00), sepette 1 koli = 152.00 TL', async () => {
  const { computePricing, buildLines, summarize } = await loadModules();
  const koliRow = { id: 50, birim_id: 2, birim_adi: 'Koli', carpan: 20, fiyat: 8, iskonto_tipi: 'oran', iskonto_orani: '5', para_birimi_id: 1, sembol: '₺', kisa_ad: 'TRY', kur: 1 };
  const p = { id: 5, name: 'Y.O AYRAN 170 CC.', inStock: true, price: 8, carpan: 20, unit: 'Koli', fiyatlar: [koliRow], categoryIds: [], pbSembol: '₺', pbKisaAd: 'TRY', pbKur: 1 };

  const pr = computePricing({ p, ozelFiyat: koliRow, isCustomList: false, defaultList: p.fiyatlar, discount: 0, categories: [], markalar: [] });
  assert.ok(Math.abs(pr.finalUnitPrice - 7.6) < 0.001);
  assert.ok(Math.abs(pr.crossedUnitPrice - 8) < 0.001);
  assert.ok(Math.abs(pr.finalPrice - 152) < 0.001);
  assert.equal(pr.showCrossed, true);

  const lines = buildLines({ cart: { 5: { 50: 1 } }, productById: new Map([[5, p]]), ozelFiyatlar: {}, hasFiyatTanimi: false, discount: 0, categories: [], markalar: [] });
  assert.equal(lines.length, 1);
  assert.ok(Math.abs(lines[0].total - 152) < 0.001);
  assert.ok(Math.abs(summarize(lines).total - 152) < 0.001);
});

test('Ozel liste (BAYI) ayni birim+carpandaki Varsayilan fiyatla karsilastirilir', async () => {
  const { computePricing, sortPriceTL } = await loadModules();
  const defKoli = { id: 40, birim_id: 2, birim_adi: 'Koli', carpan: 20, fiyat: 8, para_birimi_id: 1, sembol: '₺', kisa_ad: 'TRY', kur: 1 };
  const bayiKoli = { id: 41, birim_id: 2, birim_adi: 'Koli', carpan: 20, fiyat: 6, para_birimi_id: 1, sembol: '₺', kisa_ad: 'TRY', kur: 1 };
  const p = { id: 4, name: 'AYRAN', price: 8, carpan: 20, unit: 'Koli', fiyatlar: [defKoli], categoryIds: [], pbSembol: '₺', pbKisaAd: 'TRY', pbKur: 1 };

  const pr = computePricing({ p, ozelFiyat: bayiKoli, isCustomList: true, defaultList: [defKoli], discount: 10, categories: [], markalar: [] });
  assert.equal(pr.finalPrice, 120);
  assert.equal(pr.crossed, 160);
  assert.equal(pr.showCrossed, true);
  assert.equal(pr.badge, 25);
  // Fiyata göre sıralama adet başı: 120 TL / 20 = 6 TL (koli toplamı adet fiyatıyla karşılaştırılmaz)
  assert.equal(sortPriceTL({ p, ozelList: [bayiKoli], isCustomList: true, defaultList: [defKoli] }), 6);
});

test('pickDefaultUnitRow ve sortPriceTL: Adet/Koli modu ve kolisiz urunde Adet fallback', async () => {
  const { pickDefaultUnitRow, sortPriceTL } = await loadModules();
  const adetRow = { id: 60, birim_id: 1, birim_adi: 'Adet', carpan: 1, fiyat: 8, para_birimi_id: 1, sembol: '₺', kisa_ad: 'TRY', kur: 1 };
  const koliRow = { id: 61, birim_id: 2, birim_adi: 'Koli', carpan: 20, fiyat: 8, iskonto_tipi: 'oran', iskonto_orani: '5', para_birimi_id: 1, sembol: '₺', kisa_ad: 'TRY', kur: 1 };

  // Iki satirli urun: birim -> Adet, koli -> Koli
  assert.equal(pickDefaultUnitRow([koliRow, adetRow], 'birim').id, 60);
  assert.equal(pickDefaultUnitRow([adetRow, koliRow], 'koli').id, 61);

  // Kolisi olmayan urun (sadece Adet veya Kg): koli modunda bile mevcut birime duser
  const kgRow = { id: 62, birim_id: 3, birim_adi: 'Kg', carpan: 1, fiyat: 63, para_birimi_id: 1, sembol: '₺', kisa_ad: 'TRY', kur: 1 };
  assert.equal(pickDefaultUnitRow([adetRow], 'koli').id, 60);
  assert.equal(pickDefaultUnitRow([kgRow], 'koli').id, 62);

  // Tek satir Koli (x20, 8 TL, %5 iskonto): gosterim modu ne olursa olsun adet basi 7.60 ile siralanir
  const ayran = { id: 6, name: 'Y.O AYRAN', price: 8, carpan: 20, unit: 'Koli', fiyatlar: [koliRow], categoryIds: [], pbSembol: '₺', pbKisaAd: 'TRY', pbKur: 1 };
  assert.ok(Math.abs(sortPriceTL({ p: ayran, ozelList: [koliRow], fiyatGosterim: 'birim' }) - 7.6) < 0.001);
  assert.ok(Math.abs(sortPriceTL({ p: ayran, ozelList: [koliRow], fiyatGosterim: 'koli' }) - 7.6) < 0.001);
});

test('Dinamik birim secimi: Paket/Poset/Koli/Adet eslesmesi ve eksik birimde Adet fallback', async () => {
  const { pickDefaultUnitRow, shouldShowUnitAsMain, sortPriceTL } = await loadModules();
  const { parseMusteriGorunum } = await import(pathToFileURL(path.resolve(__dirname, '../../src/utils/musteriGorunum.js')).href);

  const adet = { id: 70, birim_id: 1, birim_adi: 'Adet', carpan: 1, fiyat: 10, para_birimi_id: 1, sembol: '₺', kisa_ad: 'TRY', kur: 1 };
  const paket = { id: 71, birim_id: 3, birim_adi: 'Paket', carpan: 6, fiyat: 9.5, para_birimi_id: 1, sembol: '₺', kisa_ad: 'TRY', kur: 1 };
  const poset = { id: 72, birim_id: 4, birim_adi: 'Poşet', carpan: 10, fiyat: 9, para_birimi_id: 1, sembol: '₺', kisa_ad: 'TRY', kur: 1 };
  const koli = { id: 73, birim_id: 2, birim_adi: 'Koli', carpan: 20, fiyat: 8.5, para_birimi_id: 1, sembol: '₺', kisa_ad: 'TRY', kur: 1 };

  const all = [adet, paket, poset, koli];
  assert.equal(pickDefaultUnitRow(all, 'Paket').id, 71);
  assert.equal(pickDefaultUnitRow(all, 'Poşet').id, 72);
  assert.equal(pickDefaultUnitRow(all, 'poset').id, 72);
  assert.equal(pickDefaultUnitRow(all, 'Koli').id, 73);
  assert.equal(pickDefaultUnitRow(all, 'Adet').id, 70);
  assert.equal(pickDefaultUnitRow(all, 'birim').id, 70);

  // Eksik birim -> Adet fallback
  assert.equal(pickDefaultUnitRow([adet, koli], 'Paket').id, 70);
  assert.equal(pickDefaultUnitRow([koli, adet], 'Poşet').id, 70);

  // Tek satirli Paket (x6, fiyat=10): 'Paket' seciliyse 60 TL, 'Koli' veya 'birim' seciliyse birim fiyat 10 TL
  const tekPaket = { id: 7, name: 'TEST', price: 10, carpan: 6, unit: 'Paket', fiyatlar: [paket], categoryIds: [], pbSembol: '₺', pbKisaAd: 'TRY', pbKur: 1 };
  assert.equal(shouldShowUnitAsMain([paket], { unit: 'Paket', carpan: 6 }, 'Paket'), false);
  assert.equal(shouldShowUnitAsMain([paket], { unit: 'Paket', carpan: 6 }, 'Koli'), true);
  assert.equal(shouldShowUnitAsMain([paket], { unit: 'Paket', carpan: 6 }, 'birim'), true);
  // Siralama her modda adet basi: 57 TL / 6 = 9.50
  assert.ok(Math.abs(sortPriceTL({ p: tekPaket, ozelList: [paket], fiyatGosterim: 'Paket' }) - 9.5) < 0.001);
  assert.ok(Math.abs(sortPriceTL({ p: tekPaket, ozelList: [paket], fiyatGosterim: 'Koli' }) - 9.5) < 0.001);
  assert.ok(Math.abs(sortPriceTL({ p: tekPaket, ozelList: [paket], fiyatGosterim: 'birim' }) - 9.5) < 0.001);

  // parseMusteriGorunum dinamik birim adlarini korur
  assert.equal(parseMusteriGorunum({ fiyat_gosterim: 'Paket' }).fiyat_gosterim, 'Paket');
  assert.equal(parseMusteriGorunum({ fiyat_gosterim: 'Poşet' }).fiyat_gosterim, 'Poşet');
  assert.equal(parseMusteriGorunum({ fiyat_gosterim: 'koli' }).fiyat_gosterim, 'koli');
  assert.equal(parseMusteriGorunum({ fiyat_gosterim: 'birim' }).fiyat_gosterim, 'birim');
  assert.equal(parseMusteriGorunum({ fiyat_gosterim: '' }).fiyat_gosterim, 'birim');
  assert.equal(parseMusteriGorunum({ fiyat_gosterim: null }).fiyat_gosterim, 'birim');
});
