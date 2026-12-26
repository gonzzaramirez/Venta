import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildAfipQrUrl,
  formatInvoiceNumber,
  normalizeCuit,
  resolveCreditNoteType,
  resolveInvoiceType,
  splitVatFromTotal,
} from '../lib/arca-rules';

test('resolveInvoiceType aplica reglas ARCA para Monotributo y Responsable Inscripto', () => {
  assert.deepEqual(resolveInvoiceType('monotributo', 'consumidor_final'), {
    invoiceType: 'C',
    cbteTipo: 11,
  });
  assert.deepEqual(resolveInvoiceType('monotributo', 'responsable_inscripto'), {
    invoiceType: 'C',
    cbteTipo: 11,
  });
  assert.deepEqual(resolveInvoiceType('responsable_inscripto', 'responsable_inscripto'), {
    invoiceType: 'A',
    cbteTipo: 1,
  });
  // Ley 27.618: RI emite Factura A a Monotributista
  assert.deepEqual(resolveInvoiceType('responsable_inscripto', 'monotributo'), {
    invoiceType: 'A',
    cbteTipo: 1,
  });
  assert.deepEqual(resolveInvoiceType('responsable_inscripto', 'consumidor_final'), {
    invoiceType: 'B',
    cbteTipo: 6,
  });
  assert.deepEqual(resolveInvoiceType('responsable_inscripto', 'exento'), {
    invoiceType: 'B',
    cbteTipo: 6,
  });
});

test('resolveCreditNoteType mapea Factura A/B/C a NC_A/NC_B/NC_C', () => {
  assert.deepEqual(resolveCreditNoteType('A'), { invoiceType: 'NC_A', cbteTipo: 3 });
  assert.deepEqual(resolveCreditNoteType('B'), { invoiceType: 'NC_B', cbteTipo: 8 });
  assert.deepEqual(resolveCreditNoteType('C'), { invoiceType: 'NC_C', cbteTipo: 13 });
});

test('splitVatFromTotal discrimina IVA 21% en A/B y mantiene neto=total en C', () => {
  // $121,00 -> neto $100,00 + IVA $21,00
  assert.deepEqual(splitVatFromTotal(12100, 'A'), { netCents: 10000, vatCents: 2100 });
  assert.deepEqual(splitVatFromTotal(12100, 'B'), { netCents: 10000, vatCents: 2100 });
  assert.deepEqual(splitVatFromTotal(12100, 'NC_A'), { netCents: 10000, vatCents: 2100 });
  // Factura C / NC_C no discrimina IVA
  assert.deepEqual(splitVatFromTotal(12100, 'C'), { netCents: 12100, vatCents: 0 });
  assert.deepEqual(splitVatFromTotal(12100, 'NC_C'), { netCents: 12100, vatCents: 0 });
  // Preservación de centavos exactos
  const split = splitVatFromTotal(9999, 'B');
  assert.equal(split.netCents + split.vatCents, 9999);
});

test('formatInvoiceNumber y normalizeCuit formatean según estándar ARCA', () => {
  assert.equal(formatInvoiceNumber(1, 42), '0001-00000042');
  assert.equal(formatInvoiceNumber(12, 12345678), '0012-12345678');
  assert.equal(normalizeCuit('20-30405060-7'), '20304050607');
});

test('buildAfipQrUrl genera payload base64 conforme a RG 4892/2020', () => {
  const url = buildAfipQrUrl({
    issuedAt: new Date('2026-12-02T15:30:00Z'),
    emitterCuit: '20-30405060-7',
    pointOfSale: 3,
    cbteTipo: 11,
    number: 7,
    totalCents: 155050,
    customerDocType: 99,
    customerDocNumber: null,
    cae: '76481234567890',
  });

  assert.ok(url.startsWith('https://www.afip.gob.ar/fe/qr/?p='));
  const encoded = new URL(url).searchParams.get('p');
  assert.ok(encoded);
  const decoded = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8'));

  assert.equal(decoded.ver, 1);
  assert.equal(decoded.fecha, '2026-12-02');
  assert.equal(decoded.cuit, 20304050607);
  assert.equal(decoded.ptoVta, 3);
  assert.equal(decoded.tipoCmp, 11);
  assert.equal(decoded.nroCmp, 7);
  assert.equal(decoded.importe, 1550.5);
  assert.equal(decoded.moneda, 'PES');
  assert.equal(decoded.tipoCodAut, 'E');
  assert.equal(decoded.codAut, 76481234567890);
});
