import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  normalizeQuantityString,
  parseDecimalQuantity,
  quantityFromWeightInput,
} from '../lib/quantity-validation';

test('normalizeQuantityString distingue coma decimal de punto decimal en pesos', () => {
  assert.equal(normalizeQuantityString('0,350'), '0.350');
  assert.equal(normalizeQuantityString('0.350'), '0.350');
  assert.equal(normalizeQuantityString('1.250,5'), '1250.5');
  assert.equal(normalizeQuantityString(' 1,5 '), '1.5');
});

test('parseDecimalQuantity acepta coma y punto sin truncar gramos', () => {
  assert.equal(parseDecimalQuantity('0,350'), 0.35);
  assert.equal(parseDecimalQuantity('0.350'), 0.35);
  assert.equal(parseDecimalQuantity('1,5'), 1.5);
  assert.equal(parseDecimalQuantity('12.25'), 12.25);
});

test('parseDecimalQuantity rechaza basura, negativos y decimales excesivos con mensaje claro', () => {
  assert.throws(() => parseDecimalQuantity('abc'), /número válido/);
  assert.throws(() => parseDecimalQuantity(''), /número válido/);
  assert.throws(() => parseDecimalQuantity('-2'), /negativa/);
  assert.throws(() => parseDecimalQuantity('0', { requirePositive: true }), /mayor a cero/);
  assert.throws(() => parseDecimalQuantity('0,3505'), /3 decimales/);
});

test('quantityFromWeightInput en kg acepta 0,350 y 0.350 como 350 gramos, nunca 350 kilos', () => {
  assert.equal(quantityFromWeightInput('0,350', 'kg', 'kg'), 0.35);
  assert.equal(quantityFromWeightInput('0.350', 'kg', 'kg'), 0.35);
  assert.equal(quantityFromWeightInput('350', 'g', 'kg'), 0.35);
  assert.equal(quantityFromWeightInput('1000', 'g', 'kg'), 1);
  assert.equal(quantityFromWeightInput('1,5', 'kg', 'kg'), 1.5);
});

test('quantityFromWeightInput respeta productos cuya unidad base es gramo', () => {
  assert.equal(quantityFromWeightInput('250', 'g', 'gram'), 250);
  assert.equal(quantityFromWeightInput('0,25', 'kg', 'gram'), 250);
  assert.equal(quantityFromWeightInput('0,35', 'kg', 'gram'), 350);
});

test('quantityFromWeightInput para litros y rechazo de peso cero', () => {
  assert.equal(quantityFromWeightInput('0,5', 'L', 'liter'), 0.5);
  assert.throws(() => quantityFromWeightInput('0', 'kg', 'kg'), /mayor a cero/);
});
