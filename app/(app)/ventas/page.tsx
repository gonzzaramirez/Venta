import { desc, eq, sql } from 'drizzle-orm';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { ArrowRight } from 'lucide-react';
import { CashMovementButton } from '@/components/cash/cash-movement-dialog';
import { SaleSurface } from '@/components/sales/sale-surface';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { MethodChip } from '@/components/ui/data';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { withTenant } from '@/db';
import { salePayments, sales, users } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';
import { formatARS, formatTime } from '@/lib/format';
import { tenantDayStartSql } from '@/lib/timezone';
import { cn } from '@/lib/utils';

export const instant = false;

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<{ sold?: string }>;
}) {
  await connection();
  const { sold } = await searchParams;
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;

  const dayStart = tenantDayStartSql(ctx.timezone);
  const [today] = await withTenant(tenantId, (tx) =>
    tx
      .select({
        count: sql<number>`count(*)::int`,
        totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::float`,
        ticketCents: sql<number>`coalesce(avg(${sales.totalCents}), 0)::float`,
      })
      .from(sales)
      .where(
        sql`${sales.tenantId} = ${tenantId} and ${sales.status} = 'completed' and ${sales.soldAt} >= ${dayStart}`,
      ),
  );

  const recent = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: sales.id,
        number: sales.number,
        totalCents: sales.totalCents,
        soldAt: sales.soldAt,
        status: sales.status,
        cashierName: users.name,
        method: sql<string | null>`min(${salePayments.method})`,
      })
      .from(sales)
      .innerJoin(users, eq(sales.userId, users.id))
      .leftJoin(salePayments, sql`${salePayments.saleId} = ${sales.id}`)
      .where(sql`${sales.tenantId} = ${tenantId}`)
      .groupBy(sales.id, users.name)
      .orderBy(desc(sales.soldAt))
      .limit(6),
  );

  return (
    <div className="mx-auto max-w-[1160px]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h1 className="display text-[22px] leading-none font-bold text-ink">Vender</h1>
          <p className="text-[12.5px] text-muted-foreground">
            El mostrador: escaneá, cobrá y seguí con el próximo cliente.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CashMovementButton defaultType="out" label="Retiro / Ingreso" size="sm" variant="outline" />
          <Link className={buttonVariants({ size: 'sm', variant: 'outline' })} href="/ventas/historial">
            Ver ventas
            <ArrowRight className="size-3.5" />
          </Link>
        </div>
      </div>

      {sold ? (
        <div className="mb-4 flex items-center gap-2 rounded-xl bg-ok-soft px-3 py-2 text-[12.5px] font-medium text-forest-ink">
          <span className="size-1.5 rounded-full bg-[#5fbf35]" />
          Venta #{sold} registrada. El stock y la caja ya quedaron actualizados.
        </div>
      ) : null}

      <SaleSurface />

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <SummaryTile label="Vendido hoy" value={formatARS(today?.totalCents ?? 0)} />
        <SummaryTile label="Ventas hoy" value={String(today?.count ?? 0)} />
        <SummaryTile label="Ticket promedio" value={formatARS(today?.ticketCents ?? 0)} />
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Últimas ventas</CardTitle>
          <CardDescription>Lo último que pasó por el mostrador.</CardDescription>
          <Link
            className={cn(
              'col-start-2 row-span-2 row-start-1 justify-self-end text-[12.5px] font-medium text-forest-ink hover:underline',
            )}
            href="/ventas/historial"
          >
            Ver todas
          </Link>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16">Venta</TableHead>
                <TableHead className="w-20">Hora</TableHead>
                <TableHead className="hidden sm:table-cell">Cajero</TableHead>
                <TableHead>Medio</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recent.length === 0 ? (
                <TableRow>
                  <TableCell className="h-20 text-center text-muted-foreground" colSpan={5}>
                    Todavía no hay ventas. La primera sale del mostrador de arriba.
                  </TableCell>
                </TableRow>
              ) : (
                recent.map((sale) => (
                  <TableRow key={sale.id}>
                    <TableCell className="nums font-medium text-ink">
                      <Link className="hover:text-forest-ink hover:underline" href={`/ventas/${sale.id}/ticket`}>
                        #{sale.number}
                      </Link>
                    </TableCell>
                    <TableCell className="nums text-muted-foreground">{formatTime(sale.soldAt)}</TableCell>
                    <TableCell className="hidden text-foreground sm:table-cell">{sale.cashierName ?? 'Sin nombre'}</TableCell>
                    <TableCell>
                      {sale.method ? <MethodChip method={sale.method} /> : <span>—</span>}
                    </TableCell>
                    <TableCell className="text-right">
                      <span className="nums font-medium text-ink">{formatARS(sale.totalCents)}</span>
                      {sale.status === 'cancelled' ? (
                        <Badge className="ml-2" variant="destructive">
                          Anulada
                        </Badge>
                      ) : null}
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

function SummaryTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-card px-4 py-3 ring-1 ring-line">
      <p className="text-[11.5px] font-medium text-muted-foreground">{label}</p>
      <p className="nums display mt-1 text-[22px] leading-none font-semibold text-ink">{value}</p>
    </div>
  );
}

