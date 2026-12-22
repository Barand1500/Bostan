import test from 'node:test';
import assert from 'node:assert/strict';
import { getPackInfo, calcStockPackCheck, resolveStockQty } from '../../src/pages/products/helpers.js';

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
