import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyRounding,
  computeMarginPercent,
  computePackSaleFromMargin,
  computeSaleFromMargin,
  previewBulkPriceChange,
  previewPackBulkPriceChange,
  resolvePricingRule,
} from '../lib/pricing';

test('applyRounding handles all commercial rounding modes in ARS cents', () => {
  assert.equal(applyRounding(123456, 'none'), 123456);
  assert.equal(applyRounding(123456, 'unit'), 123500);
  assert.equal(applyRounding(123400, 'nearest_50'), 125000);
  assert.equal(applyRounding(123400, 'nearest_100'), 120000);
  assert.equal(applyRounding(126000, 'ends_90'), 129000);
  assert.equal(applyRounding(126000, 'ends_99'), 129900);
});

test('margin and sale price calculations stay consistent', () => {
  assert.equal(computeMarginPercent(1000_00, 1500_00), 50);
  assert.equal(computeMarginPercent(0, 1500_00), null);
  assert.equal(computeSaleFromMargin(1000_00, 55, 'nearest_50'), 1550_00);
});

test('previewBulkPriceChange supports keeping margin or absorbing supplier cost increases', () => {
  const sample = [
    { id: '1', name: 'Coca-Cola', categoryId: 'c1', purchasePriceCents: 1000_00, salePriceCents: 1500_00 },
  ];

  const keep = previewBulkPriceChange(sample, {
    target: 'cost',
    percent: 10,
    keepMargin: true,
    roundingMode: 'unit',
  });
  assert.equal(keep.changedCount, 1);
  assert.equal(keep.rows[0].newPurchaseCents, 1100_00);
  assert.equal(keep.rows[0].newSaleCents, 1650_00);
  assert.equal(keep.rows[0].newMarginPercent, 50);

  const absorb = previewBulkPriceChange(sample, {
    target: 'cost',
    percent: 10,
    keepMargin: false,
    roundingMode: 'unit',
  });
  assert.equal(absorb.rows[0].newPurchaseCents, 1100_00);
  assert.equal(absorb.rows[0].newSaleCents, 1500_00);
  assert.equal(absorb.rows[0].newMarginPercent, 36.4);
});

test('resolvePricingRule prioritizes supplier over category over all', () => {
  const rules = [
    { id: 'all', scopeType: 'all' as const, scopeId: null, markupPercent: 30, roundingMode: 'unit' as const, priority: 0 },
    { id: 'cat', scopeType: 'category' as const, scopeId: 'cat-1', markupPercent: 45, roundingMode: 'unit' as const, priority: 0 },
    { id: 'sup', scopeType: 'supplier' as const, scopeId: 'sup-1', markupPercent: 60, roundingMode: 'unit' as const, priority: 0 },
  ];

  assert.equal(resolvePricingRule({ categoryId: 'cat-1' }, ['sup-1'], rules)?.id, 'sup');
  assert.equal(resolvePricingRule({ categoryId: 'cat-1' }, [], rules)?.id, 'cat');
  assert.equal(resolvePricingRule({ categoryId: 'other' }, [], rules)?.id, 'all');
});

test('previewPackBulkPriceChange scales packs on sale increases and keeps them on cost-only absorb', () => {
  const packs = [
    { id: 'pack-1', productId: 'p1', unitsPerPack: 6, salePriceCents: 800_000 },
  ];
  const saleUp = previewPackBulkPriceChange(packs, {
    target: 'sale',
    percent: 20,
    keepMargin: false,
    roundingMode: 'unit',
  });
  assert.equal(saleUp.length, 1);
  assert.equal(saleUp[0].newSaleCents, 960_000);

  const keepCost = previewPackBulkPriceChange(packs, {
    target: 'cost',
    percent: 10,
    keepMargin: true,
    roundingMode: 'unit',
  });
  assert.equal(keepCost.length, 1);
  assert.equal(keepCost[0].newSaleCents, 880_000);

  const absorb = previewPackBulkPriceChange(packs, {
    target: 'cost',
    percent: 10,
    keepMargin: false,
    roundingMode: 'unit',
  });
  assert.equal(absorb.length, 0, 'absorber costo no modifica packs');
});

test('computePackSaleFromMargin aplica ganancia sobre el costo de todas las unidades del pack', () => {
  // Costo base $1.000, pack x6 cuesta $6.000 -> con 50% de ganancia el pack sale $9.000.
  assert.equal(computePackSaleFromMargin(100_000, 6, 50, 'unit'), 900_000);
});
