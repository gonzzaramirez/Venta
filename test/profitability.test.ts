import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeProfitability } from '../lib/profitability';

test('computeProfitability calculates gross profit, net profit and margins accurately', () => {
  const result = computeProfitability({
    revenueCents: 100_000_00,
    cogsCents: 60_000_00,
    expensesCents: 15_000_00,
  });

  assert.equal(result.grossProfitCents, 40_000_00);
  assert.equal(result.grossMarginPercent, 40);
  assert.equal(result.netProfitCents, 25_000_00);
  assert.equal(result.netMarginPercent, 25);

  const zero = computeProfitability({ revenueCents: 0, cogsCents: 0, expensesCents: 5000 });
  assert.equal(zero.grossMarginPercent, null);
  assert.equal(zero.netProfitCents, -5000);
});
