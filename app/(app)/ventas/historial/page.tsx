import { and, desc, eq, inArray } from 'drizzle-orm';
import { connection } from 'next/server';
import { PageHeader } from '@/components/layout/page-header';
import { SalesHistory, type HistorySale } from '@/components/sales/sales-history';
import { withTenant } from '@/db';
import { saleItems, salePayments, sales, users } from '@/db/schema';
import { requirePageContext } from '@/lib/auth-context';
import { hasPermission } from '@/lib/permissions';

export const instant = false;

export default async function SalesHistoryPage() {
  await connection();
  const ctx = await requirePageContext('sales:view');
  const tenantId = ctx.tenantId;
  const canCancelSales = hasPermission(ctx.role, 'sales:cancel');

  const rows = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: sales.id,
        number: sales.number,
        soldAt: sales.soldAt,
        status: sales.status,
        discountCents: sales.discountCents,
        totalCents: sales.totalCents,
        cashier: users.name,
        cashierEmail: users.email,
      })
      .from(sales)
      .innerJoin(users, eq(sales.userId, users.id))
      .where(eq(sales.tenantId, tenantId))
      .orderBy(desc(sales.soldAt))
      .limit(500),
  );

  const ids = rows.map((row) => row.id);
  const { items: itemRows, payments: paymentRows } = await withTenant(tenantId, async (tx) => {
    if (ids.length === 0) return { items: [], payments: [] };
    const [items, payments] = await Promise.all([
      tx
        .select({
          saleId: saleItems.saleId,
          name: saleItems.nameSnapshot,
          quantity: saleItems.quantity,
          unitPriceCents: saleItems.unitPriceCents,
          subtotalCents: saleItems.subtotalCents,
        })
        .from(saleItems)
        .where(and(eq(saleItems.tenantId, tenantId), inArray(saleItems.saleId, ids))),
      tx
        .select({
          saleId: salePayments.saleId,
          method: salePayments.method,
          amountCents: salePayments.amountCents,
        })
        .from(salePayments)
        .where(and(eq(salePayments.tenantId, tenantId), inArray(salePayments.saleId, ids))),
    ]);
    return { items, payments };
  });

  const itemsBySale = new Map<string, HistorySale['items']>();
  for (const item of itemRows) {
    const list = itemsBySale.get(item.saleId) ?? [];
    list.push({
      name: item.name,
      quantity: Number(item.quantity),
      unitPriceCents: item.unitPriceCents,
      subtotalCents: item.subtotalCents,
    });
    itemsBySale.set(item.saleId, list);
  }

  const paymentsBySale = new Map<string, HistorySale['payments']>();
  for (const payment of paymentRows) {
    const list = paymentsBySale.get(payment.saleId) ?? [];
    list.push({ method: payment.method, amountCents: payment.amountCents });
    paymentsBySale.set(payment.saleId, list);
  }

  const data: HistorySale[] = rows.map((row) => ({
    id: row.id,
    number: row.number,
    soldAt: new Date(row.soldAt).toISOString(),
    status: row.status,
    totalCents: row.totalCents,
    discountCents: row.discountCents,
    cashier: row.cashier ?? row.cashierEmail ?? 'Sin nombre',
    payments: paymentsBySale.get(row.id) ?? [],
    items: itemsBySale.get(row.id) ?? [],
  }));

  return (
    <div className="mx-auto max-w-[1160px]">
      <PageHeader
        description="Buscá por número, cajero o producto. Reimprimí cualquier ticket o anulá una venta desde su detalle."
        title="Ventas · Historial"
      />
      <SalesHistory canCancelSales={canCancelSales} sales={data} />
    </div>
  );
}
