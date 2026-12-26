import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAfipQrUrl } from '../lib/arca-rules';
import {
  argentinaDateKey,
  formatDayLabel,
  formatTime,
  shiftDateKey,
} from '../lib/format';
import { DEFAULT_TIMEZONE } from '../lib/timezone-constants';

test('argentinaDateKey y formatTime usan siempre hora de Argentina aunque sea otro día en UTC', () => {
  // 23:30 ART del 2 de diciembre = 02:30 UTC del 3 de diciembre.
  const afterNinePm = new Date('2026-12-03T02:30:00.000Z');
  assert.equal(argentinaDateKey(afterNinePm), '2026-12-02');
  assert.equal(formatTime(afterNinePm), '23:30');

  // 20:59 ART sigue siendo 2 de diciembre (23:59 UTC).
  const beforeNinePm = new Date('2026-12-02T23:59:00.000Z');
  assert.equal(argentinaDateKey(beforeNinePm), '2026-12-02');
});

test('formatDayLabel compara Hoy/Ayer según calendario argentino', () => {
  const now = new Date();
  assert.equal(formatDayLabel(now), 'Hoy');
  const yesterdayArt = shiftDateKey(argentinaDateKey(now), -1);
  const noonYesterdayArt = new Date(`${yesterdayArt}T12:00:00-03:00`);
  assert.equal(formatDayLabel(noonYesterdayArt), 'Ayer');
});

test('shiftDateKey cruza fin de mes y fin de año sin errores', () => {
  assert.equal(shiftDateKey('2026-01-01', -1), '2025-12-31');
  assert.equal(shiftDateKey('2026-12-31', 1), '2027-01-01');
});

test('QR AFIP usa fecha local argentina y preserva + y = en query string', () => {
  const issuedAt = new Date('2026-12-03T02:30:00.000Z'); // 23:30 ART del 2/12
  const url = buildAfipQrUrl({
    issuedAt,
    emitterCuit: '20-30405060-7',
    pointOfSale: 3,
    cbteTipo: 11,
    number: 7,
    totalCents: 155050,
    customerDocType: 99,
    customerDocNumber: null,
    cae: '76481234567890',
  });

  assert.equal(DEFAULT_TIMEZONE, 'America/Argentina/Buenos_Aires');
  const encoded = new URL(url).searchParams.get('p');
  assert.ok(encoded, 'el parámetro p tiene que poder leerse con URLSearchParams');
  assert.ok(!url.includes(' ') && !url.slice(url.indexOf('?p=') + 3).includes('+'), 'no debe quedar + crudo sin encodear');

  const decoded = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8'));
  assert.equal(decoded.fecha, '2026-12-02', 'la fecha fiscal del QR es la fecha argentina de emisión');
});
