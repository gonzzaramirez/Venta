export type VentaMpPayment = {
  saleId: string;
  saleNumber: number;
  amountCents: number;
  paidAt: Date;
  reference: string | null;
};

export type ExternalMpPayment = {
  mpPaymentId: string;
  amountCents: number;
  status: 'approved' | 'refunded' | 'charged_back' | 'rejected' | 'pending';
  paidAt: Date;
  externalReference: string | null;
  feeCents: number;
  taxWithholdingCents: number;
  netCents: number;
  moneyReleaseDate: string | null;
};

export type ReconciliationIssue = {
  kind:
    | 'missing_in_mp'
    | 'missing_in_venta'
    | 'amount_mismatch'
    | 'refunded'
    | 'charged_back'
    | 'not_approved';
  saleId?: string;
  saleNumber?: number;
  mpPaymentId?: string;
  ventaAmountCents?: number;
  mpAmountCents?: number;
  paidAt: string;
  message: string;
};

export type MpReconciliationResult = {
  status: 'matched' | 'mismatch';
  ventaTotalCents: number;
  mpTotalCents: number;
  differenceCents: number;
  matchedCount: number;
  unmatchedSaleCount: number;
  unmatchedMpCount: number;
  feeTotalCents: number;
  taxWithholdingCents: number;
  netTotalCents: number;
  issues: ReconciliationIssue[];
};

/**
 * Reconciles Mercado Pago sales recorded in Venta against external Mercado Pago payments.
 * 1. Exact 1-to-1 match via reference/externalReference (Point / QR integrated).
 * 2. Time-window (±15 min default) + amount match for manually recorded MP sales
 *    (each MP payment can only be consumed once).
 * 3. Flags missing MP payments, orphan MP charges, refunds, chargebacks, and amount mismatches.
 */
export function reconcileMpPayments(
  ventaPayments: readonly VentaMpPayment[],
  mpPayments: readonly ExternalMpPayment[],
  options: { windowMinutes?: number; tipToleranceRatio?: number } = {},
): MpReconciliationResult {
  const windowMs = (options.windowMinutes ?? 15) * 60 * 1000;
  const tipToleranceRatio = options.tipToleranceRatio ?? 0.15;

  const consumedMp = new Set<string>();
  const matchedSales = new Set<string>();
  const issues: ReconciliationIssue[] = [];

  const mpByRef = new Map<string, ExternalMpPayment>();
  for (const mp of mpPayments) {
    if (mp.externalReference) {
      mpByRef.set(mp.externalReference, mp);
    }
  }

  let matchedCount = 0;

  // Step 1: exact reference matching.
  for (const sale of ventaPayments) {
    const key = sale.reference || sale.saleId;
    const mp = mpByRef.get(key);
    if (!mp || consumedMp.has(mp.mpPaymentId)) continue;

    consumedMp.add(mp.mpPaymentId);
    matchedSales.add(sale.saleId);

    if (mp.status === 'refunded') {
      issues.push({
        kind: 'refunded',
        saleId: sale.saleId,
        saleNumber: sale.saleNumber,
        mpPaymentId: mp.mpPaymentId,
        ventaAmountCents: sale.amountCents,
        mpAmountCents: mp.amountCents,
        paidAt: mp.paidAt.toISOString(),
        message: `Venta #${sale.saleNumber} fue devuelta en Mercado Pago.`,
      });
    } else if (mp.status === 'charged_back') {
      issues.push({
        kind: 'charged_back',
        saleId: sale.saleId,
        saleNumber: sale.saleNumber,
        mpPaymentId: mp.mpPaymentId,
        ventaAmountCents: sale.amountCents,
        mpAmountCents: mp.amountCents,
        paidAt: mp.paidAt.toISOString(),
        message: `Venta #${sale.saleNumber} tiene un contracargo en Mercado Pago.`,
      });
    } else if (mp.status !== 'approved') {
      issues.push({
        kind: 'not_approved',
        saleId: sale.saleId,
        saleNumber: sale.saleNumber,
        mpPaymentId: mp.mpPaymentId,
        ventaAmountCents: sale.amountCents,
        mpAmountCents: mp.amountCents,
        paidAt: mp.paidAt.toISOString(),
        message: `Pago MP de venta #${sale.saleNumber} no aprobado (${mp.status}).`,
      });
    } else if (mp.amountCents !== sale.amountCents) {
      issues.push({
        kind: 'amount_mismatch',
        saleId: sale.saleId,
        saleNumber: sale.saleNumber,
        mpPaymentId: mp.mpPaymentId,
        ventaAmountCents: sale.amountCents,
        mpAmountCents: mp.amountCents,
        paidAt: mp.paidAt.toISOString(),
        message: `Monto distinto en venta #${sale.saleNumber}.`,
      });
    } else {
      matchedCount++;
    }
  }

  // Step 2: heuristic time-window matching for manually recorded MP sales.
  for (const sale of ventaPayments) {
    if (matchedSales.has(sale.saleId)) continue;

    const candidates = mpPayments
      .filter((mp) => {
        if (consumedMp.has(mp.mpPaymentId)) return false;
        if (mp.status !== 'approved') return false;
        const deltaMs = Math.abs(mp.paidAt.getTime() - sale.paidAt.getTime());
        if (deltaMs > windowMs) return false;
        // Exact amount or small tip above sale amount.
        const maxWithTip = Math.round(sale.amountCents * (1 + tipToleranceRatio));
        return mp.amountCents >= sale.amountCents && mp.amountCents <= maxWithTip;
      })
      .sort((a, b) => {
        const aExact = a.amountCents === sale.amountCents ? 0 : 1;
        const bExact = b.amountCents === sale.amountCents ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        return (
          Math.abs(a.paidAt.getTime() - sale.paidAt.getTime()) -
          Math.abs(b.paidAt.getTime() - sale.paidAt.getTime())
        );
      });

    const best = candidates[0];
    if (best) {
      consumedMp.add(best.mpPaymentId);
      matchedSales.add(sale.saleId);
      matchedCount++;
    } else {
      issues.push({
        kind: 'missing_in_mp',
        saleId: sale.saleId,
        saleNumber: sale.saleNumber,
        ventaAmountCents: sale.amountCents,
        paidAt: sale.paidAt.toISOString(),
        message: `Venta #${sale.saleNumber} cargada como Mercado Pago sin cobro encontrado en MP.`,
      });
    }
  }

  // Step 3: orphan approved MP charges without a matching Venta sale.
  let unmatchedMpCount = 0;
  for (const mp of mpPayments) {
    if (consumedMp.has(mp.mpPaymentId)) continue;
    if (mp.status !== 'approved') continue;
    unmatchedMpCount++;
    issues.push({
      kind: 'missing_in_venta',
      mpPaymentId: mp.mpPaymentId,
      mpAmountCents: mp.amountCents,
      paidAt: mp.paidAt.toISOString(),
      message: `Cobro en Mercado Pago (#${mp.mpPaymentId}) sin venta registrada en caja.`,
    });
  }

  const ventaTotalCents = ventaPayments.reduce((sum, p) => sum + p.amountCents, 0);
  const approvedMp = mpPayments.filter((p) => p.status === 'approved');
  const mpTotalCents = approvedMp.reduce((sum, p) => sum + p.amountCents, 0);
  const feeTotalCents = approvedMp.reduce((sum, p) => sum + p.feeCents, 0);
  const taxWithholdingCents = approvedMp.reduce((sum, p) => sum + p.taxWithholdingCents, 0);
  const netTotalCents = approvedMp.reduce((sum, p) => sum + p.netCents, 0);
  const differenceCents = mpTotalCents - ventaTotalCents;
  const unmatchedSaleCount = ventaPayments.length - matchedSales.size;

  const status = issues.length === 0 && differenceCents === 0 ? 'matched' : 'mismatch';

  return {
    status,
    ventaTotalCents,
    mpTotalCents,
    differenceCents,
    matchedCount,
    unmatchedSaleCount,
    unmatchedMpCount,
    feeTotalCents,
    taxWithholdingCents,
    netTotalCents,
    issues,
  };
}
