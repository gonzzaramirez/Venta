import { redirect } from 'next/navigation';
import { Nav } from '@/components/nav';
import { sql } from 'drizzle-orm';
import { withTenant } from '@/db';
import { products, saleItems, sales } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';

export const instant = false;

export default async function ReportsPage() {
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;

  const [summary] = await withTenant(tenantId, (tx) =>
    tx
      .select({
        count: sql<number>`count(*)::int`,
        totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::int`,
      })
      .from(sales)
      .where(sql`${sales.tenantId} = ${tenantId}`),
  );

  const byDay = await withTenant(tenantId, (tx) =>
    tx
      .select({
        day: sql<string>`to_char(${sales.soldAt}, 'YYYY-MM-DD')`,
        count: sql<number>`count(*)::int`,
        totalCents: sql<number>`sum(${sales.totalCents})::int`,
      })
      .from(sales)
      .where(sql`${sales.tenantId} = ${tenantId}`)
      .groupBy(sql`to_char(${sales.soldAt}, 'YYYY-MM-DD')`)
      .orderBy(sql`1 desc`)
      .limit(10),
  );

  const topProducts = await withTenant(tenantId, (tx) =>
    tx
      .select({
        name: saleItems.nameSnapshot,
        units: sql<number>`sum(${saleItems.quantity})::int`,
        totalCents: sql<number>`sum(${saleItems.subtotalCents})::int`,
      })
      .from(saleItems)
      .where(sql`${saleItems.tenantId} = ${tenantId}`)
      .groupBy(saleItems.nameSnapshot)
      .orderBy(sql`3 desc`)
      .limit(5),
  );

  const lowStock = await withTenant(tenantId, (tx) =>
    tx
      .select({ id: products.id, name: products.name, stock: products.stockQuantity })
      .from(products)
      .where(sql`${products.tenantId} = ${tenantId} and ${products.stockQuantity} <= ${products.minStockQuantity} and ${products.active} = true`)
      .limit(10),
  );

  return (
    <main className="min-h-screen bg-neutral-50 px-6 py-12">
      <div className="mx-auto max-w-5xl">
        <Nav />
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">Reportes</h1>
        <p className="mt-1 text-sm text-neutral-600">Lo justo para saber cómo va el comercio.</p>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-neutral-200 bg-white p-6 shadow-sm">
            <p className="text-sm text-neutral-600">Ventas registradas</p>
            <p className="mt-2 text-3xl font-semibold text-neutral-900">{summary?.count ?? 0}</p>
          </div>
          <div className="rounded-xl border border-neutral-200 bg-white p-6 shadow-sm">
            <p className="text-sm text-neutral-600">Total vendido</p>
            <p className="mt-2 text-3xl font-semibold text-neutral-900">
              ${((summary?.totalCents ?? 0) / 100).toFixed(2)}
            </p>
          </div>
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-neutral-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-neutral-900">Ventas por día</h2>
            <ul className="mt-4 divide-y divide-neutral-100 text-sm">
              {byDay.length === 0 && <li className="py-4 text-neutral-500">Sin ventas todavía.</li>}
              {byDay.map((row) => (
                <li key={row.day} className="flex justify-between py-3">
                  <span className="text-neutral-700">{row.day}</span>
                  <span className="font-medium text-neutral-900">${(row.totalCents / 100).toFixed(2)}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-xl border border-neutral-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-neutral-900">Productos más vendidos</h2>
            <ul className="mt-4 divide-y divide-neutral-100 text-sm">
              {topProducts.length === 0 && <li className="py-4 text-neutral-500">Sin ventas todavía.</li>}
              {topProducts.map((row) => (
                <li key={row.name} className="flex justify-between py-3">
                  <span className="text-neutral-700">{row.name}</span>
                  <span className="font-medium text-neutral-900">${(row.totalCents / 100).toFixed(2)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <section className="mt-6 rounded-xl border border-neutral-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-neutral-900">Stock bajo</h2>
          <ul className="mt-4 divide-y divide-neutral-100 text-sm">
            {lowStock.length === 0 && <li className="py-4 text-neutral-500">Todo en orden.</li>}
            {lowStock.map((row) => (
              <li key={row.id} className="flex justify-between py-3">
                <span className="text-neutral-700">{row.name}</span>
                <span className="font-medium text-neutral-900">{row.stock}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
