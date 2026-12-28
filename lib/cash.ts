import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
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

export type CashMovementDetail = {
  id: string;
  type: 'in' | 'out';
  amountCents: number;
  reason: string;
  createdAt: Date;
  actorName: string | null;
  actorEmail: string | null;
};

export type OpenSessionDetail = {
  id: string;
  openedAt: Date;
  openingAmountCents: number;
  openedByName: string | null;
  openedByEmail: string | null;
};

/**
 * Ventas del turno agrupadas por medio:
 * - Se vinculan por `sales.cash_session_id` (no por rangos de horario, que sufrían carreras).
 * - Solo ventas en estado 'completed' (las anuladas NO suman efectivo esperado).
 * - `count(distinct sale_id)` para no contar dos veces una venta con pago mixto.
 * - `sum(...)::float` para no desbordar int4 (techo $21,47M) en cierres acumulados.
 */
async function querySessionByMethod(
  tx: Tx,
  tenantId: string,
  sessionId: string,
): Promise<CashMethodRow[]> {
  const rows = await tx
    .select({
      method: salePayments.method,
      totalCents: sql<number>`coalesce(sum(${salePayments.amountCents}), 0)::float`,
      count: sql<number>`count(distinct ${salePayments.saleId})::int`,
    })
    .from(salePayments)
    .innerJoin(sales, eq(salePayments.saleId, sales.id))
    .where(
      and(
        eq(sales.tenantId, tenantId),
        eq(sales.status, 'completed'),
        eq(sales.cashSessionId, sessionId),
      ),
    )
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
  return withTenant(tenantId, (tx) => querySessionByMethod(tx, tenantId, sessionId));
}

export async function movementsInSession(
  tenantId: string,
  sessionId: string,
): Promise<CashMovementDetail[]> {
  return withTenant(tenantId, (tx) => querySessionMovements(tx, tenantId, sessionId));
}

export async function hasOpenCashSession(tenantId: string): Promise<boolean> {
  return withTenant(tenantId, async (tx) => {
    const [open] = await tx
      .select({ id: cashSessions.id })
      .from(cashSessions)
      .where(and(eq(cashSessions.tenantId, tenantId), isNull(cashSessions.closedAt)))
      .limit(1);
    return Boolean(open);
  });
}

/**
 * Única fuente de verdad para el resumen de la caja abierta:
 * usada por /caja (tarjeta y preview de cierre), Topbar/Sidebar y Home para que
 * todos muestren exactamente el mismo efectivo esperado (apertura + ventas en
 * efectivo completadas + ingresos manuales - retiros/gastos de efectivo).
 */
export async function getOpenSessionOverview(tenantId: string): Promise<{
  session: OpenSessionDetail | null;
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
        openedByName: users.name,
        openedByEmail: users.email,
      })
      .from(cashSessions)
      .leftJoin(users, eq(cashSessions.userId, users.id))
      .where(and(eq(cashSessions.tenantId, tenantId), isNull(cashSessions.closedAt)))
      .orderBy(desc(cashSessions.openedAt))
      .limit(1);

    if (!session) {
      return { session: null, byMethod: [], movements: [], summary: null };
    }

    const byMethod = await querySessionByMethod(tx, tenantId, session.id);
    const movements = await querySessionMovements(tx, tenantId, session.id);
    const summary = summarizeCashSession(session.openingAmountCents, byMethod, null, movements);

    return {
      session: {
        id: session.id,
        openedAt: new Date(session.openedAt),
        openingAmountCents: session.openingAmountCents,
        openedByName: session.openedByName,
        openedByEmail: session.openedByEmail,
      },
      byMethod,
      movements,
      summary,
    };
  });
}

/**
 * Mismo cálculo ejecutado dentro de la transacción de cierre.
 * Las ventas del turno se resuelven por `cash_session_id`, garantizando que toda venta
 * que obtuvo el lock compartido antes del cierre quede incluida y ninguna posterior se cuele.
 */
export async function computeCloseSummaryInTx(
  tx: Tx,
  tenantId: string,
  session: { id: string; openingAmountCents: number },
  closingAmountCents: number,
): Promise<CashSessionSummary> {
  const byMethod = await querySessionByMethod(tx, tenantId, session.id);
  const movements = await querySessionMovements(tx, tenantId, session.id);
  return summarizeCashSession(session.openingAmountCents, byMethod, closingAmountCents, movements);
}

/**
 * Devuelve la sesión abierta bloqueando su fila (FOR UPDATE).
 * El caller debe tener tomado `pg_advisory_xact_lock(hashtext(tenantId))` para serializar
 * contra aperturas/cierres concurrentes (mismo lock que registerSale y closeCashSession).
 */
export async function lockOpenCashSessionInTx(tx: Tx, tenantId: string) {
  const [session] = await tx
    .select({
      id: cashSessions.id,
      openedAt: cashSessions.openedAt,
      openingAmountCents: cashSessions.openingAmountCents,
      closedAt: cashSessions.closedAt,
    })
    .from(cashSessions)
    .where(and(eq(cashSessions.tenantId, tenantId), isNull(cashSessions.closedAt)))
    .orderBy(desc(cashSessions.openedAt))
    .for('update')
    .limit(1);
  return session ?? null;
}

/**
 * Elimina movimientos de caja puntuales (reversa por baja de gasto o anulación de compra).
 * Si algún movimiento pertenecía a un turno ya cerrado, recalcula y actualiza el
 * `expectedCashCents`/`differenceCents` guardados para que el resumen histórico siga
 * coincidiendo exactamente con sus movimientos restantes.
 */
export async function revertCashMovementsByIdsInTx(
  tx: Tx,
  tenantId: string,
  movementIds: string[],
): Promise<{ revertedOutCents: number; removedCount: number }> {
  if (movementIds.length === 0) return { revertedOutCents: 0, removedCount: 0 };

  const movements = await tx
    .select({
      id: cashMovements.id,
      cashSessionId: cashMovements.cashSessionId,
      type: cashMovements.type,
      amountCents: cashMovements.amountCents,
    })
    .from(cashMovements)
    .where(and(eq(cashMovements.tenantId, tenantId), inArray(cashMovements.id, movementIds)))
    .for('update');

  if (movements.length === 0) return { revertedOutCents: 0, removedCount: 0 };

  const ids = movements.map((m) => m.id);
  await tx
    .delete(cashMovements)
    .where(and(eq(cashMovements.tenantId, tenantId), inArray(cashMovements.id, ids)));

  const sessionIds = [...new Set(movements.map((m) => m.cashSessionId))];
  const closedSessions = await tx
    .select({
      id: cashSessions.id,
      openingAmountCents: cashSessions.openingAmountCents,
      closingAmountCents: cashSessions.closingAmountCents,
      closedAt: cashSessions.closedAt,
    })
    .from(cashSessions)
    .where(and(eq(cashSessions.tenantId, tenantId), inArray(cashSessions.id, sessionIds)))
    .for('update');

  for (const closed of closedSessions) {
    if (!closed.closedAt || closed.closingAmountCents === null) continue;
    const summary = await computeCloseSummaryInTx(
      tx,
      tenantId,
      closed,
      closed.closingAmountCents,
    );
    await tx
      .update(cashSessions)
      .set({
        expectedCashCents: summary.expectedCashCents,
        differenceCents: summary.differenceCents,
      })
      .where(and(eq(cashSessions.id, closed.id), eq(cashSessions.tenantId, tenantId)));
  }

  return {
    revertedOutCents: movements
      .filter((m) => m.type === 'out')
      .reduce((sum, m) => sum + m.amountCents, 0),
    removedCount: movements.length,
  };
}
