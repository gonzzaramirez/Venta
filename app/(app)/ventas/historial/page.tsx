import { desc, eq, inArray, sql } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { PageHeader } from '@/components/layout/page-header';
import { SalesHistory, type HistorySale } from '@/components/sales/sales-history';
import { withTenant } from '@/db';
import { saleItems, salePayments, sales, users } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';

export const instant = false;

export default async function SalesHistoryPage() {
  await connection();
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;

  const rows = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: sales.id,
        number: sales.number,
        soldAt: sales.soldAt,
        status: sales.status,
        discountCents: sales.discountCents,
        totalCents: sales.totalCents,
        cashier: sql<string>`coalesce(${users.name}, ${users.email})`,
        method: sql<string | null>`min(${salePayments.method})`,
      })
      .from(sales)
      .innerJoin(users, eq(sales.userId, users.id))
      .leftJoin(salePayments, sql`${salePayments.saleId} = ${sales.id}`)
      .where(sql`${sales.tenantId} = ${tenantId}`)
      .groupBy(sales.id, users.name, users.email)
      .orderBy(desc(sales.soldAt))
      .limit(500),
  );

  const ids = rows.map((row) => row.id);
  const items =
    ids.length > 0
      ? await withTenant(tenantId, (tx) =>
          tx
            .select({
              saleId: saleItems.saleId,
              name: saleItems.nameSnapshot,
              quantity: sql<number>`${saleItems.quantity}::float`,
              unitPriceCents: saleItems.unitPriceCents,
              subtotalCents: saleItems.subtotalCents,
            })
            .from(saleItems)
            .where(inArray(saleItems.saleId, ids)),
        )
      : [];

  const itemsBySale = new Map<string, HistorySale['items']>();
  for (const item of items) {
    const list = itemsBySale.get(item.saleId) ?? [];
    list.push({
      name: item.name,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      subtotalCents: item.subtotalCents,
    });
    itemsBySale.set(item.saleId, list);
  }

  const data: HistorySale[] = rows.map((row) => ({
    id: row.id,
    number: row.number,
    soldAt: row.soldAt.toISOString(),
    status: row.status,
    totalCents: row.totalCents,
    discountCents: row.discountCents,
    cashier: row.cashier,
    method: row.method,
    items: itemsBySale.get(row.id) ?? [],
  }));

  return (
    <div className="mx-auto max-w-[1160px]">
      <PageHeader
        description="Buscá por número, cajero o producto y abrí cualquier venta para ver el detalle."
        title="Ventas"
      />
      <SalesHistory sales={data} />
    </div>
  );
}
