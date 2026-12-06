import { and, desc, eq, gte, isNull, sql } from 'drizzle-orm';
import Link from 'next/link';
import { connection } from 'next/server';
import { CheckCircle2, Plus } from 'lucide-react';
import { DashboardShortcuts } from '@/components/dashboard/dashboard-shortcuts';
import { MetricCard } from '@/components/dashboard/metric-card';
import { PageHeader } from '@/components/layout/page-header';
import { AnalyticsLineChart } from '@/components/ui/analytics-chart';
import { Badge } from '@/components/ui/badge';
import { BlurFade } from '@/components/ui/blur-fade';
import { buttonVariants } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { withTenant } from '@/db';
import { cashSessions, products, sales } from '@/db/schema';
import { requirePageContext } from '@/lib/auth-context';
import { formatARS } from '@/lib/format';
import { tenantDayStartSql, tenantLocalDateSql, tenantTodayKeySql } from '@/lib/timezone';

export const instant = false;

export default async function Home() {
  await connection();
  const ctx = await requirePageContext('sales:view');
  const tenantId = ctx.tenantId;
  const tz = ctx.timezone;
  const dayStart = tenantDayStartSql(tz);
  const localDate = tenantLocalDateSql(sales.soldAt, tz);
  const todayKeyExpr = tenantTodayKeySql(tz);

  const [[today], [lowStock], [openSession], byDay, recentSales] = await Promise.all([
    withTenant(tenantId, (tx) =>
      tx
        .select({
          count: sql<number>`count(*)::int`,
          totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::int`,
          day: todayKeyExpr,
        })
        .from(sales)
        .where(
          and(
            eq(sales.tenantId, tenantId),
            eq(sales.status, 'completed'),
            gte(sales.soldAt, dayStart),
          ),
        ),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({ count: sql<number>`count(*)::int` })
        .from(products)
        .where(
          sql`${products.tenantId} = ${tenantId} and ${products.active} = true and ${products.deletedAt} is null and ${products.stockQuantity} <= ${products.minStockQuantity}`,
        ),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({ id: cashSessions.id, openedAt: cashSessions.openedAt })
        .from(cashSessions)
        .where(and(eq(cashSessions.tenantId, tenantId), isNull(cashSessions.closedAt)))
        .orderBy(desc(cashSessions.openedAt))
        .limit(1),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({
          day: localDate,
          totalCents: sql<number>`sum(${sales.totalCents})::int`,
        })
        .from(sales)
        .where(
          and(
            eq(sales.tenantId, tenantId),
            eq(sales.status, 'completed'),
            sql`${sales.soldAt} >= ${dayStart} - interval '6 days'`,
          ),
        )
        .groupBy(sql`1`),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({
          id: sales.id,
          number: sales.number,
          totalCents: sales.totalCents,
          soldAt: sales.soldAt,
          status: sales.status,
        })
        .from(sales)
        .where(eq(sales.tenantId, tenantId))
        .orderBy(desc(sales.soldAt))
        .limit(6),
    ),
  ]);

  const totalsByDay = new Map(byDay.map((row) => [row.day, row.totalCents]));
  const todayKey = today?.day ?? new Date().toISOString().slice(0, 10);
  const anchor = new Date(`${todayKey}T00:00:00Z`);
  const chartData = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(anchor);
    day.setUTCDate(day.getUTCDate() - (6 - index));
    const key = day.toISOString().slice(0, 10);
    return { date: key, label: 'Ventas', value: Math.round((totalsByDay.get(key) ?? 0) / 100) };
  });

  const todaySales = today?.count ?? 0;
  const todayCents = today?.totalCents ?? 0;
  const averageTicket = todaySales > 0 ? Math.round(todayCents / todaySales) : 0;
  const todayLabel = new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: tz,
  }).format(new Date());

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Resumen de hoy"
        description={`${todayLabel.charAt(0).toUpperCase()}${todayLabel.slice(1)} · Todo lo del día en un solo lugar.`}
        actions={
          <>
            {openSession ? (
              <Badge className="gap-1.5" variant="secondary">
                <span className="size-1.5 rounded-full bg-primary" />
                Caja abierta
              </Badge>
            ) : (
              <Badge variant="outline">Caja cerrada</Badge>
            )}
            <Link className={buttonVariants({ size: 'sm' })} href="/ventas">
              <Plus />
              Nueva venta
            </Link>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          description="Total cobrado hoy"
          featured
          kind="money"
          label="Vendido hoy"
          value={todayCents}
        />
        <MetricCard
          description="Operaciones registradas"
          kind="count"
          label="Ventas hoy"
          value={todaySales}
        />
        <MetricCard
          description="Por venta, hoy"
          kind="money"
          label="Ticket promedio"
          value={averageTicket}
        />
        <MetricCard
          description="Productos a reponer"
          kind="count"
          label="Stock bajo"
          value={lowStock?.count ?? 0}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardHeader>
            <CardTitle>Últimos 7 días</CardTitle>
            <CardDescription>Ventas cobradas por día, en pesos.</CardDescription>
          </CardHeader>
          <CardContent>
            {chartData.some((point) => point.value > 0) ? (
              <AnalyticsLineChart
                data={chartData}
                pinnedIndices={[]}
                dotColors={[
                  '#e2f6d5',
                  '#c8f5a2',
                  '#9fe870',
                  '#7bd64e',
                  '#4ea832',
                  '#163300',
                  '#054d28',
                ]}
                gradientStops={[
                  { offset: '0%', color: '#e2f6d5' },
                  { offset: '50%', color: '#9fe870' },
                  { offset: '100%', color: '#163300' },
                ]}
                height={240}
                valueLabel="ARS"
              />
            ) : (
              <div className="flex min-h-48 items-center justify-center rounded-lg border border-dashed border-border bg-muted/30 px-6 text-center">
                <p className="max-w-xs text-sm text-muted-foreground">
                  Todavía no hay ventas esta semana. La primera aparece acá.
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Atajos</CardTitle>
            <CardDescription>
              Tocá una acción o usá su tecla. Vender siempre queda a un golpe.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DashboardShortcuts role={ctx.role} />
          </CardContent>
        </Card>
      </div>

      <BlurFade inView>
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Últimas ventas</CardTitle>
            <CardDescription>Lo último que pasó por el mostrador.</CardDescription>
            <CardAction>
              <Link
                className={buttonVariants({ size: 'sm', variant: 'ghost' })}
                href="/ventas/historial"
              >
                Ver historial
              </Link>
            </CardAction>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Venta</TableHead>
                  <TableHead>Hora</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentSales.length === 0 ? (
                  <TableRow>
                    <TableCell className="h-20 text-center text-muted-foreground" colSpan={4}>
                      <span className="inline-flex items-center gap-2">
                        <CheckCircle2 className="size-4" />
                        La primera venta del día está a un clic.
                      </span>
                    </TableCell>
                  </TableRow>
                ) : (
                  recentSales.map((sale) => (
                    <TableRow key={sale.id}>
                      <TableCell className="font-mono font-medium tabular-nums">
                        #{sale.number}
                      </TableCell>
                      <TableCell className="font-mono text-muted-foreground tabular-nums">
                        {sale.soldAt.toLocaleTimeString('es-AR', {
                          hour: '2-digit',
                          minute: '2-digit',
                          timeZone: tz,
                        })}
                      </TableCell>
                      <TableCell>
                        {sale.status === 'cancelled' ? (
                          <Badge variant="destructive">Anulada</Badge>
                        ) : (
                          <Badge variant="secondary">Completada</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatARS(sale.totalCents)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </BlurFade>
    </div>
  );
}
