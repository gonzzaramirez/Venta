import { and, eq, isNull } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { ArrowLeft, MessageCircle } from 'lucide-react';
import { AutoPrint } from '@/components/print/auto-print';
import { PrintButton } from '@/components/print/print-button';
import { CancelSaleButton } from '@/components/sales/cancel-sale-dialog';
import { InvoiceSaleButton } from '@/components/sales/invoice-sale-button';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { withTenant } from '@/db';
import {
  auditLog,
  fiscalConfigs,
  invoices,
  saleItems,
  salePayments,
  sales,
  tenants,
  users,
} from '@/db/schema';
import {
  formatInvoiceNumber,
  INVOICE_TYPE_LABELS,
  type InvoiceType,
  type TaxCondition,
} from '@/lib/arca-rules';
import { hasPermission } from '@/lib/permissions';
import { requirePageContext } from '@/lib/auth-context';
import { formatARSExact, formatDateTime, formatNumber } from '@/lib/format';
import { PAYMENT_METHOD_LABELS } from '@/lib/pos';

export const instant = false;

export default async function SaleTicketPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ autoPrint?: string }>;
}) {
  await connection();
  const [{ id }, { autoPrint }, ctx] = await Promise.all([
    params,
    searchParams,
    requirePageContext('sales:view'),
  ]);
  const tenantId = ctx.tenantId;
  const tz = ctx.timezone;
  const canCancel = hasPermission(ctx.role, 'sales:cancel');
  const canInvoice = hasPermission(ctx.role, 'sales:create');
  const canViewInvoices = hasPermission(ctx.role, 'reports:view');

  const [[tenant], [sale], items, payments, auditRows, [invoice], [fiscalConfig]] = await Promise.all([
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
    withTenant(tenantId, (tx) =>
      tx
        .select({ metadata: auditLog.metadata })
        .from(auditLog)
        .where(
          and(
            eq(auditLog.tenantId, tenantId),
            eq(auditLog.action, 'sale.created'),
            eq(auditLog.entity, 'sale'),
            eq(auditLog.entityId, id),
          ),
        )
        .limit(1),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select()
        .from(invoices)
        .where(
          and(
            eq(invoices.tenantId, tenantId),
            eq(invoices.saleId, id),
            isNull(invoices.creditNoteOfInvoiceId),
          ),
        )
        .limit(1),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({ taxCondition: fiscalConfigs.taxCondition })
        .from(fiscalConfigs)
        .where(eq(fiscalConfigs.tenantId, tenantId))
        .limit(1),
    ),
  ]);

  if (!sale) notFound();

  const meta = (auditRows[0]?.metadata ?? {}) as Record<string, unknown>;
  const cashReceivedMeta = typeof meta.cashReceivedCents === 'number' ? meta.cashReceivedCents : null;
  const changeMeta =
    typeof meta.changeCents === 'number' ? meta.changeCents : cashReceivedMeta !== null ? 0 : null;

  const dateText = formatDateTime(sale.soldAt, tz);
  const tenantName = tenant?.name ?? ctx.tenant.name;
  const whatsappLines = [
    `*${tenantName}*`,
    `Comprobante de venta #${sale.number}`,
    `Fecha: ${dateText}`,
    '',
    ...items.map(
      (item) =>
        `• ${item.nameSnapshot} × ${formatNumber(Number(item.quantity))} — ${formatARSExact(item.subtotalCents)}`,
    ),
    '',
    ...(sale.discountCents > 0 ? [`Descuento: -${formatARSExact(sale.discountCents)}`] : []),
    `*Total: ${formatARSExact(sale.totalCents)}*`,
    ...(invoice && invoice.status === 'issued'
      ? [
          `${INVOICE_TYPE_LABELS[invoice.invoiceType as InvoiceType] ?? 'Factura'} ${formatInvoiceNumber(invoice.pointOfSale, invoice.number)}${invoice.cae ? ` · CAE ${invoice.cae}` : ''}`,
        ]
      : []),
    `Pago: ${payments.map((p) => `${PAYMENT_METHOD_LABELS[p.method] ?? p.method} (${formatARSExact(p.amountCents)})`).join(', ')}`,
    ...(cashReceivedMeta !== null && cashReceivedMeta > 0
      ? [`Recibido: ${formatARSExact(cashReceivedMeta)} · Vuelto: ${formatARSExact(changeMeta ?? 0)}`]
      : []),
    ...(sale.status === 'cancelled' ? ['*ESTA VENTA FUE ANULADA*'] : []),
  ];
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(whatsappLines.join('\n'))}`;

  return (
    <div className="mx-auto max-w-md space-y-4">
      <AutoPrint enabled={autoPrint === '1'} />

      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link
          className={buttonVariants({ size: 'sm', variant: 'outline' })}
          href="/ventas/historial"
        >
          <ArrowLeft />
          Volver
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {invoice && canViewInvoices ? (
            <Link
              className={buttonVariants({ size: 'sm', variant: 'outline' })}
              href={`/facturacion/${invoice.id}`}
            >
              Ver factura
            </Link>
          ) : null}
          {!invoice && sale.status !== 'cancelled' && fiscalConfig && canInvoice ? (
            <InvoiceSaleButton
              emitterTaxCondition={fiscalConfig.taxCondition as TaxCondition}
              saleId={sale.id}
              saleNumber={sale.number}
              size="sm"
              totalCents={sale.totalCents}
            />
          ) : null}
          {sale.status !== 'cancelled' && canCancel ? (
            <CancelSaleButton
              saleId={sale.id}
              saleNumber={sale.number}
              size="sm"
              totalCents={sale.totalCents}
              variant="destructive"
            />
          ) : null}
          <a
            className={buttonVariants({ size: 'sm', variant: 'outline' })}
            href={whatsappUrl}
            rel="noopener noreferrer"
            target="_blank"
          >
            <MessageCircle className="size-4" />
            WhatsApp
          </a>
          <PrintButton label="Imprimir" />
        </div>
      </div>

      <Card className="ticket-paper bg-paper print:border-0 print:shadow-none">
        <CardContent className="space-y-4 p-6 font-mono text-xs text-obsidian print:p-2">
          <div className="space-y-1 text-center">
            <p className="font-sans text-lg font-black tracking-[-0.03em]">{tenantName}</p>
            {tenant?.address ? <p className="text-muted-foreground">{tenant.address}</p> : null}
            {tenant?.cuit ? <p className="text-muted-foreground">CUIT: {tenant.cuit}</p> : null}
            {invoice && invoice.status === 'issued' ? (
              <p className="pt-1 text-[11px] font-semibold uppercase tracking-wider text-forest-ink">
                {INVOICE_TYPE_LABELS[invoice.invoiceType as InvoiceType] ?? 'Factura'}{' '}
                {formatInvoiceNumber(invoice.pointOfSale, invoice.number)}
              </p>
            ) : invoice ? (
              <p className="pt-1 text-[11px] font-semibold uppercase tracking-wider text-warn">
                Factura pendiente de emisión
              </p>
            ) : (
              <p className="pt-1 text-[11px] uppercase tracking-wider text-muted-foreground">
                Comprobante no válido como factura
              </p>
            )}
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
                    {formatNumber(Number(item.quantity))} × {formatARSExact(item.unitPriceCents)}
                  </p>
                </div>
                <span className="shrink-0 tabular-nums">{formatARSExact(item.subtotalCents)}</span>
              </div>
            ))}
          </div>

          <Separator />

          <div className="space-y-1">
            <div className="flex justify-between text-muted-foreground">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatARSExact(sale.subtotalCents)}</span>
            </div>
            {sale.discountCents > 0 ? (
              <div className="flex justify-between text-muted-foreground">
                <span>Descuento</span>
                <span className="tabular-nums">-{formatARSExact(sale.discountCents)}</span>
              </div>
            ) : null}
            <div className="flex justify-between pt-1 text-base font-bold">
              <span>TOTAL</span>
              <span className="tabular-nums">{formatARSExact(sale.totalCents)}</span>
            </div>
          </div>

          <Separator />

          <div className="space-y-1">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Pagos</p>
            {payments.map((payment) => (
              <div className="flex justify-between" key={payment.id}>
                <span>{PAYMENT_METHOD_LABELS[payment.method] ?? payment.method}</span>
                <span className="tabular-nums">{formatARSExact(payment.amountCents)}</span>
              </div>
            ))}
            {cashReceivedMeta !== null && cashReceivedMeta > 0 ? (
              <>
                <div className="flex justify-between pt-1 text-muted-foreground">
                  <span>Efectivo recibido</span>
                  <span className="tabular-nums">{formatARSExact(cashReceivedMeta)}</span>
                </div>
                <div className="flex justify-between font-semibold">
                  <span>Vuelto</span>
                  <span className="tabular-nums">{formatARSExact(changeMeta ?? 0)}</span>
                </div>
              </>
            ) : null}
          </div>

          {invoice ? (
            <>
              <Separator />
              <div className="space-y-1">
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  Factura electrónica
                </p>
                <div className="flex justify-between">
                  <span>{INVOICE_TYPE_LABELS[invoice.invoiceType as InvoiceType] ?? invoice.invoiceType}</span>
                  <span className="tabular-nums">
                    {formatInvoiceNumber(invoice.pointOfSale, invoice.number)}
                  </span>
                </div>
                {invoice.cae ? (
                  <div className="flex justify-between text-muted-foreground">
                    <span>CAE</span>
                    <span className="tabular-nums">{invoice.cae}</span>
                  </div>
                ) : null}
                <div className="flex justify-between text-muted-foreground">
                  <span>Receptor</span>
                  <span className="max-w-[65%] truncate text-right">
                    {invoice.customerName ?? 'Consumidor Final'}
                    {invoice.customerDocNumber ? ` · ${invoice.customerDocNumber}` : ''}
                  </span>
                </div>
                {invoice.status !== 'issued' ? (
                  <p className="rounded border border-warn/40 bg-warn-soft p-2 text-warn">
                    Comprobante pendiente de emisión
                    {invoice.errorMessage ? `: ${invoice.errorMessage}` : ''}
                  </p>
                ) : null}
              </div>
            </>
          ) : null}

          <p className="pt-2 text-center text-[11px] text-muted-foreground">
            ¡Gracias por tu compra!
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
