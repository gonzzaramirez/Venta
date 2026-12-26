import { eq, sql } from 'drizzle-orm';
import Link from 'next/link';
import Image from 'next/image';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { BarRows, MethodChip, methodColor } from '@/components/ui/data';
import { TrendChart } from '@/components/charts/trend-chart';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { withTenant } from '@/db';
import { categories, products, saleItems, salePayments, sales, users } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';
import { buildInsights, getSnapshot } from '@/lib/insights';
import { argentinaDateKey, formatARS, formatDelta, formatNumber, shiftDateKey } from '@/lib/format';
import { tenantDayStartSql, tenantLocalDateSql, tenantLocalHourSql } from '@/lib/timezone';
import { cn } from '@/lib/utils';

export const instant = false;

const RANGES = {
  '7': { label: '7 días', days: 7 },
  '30': { label: '30 días', days: 30 },
  all: { label: 'Todo', days: null },
} as const;

type RangeKey = keyof typeof RANGES;

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ rango?: string }>;
}) {
  await connection();
  const { rango } = await searchParams;
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;
  const key: RangeKey = rango === '30' || rango === 'all' ? rango : '7';
  const days = RANGES[key].days;

  const tz = ctx.timezone;
  const dayStart = tenantDayStartSql(tz);
  const dayExpr = tenantLocalDateSql(sales.soldAt, tz);
  const hourExpr = tenantLocalHourSql(sales.soldAt, tz);

  const inRange = days
    ? sql`and ${sales.soldAt} >= ${dayStart} - interval '${sql.raw(String(days - 1))} days'`
    : sql``;

  const [summary] = await withTenant(tenantId, (tx) =>
    tx
      .select({
        count: sql<number>`count(*)::int`,
        totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::float`,
        ticketCents: sql<number>`coalesce(avg(${sales.totalCents}), 0)::float`,
      })
      .from(sales)
      .where(sql`${sales.tenantId} = ${tenantId} and ${sales.status} = 'completed' ${inRange}`),
  );

  const [previous] = days
    ? await withTenant(tenantId, (tx) =>
        tx
          .select({ totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::float` })
          .from(sales)
          .where(
            sql`${sales.tenantId} = ${tenantId} and ${sales.status} = 'completed'
                and ${sales.soldAt} >= ${dayStart} - interval '${sql.raw(String(days * 2 - 1))} days'
                and ${sales.soldAt} < ${dayStart} - interval '${sql.raw(String(days - 1))} days'`,
          ),
      )
    : [{ totalCents: 0 }];

  const [units] = await withTenant(tenantId, (tx) =>
    tx
      .select({ total: sql<number>`coalesce(sum(${saleItems.quantity}), 0)::float` })
      .from(saleItems)
      .innerJoin(sales, sql`${saleItems.saleId} = ${sales.id}`)
      .where(sql`${sales.tenantId} = ${tenantId} and ${sales.status} = 'completed' ${inRange}`),
  );

  const byDayRows = await withTenant(tenantId, (tx) =>
    tx
      .select({
        day: dayExpr,
        totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::float`,
        count: sql<number>`count(*)::int`,
      })
      .from(sales)
      .where(sql`${sales.tenantId} = ${tenantId} and ${sales.status} = 'completed' ${inRange}`)
      .groupBy(dayExpr)
      .orderBy(sql`1 asc`),
  );

  const byMethod = await withTenant(tenantId, (tx) =>
    tx
      .select({
        method: salePayments.method,
        count: sql<number>`count(distinct ${salePayments.saleId})::int`,
        totalCents: sql<number>`coalesce(sum(${salePayments.amountCents}), 0)::float`,
      })
      .from(salePayments)
      .innerJoin(sales, sql`${salePayments.saleId} = ${sales.id}`)
      .where(sql`${sales.tenantId} = ${tenantId} and ${sales.status} = 'completed' ${inRange}`)
      .groupBy(salePayments.method),
  );

  const byHour = await withTenant(tenantId, (tx) =>
    tx
      .select({
        hour: hourExpr,
        count: sql<number>`count(*)::int`,
        totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::float`,
      })
      .from(sales)
      .where(sql`${sales.tenantId} = ${tenantId} and ${sales.status} = 'completed' ${inRange}`)
      .groupBy(hourExpr)
      .orderBy(sql`1 asc`),
  );

  const topProducts = await withTenant(tenantId, (tx) =>
    tx
      .select({
        name: saleItems.nameSnapshot,
        imageUrl: products.imageUrl,
        units: sql<number>`coalesce(sum(${saleItems.quantity}), 0)::float`,
        totalCents: sql<number>`coalesce(sum(${saleItems.subtotalCents}), 0)::float`,
      })
      .from(saleItems)
      .innerJoin(sales, sql`${saleItems.saleId} = ${sales.id}`)
      .leftJoin(products, sql`${saleItems.productId} = ${products.id}`)
      .where(sql`${sales.tenantId} = ${tenantId} and ${sales.status} = 'completed' ${inRange}`)
      .groupBy(saleItems.nameSnapshot, products.imageUrl)
      .orderBy(sql`4 desc`)
      .limit(8),
  );

  const byCategory = await withTenant(tenantId, (tx) =>
    tx
      .select({
        name: sql<string>`coalesce(${categories.name}, 'Sin categoría')`,
        totalCents: sql<number>`coalesce(sum(${saleItems.subtotalCents}), 0)::float`,
      })
      .from(saleItems)
      .innerJoin(sales, sql`${saleItems.saleId} = ${sales.id}`)
      .leftJoin(products, eq(saleItems.productId, products.id))
      .leftJoin(categories, eq(products.categoryId, categories.id))
      .where(sql`${sales.tenantId} = ${tenantId} and ${sales.status} = 'completed' ${inRange}`)
      .groupBy(sql`coalesce(${categories.name}, 'Sin categoría')`)
      .orderBy(sql`2 desc`)
      .limit(6),
  );

  const byCashier = await withTenant(tenantId, (tx) =>
    tx
      .select({
        name: sql<string>`coalesce(${users.name}, ${users.email})`,
        count: sql<number>`count(*)::int`,
        totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::float`,
      })
      .from(sales)
      .innerJoin(users, eq(sales.userId, users.id))
      .where(sql`${sales.tenantId} = ${tenantId} and ${sales.status} = 'completed' ${inRange}`)
      .groupBy(users.id, users.name, users.email)
      .orderBy(sql`3 desc`),
  );

  const snapshot = await getSnapshot(tenantId, ctx.timezone);
  const insights = buildInsights(snapshot);
  const delta = days ? formatDelta(summary?.totalCents ?? 0, previous?.totalCents ?? 0) : null;
  const chartData = fillSeries(byDayRows, days, ctx.timezone);
  const methodTotal = byMethod.reduce((sum, row) => sum + row.totalCents, 0);

  return (
    <div className="mx-auto max-w-[1160px]">
      <PageHeader
        description="Ventas, medios de pago y horarios. Todo con su número a la vista, sin exportar nada."
        meta={
          <div className="flex items-center gap-1 rounded-full bg-muted p-0.5">
            {(Object.keys(RANGES) as RangeKey[]).map((option) => (
              <Link
                className={cn(
                  'rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors',
                  key === option
                    ? 'bg-card text-ink shadow-[0_1px_2px_rgba(15,29,7,0.08)]'
                    : 'text-muted-foreground hover:text-ink',
                )}
                href={`/reportes?rango=${option}`}
                key={option}
              >
                {RANGES[option].label}
              </Link>
            ))}
          </div>
        }
        title="Reportes"
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          delta={delta}
          label="Vendido"
          note={days ? `vs. ${RANGES[key].label.toLowerCase()} anteriores` : 'histórico completo'}
          value={formatARS(summary?.totalCents ?? 0)}
        />
        <Kpi label="Ventas" note={`${formatNumber(units?.total ?? 0)} unidades`} value={String(summary?.count ?? 0)} />
        <Kpi label="Ticket promedio" note="por operación" value={formatARS(summary?.ticketCents ?? 0)} />
        <Kpi
          label="Mejor hora"
          note="del período"
          value={bestHourLabel(byHour)}
        />
      </div>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader>
            <CardTitle>Ventas por día</CardTitle>
            <CardDescription>
              Facturación diaria en {RANGES[key].label.toLowerCase()}. Pasá el mouse para ver el detalle.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {chartData.some((point) => point.value > 0) ? (
              <TrendChart data={chartData} height={260} />
            ) : (
              <p className="rounded-xl border border-dashed border-line bg-muted/30 px-4 py-12 text-center text-[12.5px] text-muted-foreground">
                No hay ventas en este período.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Medios de pago</CardTitle>
            <CardDescription>Cómo entra la plata.</CardDescription>
          </CardHeader>
          <CardContent>
            {byMethod.length === 0 ? (
              <p className="py-8 text-center text-[12.5px] text-muted-foreground">Sin datos.</p>
            ) : (
              <ul className="space-y-3">
                {[...byMethod]
                  .sort((a, b) => b.totalCents - a.totalCents)
                  .map((row) => {
                    const share = methodTotal > 0 ? Math.round((row.totalCents / methodTotal) * 100) : 0;
                    return (
                      <li key={row.method}>
                        <div className="flex items-center justify-between gap-2">
                          <MethodChip method={row.method} />
                          <span className="nums text-[12.5px] font-medium text-ink">
                            {formatARS(row.totalCents)}
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-2">
                          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                            <span
                              className="block h-full rounded-full"
                              style={{ width: `${Math.max(2, share)}%`, backgroundColor: methodColor(row.method) }}
                            />
                          </span>
                          <span className="nums w-8 text-right text-[11px] text-muted-foreground">{share}%</span>
                        </div>
                      </li>
                    );
                  })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Horarios</CardTitle>
            <CardDescription>Facturación por hora del día. Las barras usan el mismo color que el resto del sistema.</CardDescription>
          </CardHeader>
          <CardContent>
            {byHour.length === 0 ? (
              <p className="py-8 text-center text-[12.5px] text-muted-foreground">Sin datos.</p>
            ) : (
              <BarRows
                rows={byHour.map((row) => ({
                  label: `${String(row.hour).padStart(2, '0')}:00`,
                  value: row.totalCents,
                  hint: `${row.count}`,
                }))}
                format={(value) => formatARS(value)}
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Qué se vende</CardTitle>
            <CardDescription>Productos por facturación del período.</CardDescription>
          </CardHeader>
          <CardContent>
            {topProducts.length === 0 ? (
              <p className="py-8 text-center text-[12.5px] text-muted-foreground">Sin datos.</p>
            ) : (
              <ol className="space-y-2">
                {topProducts.map((row, index) => (
                  <li className="flex items-center gap-2.5" key={row.name}>
                    <span className="nums w-4 shrink-0 text-[11px] text-muted-foreground">{index + 1}</span>
                    {row.imageUrl ? (
                      <Image
                        alt={row.name}
                        className="size-7 shrink-0 rounded-md object-cover"
                        height={28}
                        src={row.imageUrl}
                        unoptimized
                        width={28}
                      />
                    ) : (
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-[10px] font-semibold text-muted-foreground">
                        {row.name.charAt(0).toUpperCase()}
                      </span>
                    )}
                    <span className="min-w-0 flex-1 truncate text-[12.5px] text-foreground">{row.name}</span>
                    <span className="nums shrink-0 text-[11px] text-muted-foreground">
                      {formatNumber(row.units)} u.
                    </span>
                    <span className="nums w-20 shrink-0 text-right text-[12.5px] font-medium text-ink">
                      {formatARS(row.totalCents)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader>
            <CardTitle>Por categoría</CardTitle>
            <CardDescription>Qué familias mueven el comercio.</CardDescription>
          </CardHeader>
          <CardContent>
            {byCategory.length === 0 ? (
              <p className="py-8 text-center text-[12.5px] text-muted-foreground">Sin datos.</p>
            ) : (
              <BarRows
                rows={byCategory.map((row) => ({ label: row.name, value: row.totalCents }))}
                format={(value) => formatARS(value)}
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Lo que detectamos</CardTitle>
            <CardDescription>Lecturas automáticas del período.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {insights.map((insight) => (
              <div className="flex gap-2" key={insight.title}>
                <span
                  className={cn(
                    'mt-1.5 size-1.5 shrink-0 rounded-full',
                    insight.tone === 'warn' ? 'bg-warn' : insight.tone === 'ok' ? 'bg-[#5fbf35]' : 'bg-[#2f7fd0]',
                  )}
                />
                <div>
                  <p className="text-[12.5px] font-medium text-ink">{insight.title}</p>
                  <p className="text-[12px] leading-relaxed text-muted-foreground">{insight.detail}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-5">
        <CardHeader>
          <CardTitle>Por cajero</CardTitle>
          <CardDescription>Quién vende y cuánto factura en el período.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Cajero</TableHead>
                <TableHead className="text-right">Ventas</TableHead>
                <TableHead className="text-right">Facturado</TableHead>
                <TableHead className="text-right">Ticket promedio</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {byCashier.length === 0 ? (
                <TableRow>
                  <TableCell className="h-16 text-center text-muted-foreground" colSpan={4}>
                    Sin ventas en el período.
                  </TableCell>
                </TableRow>
              ) : (
                byCashier.map((row) => (
                  <TableRow key={row.name}>
                    <TableCell className="font-medium text-ink">{row.name}</TableCell>
                    <TableCell className="nums text-right text-muted-foreground">{row.count}</TableCell>
                    <TableCell className="nums text-right font-medium text-ink">
                      {formatARS(row.totalCents)}
                    </TableCell>
                    <TableCell className="nums text-right text-muted-foreground">
                      {formatARS(row.count > 0 ? Math.round(row.totalCents / row.count) : 0)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="mt-4 flex justify-end">
        <Link className={buttonVariants({ size: 'sm', variant: 'ghost' })} href="/ventas/historial">
          Ver el detalle venta por venta
        </Link>
      </div>
    </div>
  );
}

function Kpi({
  label,
  value,
  note,
  delta,
}: {
  label: string;
  value: string;
  note: string;
  delta?: { pct: number | null; direction: 'up' | 'down' | 'flat' } | null;
}) {
  return (
    <div className="rounded-2xl bg-card px-4 py-3.5 ring-1 ring-line">
      <div className="flex items-center justify-between">
        <p className="text-[11.5px] font-medium text-muted-foreground">{label}</p>
        {delta && delta.pct !== null ? (
          <Badge variant={delta.direction === 'down' ? 'warn' : delta.direction === 'up' ? 'ok' : 'neutral'}>
            {delta.pct > 0 ? '+' : ''}
            {delta.pct}%
          </Badge>
        ) : null}
      </div>
      <p className="nums display mt-1.5 text-[24px] leading-none font-semibold text-ink">{value}</p>
      <p className="mt-1 text-[11px] text-muted-foreground">{note}</p>
    </div>
  );
}

function bestHourLabel(rows: Array<{ hour: number; totalCents: number }>) {
  if (rows.length === 0) return '—';
  const best = rows.reduce((top, row) => (row.totalCents > top.totalCents ? row : top), rows[0]);
  return `${String(best.hour).padStart(2, '0')}:00`;
}

function fillSeries(
  rows: Array<{ day: string; totalCents: number; count: number }>,
  days: number | null,
  timeZone: string,
) {
  if (!rows.length) return [];
  if (!days) {
    return rows.map((row) => ({ date: row.day, value: row.totalCents, count: row.count }));
  }
  const map = new Map(rows.map((row) => [row.day, row]));
  const todayKey = argentinaDateKey(new Date(), timeZone);
  return Array.from({ length: days }, (_, index) => {
    const iso = shiftDateKey(todayKey, -(days - 1 - index));
    const row = map.get(iso);
    return { date: iso, value: row?.totalCents ?? 0, count: row?.count ?? 0 };
  });
}
