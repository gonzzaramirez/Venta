import { and, desc, eq, gte, isNull, sql } from 'drizzle-orm';
import Link from 'next/link';
import { connection } from 'next/server';
import { ArrowRight, History, LayoutGrid, Receipt, Wallet } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { NewSaleButton } from '@/components/sales/new-sale-button';
import { SaleSuccessToast } from '@/components/sales/sale-success-toast';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Kbd } from '@/components/ui/kbd';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { withTenant } from '@/db';
import { cashSessions, sales, users } from '@/db/schema';
import { requirePageContext } from '@/lib/auth-context';
import { formatARS } from '@/lib/format';
import { tenantDayStartSql } from '@/lib/timezone';

export const instant = false;

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<{ sold?: string }>;
}) {
  await connection();
  const [{ sold }, ctx] = await Promise.all([searchParams, requirePageContext('sales:create')]);
  const tenantId = ctx.tenantId;
  const tz = ctx.timezone;
  const dayStart = tenantDayStartSql(tz);

  const [[today], [openSession], recent] = await Promise.all([
    withTenant(tenantId, (tx) =>
      tx
        .select({
          count: sql<number>`count(*)::int`,
          totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::int`,
          ticketCents: sql<number>`coalesce(avg(${sales.totalCents}), 0)::int`,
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
        .select({ id: cashSessions.id, openedAt: cashSessions.openedAt })
        .from(cashSessions)
        .where(and(eq(cashSessions.tenantId, tenantId), isNull(cashSessions.closedAt)))
        .orderBy(desc(cashSessions.openedAt))
        .limit(1),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({
          id: sales.id,
          number: sales.number,
          totalCents: sales.totalCents,
          soldAt: sales.soldAt,
          status: sales.status,
          cashierName: users.name,
          cashierEmail: users.email,
        })
        .from(sales)
        .innerJoin(users, eq(sales.userId, users.id))
        .where(eq(sales.tenantId, tenantId))
        .orderBy(desc(sales.soldAt))
        .limit(8),
    ),
  ]);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Ventas"
        description="Abrí una venta, escaneá y cobrá. El resumen del día queda acá."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              className={buttonVariants({ size: 'lg', variant: 'outline' })}
              href="/ventas/kiosco"
            >
              <LayoutGrid />
              Modo Kiosco
            </Link>
            <Link
              className={buttonVariants({ size: 'lg', variant: 'outline' })}
              href="/ventas/historial"
            >
              <History />
              Ver historial
            </Link>
          </div>
        }
      />

      <SaleSuccessToast sold={sold === '1'} />
      {sold === '1' ? (
        <div className="mb-4 flex items-center gap-2 rounded-[10px] border border-lime-voltage/60 bg-linen-mist px-4 py-3 text-sm font-medium text-forest-ink">
          <span className="size-2 rounded-full bg-forest-ink" />
          Venta registrada. El stock y la caja ya quedaron actualizados.
        </div>
      ) : null}

      <Card className="overflow-hidden border-0 bg-forest-ink text-paper ring-0">
        <CardContent className="flex flex-col gap-8 p-8 md:flex-row md:items-end md:justify-between md:p-10">
          <div className="max-w-2xl space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium text-lime-voltage">
              <span className="size-2 rounded-full bg-lime-voltage" />
              Modo venta
            </div>
            <h2 className="text-4xl font-black tracking-[-0.04em] md:text-6xl">
              Escaneá. Enter. Cobrá.
            </h2>
            <p className="max-w-xl text-base text-linen-mist/80">
              El modal de venta queda enfocado en el escáner y el teclado. Sin pasos de más.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2 text-xs text-linen-mist/80">
              <span className="inline-flex items-center gap-1.5">
                <Kbd className="bg-paper/10 text-paper">V</Kbd> abrir
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Kbd className="bg-paper/10 text-paper">Enter</Kbd> agregar
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Kbd className="bg-paper/10 text-paper">F9</Kbd> cobrar
              </span>
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-start gap-3">
            <NewSaleButton large />
            <span className="text-xs text-linen-mist/70">
              Atajo global: <span className="font-mono">V</span>
            </span>
          </div>
        </CardContent>
      </Card>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Vendido hoy</CardDescription>
            <CardTitle className="font-mono text-3xl tabular-nums">
              {formatARS(today?.totalCents ?? 0)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Ventas hoy</CardDescription>
            <CardTitle className="font-mono text-3xl tabular-nums">{today?.count ?? 0}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Ticket promedio</CardDescription>
            <CardTitle className="font-mono text-3xl tabular-nums">
              {formatARS(today?.ticketCents ?? 0)}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <div className="mt-6 flex items-center gap-2">
        {openSession ? (
          <Badge className="gap-1.5" variant="secondary">
            <span className="size-1.5 rounded-full bg-forest-ink" />
            Caja abierta
          </Badge>
        ) : (
          <Badge variant="outline">Caja cerrada</Badge>
        )}
        <Link
          className="inline-flex items-center gap-1 text-sm font-medium underline underline-offset-4"
          href="/caja"
        >
          <Wallet className="size-4" />
          Ir a caja
        </Link>
      </div>

      <Card className="mt-6">
        <CardHeader className="flex-row items-center justify-between">
          <div className="space-y-1">
            <CardTitle>Últimas ventas</CardTitle>
            <CardDescription>Lo último que pasó por el mostrador.</CardDescription>
          </div>
          <Link
            className="inline-flex items-center gap-1 text-sm font-medium"
            href="/ventas/historial"
          >
            Ver todo
            <ArrowRight className="size-4" />
          </Link>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Venta</TableHead>
                <TableHead>Hora</TableHead>
                <TableHead>Cajero</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Ticket</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recent.length === 0 ? (
                <TableRow>
                  <TableCell className="h-24 text-center text-muted-foreground" colSpan={6}>
                    Todavía no hay ventas. Abrí la primera con <span className="font-mono">V</span>.
                  </TableCell>
                </TableRow>
              ) : (
                recent.map((sale) => (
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
                      <p className="font-medium">{sale.cashierName ?? 'Sin nombre'}</p>
                      <p className="text-xs text-muted-foreground">{sale.cashierEmail}</p>
                    </TableCell>
                    <TableCell>
                      <Badge variant={sale.status === 'completed' ? 'secondary' : 'destructive'}>
                        {sale.status === 'completed' ? 'Completada' : 'Anulada'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {formatARS(sale.totalCents)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Link
                        className={buttonVariants({ size: 'xs', variant: 'ghost' })}
                        href={`/ventas/${sale.id}/ticket`}
                      >
                        <Receipt className="size-3.5" />
                        Ver
                      </Link>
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
