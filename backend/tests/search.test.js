import test from 'node:test';
import assert from 'node:assert/strict';
import { foldTr } from '../../src/utils/turkishSearch.js';

test('foldTr handles Turkish diacritics and casing symmetrically', () => {
  assert.equal(foldTr('CAGLAR'), foldTr('çağlar'));
  assert.equal(foldTr('ÇAĞLAR GIDA').includes(foldTr('cag')), true);
  assert.equal(foldTr('CAGLAR GIDA').includes(foldTr('çağ')), true);
  assert.equal(foldTr('YÖRÜKOĞLU'), 'yorukoglu');
  assert.equal(foldTr('yorukoglu').includes(foldTr('YÖRÜK')), true);
  assert.equal(foldTr('İSTANBUL'), foldTr('istanbul'));
  assert.equal(foldTr('ISPANAK'), foldTr('ıspanak'));
  assert.equal(foldTr('ŞEKER'), foldTr('seker'));
  assert.equal(foldTr('SÜZME'), foldTr('suzme'));
  assert.equal(foldTr('âîûÂÎÛ'), 'aiuaiu');
  assert.equal(foldTr(null), '');
  assert.equal(foldTr(undefined), '');
});
