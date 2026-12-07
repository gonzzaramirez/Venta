import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  reconcileMpPayments,
  type ExternalMpPayment,
  type VentaMpPayment,
} from '../lib/mp-reconciliation';

const t = (iso: string) => new Date(iso);

test('reconcileMpPayments matchea 1-a-1 por referencia exacta y suma comisiones/retenciones', () => {
  const venta: VentaMpPayment[] = [
    {
      saleId: 'sale-1',
      saleNumber: 101,
      amountCents: 10000,
      paidAt: t('2026-12-02T14:00:00Z'),
      reference: 'ref-101',
    },
    {
      saleId: 'sale-2',
      saleNumber: 102,
      amountCents: 25000,
      paidAt: t('2026-12-02T14:10:00Z'),
      reference: null,
    },
  ];
  const mp: ExternalMpPayment[] = [
    {
      mpPaymentId: 'mp-1',
      amountCents: 10000,
      status: 'approved',
      paidAt: t('2026-12-02T14:00:10Z'),
      externalReference: 'ref-101',
      feeCents: 360,
      taxWithholdingCents: 50,
      netCents: 9590,
      moneyReleaseDate: '2026-12-04',
    },
    {
      mpPaymentId: 'mp-2',
      amountCents: 25000,
      status: 'approved',
      paidAt: t('2026-12-02T14:10:20Z'),
      externalReference: 'sale-2',
      feeCents: 900,
      taxWithholdingCents: 125,
      netCents: 23975,
      moneyReleaseDate: '2026-12-04',
    },
  ];

  const res = reconcileMpPayments(venta, mp);
  assert.equal(res.status, 'matched');
  assert.equal(res.matchedCount, 2);
  assert.equal(res.unmatchedSaleCount, 0);
  assert.equal(res.unmatchedMpCount, 0);
  assert.equal(res.ventaTotalCents, 35000);
  assert.equal(res.mpTotalCents, 35000);
  assert.equal(res.differenceCents, 0);
  assert.equal(res.feeTotalCents, 1260);
  assert.equal(res.taxWithholdingCents, 175);
  assert.equal(res.netTotalCents, 33565);
  assert.equal(res.issues.length, 0);
});

test('reconcileMpPayments matchea ventas manuales por ventana ±15 min y consume cada cobro una sola vez', () => {
  const venta: VentaMpPayment[] = [
    {
      saleId: 's1',
      saleNumber: 1,
      amountCents: 5000,
      paidAt: t('2026-12-02T15:00:00Z'),
      reference: null,
    },
    {
      saleId: 's2',
      saleNumber: 2,
      amountCents: 5000,
      paidAt: t('2026-12-02T15:02:00Z'),
      reference: null,
    },
  ];
  // Solo hay UN cobro en MP de $50 -> una venta debe quedar missing_in_mp
  const mp: ExternalMpPayment[] = [
    {
      mpPaymentId: 'mp-only',
      amountCents: 5000,
      status: 'approved',
      paidAt: t('2026-12-02T15:00:30Z'),
      externalReference: null,
      feeCents: 180,
      taxWithholdingCents: 0,
      netCents: 4820,
      moneyReleaseDate: null,
    },
  ];

  const res = reconcileMpPayments(venta, mp);
  assert.equal(res.status, 'mismatch');
  assert.equal(res.matchedCount, 1);
  assert.equal(res.unmatchedSaleCount, 1);
  assert.equal(res.differenceCents, -5000);
  assert.equal(res.issues.length, 1);
  assert.equal(res.issues[0]?.kind, 'missing_in_mp');
  assert.equal(res.issues[0]?.saleNumber, 2);
});

test('reconcileMpPayments detecta cobros huérfanos en MP, devoluciones, contracargos y diferencias de monto', () => {
  const venta: VentaMpPayment[] = [
    {
      saleId: 's-refund',
      saleNumber: 10,
      amountCents: 8000,
      paidAt: t('2026-12-02T16:00:00Z'),
      reference: 'ref-10',
    },
    {
      saleId: 's-cb',
      saleNumber: 11,
      amountCents: 9000,
      paidAt: t('2026-12-02T16:05:00Z'),
      reference: 'ref-11',
    },
    {
      saleId: 's-diff',
      saleNumber: 12,
      amountCents: 10000,
      paidAt: t('2026-12-02T16:10:00Z'),
      reference: 'ref-12',
    },
  ];
  const mp: ExternalMpPayment[] = [
    {
      mpPaymentId: 'mp-10',
      amountCents: 8000,
      status: 'refunded',
      paidAt: t('2026-12-02T16:00:10Z'),
      externalReference: 'ref-10',
      feeCents: 0,
      taxWithholdingCents: 0,
      netCents: 0,
      moneyReleaseDate: null,
    },
    {
      mpPaymentId: 'mp-11',
      amountCents: 9000,
      status: 'charged_back',
      paidAt: t('2026-12-02T16:05:10Z'),
      externalReference: 'ref-11',
      feeCents: 0,
      taxWithholdingCents: 0,
      netCents: 0,
      moneyReleaseDate: null,
    },
    {
      mpPaymentId: 'mp-12',
      amountCents: 9500,
      status: 'approved',
      paidAt: t('2026-12-02T16:10:10Z'),
      externalReference: 'ref-12',
      feeCents: 300,
      taxWithholdingCents: 0,
      netCents: 9200,
      moneyReleaseDate: null,
    },
    {
      mpPaymentId: 'mp-orphan',
      amountCents: 4200,
      status: 'approved',
      paidAt: t('2026-12-02T16:20:00Z'),
      externalReference: null,
      feeCents: 150,
      taxWithholdingCents: 0,
      netCents: 4050,
      moneyReleaseDate: null,
    },
  ];

  const res = reconcileMpPayments(venta, mp);
  assert.equal(res.status, 'mismatch');
  assert.equal(res.unmatchedMpCount, 1);
  const kinds = res.issues.map((i) => i.kind).sort();
  assert.deepEqual(kinds, ['amount_mismatch', 'charged_back', 'missing_in_venta', 'refunded']);
});
