import assert from 'node:assert/strict';
import { test } from 'node:test';
import { userFacingErrorMessage } from '../lib/error-message';
import { centsFromInput } from '../lib/format';
import { MAX_MONEY_CENTS, fitsIntegerCents, parseMoneyCents } from '../lib/money-validation';

test('parseMoneyCents rejects amounts that overflow Postgres integer cents', () => {
  assert.throws(
    () => parseMoneyCents('222222222222'),
    /El monto es demasiado grande\. Revisá la cantidad de ceros\./,
  );
  assert.throws(() => parseMoneyCents('21474836.48'), /demasiado grande/);
  assert.equal(parseMoneyCents('21474836.47'), MAX_MONEY_CENTS);
  assert.equal(parseMoneyCents('21.474.836,47'), MAX_MONEY_CENTS);
});

test('parseMoneyCents parses Argentine formatting the same way as the UI preview', () => {
  assert.equal(parseMoneyCents('36.000'), centsFromInput('36.000'));
  assert.equal(parseMoneyCents('36.000'), 3_600_000);
  assert.equal(parseMoneyCents('1.234,56'), centsFromInput('1.234,56'));
  assert.equal(parseMoneyCents('$ 1.000,50'), 100_050);
  assert.equal(parseMoneyCents('1234.56'), 123_456);
  assert.equal(parseMoneyCents(''), 0);
});

test('parseMoneyCents validates positivity and malformed input', () => {
  assert.throws(() => parseMoneyCents('', { requirePositive: true }), /mayor a cero/);
  assert.throws(() => parseMoneyCents('0', { requirePositive: true }), /mayor a cero/);
  assert.throws(() => parseMoneyCents('-5'), /Monto inválido/);
  assert.throws(() => parseMoneyCents('abc'), /Monto inválido/);
  assert.throws(() => parseMoneyCents('1.2.3'), /Monto inválido/);
  assert.throws(() => parseMoneyCents('1e10'), /Monto inválido/);
  assert.throws(() => parseMoneyCents('99999999', { label: 'Precio de venta' }), /Precio de venta es demasiado alto/);
});

test('fitsIntegerCents guards computed totals against integer overflow', () => {
  assert.equal(fitsIntegerCents(MAX_MONEY_CENTS), true);
  assert.equal(fitsIntegerCents(-MAX_MONEY_CENTS), true);
  assert.equal(fitsIntegerCents(MAX_MONEY_CENTS + 1), false);
  assert.equal(fitsIntegerCents(1.5), false);
});

test('userFacingErrorMessage hides raw SQL and technical errors from toasts', () => {
  const fallback = 'No pudimos guardar los cambios. Revisá los datos e intentá de nuevo.';
  const drizzleError = new Error(
    'Failed query: update "cash_sessions" set "closed_at" = $1, "closing_amount_cents" = $2',
  );

  assert.equal(userFacingErrorMessage(drizzleError, fallback), fallback);
  assert.equal(userFacingErrorMessage(new Error('Monto inválido'), fallback), 'Monto inválido');
  assert.equal(userFacingErrorMessage(new Error('NEXT_REDIRECT'), fallback), fallback);
  assert.equal(userFacingErrorMessage(new Error('x'.repeat(300)), fallback), fallback);
  assert.equal(userFacingErrorMessage(null, fallback), fallback);
  assert.equal(userFacingErrorMessage('Error corto', fallback), 'Error corto');
});
