import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DOC_TYPE_CUIT,
  DOC_TYPE_DNI,
  DOC_TYPE_UNIDENTIFIED,
  deriveInvoiceDocType,
  formatRecipientSummary,
  parseInvoiceRecipient,
  previewInvoiceForRecipient,
} from '../lib/invoice-recipient';

test('parseInvoiceRecipient por defecto es Consumidor Final sin documento (tipo 99)', () => {
  const recipient = parseInvoiceRecipient({});
  assert.deepEqual(recipient, {
    taxCondition: 'consumidor_final',
    docNumber: null,
    docType: DOC_TYPE_UNIDENTIFIED,
    name: null,
  });
});

test('parseInvoiceRecipient normaliza DNI (8) y CUIT (11) para Consumidor Final', () => {
  const dni = parseInvoiceRecipient({
    taxCondition: 'consumidor_final',
    docNumber: '30.123.456',
    name: '  Juan Pérez  ',
  });
  assert.equal(dni.docNumber, '30123456');
  assert.equal(dni.docType, DOC_TYPE_DNI);
  assert.equal(dni.name, 'Juan Pérez');

  const cuit = parseInvoiceRecipient({
    taxCondition: 'consumidor_final',
    docNumber: '20-12345678-9',
  });
  assert.equal(cuit.docNumber, '20123456789');
  assert.equal(cuit.docType, DOC_TYPE_CUIT);

  assert.throws(() => parseInvoiceRecipient({ docNumber: '12345' }), /8 dígitos.*11 dígitos/);
});

test('parseInvoiceRecipient exige CUIT de 11 dígitos y nombre para RI y Monotributista', () => {
  assert.throws(
    () =>
      parseInvoiceRecipient({
        taxCondition: 'responsable_inscripto',
        docNumber: '30123456',
        name: 'Empresa SA',
      }),
    /CUIT de 11 dígitos/,
  );
  assert.throws(
    () =>
      parseInvoiceRecipient({
        taxCondition: 'responsable_inscripto',
        docNumber: '30-12345678-9',
        name: '',
      }),
    /nombre o razón social/,
  );
  const ri = parseInvoiceRecipient({
    taxCondition: 'responsable_inscripto',
    docNumber: '30-12345678-9',
    name: 'Empresa SA',
  });
  assert.deepEqual(ri, {
    taxCondition: 'responsable_inscripto',
    docNumber: '30123456789',
    docType: DOC_TYPE_CUIT,
    name: 'Empresa SA',
  });

  const mono = parseInvoiceRecipient({
    taxCondition: 'monotributo',
    docNumber: '20123456789',
    name: 'Kiosco Mono',
  });
  assert.equal(mono.docType, DOC_TYPE_CUIT);
});

test('parseInvoiceRecipient permite Exento con DNI o CUIT, pero exige nombre y documento', () => {
  const exentoDni = parseInvoiceRecipient({
    taxCondition: 'exento',
    docNumber: '30123456',
    name: 'Consumidor Exento',
  });
  assert.equal(exentoDni.docType, DOC_TYPE_DNI);

  const exentoCuit = parseInvoiceRecipient({
    taxCondition: 'exento',
    docNumber: '30-12345678-9',
    name: 'Empresa Exenta',
  });
  assert.equal(exentoCuit.docType, DOC_TYPE_CUIT);

  assert.throws(
    () => parseInvoiceRecipient({ taxCondition: 'exento', name: 'Sin doc' }),
    /DNI o CUIT/,
  );
  assert.throws(
    () => parseInvoiceRecipient({ taxCondition: 'exento', docNumber: '30123456' }),
    /nombre o razón social/,
  );
});

test('una condición desconocida cae a consumidor_final y deriveInvoiceDocType ignora máscara', () => {
  const recipient = parseInvoiceRecipient({ taxCondition: 'otra', docNumber: '20-12345678-9' });
  assert.equal(recipient.taxCondition, 'consumidor_final');
  assert.equal(deriveInvoiceDocType('30-12345678-9'), DOC_TYPE_CUIT);
  assert.equal(deriveInvoiceDocType('30123456'), DOC_TYPE_DNI);
  assert.equal(deriveInvoiceDocType(null), DOC_TYPE_UNIDENTIFIED);
});

test('previewInvoiceForRecipient y formatRecipientSummary arman la vista previa del POS', () => {
  assert.equal(previewInvoiceForRecipient('responsable_inscripto', 'consumidor_final').label, 'Factura B');
  assert.equal(previewInvoiceForRecipient('responsable_inscripto', 'responsable_inscripto').label, 'Factura A');
  assert.equal(previewInvoiceForRecipient('responsable_inscripto', 'monotributo').label, 'Factura A');
  assert.equal(previewInvoiceForRecipient('responsable_inscripto', 'exento').label, 'Factura B');
  assert.equal(previewInvoiceForRecipient('monotributo', 'responsable_inscripto').label, 'Factura C');

  assert.equal(
    formatRecipientSummary({ taxCondition: 'consumidor_final', docNumber: '', name: '' }),
    'Consumidor Final',
  );
  assert.equal(
    formatRecipientSummary({
      taxCondition: 'responsable_inscripto',
      docNumber: '30-12345678-9',
      name: 'Empresa SA',
    }),
    'Responsable Inscripto · 30123456789 · Empresa SA',
  );
});
