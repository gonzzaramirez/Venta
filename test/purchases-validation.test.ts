import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizePurchaseItems } from '../lib/purchases-validation';

test('normalizePurchaseItems validates, sorts and computes subtotals', () => {
  const items = normalizePurchaseItems([
    { productId: 'p2', quantity: 2.5, unitCostCents: 1000_00, batchCode: 'L-01', expiresAt: '2027-01-15' },
    { productId: 'p1', quantity: 10, unitCostCents: 500_00 },
  ]);

  assert.equal(items.length, 2);
  assert.equal(items[0].productId, 'p1');
  assert.equal(items[0].subtotalCents, 5000_00);
  assert.equal(items[1].productId, 'p2');
  assert.equal(items[1].subtotalCents, 2500_00);
  assert.equal(items[1].batchCode, 'L-01');
  assert.ok(items[1].expiresAt instanceof Date);

  assert.throws(() => normalizePurchaseItems([]), /al menos un producto/);
  assert.throws(
    () => normalizePurchaseItems([{ productId: 'p1', quantity: 0, unitCostCents: 100 }]),
    /mayor a cero/,
  );
});
