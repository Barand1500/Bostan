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
  assert.equal(sortPriceTL({ p, ozelList: [bayiKoli], isCustomList: true, defaultList: [defKoli] }), 120);
});
