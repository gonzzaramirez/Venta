import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getStockStatus } from '../lib/stock-status';

test('getStockStatus marca rojo sin stock o en el mínimo del producto', () => {
  const out = getStockStatus({ trackStock: true, stockQuantity: '0', minStockQuantity: '4' });
  assert.equal(out.level, 'out');
  assert.equal(out.isCritical, true);
  assert.equal(out.isWarning, false);

  const low = getStockStatus({ trackStock: true, stockQuantity: '4', minStockQuantity: '4' });
  assert.equal(low.level, 'low');
  assert.equal(low.isCritical, true);
  assert.match(low.badgeText, /Quedan 4/);
});

test('getStockStatus marca amarillo entre el mínimo y el doble del mínimo', () => {
  const warn = getStockStatus({ trackStock: true, stockQuantity: '7', minStockQuantity: '4' });
  assert.equal(warn.level, 'warn');
  assert.equal(warn.isCritical, false);
  assert.equal(warn.isWarning, true);
});

test('getStockStatus deja normal por encima del doble del mínimo y respeta trackStock=false', () => {
  const ok = getStockStatus({ trackStock: true, stockQuantity: '9', minStockQuantity: '4' });
  assert.equal(ok.level, 'ok');
  assert.equal(ok.isCritical, false);
  assert.equal(ok.isWarning, false);

  const untracked = getStockStatus({
    trackStock: false,
    stockQuantity: '0',
    minStockQuantity: '5',
  });
  assert.equal(untracked.level, 'untracked');
  assert.equal(untracked.isCritical, false);
});
