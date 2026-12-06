import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  computeChangeCents,
  normalizeCartItems,
  normalizeSalePayments,
} from '../lib/sales-validation';

test('normalizeCartItems consolidates duplicate catalog items and validates free items', () => {
  const result = normalizeCartItems([
    { productId: 'prod-b', quantity: 1 },
    { productId: 'prod-a', quantity: 0.35 },
    { productId: 'prod-b', quantity: 2 },
    { name: 'Carga SUBE', unitPriceCents: 200000, quantity: 1 },
  ]);

  assert.deepEqual(result.catalogItems, [
    { productId: 'prod-a', quantity: 0.35 },
    { productId: 'prod-b', quantity: 3 },
  ]);
  assert.deepEqual(result.freeItems, [
    { name: 'Carga SUBE', unitPriceCents: 200000, quantity: 1 },
  ]);
});

test('normalizeCartItems rejects empty cart, invalid quantity, or nameless free items', () => {
  assert.throws(() => normalizeCartItems([]), /vacío/);
  assert.throws(() => normalizeCartItems([{ productId: 'p1', quantity: 0 }]), /Cantidad inválida/);
  assert.throws(
    () => normalizeCartItems([{ name: '   ', unitPriceCents: 1000, quantity: 1 }]),
    /descripción/,
  );
});

test('normalizeSalePayments supports single fallback and mixed payments with exact total check', () => {
  const single = normalizeSalePayments(3200_00, undefined, 'debit');
  assert.deepEqual(single, [{ method: 'debit', amountCents: 3200_00, reference: null }]);

  const mixed = normalizeSalePayments(3200_00, [
    { method: 'cash', amountCents: 2000_00 },
    { method: 'mercadopago', amountCents: 1200_00 },
  ]);
  assert.equal(mixed.length, 2);
  assert.equal(mixed[0].amountCents + mixed[1].amountCents, 3200_00);

  assert.throws(
    () =>
      normalizeSalePayments(3200_00, [
        { method: 'cash', amountCents: 2000_00 },
        { method: 'mercadopago', amountCents: 1000_00 },
      ]),
    /coincidir exactamente/,
  );
});

test('computeChangeCents calculates change and missing cash accurately', () => {
  assert.deepEqual(computeChangeCents(3200_00, 5000_00), {
    changeCents: 1800_00,
    missingCents: 0,
  });
  assert.deepEqual(computeChangeCents(3200_00, 2000_00), {
    changeCents: 0,
    missingCents: 1200_00,
  });
});
