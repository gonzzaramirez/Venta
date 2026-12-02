import { and, eq, gt, gte, isNull, lte, notInArray, sql } from 'drizzle-orm';
import { connection } from 'next/server';
import { Download } from 'lucide-react';
import { DateRangeFilter } from '@/components/analytics/date-range-filter';
import { HourBars } from '@/components/analytics/hour-bars';
import { PageHeader } from '@/components/layout/page-header';
import { ReportMetric } from '@/components/reports/report-metric';
import { AnalyticsLineChart } from '@/components/ui/analytics-chart';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { withTenant } from '@/db';
import {
  categories,
  expenses,
  products,
  saleItems,
  salePayments,
  sales,
  users,
} from '@/db/schema';
import { requirePageContext } from '@/lib/auth-context';
import { resolveDateRange } from '@/lib/date-range';
import { formatARS, formatNumber } from '@/lib/format';
import { PAYMENT_METHOD_LABELS } from '@/lib/pos';
import { computeProfitability } from '@/lib/profitability';
import { tenantLocalDateSql, tenantLocalHourSql } from '@/lib/timezone';

export const instant = false;

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  await connection();
  const [params, ctx] = await Promise.all([searchParams, requirePageContext('reports:view')]);
  const tenantId = ctx.tenantId;
  const tz = ctx.timezone;
  const range = resolveDateRange(params, tz, '30d');

  const localDate = tenantLocalDateSql(sales.soldAt, tz);
  const localHour = tenantLocalHourSql(sales.soldAt, tz);

  const saleConds = [eq(sales.tenantId, tenantId), eq(sales.status, 'completed')];
  if (range.fromDate) saleConds.push(gte(sales.soldAt, range.fromDate));
  if (range.toDate) saleConds.push(lte(sales.soldAt, range.toDate));

  const expenseConds = [eq(expenses.tenantId, tenantId)];
  if (range.fromDate) expenseConds.push(gte(expenses.spentAt, range.fromDate));
  if (range.toDate) expenseConds.push(lte(expenses.spentAt, range.toDate));

  const [
    [summary],
    [cogsRow],
    [expenseRow],
    byDay,
    topProducts,
    byCategory,
    lowStock,
    byMethod,
    byHour,
    byCashier,
    soldProductRows,
  ] = await Promise.all([
    withTenant(tenantId, (tx) =>
      tx
        .select({
          count: sql<number>`count(*)::int`,
          totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::int`,
          ticketCents: sql<number>`coalesce(avg(${sales.totalCents}), 0)::int`,
        })
        .from(sales)
        .where(and(...saleConds)),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({
          cogsCents: sql<number>`coalesce(sum(round(${saleItems.unitCostCents} * ${saleItems.quantity})), 0)::int`,
        })
        .from(saleItems)
        .innerJoin(sales, eq(saleItems.saleId, sales.id))
        .where(and(...saleConds)),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({
          totalCents: sql<number>`coalesce(sum(${expenses.amountCents}), 0)::int`,
        })
        .from(expenses)
        .where(and(...expenseConds)),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({
          day: localDate,
          totalCents: sql<number>`sum(${sales.totalCents})::int`,
        })
        .from(sales)
        .where(and(...saleConds))
        .groupBy(sql`1`)
        .orderBy(sql`1 desc`)
        .limit(14),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({
          name: saleItems.nameSnapshot,
          units: sql<number>`sum(${saleItems.quantity})::float8`,
          totalCents: sql<number>`sum(${saleItems.subtotalCents})::int`,
          cogsCents: sql<number>`coalesce(sum(round(${saleItems.unitCostCents} * ${saleItems.quantity})), 0)::int`,
        })
        .from(saleItems)
        .innerJoin(sales, eq(saleItems.saleId, sales.id))
        .where(and(...saleConds))
        .groupBy(saleItems.nameSnapshot)
        .orderBy(sql`3 desc`)
        .limit(8),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({
          name: sql<string>`coalesce(${categories.name}, 'Sin categoría')`,
          units: sql<number>`sum(${saleItems.quantity})::float8`,
          totalCents: sql<number>`sum(${saleItems.subtotalCents})::int`,
        })
        .from(saleItems)
        .innerJoin(sales, eq(saleItems.saleId, sales.id))
        .leftJoin(products, eq(saleItems.productId, products.id))
        .leftJoin(categories, eq(products.categoryId, categories.id))
        .where(and(...saleConds))
        .groupBy(sql`coalesce(${categories.name}, 'Sin categoría')`)
        .orderBy(sql`3 desc`)
        .limit(8),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({ id: products.id, name: products.name, stock: products.stockQuantity })
        .from(products)
        .where(
          sql`${products.tenantId} = ${tenantId} and ${products.stockQuantity} <= ${products.minStockQuantity} and ${products.active} = true and ${products.deletedAt} is null`,
        )
        .limit(8),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({
          method: salePayments.method,
          count: sql<number>`count(distinct ${salePayments.saleId})::int`,
          totalCents: sql<number>`coalesce(sum(${salePayments.amountCents}), 0)::int`,
        })
        .from(salePayments)
        .innerJoin(sales, eq(salePayments.saleId, sales.id))
        .where(and(...saleConds))
        .groupBy(salePayments.method)
        .orderBy(sql`coalesce(sum(${salePayments.amountCents}), 0) desc`),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({
          hour: localHour,
          count: sql<number>`count(*)::int`,
          totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::int`,
        })
        .from(sales)
        .where(and(...saleConds))
        .groupBy(sql`1`)
        .orderBy(sql`1 asc`),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({
          name: users.name,
          email: users.email,
          count: sql<number>`count(*)::int`,
          totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::int`,
        })
        .from(sales)
        .innerJoin(users, eq(sales.userId, users.id))
        .where(and(...saleConds))
        .groupBy(users.id, users.name, users.email)
        .orderBy(sql`coalesce(sum(${sales.totalCents}), 0) desc`),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .selectDistinct({ productId: saleItems.productId })
        .from(saleItems)
        .innerJoin(sales, eq(saleItems.saleId, sales.id))
        .where(and(...saleConds)),
    ),
  ]);

  const soldProductIds = soldProductRows
    .map((r) => r.productId)
    .filter((id): id is string => Boolean(id));

  const stagnantProducts = await withTenant(tenantId, (tx) => {
    const conds = [
      eq(products.tenantId, tenantId),
      eq(products.active, true),
      isNull(products.deletedAt),
      gt(products.stockQuantity, '0'),
    ];
    if (soldProductIds.length > 0) {
      conds.push(notInArray(products.id, soldProductIds));
    }
    return tx
      .select({
        id: products.id,
        name: products.name,
        stock: products.stockQuantity,
        purchasePriceCents: products.purchasePriceCents,
      })
      .from(products)
      .where(and(...conds))
      .limit(8);
  });

  const profit = computeProfitability({
    revenueCents: summary?.totalCents ?? 0,
    cogsCents: cogsRow?.cogsCents ?? 0,
    expensesCents: expenseRow?.totalCents ?? 0,
  });

  const chartData = byDay
    .slice()
    .reverse()
    .map((row) => ({ date: row.day, label: 'Ventas', value: row.totalCents / 100 }));

  const exportQuery = new URLSearchParams({ range: range.preset });
  if (range.fromInput) exportQuery.set('from', range.fromInput);
  if (range.toInput) exportQuery.set('to', range.toInput);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Reportes"
        description={`Rentabilidad, ventas y rotación · ${range.label}.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <a
              className={buttonVariants({ size: 'sm', variant: 'outline' })}
              href={`/api/reports/export?type=sales&${exportQuery.toString()}`}
            >
              <Download className="size-4" />
              Ventas CSV
            </a>
            <a
              className={buttonVariants({ size: 'sm', variant: 'outline' })}
              href={`/api/reports/export?type=items&${exportQuery.toString()}`}
            >
              <Download className="size-4" />
              Ítems CSV
            </a>
            <a
              className={buttonVariants({ size: 'sm', variant: 'outline' })}
              href={`/api/reports/export?type=expenses&${exportQuery.toString()}`}
            >
              <Download className="size-4" />
              Gastos CSV
            </a>
          </div>
        }
      />

      <DateRangeFilter fromInput={range.fromInput} preset={range.preset} toInput={range.toInput} />

      <div className="grid gap-4 sm:grid-cols-3">
        <ReportMetric label={`Facturación (${range.label})`} value={summary?.totalCents ?? 0} />
        <ReportMetric label="Ventas completadas" value={summary?.count ?? 0} kind="count" />
        <ReportMetric label="Ticket promedio" value={summary?.ticketCents ?? 0} />
      </div>

      {/* Rentabilidad Real */}
      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Rentabilidad del período</CardTitle>
          <CardDescription>
            Facturación menos costo de mercadería vendida (CMV) menos gastos operativos.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-[10px] border border-border bg-paper p-4">
              <p className="text-xs text-muted-foreground">Costo mercadería (CMV)</p>
              <p className="mt-1 font-mono text-xl font-semibold tabular-nums">
                {formatARS(profit.cogsCents)}
              </p>
            </div>
            <div className="rounded-[10px] border border-border bg-paper p-4">
              <p className="text-xs text-muted-foreground">Ganancia bruta</p>
              <p className="mt-1 font-mono text-xl font-semibold text-forest-ink tabular-nums">
                {formatARS(profit.grossProfitCents)}
              </p>
              <p className="text-xs text-muted-foreground">
                Margen:{' '}
                {profit.grossMarginPercent !== null ? `${profit.grossMarginPercent}%` : '—'}
              </p>
            </div>
            <div className="rounded-[10px] border border-border bg-paper p-4">
              <p className="text-xs text-muted-foreground">Gastos operativos</p>
              <p className="mt-1 font-mono text-xl font-semibold tabular-nums">
                {formatARS(profit.expensesCents)}
              </p>
            </div>
            <div className="rounded-[10px] bg-forest-ink p-4 text-paper">
              <p className="text-xs text-linen-mist/80">Resultado neto estimado</p>
              <p
                className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                  profit.netProfitCents >= 0 ? 'text-lime-voltage' : 'text-red-300'
                }`}
              >
                {formatARS(profit.netProfitCents)}
              </p>
              <p className="text-xs text-linen-mist/70">
                Margen neto:{' '}
                {profit.netMarginPercent !== null ? `${profit.netMarginPercent}%` : '—'}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader>
            <CardTitle>Ventas por día</CardTitle>
            <CardDescription>Movimientos registrados en {range.label}.</CardDescription>
          </CardHeader>
          <CardContent>
            {chartData.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                No hay ventas en este período.
              </p>
            ) : (
              <AnalyticsLineChart data={chartData} pinnedIndices={[]} valueLabel="ARS" />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div className="space-y-1">
              <CardTitle>Stock bajo</CardTitle>
              <CardDescription>Para reponer antes de vender.</CardDescription>
            </div>
            <Badge variant={lowStock.length > 0 ? 'destructive' : 'secondary'}>
              {lowStock.length}
            </Badge>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Producto</TableHead>
                  <TableHead className="text-right">Stock</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lowStock.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={2} className="h-20 text-center text-muted-foreground">
                      Todo en orden.
                    </TableCell>
                  </TableRow>
                ) : (
                  lowStock.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium">{row.name}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatNumber(Number(row.stock))}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Métodos de pago</CardTitle>
            <CardDescription>Cómo te están pagando, por facturación.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Método</TableHead>
                  <TableHead className="text-right">Ventas</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {byMethod.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={3} className="h-20 text-center text-muted-foreground">
                      No hay pagos registrados en este período.
                    </TableCell>
                  </TableRow>
                ) : (
                  byMethod.map((row) => (
                    <TableRow key={row.method}>
                      <TableCell className="font-medium">
                        {PAYMENT_METHOD_LABELS[row.method] ?? row.method}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {row.count}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatARS(row.totalCents)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Horas pico</CardTitle>
            <CardDescription>
              Facturación por hora local del comercio. La barra se escala contra la mejor hora.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <HourBars
              data={byHour.map((row) => ({
                hour: row.hour,
                count: row.count,
                totalCents: row.totalCents,
              }))}
            />
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Productos más vendidos</CardTitle>
            <CardDescription>Por facturación acumulada y ganancia bruta.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Producto</TableHead>
                  <TableHead className="text-right">Cant.</TableHead>
                  <TableHead className="text-right">Ganancia</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {topProducts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="h-20 text-center text-muted-foreground">
                      No hay ventas en este período.
                    </TableCell>
                  </TableRow>
                ) : (
                  topProducts.map((row) => (
                    <TableRow key={row.name}>
                      <TableCell className="font-medium">{row.name}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatNumber(Math.round(row.units * 100) / 100)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-forest-ink tabular-nums">
                        {formatARS(row.totalCents - row.cogsCents)}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatARS(row.totalCents)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Sin rotación en el período</CardTitle>
            <CardDescription>
              Productos con stock disponible que no tuvieron ventas en {range.label}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Producto</TableHead>
                  <TableHead className="text-right">Stock</TableHead>
                  <TableHead className="text-right">Capital parado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stagnantProducts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={3} className="h-20 text-center text-muted-foreground">
                      Todos tus productos con stock tuvieron movimiento.
                    </TableCell>
                  </TableRow>
                ) : (
                  stagnantProducts.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium">{row.name}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatNumber(Number(row.stock))}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatARS(Math.round(Number(row.stock) * row.purchasePriceCents))}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Ventas por cajero</CardTitle>
            <CardDescription>Quién está vendiendo y cuánto factura.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Cajero</TableHead>
                  <TableHead className="text-right">Ventas</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {byCashier.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={3} className="h-20 text-center text-muted-foreground">
                      No hay ventas por cajero en este período.
                    </TableCell>
                  </TableRow>
                ) : (
                  byCashier.map((row) => (
                    <TableRow key={row.email}>
                      <TableCell>
                        <p className="font-medium">{row.name ?? 'Sin nombre'}</p>
                        <p className="text-xs text-muted-foreground">{row.email}</p>
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {row.count}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatARS(row.totalCents)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Ventas por categoría</CardTitle>
            <CardDescription>Qué familias de productos mueven el comercio.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Categoría</TableHead>
                  <TableHead className="text-right">Unidades</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {byCategory.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={3} className="h-20 text-center text-muted-foreground">
                      No hay ventas por categoría en este período.
                    </TableCell>
                  </TableRow>
                ) : (
                  byCategory.map((row) => (
                    <TableRow key={row.name}>
                      <TableCell className="font-medium">{row.name}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatNumber(Math.round(row.units * 100) / 100)}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatARS(row.totalCents)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
