import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCarpanToPriceForm,
  blankPriceForm,
  fmtMoney,
  fmtWeight,
  formFromPriceRow,
  getBaseUnitDefaults,
  priceFormToUnitPayload,
} from '../../src/pages/products/helpers.js';

test('formFromPriceRow multiplies fiyat and adet_gr by carpan', () => {
  const row = {
    id: 1,
    birim_id: 2,
    carpan: 20,
    fiyat: 10,
    adet_gr: 170,
    para_birimi_id: 1,
    kdv_oran_id: 1,
    kdv_dahil: 1,
    iskonto_tipi: 'oran',
    iskonto_orani: '5',
    barkod: '8690931009146',
  };
  const form = formFromPriceRow(row);
  assert.equal(form.fiyat, '200');
  assert.equal(form.adet_gr, '3400');
  assert.equal(form.carpan, '20');
  assert.equal(form._refUnitPrice, 10);
  assert.equal(form._refUnitGr, 170);
  assert.equal(form._priceManual, false);
  assert.equal(form._grManual, false);
});

test('blankPriceForm + applyCarpanToPriceForm auto-multiplies from base unit', () => {
  const units = [{ id: 1, name: 'Adet' }, { id: 2, name: 'Koli' }];
  const base = getBaseUnitDefaults(
    [{ birim_id: 1, carpan: 1, fiyat: 10, adet_gr: 170, para_birimi_id: 1, kdv_oran_id: 2, kdv_dahil: 1 }],
    null
  );
  const f0 = blankPriceForm(units, base);
  assert.equal(f0.fiyat, '10');
  assert.equal(f0.adet_gr, '170');
  assert.equal(f0.kdv_oran_id, 2);
  assert.equal(f0.kdv_dahil, 1);

  const f6 = applyCarpanToPriceForm(f0, '6');
  assert.equal(f6.fiyat, '60');
  assert.equal(f6.adet_gr, '1020');

  const f20 = applyCarpanToPriceForm(f6, '20');
  assert.equal(f20.fiyat, '200');
  assert.equal(f20.adet_gr, '3400');

  // Empty carpan while typing leaves price and gramaj untouched
  const fEmpty = applyCarpanToPriceForm(f20, '');
  assert.equal(fEmpty.fiyat, '200');
  assert.equal(fEmpty.adet_gr, '3400');
});

test('manual override keeps user-entered price or weight when carpan changes', () => {
  const base = { unitPrice: 10, unitGr: 170, para_birimi_id: 1, kdv_oran_id: '', kdv_dahil: null };
  let form = blankPriceForm([{ id: 1, name: 'Adet' }], base);
  form = applyCarpanToPriceForm(form, '20');
  assert.equal(form.fiyat, '200');
  assert.equal(form.adet_gr, '3400');

  // User manually enters discounted koli price 180
  form = { ...form, fiyat: '180', _priceManual: true };
  // Carpan changes to 24 -> price stays 180, gramaj still auto-updates
  form = applyCarpanToPriceForm(form, '24');
  assert.equal(form.fiyat, '180');
  assert.equal(form.adet_gr, '4080');

  // User manually overrides gramaj -> stays fixed when carpan changes
  form = { ...form, adet_gr: '4000', _grManual: true };
  form = applyCarpanToPriceForm(form, '30');
  assert.equal(form.fiyat, '180');
  assert.equal(form.adet_gr, '4000');
});

test('priceFormToUnitPayload round-trips exact and indivisible pack values', () => {
  // Discounted koli: 180 / 20 = 9
  const koliPayload = priceFormToUnitPayload({ carpan: '20', fiyat: '180', adet_gr: '3400' });
  assert.equal(koliPayload.unitFiyat, 9);
  assert.equal(koliPayload.unitGr, 170);
  const koliReopened = formFromPriceRow({ birim_id: 2, carpan: 20, fiyat: koliPayload.unitFiyat, adet_gr: koliPayload.unitGr });
  assert.equal(koliReopened.fiyat, '180');
  assert.equal(koliReopened.adet_gr, '3400');

  // Indivisible price: 100 / 3 = 33.333333 -> 99.999999 -> 100,00 ₺
  const packPayload = priceFormToUnitPayload({ carpan: '3', fiyat: '100', adet_gr: '1000' });
  assert.equal(packPayload.unitFiyat, 33.333333);
  assert.equal(packPayload.unitGr, 333.3333);
  assert.equal(fmtMoney(packPayload.unitFiyat * 3, '₺'), '100,00 ₺');
  assert.equal(fmtWeight(packPayload.unitGr * 3), '1 kg');

  const packReopened = formFromPriceRow({ birim_id: 3, carpan: 3, fiyat: packPayload.unitFiyat, adet_gr: packPayload.unitGr });
  assert.equal(packReopened.fiyat, '100');
  assert.equal(packReopened.adet_gr, '1000');
});

test('fmtWeight rounds borderline values before kg threshold', () => {
  assert.equal(fmtWeight(999.9999), '1 kg');
  assert.equal(fmtWeight(999.4), '999,4 gr');
  assert.equal(fmtWeight(3400), '3,4 kg');
});
