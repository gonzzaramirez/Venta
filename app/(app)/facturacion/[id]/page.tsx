import { and, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { PrintButton } from '@/components/print/print-button';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { withTenant } from '@/db';
import { fiscalConfigs, invoices, saleItems, tenants } from '@/db/schema';
import {
  formatInvoiceNumber,
  INVOICE_TYPE_LABELS,
  type InvoiceType,
} from '@/lib/arca-rules';
import { requirePageContext } from '@/lib/auth-context';
import { formatARS, formatNumber } from '@/lib/format';

export const instant = false;

export default async function InvoiceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const [{ id }, ctx] = await Promise.all([params, requirePageContext('reports:view')]);
  const tenantId = ctx.tenantId;
  const tz = ctx.timezone;

  const [[inv], [config], [tenant]] = await Promise.all([
    withTenant(tenantId, (tx) =>
      tx
        .select()
        .from(invoices)
        .where(and(eq(invoices.id, id), eq(invoices.tenantId, tenantId)))
        .limit(1),
    ),
    withTenant(tenantId, (tx) =>
      tx.select().from(fiscalConfigs).where(eq(fiscalConfigs.tenantId, tenantId)).limit(1),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({ name: tenants.name, address: tenants.address })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1),
    ),
  ]);

  if (!inv) notFound();

  const items = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(saleItems)
      .where(and(eq(saleItems.saleId, inv.saleId), eq(saleItems.tenantId, tenantId))),
  );

  const letter = inv.invoiceType.replace('NC_', '');
  const fullNumber = formatInvoiceNumber(inv.pointOfSale, inv.number);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="no-print flex items-center justify-between gap-2">
        <Link className={buttonVariants({ size: 'sm', variant: 'outline' })} href="/facturacion">
          <ArrowLeft />
          Volver a Facturación
        </Link>
        <PrintButton label="Imprimir / Guardar PDF" />
      </div>

      <Card className="bg-paper print:border-0 print:shadow-none">
        <CardContent className="space-y-6 p-6 md:p-8 print:p-2">
          <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-4">
            <div>
              <p className="text-lg font-black tracking-[-0.03em] text-obsidian">
                {config?.businessName ?? tenant?.name ?? ctx.tenant.name}
              </p>
              {tenant?.address ? (
                <p className="text-xs text-muted-foreground">{tenant.address}</p>
              ) : null}
              <p className="mt-1 text-xs text-muted-foreground">
                {config?.taxCondition === 'responsable_inscripto'
                  ? 'IVA Responsable Inscripto'
                  : 'Responsable Monotributo'}
              </p>
            </div>

            <div className="flex flex-col items-center justify-center rounded-[10px] border-2 border-obsidian px-4 py-2 text-center">
              <span className="text-3xl font-black leading-none text-obsidian">{letter}</span>
              <span className="font-mono text-[10px] text-muted-foreground">
                COD. {String(inv.cbteTipo).padStart(3, '0')}
              </span>
            </div>

            <div className="text-right text-xs">
              <p className="text-sm font-bold text-obsidian">
                {INVOICE_TYPE_LABELS[inv.invoiceType as InvoiceType] ?? inv.invoiceType}
              </p>
              <p className="font-mono text-sm font-semibold tabular-nums">{fullNumber}</p>
              <p className="text-muted-foreground">
                Fecha:{' '}
                {(inv.issuedAt ?? inv.createdAt).toLocaleDateString('es-AR', { timeZone: tz })}
              </p>
              {config?.cuit ? (
                <p className="font-mono text-muted-foreground">CUIT: {config.cuit}</p>
              ) : null}
            </div>
          </div>

          <Separator />

          <div className="flex flex-wrap justify-between gap-2 text-xs">
            <div>
              <p className="text-muted-foreground">Receptor</p>
              <p className="font-medium text-foreground">
                {inv.customerName ?? 'Consumidor Final'}
              </p>
            </div>
            {inv.customerDocNumber ? (
              <div className="text-right">
                <p className="text-muted-foreground">Documento</p>
                <p className="font-mono">{inv.customerDocNumber}</p>
              </div>
            ) : null}
          </div>

          <div className="divide-y divide-border rounded-[10px] border border-border">
            {items.map((item) => (
              <div
                className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                key={item.id}
              >
                <div>
                  <p className="font-medium">{item.nameSnapshot}</p>
                  <p className="font-mono text-xs text-muted-foreground">
                    {formatNumber(Number(item.quantity))} × {formatARS(item.unitPriceCents)}
                  </p>
                </div>
                <span className="font-mono font-medium tabular-nums">
                  {formatARS(item.subtotalCents)}
                </span>
              </div>
            ))}
          </div>

          <div className="ml-auto max-w-xs space-y-1 text-sm">
            {inv.vatCents > 0 ? (
              <>
                <div className="flex justify-between text-muted-foreground">
                  <span>Importe Neto Gravado</span>
                  <span className="font-mono tabular-nums">{formatARS(inv.netCents)}</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>IVA 21%</span>
                  <span className="font-mono tabular-nums">{formatARS(inv.vatCents)}</span>
                </div>
              </>
            ) : null}
            <div className="flex justify-between border-t border-border pt-2 text-lg font-bold text-obsidian">
              <span>Importe Total</span>
              <span className="font-mono tabular-nums">{formatARS(inv.totalCents)}</span>
            </div>
          </div>

          <Separator />

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] bg-linen-mist/70 p-4 text-xs text-forest-ink">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Badge variant="secondary">Comprobante autorizado ARCA</Badge>
                {config?.environment === 'simulation' ? (
                  <Badge variant="outline">Modo simulación</Badge>
                ) : null}
              </div>
              <p className="font-mono">
                <strong>CAE:</strong> {inv.cae ?? 'Pendiente'}
              </p>
              <p className="font-mono">
                <strong>Vto. CAE:</strong>{' '}
                {inv.caeExpiresAt
                  ? inv.caeExpiresAt.toLocaleDateString('es-AR', { timeZone: tz })
                  : '—'}
              </p>
            </div>
            {inv.qrPayload ? (
              <a
                className={buttonVariants({ size: 'xs', variant: 'outline' })}
                href={inv.qrPayload}
                rel="noopener noreferrer"
                target="_blank"
              >
                Verificar QR AFIP
                <ExternalLink className="size-3.5" />
              </a>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
