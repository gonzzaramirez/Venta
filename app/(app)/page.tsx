import Link from 'next/link';
import { connection } from 'next/server';
import { ArrowDownRight, ArrowRight, ArrowUpRight, CircleAlert, Info, Sparkles, Wallet } from 'lucide-react';
import { TrendChart } from '@/components/charts/trend-chart';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { MethodChip, StockCell } from '@/components/ui/data';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { withTenant } from '@/db';
import { salePayments, sales } from '@/db/schema';
import { requirePageContext } from '@/lib/auth-context';
import { formatARS, formatDelta, formatTime } from '@/lib/format';
import { buildInsights, getSnapshot } from '@/lib/insights';
import { hasPermission } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import { desc, sql } from 'drizzle-orm';

export const instant = false;

export default async function Home() {
  await connection();
  const ctx = await requirePageContext('sales:view');
  const tenantId = ctx.tenantId;
  const canViewExpected = hasPermission(ctx.role, 'cash:view_expected');
  const canViewReports = hasPermission(ctx.role, 'reports:view');

  const snapshot = await getSnapshot(tenantId, ctx.timezone);
  const insights = buildInsights(snapshot, { canViewCashExpected: canViewExpected });
  const delta = formatDelta(snapshot.today.totalCents, snapshot.yesterday.totalCents);
  const periodTotal = snapshot.last14.reduce((sum, day) => sum + day.value, 0);
  const activeDays = snapshot.last14.filter((day) => day.value > 0).length || 1;
  const dailyAverage = Math.round(periodTotal / activeDays);

  const recent = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: sales.id,
        number: sales.number,
        totalCents: sales.totalCents,
        soldAt: sales.soldAt,
        status: sales.status,
        method: sql<string | null>`min(${salePayments.method})`,
      })
      .from(sales)
      .leftJoin(salePayments, sql`${salePayments.saleId} = ${sales.id}`)
      .where(sql`${sales.tenantId} = ${tenantId}`)
      .groupBy(sales.id)
      .orderBy(desc(sales.soldAt))
      .limit(7),
  );

  const todayLabel = new Intl.DateTimeFormat('es-AR', {
    timeZone: ctx.timezone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  return (
    <div>
      <PageHeader
        description={`${todayLabel.charAt(0).toUpperCase()}${todayLabel.slice(1)} · Todo lo que pasó en el local, sin abrir una planilla.`}
        meta={
          <>
            <Badge variant={snapshot.session ? 'ok' : 'neutral'}>
              <span
                className={cn(
                  'size-1.5 rounded-full',
                  snapshot.session ? 'bg-[#5fbf35]' : 'bg-muted-foreground/50',
                )}
              />
              {snapshot.session ? 'Caja abierta' : 'Caja cerrada'}
            </Badge>
            {snapshot.lowStock.length > 0 ? (
              <Badge variant="warn">{snapshot.lowStock.length} para reponer</Badge>
            ) : null}
          </>
        }
        actions={
          canViewReports ? (
            <Link className={buttonVariants({ variant: 'outline', size: 'sm' })} href="/reportes">
              Ver reportes
              <ArrowRight className="size-3.5" />
            </Link>
          ) : undefined
        }
        title="Hoy"
      />

      {/* Instrumento: el número que manda, con comparación. */}
      <section className="relative overflow-hidden rounded-3xl bg-forest-deep text-paper">
        <div className="grid gap-8 p-6 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr] lg:gap-0 lg:p-0">
          <div className="lg:p-7">
            <p className="text-[11.5px] font-medium tracking-[0.04em] text-paper/50">Vendido hoy</p>
            <div className="mt-2 flex flex-wrap items-end gap-3">
              <p className="display nums text-[40px] leading-none font-bold text-lime-voltage sm:text-[48px]">
                {formatARS(snapshot.today.totalCents)}
              </p>
              {delta.pct !== null ? (
                <span
                  className={cn(
                    'mb-1 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11.5px] font-medium',
                    delta.direction === 'up'
                      ? 'bg-lime-voltage/15 text-lime-voltage'
                      : delta.direction === 'down'
                        ? 'bg-[#ffb0a8]/12 text-[#ffb0a8]'
                        : 'bg-white/10 text-paper/70',
                  )}
                >
                  {delta.direction === 'up' ? (
                    <ArrowUpRight className="size-3" />
                  ) : delta.direction === 'down' ? (
                    <ArrowDownRight className="size-3" />
                  ) : null}
                  {Math.abs(delta.pct)}%
                </span>
              ) : null}
            </div>
            <p className="mt-1.5 text-[12px] text-paper/45">
              {delta.pct !== null
                ? `vs. ayer (${formatARS(snapshot.yesterday.totalCents)})`
                : 'Primer día con ventas'}
            </p>
            <Sparkline data={snapshot.last14.map((day) => day.value)} />
          </div>

          <div className="grid grid-cols-2 gap-6 border-t border-white/10 pt-6 sm:grid-cols-2 lg:grid-cols-1 lg:gap-5 lg:border-t-0 lg:border-l lg:p-7 lg:pt-7">
            <div>
              <p className="text-[11.5px] font-medium text-paper/45">Ventas</p>
              <p className="nums mt-1 font-display text-[22px] font-semibold text-paper">
                {snapshot.today.count}
              </p>
            </div>
            <div>
              <p className="text-[11.5px] font-medium text-paper/45">Ticket promedio</p>
              <p className="nums mt-1 font-display text-[22px] font-semibold text-paper">
                {formatARS(snapshot.today.ticketCents)}
              </p>
            </div>
          </div>

          <div className="border-t border-white/10 pt-6 lg:border-t-0 lg:border-l lg:p-7 lg:pt-7">
            <div className="flex items-center gap-1.5">
              <Wallet className="size-3.5 text-paper/45" />
              <p className="text-[11.5px] font-medium text-paper/45">
                {canViewExpected ? 'Efectivo esperado' : 'Caja'}
              </p>
            </div>
            <p className="nums mt-1 font-display text-[22px] font-semibold text-paper">
              {snapshot.session
                ? canViewExpected
                  ? formatARS(snapshot.cashExpectedCents)
                  : 'Abierta'
                : '—'}
            </p>
            <Link
              className="mt-2 inline-flex items-center gap-1 text-[12px] font-medium text-lime-voltage hover:underline"
              href="/caja"
            >
              {snapshot.session ? 'Ir a caja' : 'Abrir caja'}
              <ArrowRight className="size-3" />
            </Link>
          </div>
        </div>
      </section>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardHeader>
            <CardTitle>Últimos 14 días</CardTitle>
            <CardDescription>
              Facturación diaria. Promedio {formatARS(Math.round(dailyAverage / 100) * 100)} en {activeDays}{' '}
              {activeDays === 1 ? 'día' : 'días'} con movimiento.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {periodTotal > 0 ? (
              <TrendChart data={snapshot.last14} height={236} />
            ) : (
              <div className="flex h-[236px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-muted/30 text-center">
                <p className="text-[13px] font-medium text-foreground">Todavía no hay ventas</p>
                <p className="max-w-xs text-[12.5px] text-muted-foreground">
                  La primera venta del día aparece acá, con su hora y su total.
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader>
              <CardTitle>Para reponer</CardTitle>
              <CardDescription>
                {snapshot.lowStock.length === 0
                  ? 'Todo el catálogo está por encima del mínimo.'
                  : 'Productos en el mínimo o por debajo.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {snapshot.lowStock.length === 0 ? (
                <p className="rounded-xl bg-ok-soft px-3 py-3 text-[12.5px] text-forest-ink">
                  Sin urgencias. Buen momento para revisar precios.
                </p>
              ) : (
                <ul className="divide-y divide-line/70">
                  {snapshot.lowStock.slice(0, 5).map((item) => (
                    <li className="flex items-center justify-between gap-3 py-2 first:pt-0" key={item.id}>
                      <span className="truncate text-[13px] text-foreground">{item.name}</span>
                      <StockCell min={item.min} stock={item.stock} />
                    </li>
                  ))}
                </ul>
              )}
              <Link
                className="inline-flex items-center gap-1 text-[12.5px] font-medium text-forest-ink hover:underline"
                href="/productos"
              >
                Ver catálogo
                <ArrowRight className="size-3" />
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5">
                <Sparkles className="size-3.5 text-forest-ink" />
                Lo que detectamos
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {insights.slice(0, 2).map((insight) => (
                <div className="flex gap-2.5" key={insight.title}>
                  <span className="mt-0.5 shrink-0">
                    {insight.tone === 'warn' ? (
                      <CircleAlert className="size-3.5 text-warn" />
                    ) : (
                      <Info className="size-3.5 text-[#2f7fd0]" />
                    )}
                  </span>
                  <div>
                    <p className="text-[12.5px] leading-snug font-medium text-ink">{insight.title}</p>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
                      {insight.detail}
                    </p>
                  </div>
                </div>
              ))}
              {insights.length === 0 ? (
                <p className="text-[12.5px] text-muted-foreground">
                  Con más ventas empiezan a aparecer sugerencias.
                </p>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card className="mt-5">
        <CardHeader>
          <CardTitle>Últimas ventas</CardTitle>
          <CardDescription>Lo último que pasó por el mostrador.</CardDescription>
          <Link
            className="col-start-2 row-span-2 row-start-1 justify-self-end text-[12.5px] font-medium text-forest-ink hover:underline"
            href="/ventas/historial"
          >
            Ver historial
          </Link>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16">Venta</TableHead>
                <TableHead className="w-20">Hora</TableHead>
                <TableHead>Medio</TableHead>
                <TableHead className="hidden sm:table-cell">Estado</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recent.length === 0 ? (
                <TableRow>
                  <TableCell className="h-24 text-center text-muted-foreground" colSpan={5}>
                    La primera venta del día está a un clic en “Vender”.
                  </TableCell>
                </TableRow>
              ) : (
                recent.map((sale) => (
                  <TableRow key={sale.id}>
                    <TableCell className="nums font-medium text-ink">#{sale.number}</TableCell>
                    <TableCell className="nums text-muted-foreground">{formatTime(sale.soldAt)}</TableCell>
                    <TableCell>
                      {sale.method ? (
                        <MethodChip method={sale.method} />
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {sale.status === 'cancelled' ? (
                        <Badge variant="destructive">Anulada</Badge>
                      ) : (
                        <Badge variant="neutral">Completada</Badge>
                      )}
                    </TableCell>
                    <TableCell className="nums text-right font-medium text-ink">
                      {formatARS(sale.totalCents)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

function Sparkline({ data }: { data: number[] }) {
  const max = Math.max(...data, 1);
  const width = 220;
  const height = 34;
  const step = data.length > 1 ? width / (data.length - 1) : width;
  const points = data
    .map((value, index) => `${(index * step).toFixed(1)},${(height - (value / max) * height).toFixed(1)}`)
    .join(' ');
  return (
    <svg aria-hidden className="mt-4 h-8 w-[220px] opacity-70" viewBox={`0 0 ${width} ${height}`}>
      <polyline
        fill="none"
        points={points}
        stroke="#9fe870"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.75"
      />
    </svg>
  );
}




