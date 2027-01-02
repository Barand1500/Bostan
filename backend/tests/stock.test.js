import test from 'node:test';
import assert from 'node:assert/strict';
import { getPackInfo, calcStockPackCheck, resolveStockQty } from '../../src/pages/products/helpers.js';
import { productStockLimit, unitFitsStock, maxQtyForUnit, VIRTUAL_BASE_KEY } from '../../src/pages/customer/cart.js';
import { describeUnits, pickDefaultUnit } from '../../src/pages/customer/facts.js';
import orderStock from '../services/orderStock.js';
const { calcOrderStockDeductions, validateOrderStock } = orderStock;

test('getPackInfo prefers direct carpan > 1, then fiyatlar row, else 1', () => {
  assert.deepEqual(getPackInfo(20, 'Koli', []), { carpan: 20, unit: 'Koli' });
  assert.deepEqual(
    getPackInfo(1, 'Adet', [{ carpan: 1, birim_adi: 'Adet' }, { carpan: 20, birim_adi: 'Koli' }]),
    { carpan: 20, unit: 'Koli' }
  );
  assert.deepEqual(getPackInfo(1, 'Adet', [{ carpan: 1, birim_adi: 'Adet' }]), { carpan: 1, unit: 'Adet' });
});

test('calcStockPackCheck handles exact and remainder packs', () => {
  const exact = calcStockPackCheck(200, 20, 'Koli');
  assert.equal(exact.exact, true);
  assert.equal(exact.fullPacks, 10);
  assert.equal(exact.remainder, 0);
  assert.equal(exact.summary, '10 Koli');
  assert.equal(exact.warning, null);

  const partial = calcStockPackCheck(1408, 20, 'Koli');
  assert.equal(partial.exact, false);
  assert.equal(partial.fullPacks, 70);
  assert.equal(partial.remainder, 8);
  assert.equal(partial.summary, '70 Koli + 8 Adet');
  assert.match(partial.warning, /1\.408 adet/);
  assert.match(partial.warning, /70 Koli \+ 8 Adet/);

  assert.equal(calcStockPackCheck(100, 1, 'Adet'), null);
  assert.equal(calcStockPackCheck(0, 20, 'Koli'), null);
});

test('resolveStockQty multiplies koli mode and keeps adet mode', () => {
  assert.equal(resolveStockQty('10', 'koli', 20), 200);
  assert.equal(resolveStockQty('10,5', 'koli', 20), 210);
  const check = calcStockPackCheck(resolveStockQty('10,5', 'koli', 20), 20, 'Koli');
  assert.equal(check.exact, false);
  assert.equal(check.summary, '10 Koli + 10 Adet');

  assert.equal(resolveStockQty('1408', 'adet', 20), 1408);
  assert.equal(resolveStockQty('', 'koli', 20), null);
});

test('calcOrderStockDeductions combines multi-unit lines, clamps at 0, and toggles out-of-stock', () => {
  const urunler = [
    { id: 1, urun_adi: 'AYRAN', stok_miktari: 50, stok_durumu: 1 },
    { id: 2, urun_adi: 'SÜT', stok_miktari: 10, stok_durumu: 1 },
    { id: 3, urun_adi: 'SU', stok_miktari: null, stok_durumu: 1 },
  ];
  const kalemler = [
    { urunId: 1, miktar: 2, carpan: 20 }, // 40
    { urunId: 1, miktar: 3, carpan: 1 },  // +3 = 43
    { urunId: 2, miktar: 1, carpan: 12 }, // 12 > 10 -> clamp to 0
    { urunId: 3, miktar: 5, carpan: 1 },  // null stok -> skip
  ];

  const plan = calcOrderStockDeductions(kalemler, urunler, { zeroToOutOfStock: true });
  assert.equal(plan.length, 2);
  assert.deepEqual(plan[0], {
    urunId: 1, ad: 'AYRAN', eskiStok: 50, yeniStok: 7, dusulen: 43,
    eskiDurum: 1, yeniDurum: 1, pasifOldu: false,
  });
  assert.deepEqual(plan[1], {
    urunId: 2, ad: 'SÜT', eskiStok: 10, yeniStok: 0, dusulen: 12,
    eskiDurum: 1, yeniDurum: 0, pasifOldu: true,
  });

  const keepActive = calcOrderStockDeductions(kalemler, urunler, { zeroToOutOfStock: false });
  assert.equal(keepActive[1].yeniStok, 0);
  assert.equal(keepActive[1].yeniDurum, 1);
  assert.equal(keepActive[1].pasifOldu, false);
});

test('validateOrderStock enforces mandatory cap while allowing NULL stock as unlimited', () => {
  const urunler = [
    { id: 1, urun_adi: 'YAĞ', stok_miktari: 10, stok_durumu: 1 },
    { id: 2, urun_adi: 'SU', stok_miktari: null, stok_durumu: 1 },
    { id: 3, urun_adi: 'EKMEK', stok_miktari: 50, stok_durumu: 0 },
    { id: 4, urun_adi: 'PEYNİR', stok_miktari: 24, stok_durumu: 1 },
  ];

  // NULL stok sınırsız
  assert.deepEqual(validateOrderStock([{ urunId: 2, miktar: 9999, carpan: 1 }], urunler), []);

  // Tam stok kadar sipariş geçer
  assert.deepEqual(validateOrderStock([{ urunId: 4, miktar: 1, carpan: 20 }, { urunId: 4, miktar: 4, carpan: 1 }], urunler), []);

  // Koli > stok, stokta yok ve birleşik birim aşımı reddedilir
  const bad = validateOrderStock([
    { urunId: 1, miktar: 1, carpan: 20 },
    { urunId: 3, miktar: 1, carpan: 1 },
    { urunId: 4, miktar: 1, carpan: 20 },
    { urunId: 4, miktar: 5, carpan: 1 },
  ], urunler);
  assert.equal(bad.length, 3);
  assert.deepEqual(bad[0], { urunId: 1, ad: 'YAĞ', istenen: 20, mevcut: 10, sebep: 'yetersiz' });
  assert.deepEqual(bad[1], { urunId: 3, ad: 'EKMEK', istenen: 1, mevcut: 0, sebep: 'stok_yok' });
  assert.deepEqual(bad[2], { urunId: 4, ad: 'PEYNİR', istenen: 25, mevcut: 24, sebep: 'yetersiz' });
});

test('frontend stock cap and pickDefaultUnit fallback from Koli to sub-unit (Adet/Poşet/Teneke)', () => {
  assert.equal(productStockLimit({ inStock: true, stokMiktari: null }), Infinity);
  assert.equal(productStockLimit({ inStock: false, stokMiktari: 100 }), 0);
  assert.equal(productStockLimit({ inStock: true, stokMiktari: 10 }), 10);

  const p = { inStock: true, stokMiktari: 10 };
  assert.equal(unitFitsStock(p, 20), false);
  assert.equal(unitFitsStock(p, 1), true);
  assert.equal(maxQtyForUnit({ p, unitKey: 'koli', carpan: 20 }), 0);
  assert.equal(maxQtyForUnit({ p, unitKey: 'adet', carpan: 1 }), 10);

  // Koli (×20) stoğa sığmıyorsa (stok 10), "koli" gösterim modunda bile otomatik Poşet/Adet alt birimine düşer
  const ds = [
    { idx: 0, unitName: 'Poşet', pr: { carpan: 1 }, unitFitsStock: true },
    { idx: 1, unitName: 'Koli', pr: { carpan: 20 }, unitFitsStock: false },
  ];
  assert.equal(pickDefaultUnit(ds, 'koli').unitName, 'Poşet');

  // Stok yetiyorsa Koli seçili kalır
  const dsOk = [
    { idx: 0, unitName: 'Poşet', pr: { carpan: 1 }, unitFitsStock: true },
    { idx: 1, unitName: 'Koli', pr: { carpan: 20 }, unitFitsStock: true },
  ];
  assert.equal(pickDefaultUnit(dsOk, 'koli').unitName, 'Koli');

  // Tek satırı Koli (×120) olan üründe stok 2 ise sanal Adet (×1, __adet__) üretilir ve seçilir
  const singleKoliProd = {
    id: 1807, name: 'COLORADO BARBEKU SOS', inStock: true, stokMiktari: 2, price: 430, carpan: 120, unit: 'Koli',
    fiyatlar: [{ id: 1808, birim_adi: 'Koli', carpan: 120, fiyat: 430, para_birimi_id: 1, sembol: '₺', kisa_ad: 'TRY', kur: 1 }],
  };
  const units = describeUnits({ p: singleKoliProd, ozelList: singleKoliProd.fiyatlar, gorunum: {} });
  assert.equal(units.length, 2);
  assert.equal(units[0].unitKey, VIRTUAL_BASE_KEY);
  assert.equal(units[0].unitFitsStock, true);
  assert.equal(units[0].pr.carpan, 1);
  assert.equal(units[0].pr.finalPrice, 430);
  assert.equal(units[1].unitFitsStock, false);
  assert.equal(pickDefaultUnit(units, 'koli').unitKey, VIRTUAL_BASE_KEY);
});
