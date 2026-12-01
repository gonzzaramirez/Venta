import { sql } from 'drizzle-orm';
import { withTenant } from '@/db';
import { salePayments, sales } from '@/db/schema';

export function salesInSession(tenantId: string, sessionId: string) {
  return withTenant(tenantId, (tx) =>
    tx
      .select({
        method: salePayments.method,
        totalCents: sql<number>`sum(${salePayments.amountCents})::int`,
        count: sql<number>`count(*)::int`,
      })
      .from(salePayments)
      .innerJoin(sales, sql`${salePayments.saleId} = ${sales.id}`)
      .where(
        sql`${sales.tenantId} = ${tenantId}
          and ${sales.soldAt} >= (select opened_at from cash_sessions where id = ${sessionId})
          and (
            (select closed_at from cash_sessions where id = ${sessionId}) is null
            or ${sales.soldAt} <= (select closed_at from cash_sessions where id = ${sessionId})
          )`,
      )
      .groupBy(salePayments.method),
  );
}
