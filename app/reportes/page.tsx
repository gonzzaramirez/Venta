import { redirect } from 'next/navigation';
import { Nav } from '@/components/nav';
import { CurrencyAmount } from '@/components/pos/pos-client';
import { HaloBadge } from '@/components/ui/halo-badge';
import { HaloCard } from '@/components/ui/halo-card';
import { AnalyticsLineChart } from '@/components/ui/analytics-chart';
import { RollingNumber } from '@/components/ui/rolling-number';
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

  const dailySeries = [...byDay].reverse().map((row) => ({
    date: row.day,
    label: 'Ventas',
    value: row.totalCents / 100,
  }));

  return (
    <main className="min-h-screen bg-background px-6 py-12">
      <div className="mx-auto max-w-5xl">
        <Nav />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Reportes</h1>
          <p className="mt-1 text-sm text-muted-foreground">Lo justo para saber cómo va el comercio.</p>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <HaloCard aria-label="Ventas registradas" interactive={false} translucent={false}>
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted-foreground">Ventas registradas</p>
              <p className="text-3xl font-semibold tabular-nums text-foreground">
                <RollingNumber value={summary?.count ?? 0} />
              </p>
            </div>
          </HaloCard>
          <HaloCard aria-label="Total vendido" interactive={false} translucent={false}>
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted-foreground">Total vendido</p>
              <p className="text-3xl font-semibold tabular-nums text-foreground">
                <CurrencyAmount cents={summary?.totalCents ?? 0} />
              </p>
            </div>
          </HaloCard>
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <HaloCard aria-label="Ventas por día" interactive={false} translucent={false}>
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-foreground">Ventas por día</h2>
                <HaloBadge interactive={false} tabularNums translucent={false} variant="secondary">
                  {byDay.length}
                </HaloBadge>
              </div>
              {byDay.length === 0 ? (
                <p className="text-sm text-muted-foreground">Sin ventas todavía.</p>
              ) : (
                <AnalyticsLineChart
                  className="w-full"
                  data={dailySeries}
                  gridLines={4}
                  height={200}
                  pinnedIndices={[]}
                  valueLabel="ARS"
                />
              )}
            </div>
          </HaloCard>

          <HaloCard aria-label="Productos más vendidos" interactive={false} translucent={false}>
            <div className="flex flex-col gap-4">
              <h2 className="text-base font-semibold text-foreground">Productos más vendidos</h2>
              <ul className="divide-y divide-border text-sm">
                {topProducts.length === 0 && (
                  <li className="py-3 text-muted-foreground">Sin ventas todavía.</li>
                )}
                {topProducts.map((row) => (
                  <li key={row.name} className="flex justify-between gap-4 py-3">
                    <span className="text-muted-foreground">{row.name}</span>
                    <span className="shrink-0 font-medium tabular-nums text-foreground">
                      <CurrencyAmount cents={row.totalCents} rolling={false} />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </HaloCard>
        </div>

        <HaloCard aria-label="Stock bajo" className="mt-6" interactive={false} translucent={false}>
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-foreground">Stock bajo</h2>
              <HaloBadge interactive={false} tabularNums translucent={false} variant="secondary">
                {lowStock.length}
              </HaloBadge>
            </div>
            <ul className="divide-y divide-border text-sm">
              {lowStock.length === 0 && <li className="py-3 text-muted-foreground">Todo en orden.</li>}
              {lowStock.map((row) => (
                <li key={row.id} className="flex items-center justify-between gap-4 py-3">
                  <span className="text-muted-foreground">{row.name}</span>
                  <HaloBadge interactive={false} translucent={false} variant="destructive">
                    {row.stock} u.
                  </HaloBadge>
                </li>
              ))}
            </ul>
          </div>
        </HaloCard>
      </div>
    </main>
  );
}
