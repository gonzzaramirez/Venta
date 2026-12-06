import 'server-only';
import { and, eq, sql } from 'drizzle-orm';
import { withTenant } from '@/db';
import {
  cashSessions,
  mpConnections,
  mpReconciliations,
  salePayments,
  sales,
} from '@/db/schema';
import { decryptSecret } from '@/lib/crypto';
import {
  reconcileMpPayments,
  type ExternalMpPayment,
  type VentaMpPayment,
} from '@/lib/mp-reconciliation';

async function fetchLiveMpPayments(
  accessToken: string,
  from: Date,
  to: Date,
): Promise<ExternalMpPayment[]> {
  const url = new URL('https://api.mercadopago.com/v1/payments/search');
  url.searchParams.set('range', 'date_created');
  url.searchParams.set('begin_date', from.toISOString());
  url.searchParams.set('end_date', to.toISOString());
  url.searchParams.set('limit', '100');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: controller.signal,
  });
  clearTimeout(timeout);

  if (!res.ok) {
    throw new Error(`Mercado Pago devolvió error HTTP ${res.status}`);
  }

  const data = (await res.json()) as {
    results?: Array<{
      id: number | string;
      status?: string;
      transaction_amount?: number;
      date_created?: string;
      external_reference?: string | null;
      money_release_date?: string | null;
      fee_details?: Array<{ amount?: number }>;
      charges_details?: Array<{ name?: string; amounts?: { original?: number } }>;
      transaction_details?: { net_received_amount?: number };
    }>;
  };

  return (data.results ?? []).map((p) => {
    const amountCents = Math.round((p.transaction_amount ?? 0) * 100);
    const feeCents = Math.round(
      (p.fee_details ?? []).reduce((sum, f) => sum + (f.amount ?? 0), 0) * 100,
    );
    const taxWithholdingCents = Math.round(
      (p.charges_details ?? [])
        .filter((c) => (c.name ?? '').toLowerCase().includes('tax'))
        .reduce((sum, c) => sum + (c.amounts?.original ?? 0), 0) * 100,
    );
    const netCents =
      p.transaction_details?.net_received_amount !== undefined
        ? Math.round(p.transaction_details.net_received_amount * 100)
        : Math.max(0, amountCents - feeCents - taxWithholdingCents);

    const status =
      p.status === 'approved' ||
      p.status === 'refunded' ||
      p.status === 'charged_back' ||
      p.status === 'rejected'
        ? p.status
        : 'pending';

    return {
      mpPaymentId: String(p.id),
      amountCents,
      status,
      paidAt: p.date_created ? new Date(p.date_created) : new Date(),
      externalReference: p.external_reference ?? null,
      feeCents,
      taxWithholdingCents,
      netCents,
      moneyReleaseDate: p.money_release_date ?? null,
    };
  });
}

function buildSimulatedMpPayments(ventaPayments: VentaMpPayment[]): ExternalMpPayment[] {
  return ventaPayments.map((p, index) => {
    // Typical MP Argentina Point/QR fee (~3.6%) + SIRTAC (~0.5%) for realistic net breakdown.
    const feeCents = Math.round(p.amountCents * 0.036);
    const taxWithholdingCents = Math.round(p.amountCents * 0.005);
    const netCents = Math.max(0, p.amountCents - feeCents - taxWithholdingCents);
    const release = new Date(p.paidAt.getTime() + 2 * 24 * 60 * 60 * 1000);

    return {
      mpPaymentId: `SIM-${p.saleNumber}-${index + 1}`,
      amountCents: p.amountCents,
      status: 'approved',
      paidAt: new Date(p.paidAt.getTime() + 15_000),
      externalReference: p.reference ?? p.saleId,
      feeCents,
      taxWithholdingCents,
      netCents,
      moneyReleaseDate: release.toISOString().slice(0, 10),
    };
  });
}

export async function reconcileCashSessionWithMp(input: {
  tenantId: string;
  sessionId: string;
}) {
  const { tenantId, sessionId } = input;

  return withTenant(tenantId, async (tx) => {
    const [connection] = await tx
      .select()
      .from(mpConnections)
      .where(and(eq(mpConnections.tenantId, tenantId), eq(mpConnections.active, true)))
      .limit(1);

    if (!connection) {
      throw new Error('Conectá Mercado Pago en /integraciones para conciliar la caja.');
    }

    const [session] = await tx
      .select()
      .from(cashSessions)
      .where(and(eq(cashSessions.id, sessionId), eq(cashSessions.tenantId, tenantId)))
      .limit(1);
    if (!session) throw new Error('Turno de caja no encontrado');

    const rangeEnd = session.closedAt ?? new Date();
    const mpSales = await tx
      .select({
        saleId: sales.id,
        saleNumber: sales.number,
        amountCents: salePayments.amountCents,
        paidAt: salePayments.paidAt,
        reference: salePayments.reference,
      })
      .from(salePayments)
      .innerJoin(sales, eq(salePayments.saleId, sales.id))
      .where(
        and(
          eq(sales.tenantId, tenantId),
          eq(sales.status, 'completed'),
          eq(salePayments.method, 'mercadopago'),
          sql`${sales.soldAt} >= ${session.openedAt}`,
          sql`${sales.soldAt} <= ${rangeEnd}`,
        ),
      );

    let externalPayments: ExternalMpPayment[];
    if (connection.mode === 'live' && connection.accessTokenEncrypted) {
      const token = decryptSecret(connection.accessTokenEncrypted);
      const from = new Date(session.openedAt.getTime() - 15 * 60 * 1000);
      const to = new Date(rangeEnd.getTime() + 15 * 60 * 1000);
      externalPayments = await fetchLiveMpPayments(token, from, to);
    } else {
      externalPayments = buildSimulatedMpPayments(mpSales);
    }

    const result = reconcileMpPayments(mpSales, externalPayments);
    const now = new Date();

    const [saved] = await tx
      .insert(mpReconciliations)
      .values({
        tenantId,
        cashSessionId: session.id,
        status: result.status,
        ventaTotalCents: result.ventaTotalCents,
        mpTotalCents: result.mpTotalCents,
        differenceCents: result.differenceCents,
        matchedCount: result.matchedCount,
        unmatchedSaleCount: result.unmatchedSaleCount,
        unmatchedMpCount: result.unmatchedMpCount,
        feeTotalCents: result.feeTotalCents,
        taxWithholdingCents: result.taxWithholdingCents,
        netTotalCents: result.netTotalCents,
        details: { issues: result.issues, mode: connection.mode },
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [mpReconciliations.tenantId, mpReconciliations.cashSessionId],
        set: {
          status: result.status,
          ventaTotalCents: result.ventaTotalCents,
          mpTotalCents: result.mpTotalCents,
          differenceCents: result.differenceCents,
          matchedCount: result.matchedCount,
          unmatchedSaleCount: result.unmatchedSaleCount,
          unmatchedMpCount: result.unmatchedMpCount,
          feeTotalCents: result.feeTotalCents,
          taxWithholdingCents: result.taxWithholdingCents,
          netTotalCents: result.netTotalCents,
          details: { issues: result.issues, mode: connection.mode },
          updatedAt: now,
        },
      })
      .returning();

    return saved;
  });
}
