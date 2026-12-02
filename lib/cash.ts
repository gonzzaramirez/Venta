import { and, desc, eq, sql } from 'drizzle-orm';
import { withTenant } from '@/db';
import { cashMovements, salePayments, sales, users } from '@/db/schema';

export {
  summarizeCashSession,
  type CashMethodRow,
  type CashMovementRow,
  type CashSessionSummary,
} from '@/lib/cash-summary';

export function salesInSession(tenantId: string, sessionId: string) {
  return withTenant(tenantId, (tx) =>
    tx
      .select({
        method: salePayments.method,
        totalCents: sql<number>`sum(${salePayments.amountCents})::int`,
        count: sql<number>`count(*)::int`,
      })
      .from(salePayments)
      .innerJoin(sales, eq(salePayments.saleId, sales.id))
      .where(
        and(
          eq(sales.tenantId, tenantId),
          eq(sales.status, 'completed'),
          sql`${sales.soldAt} >= (select opened_at from cash_sessions where id = ${sessionId})`,
          sql`(
            (select closed_at from cash_sessions where id = ${sessionId}) is null
            or ${sales.soldAt} <= (select closed_at from cash_sessions where id = ${sessionId})
          )`,
        ),
      )
      .groupBy(salePayments.method),
  );
}

export function movementsInSession(tenantId: string, sessionId: string) {
  return withTenant(tenantId, (tx) =>
    tx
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
      .orderBy(desc(cashMovements.createdAt)),
  );
}
