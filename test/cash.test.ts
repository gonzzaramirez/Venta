import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarizeCashSession } from '../lib/cash-summary';

test('expected drawer cash counts opening cash plus cash sales only, excluding digital payments', () => {
  const summary = summarizeCashSession(
    10_000_00,
    [
      { method: 'cash', totalCents: 25_000_00, count: 4 },
      { method: 'debit', totalCents: 18_000_00, count: 2 },
      { method: 'mercadopago', totalCents: 12_500_00, count: 3 },
    ],
    35_000_00,
  );

  assert.equal(summary.cashSoldCents, 25_000_00);
  assert.equal(summary.digitalSoldCents, 30_500_00);
  assert.equal(summary.totalSoldCents, 55_500_00);
  assert.equal(summary.expectedCashCents, 35_000_00);
  assert.equal(summary.differenceCents, 0);
});

test('cash difference detects shortages and overages against expected drawer cash', () => {
  const shortage = summarizeCashSession(
    5_000_00,
    [
      { method: 'cash', totalCents: 10_000_00, count: 2 },
      { method: 'transfer', totalCents: 40_000_00, count: 1 },
    ],
    14_500_00,
  );
  assert.equal(shortage.expectedCashCents, 15_000_00);
  assert.equal(shortage.differenceCents, -500_00);

  const openSession = summarizeCashSession(5_000_00, []);
  assert.equal(openSession.expectedCashCents, 5_000_00);
  assert.equal(openSession.differenceCents, null);
});

test('cash movements (inflows and outflows) adjust expected drawer cash', () => {
  const summary = summarizeCashSession(
    10_000_00,
    [
      { method: 'cash', totalCents: 20_000_00, count: 5 },
      { method: 'debit', totalCents: 15_000_00, count: 2 },
    ],
    27_000_00,
    [
      { type: 'in', amountCents: 2_000_00 },
      { type: 'out', amountCents: 5_000_00 },
    ],
  );

  assert.equal(summary.cashInCents, 2_000_00);
  assert.equal(summary.cashOutCents, 5_000_00);
  // 10.000 + 20.000 + 2.000 - 5.000 = 27.000
  assert.equal(summary.expectedCashCents, 27_000_00);
  assert.equal(summary.differenceCents, 0);
});
