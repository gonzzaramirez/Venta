import { and, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { ArrowLeft, MessageCircle } from 'lucide-react';
import { PrintButton } from '@/components/print/print-button';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { withTenant } from '@/db';
import { saleItems, salePayments, sales, tenants, users } from '@/db/schema';
import { requirePageContext } from '@/lib/auth-context';
import { formatARS, formatNumber } from '@/lib/format';
import { PAYMENT_METHOD_LABELS } from '@/lib/pos';

export const instant = false;

export default async function SaleTicketPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const [{ id }, ctx] = await Promise.all([params, requirePageContext('sales:view')]);
  const tenantId = ctx.tenantId;
  const tz = ctx.timezone;

  const [[tenant], [sale], items, payments] = await Promise.all([
    withTenant(tenantId, (tx) =>
      tx
        .select({
          name: tenants.name,
          address: tenants.address,
          cuit: tenants.cuit,
        })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({
          id: sales.id,
          number: sales.number,
          subtotalCents: sales.subtotalCents,
          discountCents: sales.discountCents,
          totalCents: sales.totalCents,
          status: sales.status,
          soldAt: sales.soldAt,
          cancellationReason: sales.cancellationReason,
          cashierName: users.name,
          cashierEmail: users.email,
        })
        .from(sales)
        .innerJoin(users, eq(sales.userId, users.id))
        .where(and(eq(sales.id, id), eq(sales.tenantId, tenantId)))
        .limit(1),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select()
        .from(saleItems)
        .where(and(eq(saleItems.saleId, id), eq(saleItems.tenantId, tenantId))),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select()
        .from(salePayments)
        .where(and(eq(salePayments.saleId, id), eq(salePayments.tenantId, tenantId))),
    ),
  ]);

  if (!sale) notFound();

  const dateText = sale.soldAt.toLocaleString('es-AR', { timeZone: tz });
  const tenantName = tenant?.name ?? ctx.tenant.name;
  const whatsappLines = [
    `*${tenantName}*`,
    `Comprobante de venta #${sale.number}`,
    `Fecha: ${dateText}`,
    '',
    ...items.map(
      (item) =>
        `• ${item.nameSnapshot} × ${formatNumber(Number(item.quantity))} — ${formatARS(item.subtotalCents)}`,
    ),
    '',
    ...(sale.discountCents > 0 ? [`Descuento: -${formatARS(sale.discountCents)}`] : []),
    `*Total: ${formatARS(sale.totalCents)}*`,
    `Pago: ${payments.map((p) => `${PAYMENT_METHOD_LABELS[p.method] ?? p.method} (${formatARS(p.amountCents)})`).join(', ')}`,
  ];
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(whatsappLines.join('\n'))}`;

  return (
    <div className="mx-auto max-w-md space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link
          className={buttonVariants({ size: 'sm', variant: 'outline' })}
          href="/ventas/historial"
        >
          <ArrowLeft />
          Volver
        </Link>
        <div className="flex items-center gap-2">
          <a
            className={buttonVariants({ size: 'sm', variant: 'outline' })}
            href={whatsappUrl}
            rel="noopener noreferrer"
            target="_blank"
          >
            <MessageCircle className="size-4" />
            WhatsApp
          </a>
          <PrintButton />
        </div>
      </div>

      <Card className="bg-paper print:border-0 print:shadow-none">
        <CardContent className="space-y-4 p-6 font-mono text-xs text-obsidian print:p-2">
          <div className="space-y-1 text-center">
            <p className="font-sans text-lg font-black tracking-[-0.03em]">{tenantName}</p>
            {tenant?.address ? <p className="text-muted-foreground">{tenant.address}</p> : null}
            {tenant?.cuit ? <p className="text-muted-foreground">CUIT: {tenant.cuit}</p> : null}
            <p className="pt-1 text-[11px] uppercase tracking-wider text-muted-foreground">
              Comprobante no válido como factura
            </p>
          </div>

          <Separator />

          <div className="flex items-center justify-between">
            <span>Venta #{sale.number}</span>
            <span>{dateText}</span>
          </div>
          <div className="flex items-center justify-between text-muted-foreground">
            <span>Cajero: {sale.cashierName ?? sale.cashierEmail}</span>
            {sale.status === 'cancelled' ? (
              <Badge variant="destructive">ANULADA</Badge>
            ) : (
              <span>Completada</span>
            )}
          </div>
          {sale.status === 'cancelled' && sale.cancellationReason ? (
            <p className="rounded border border-destructive/40 bg-destructive/10 p-2 text-destructive">
              Motivo anulación: {sale.cancellationReason}
            </p>
          ) : null}

          <Separator />

          <div className="space-y-2">
            {items.map((item) => (
              <div className="flex items-start justify-between gap-2" key={item.id}>
                <div className="min-w-0 flex-1">
                  <p className="font-sans text-xs font-medium">{item.nameSnapshot}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {formatNumber(Number(item.quantity))} × {formatARS(item.unitPriceCents)}
                  </p>
                </div>
                <span className="shrink-0 tabular-nums">{formatARS(item.subtotalCents)}</span>
              </div>
            ))}
          </div>

          <Separator />

          <div className="space-y-1">
            <div className="flex justify-between text-muted-foreground">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatARS(sale.subtotalCents)}</span>
            </div>
            {sale.discountCents > 0 ? (
              <div className="flex justify-between text-muted-foreground">
                <span>Descuento</span>
                <span className="tabular-nums">-{formatARS(sale.discountCents)}</span>
              </div>
            ) : null}
            <div className="flex justify-between pt-1 text-base font-bold">
              <span>TOTAL</span>
              <span className="tabular-nums">{formatARS(sale.totalCents)}</span>
            </div>
          </div>

          <Separator />

          <div className="space-y-1">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Pagos</p>
            {payments.map((payment) => (
              <div className="flex justify-between" key={payment.id}>
                <span>{PAYMENT_METHOD_LABELS[payment.method] ?? payment.method}</span>
                <span className="tabular-nums">{formatARS(payment.amountCents)}</span>
              </div>
            ))}
          </div>

          <p className="pt-2 text-center text-[11px] text-muted-foreground">
            ¡Gracias por tu compra!
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
