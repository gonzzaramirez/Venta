import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { db, withTenant } from '@/db';
import { cashMovements, cashSessions, salePayments, sales, users } from '@/db/schema';

export {
  summarizeCashSession,
  type CashMethodRow,
  type CashMovementRow,
  type CashSessionSummary,
} from '@/lib/cash-summary';

import {
  summarizeCashSession,
  type CashMethodRow,
  type CashSessionSummary,
} from '@/lib/cash-summary';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

type SessionWindow = {
  id: string;
  openedAt: Date;
  closedAt?: Date | null;
};

export type CashMovementDetail = {
  id: string;
  type: 'in' | 'out';
  amountCents: number;
  reason: string;
  createdAt: Date;
  actorName: string | null;
  actorEmail: string | null;
};

/**
 * Ventas del turno agrupadas por medio:
 * - Solo ventas en estado 'completed' (las anuladas NO suman efectivo esperado).
 * - `count(distinct sale_id)` para no contar dos veces una venta con pago mixto.
 * - `sum(...)::float` para no desbordar int4 (techo $21,47M) en cierres acumulados.
 */
async function querySessionByMethod(
  tx: Tx,
  tenantId: string,
  window: SessionWindow,
): Promise<CashMethodRow[]> {
  const filters = [
    eq(sales.tenantId, tenantId),
    eq(sales.status, 'completed'),
    sql`${sales.soldAt} >= ${window.openedAt}`,
  ];
  if (window.closedAt) {
    filters.push(sql`${sales.soldAt} <= ${window.closedAt}`);
  }

  const rows = await tx
    .select({
      method: salePayments.method,
      totalCents: sql<number>`coalesce(sum(${salePayments.amountCents}), 0)::float`,
      count: sql<number>`count(distinct ${salePayments.saleId})::int`,
    })
    .from(salePayments)
    .innerJoin(sales, eq(salePayments.saleId, sales.id))
    .where(and(...filters))
    .groupBy(salePayments.method);

  return rows.map((row) => ({
    method: row.method,
    totalCents: Number(row.totalCents),
    count: Number(row.count),
  }));
}

async function querySessionMovements(
  tx: Tx,
  tenantId: string,
  sessionId: string,
): Promise<CashMovementDetail[]> {
  const rows = await tx
    .select({
      id: cashMovements.id,
      type: cashMovements.type,
      amountCents: cashMovements.amountCents,
      reason: cashMovements.reason,
      createdAt: cashMovements.createdAt,
      actorName: users.name,
      actorEmail: users.email,
    })
    .from(cashMovements)
    .leftJoin(users, eq(cashMovements.userId, users.id))
    .where(
      and(
        eq(cashMovements.tenantId, tenantId),
        eq(cashMovements.cashSessionId, sessionId),
      ),
    )
    .orderBy(desc(cashMovements.createdAt));

  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    amountCents: row.amountCents,
    reason: row.reason,
    createdAt: new Date(row.createdAt),
    actorName: row.actorName,
    actorEmail: row.actorEmail,
  }));
}

export async function salesInSession(tenantId: string, sessionId: string): Promise<CashMethodRow[]> {
  return withTenant(tenantId, async (tx) => {
    const [session] = await tx
      .select({ id: cashSessions.id, openedAt: cashSessions.openedAt, closedAt: cashSessions.closedAt })
      .from(cashSessions)
      .where(and(eq(cashSessions.tenantId, tenantId), eq(cashSessions.id, sessionId)))
      .limit(1);
    if (!session) return [];
    return querySessionByMethod(tx, tenantId, session);
  });
}

export async function movementsInSession(
  tenantId: string,
  sessionId: string,
): Promise<CashMovementDetail[]> {
  return withTenant(tenantId, (tx) => querySessionMovements(tx, tenantId, sessionId));
}

/**
 * Única fuente de verdad para el resumen de la caja abierta:
 * usada por /caja (tarjeta y preview de cierre), Topbar/Sidebar y Home para que
 * todos muestren exactamente el mismo efectivo esperado (apertura + ventas en
 * efectivo completadas + ingresos manuales - retiros/gastos de efectivo).
 */
export async function getOpenSessionOverview(tenantId: string): Promise<{
  session: { id: string; openedAt: Date; openingAmountCents: number } | null;
  byMethod: CashMethodRow[];
  movements: CashMovementDetail[];
  summary: CashSessionSummary | null;
}> {
  return withTenant(tenantId, async (tx) => {
    const [session] = await tx
      .select({
        id: cashSessions.id,
        openedAt: cashSessions.openedAt,
        openingAmountCents: cashSessions.openingAmountCents,
      })
      .from(cashSessions)
      .where(and(eq(cashSessions.tenantId, tenantId), isNull(cashSessions.closedAt)))
      .orderBy(desc(cashSessions.openedAt))
      .limit(1);

    if (!session) {
      return { session: null, byMethod: [], movements: [], summary: null };
    }

    const byMethod = await querySessionByMethod(tx, tenantId, session);
    const movements = await querySessionMovements(tx, tenantId, session.id);
    const summary = summarizeCashSession(session.openingAmountCents, byMethod, null, movements);

    return {
      session: {
        id: session.id,
        openedAt: new Date(session.openedAt),
        openingAmountCents: session.openingAmountCents,
      },
      byMethod,
      movements,
      summary,
    };
  });
}

/**
 * Mismo cálculo ejecutado dentro de la transacción de cierre, con corte exacto en `closedAt`,
 * garantizando que el esperado persistido coincide con la fórmula mostrada en pantalla.
 */
export async function computeCloseSummaryInTx(
  tx: Tx,
  tenantId: string,
  session: { id: string; openingAmountCents: number; openedAt: Date },
  closingAmountCents: number,
  closedAt: Date,
): Promise<CashSessionSummary> {
  const window: SessionWindow = { id: session.id, openedAt: session.openedAt, closedAt };
  const byMethod = await querySessionByMethod(tx, tenantId, window);
  const movements = await querySessionMovements(tx, tenantId, session.id);
  return summarizeCashSession(session.openingAmountCents, byMethod, closingAmountCents, movements);
}
