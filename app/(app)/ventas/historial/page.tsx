import { and, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import Link from 'next/link';
import { connection } from 'next/server';
import { Receipt } from 'lucide-react';
import { DateRangeFilter } from '@/components/analytics/date-range-filter';
import { PageHeader } from '@/components/layout/page-header';
import { CancelSaleButton } from '@/components/sales/cancel-sale-dialog';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { withTenant } from '@/db';
import { salePayments, sales, users } from '@/db/schema';
import { requirePageContext } from '@/lib/auth-context';
import { resolveDateRange } from '@/lib/date-range';
import { formatARS } from '@/lib/format';
import { hasPermission } from '@/lib/permissions';
import { PAYMENT_METHOD_LABELS } from '@/lib/pos';

export const instant = false;

export default async function SalesHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  await connection();
  const [params, ctx] = await Promise.all([searchParams, requirePageContext('sales:view')]);
  const tenantId = ctx.tenantId;
  const tz = ctx.timezone;
  const canCancel = hasPermission(ctx.role, 'sales:cancel');
  const range = resolveDateRange(params, tz, '30d');

  const saleConds = [eq(sales.tenantId, tenantId)];
  if (range.fromDate) saleConds.push(gte(sales.soldAt, range.fromDate));
  if (range.toDate) saleConds.push(lte(sales.soldAt, range.toDate));

  const rows = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: sales.id,
        number: sales.number,
        soldAt: sales.soldAt,
        status: sales.status,
        cancellationReason: sales.cancellationReason,
        discountCents: sales.discountCents,
        totalCents: sales.totalCents,
        cashierName: users.name,
        cashierEmail: users.email,
      })
      .from(sales)
      .innerJoin(users, eq(sales.userId, users.id))
      .where(and(...saleConds))
      .orderBy(desc(sales.soldAt))
      .limit(150),
  );

  const saleIds = rows.map((row) => row.id);
  const paymentRows =
    saleIds.length > 0
      ? await withTenant(tenantId, (tx) =>
          tx
            .select({
              saleId: salePayments.saleId,
              method: salePayments.method,
              amountCents: salePayments.amountCents,
            })
            .from(salePayments)
            .where(and(eq(salePayments.tenantId, tenantId), inArray(salePayments.saleId, saleIds))),
        )
      : [];

  const paymentsBySale = new Map<string, Array<{ method: string; amountCents: number }>>();
  for (const payment of paymentRows) {
    const list = paymentsBySale.get(payment.saleId) ?? [];
    list.push({ method: payment.method, amountCents: payment.amountCents });
    paymentsBySale.set(payment.saleId, list);
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Historial de ventas"
        description={`Cada venta registrada, sus medios de pago, comprobante imprimible y anulaciones · ${range.label}.`}
        actions={<Badge variant="secondary">{rows.length} ventas</Badge>}
      />

      <DateRangeFilter fromInput={range.fromInput} preset={range.preset} toInput={range.toInput} />

      <Card>
        <CardContent className="pt-6">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-24">Venta</TableHead>
                <TableHead>Fecha y hora</TableHead>
                <TableHead>Cajero</TableHead>
                <TableHead>Pago</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Descuento</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="h-32 text-center text-muted-foreground">
                    Todavía no registraste ventas.
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((sale) => {
                  const salePay = paymentsBySale.get(sale.id) ?? [];
                  return (
                    <TableRow key={sale.id}>
                      <TableCell className="font-mono text-sm tabular-nums">
                        #{sale.number}
                      </TableCell>
                      <TableCell className="font-mono text-xs tabular-nums">
                        {sale.soldAt.toLocaleString('es-AR', { timeZone: tz })}
                      </TableCell>
                      <TableCell>
                        <p className="font-medium">{sale.cashierName ?? 'Sin nombre'}</p>
                        <p className="text-xs text-muted-foreground">{sale.cashierEmail}</p>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {salePay.length === 0 ? (
                            <span className="text-xs text-muted-foreground">—</span>
                          ) : (
                            salePay.map((p, idx) => (
                              <Badge key={`${sale.id}-${p.method}-${idx}`} variant="outline">
                                {PAYMENT_METHOD_LABELS[p.method] ?? p.method}
                                {salePay.length > 1 ? ` ${formatARS(p.amountCents)}` : ''}
                              </Badge>
                            ))
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={sale.status === 'completed' ? 'secondary' : 'destructive'}>
                          {sale.status === 'completed' ? 'Completada' : 'Anulada'}
                        </Badge>
                        {sale.status === 'cancelled' && sale.cancellationReason ? (
                          <p className="mt-1 max-w-[200px] truncate text-xs text-muted-foreground">
                            {sale.cancellationReason}
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {sale.discountCents > 0 ? formatARS(sale.discountCents) : '—'}
                      </TableCell>
                      <TableCell className="text-right font-mono font-medium tabular-nums">
                        {formatARS(sale.totalCents)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Link
                            className={buttonVariants({ size: 'xs', variant: 'outline' })}
                            href={`/ventas/${sale.id}/ticket`}
                          >
                            <Receipt className="size-3.5" />
                            Ticket
                          </Link>
                          {canCancel && sale.status === 'completed' ? (
                            <CancelSaleButton
                              saleId={sale.id}
                              saleNumber={sale.number}
                              totalCents={sale.totalCents}
                            />
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
