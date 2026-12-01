import { and, desc, isNull, sql } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { DashboardShortcuts } from '@/components/dashboard/dashboard-shortcuts';
import { MetricCard } from '@/components/dashboard/metric-card';
import { HaloBadge } from '@/components/ui/halo-badge';
import { HaloCard, HaloCardContent, HaloCardHeader, HaloCardTitle } from '@/components/ui/halo-card';
import { AnalyticsLineChart } from '@/components/ui/analytics-chart';
import { withTenant } from '@/db';
import { cashSessions, products, sales } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';

export const instant = false;

export default async function Home() {
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;

  const [today] = await withTenant(tenantId, (tx) =>
    tx
      .select({
        count: sql<number>`count(*)::int`,
        totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::int`,
      })
      .from(sales)
      .where(sql`${sales.tenantId} = ${tenantId} and ${sales.soldAt} >= date_trunc('day', now())`),
  );

  const [lowStock] = await withTenant(tenantId, (tx) =>
    tx
      .select({ count: sql<number>`count(*)::int` })
      .from(products)
      .where(
        sql`${products.tenantId} = ${tenantId} and ${products.active} = true and ${products.stockQuantity} <= ${products.minStockQuantity}`,
      ),
  );

  const [openSession] = await withTenant(tenantId, (tx) =>
    tx
      .select({ id: cashSessions.id, openedAt: cashSessions.openedAt })
      .from(cashSessions)
      .where(and(sql`${cashSessions.tenantId} = ${tenantId}`, isNull(cashSessions.closedAt)))
      .orderBy(desc(cashSessions.openedAt))
      .limit(1),
  );

  const byDay = await withTenant(tenantId, (tx) =>
    tx
      .select({
        day: sql<string>`to_char(${sales.soldAt}, 'YYYY-MM-DD')`,
        totalCents: sql<number>`sum(${sales.totalCents})::int`,
      })
      .from(sales)
      .where(sql`${sales.tenantId} = ${tenantId}`)
      .groupBy(sql`to_char(${sales.soldAt}, 'YYYY-MM-DD')`)
      .orderBy(sql`1 desc`)
      .limit(7),
  );

  const chartData = byDay
    .slice()
    .reverse()
    .map((row) => ({ date: row.day, label: 'Ventas', value: row.totalCents / 100 }));

  return (
    <main className="min-h-screen bg-background px-6 py-12 text-foreground">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Venta</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Vender y registrar todo el flujo de caja. Nada de papel ni Excel.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {openSession ? (
              <HaloBadge live variant="secondary">Caja abierta</HaloBadge>
            ) : (
              <HaloBadge variant="destructive">Caja cerrada</HaloBadge>
            )}
          </div>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          <MetricCard label="Vendido hoy" value={(today?.totalCents ?? 0) / 100} description="Total del día" />
          <MetricCard label="Ventas hoy" value={today?.count ?? 0} kind="count" description="Registros concretados" />
          <MetricCard label="Stock bajo" value={lowStock?.count ?? 0} kind="count" description="Productos a reponer" />
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
          <HaloCard>
            <HaloCardHeader>
              <HaloCardTitle>Ventas por día</HaloCardTitle>
            </HaloCardHeader>
            <HaloCardContent>
              {chartData.length === 0 ? (
                <p className="text-sm text-muted-foreground">Todavía no hay ventas para graficar.</p>
              ) : (
                <AnalyticsLineChart data={chartData} valueLabel="ARS" />
              )}
            </HaloCardContent>
          </HaloCard>

          <HaloCard>
            <HaloCardHeader>
              <HaloCardTitle>Atajos</HaloCardTitle>
            </HaloCardHeader>
            <HaloCardContent>
              <p className="text-sm text-muted-foreground">
                Tocá una acción o usá su tecla. Vender siempre queda a un golpe.
              </p>
              <DashboardShortcuts />
            </HaloCardContent>
          </HaloCard>
        </div>
      </div>
    </main>
  );
}
