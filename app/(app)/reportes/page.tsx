import { eq, sql } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { HourBars } from '@/components/analytics/hour-bars';
import { PageHeader } from '@/components/layout/page-header';
import { ReportMetric } from '@/components/reports/report-metric';
import { AnalyticsLineChart } from '@/components/ui/analytics-chart';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { withTenant } from '@/db';
import { categories, products, saleItems, salePayments, sales, users } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';
import { formatARS, formatNumber } from '@/lib/format';

export const instant = false;

const METHOD_LABELS: Record<string, string> = {
  cash: 'Efectivo',
  debit: 'Débito',
  credit: 'Crédito',
  transfer: 'Transferencia',
  mercadopago: 'Mercado Pago',
  other: 'Otro',
};

export default async function ReportsPage() {
  await connection();
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;

  const [summary] = await withTenant(tenantId, (tx) =>
    tx
      .select({
        count: sql<number>`count(*)::int`,
        totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::int`,
        ticketCents: sql<number>`coalesce(avg(${sales.totalCents}), 0)::int`,
      })
      .from(sales)
      .where(sql`${sales.tenantId} = ${tenantId}`),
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
      .limit(8),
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
      .limit(6),
  );

  const byCategory = await withTenant(tenantId, (tx) =>
    tx
      .select({
        name: sql<string>`coalesce(${categories.name}, 'Sin categoría')`,
        units: sql<number>`sum(${saleItems.quantity})::int`,
        totalCents: sql<number>`sum(${saleItems.subtotalCents})::int`,
      })
      .from(saleItems)
      .leftJoin(products, eq(saleItems.productId, products.id))
      .leftJoin(categories, eq(products.categoryId, categories.id))
      .where(sql`${saleItems.tenantId} = ${tenantId}`)
      .groupBy(sql`coalesce(${categories.name}, 'Sin categoría')`)
      .orderBy(sql`3 desc`)
      .limit(8),
  );

  const lowStock = await withTenant(tenantId, (tx) =>
    tx
      .select({ id: products.id, name: products.name, stock: products.stockQuantity })
      .from(products)
      .where(
        sql`${products.tenantId} = ${tenantId} and ${products.stockQuantity} <= ${products.minStockQuantity} and ${products.active} = true`,
      )
      .limit(8),
  );

  const byMethod = await withTenant(tenantId, (tx) =>
    tx
      .select({
        method: salePayments.method,
        count: sql<number>`count(distinct ${salePayments.saleId})::int`,
        totalCents: sql<number>`coalesce(sum(${salePayments.amountCents}), 0)::int`,
      })
      .from(salePayments)
      .where(eq(salePayments.tenantId, tenantId))
      .groupBy(salePayments.method)
      .orderBy(sql`coalesce(sum(${salePayments.amountCents}), 0) desc`),
  );

  const byHour = await withTenant(tenantId, (tx) =>
    tx
      .select({
        hour: sql<number>`extract(hour from ${sales.soldAt})::int`,
        count: sql<number>`count(*)::int`,
        totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::int`,
      })
      .from(sales)
      .where(eq(sales.tenantId, tenantId))
      .groupBy(sql`extract(hour from ${sales.soldAt})`)
      .orderBy(sql`1 asc`),
  );

  const byCashier = await withTenant(tenantId, (tx) =>
    tx
      .select({
        name: users.name,
        email: users.email,
        count: sql<number>`count(*)::int`,
        totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::int`,
      })
      .from(sales)
      .innerJoin(users, eq(sales.userId, users.id))
      .where(eq(sales.tenantId, tenantId))
      .groupBy(users.id, users.name, users.email)
      .orderBy(sql`coalesce(sum(${sales.totalCents}), 0) desc`),
  );

  const chartData = byDay
    .slice()
    .reverse()
    .map((row) => ({ date: row.day, label: 'Ventas', value: row.totalCents / 100 }));

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Reportes"
        description="Lo justo para saber cómo va el comercio sin abrir una planilla."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <ReportMetric label="Total vendido" value={summary?.totalCents ?? 0} />
        <ReportMetric label="Ventas" value={summary?.count ?? 0} kind="count" />
        <ReportMetric label="Ticket promedio" value={summary?.ticketCents ?? 0} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader>
            <CardTitle>Ventas por día</CardTitle>
            <CardDescription>Últimos movimientos registrados.</CardDescription>
          </CardHeader>
          <CardContent>
            {chartData.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">Todavía no hay ventas.</p>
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
            <Badge variant={lowStock.length > 0 ? 'destructive' : 'secondary'}>{lowStock.length}</Badge>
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
                      <TableCell className="text-right font-mono tabular-nums">{formatNumber(Number(row.stock))}</TableCell>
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
                      Todavía no hay pagos registrados.
                    </TableCell>
                  </TableRow>
                ) : (
                  byMethod.map((row) => (
                    <TableRow key={row.method}>
                      <TableCell className="font-medium">{METHOD_LABELS[row.method] ?? row.method}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">{row.count}</TableCell>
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
              Facturación por hora del día, en orden cronológico. La barra se escala contra la mejor hora.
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

      <Card className="mt-6">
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
                    Todavía no hay ventas por cajero.
                  </TableCell>
                </TableRow>
              ) : (
                byCashier.map((row) => (
                  <TableRow key={row.email}>
                    <TableCell>
                      <p className="font-medium">{row.name ?? 'Sin nombre'}</p>
                      <p className="text-xs text-muted-foreground">{row.email}</p>
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{row.count}</TableCell>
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

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Productos más vendidos</CardTitle>
          <CardDescription>Por facturación acumulada.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Producto</TableHead>
                <TableHead className="text-right">Unidades</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {topProducts.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={3} className="h-20 text-center text-muted-foreground">
                    Todavía no hay ventas.
                  </TableCell>
                </TableRow>
              ) : (
                topProducts.map((row) => (
                  <TableRow key={row.name}>
                    <TableCell className="font-medium">{row.name}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{row.units}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{formatARS(row.totalCents)}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card className="mt-6">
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
                    Todavía no hay ventas por categoría.
                  </TableCell>
                </TableRow>
              ) : (
                byCategory.map((row) => (
                  <TableRow key={row.name}>
                    <TableCell className="font-medium">{row.name}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{row.units}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">{formatARS(row.totalCents)}</TableCell>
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

