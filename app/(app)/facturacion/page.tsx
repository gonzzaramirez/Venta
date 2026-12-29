import { and, desc, eq, isNull, notInArray, sql } from 'drizzle-orm';
import Link from 'next/link';
import { connection } from 'next/server';
import { Download, FileText, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  issueCreditNoteAction,
  retryInvoiceAction,
  saveFiscalConfig,
} from '@/app/actions/fiscal';
import { InvoiceSaleButton } from '@/components/sales/invoice-sale-button';
import { DateRangeFilter } from '@/components/analytics/date-range-filter';
import { SelectField } from '@/components/forms/select-field';
import { TextField } from '@/components/forms/text-field';
import { PageHeader } from '@/components/layout/page-header';
import { ActionForm } from '@/components/ui/action-form';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldLabel } from '@/components/ui/field';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { withTenant } from '@/db';
import { fiscalConfigs, invoices, sales } from '@/db/schema';
import {
  formatInvoiceNumber,
  INVOICE_TYPE_LABELS,
  type InvoiceType,
  type TaxCondition,
} from '@/lib/arca-rules';
import { requirePageContext } from '@/lib/auth-context';
import { resolveDateRange } from '@/lib/date-range';
import { formatARS, formatDateNumeric, formatDateTime } from '@/lib/format';
import { hasPermission } from '@/lib/permissions';

export const instant = false;

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  await connection();
  const [params, ctx] = await Promise.all([searchParams, requirePageContext('reports:view')]);
  const tenantId = ctx.tenantId;
  const tz = ctx.timezone;
  const canConfigure = hasPermission(ctx.role, 'fiscal:manage');
  const canCancel = hasPermission(ctx.role, 'sales:cancel');
  const range = resolveDateRange(params, tz, 'month');

  // Fecha fiscal en hora argentina: para emitidas manda la fecha del CAE (issuedAt).
  const invoiceDateExpr = sql`coalesce(${invoices.issuedAt}, ${invoices.createdAt})`;
  const invConds = [eq(invoices.tenantId, tenantId)];
  if (range.fromDate) invConds.push(sql`${invoiceDateExpr} >= ${range.fromDate}`);
  if (range.toDate) invConds.push(sql`${invoiceDateExpr} <= ${range.toDate}`);

  const [[config], invoiceRows, allInvoicedSaleIds] = await Promise.all([
    withTenant(tenantId, (tx) =>
      tx.select().from(fiscalConfigs).where(eq(fiscalConfigs.tenantId, tenantId)).limit(1),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({
          id: invoices.id,
          saleId: invoices.saleId,
          saleNumber: sales.number,
          pointOfSale: invoices.pointOfSale,
          invoiceType: invoices.invoiceType,
          number: invoices.number,
          cae: invoices.cae,
          caeExpiresAt: invoices.caeExpiresAt,
          status: invoices.status,
          totalCents: invoices.totalCents,
          netCents: invoices.netCents,
          vatCents: invoices.vatCents,
          customerName: invoices.customerName,
          creditNoteOfInvoiceId: invoices.creditNoteOfInvoiceId,
          errorMessage: invoices.errorMessage,
          issuedAt: invoices.issuedAt,
          createdAt: invoices.createdAt,
        })
        .from(invoices)
        .innerJoin(sales, eq(invoices.saleId, sales.id))
        .where(and(...invConds))
        .orderBy(desc(invoices.issuedAt), desc(invoices.createdAt))
        .limit(100),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({ saleId: invoices.saleId })
        .from(invoices)
        .where(and(eq(invoices.tenantId, tenantId), isNull(invoices.creditNoteOfInvoiceId))),
    ),
  ]);

  const invoicedSet = allInvoicedSaleIds.map((r) => r.saleId);
  const uninvoicedSales = config
    ? await withTenant(tenantId, (tx) => {
        const conds = [eq(sales.tenantId, tenantId), eq(sales.status, 'completed')];
        if (invoicedSet.length > 0) conds.push(notInArray(sales.id, invoicedSet));
        return tx
          .select({
            id: sales.id,
            number: sales.number,
            totalCents: sales.totalCents,
            soldAt: sales.soldAt,
          })
          .from(sales)
          .where(and(...conds))
          .orderBy(desc(sales.soldAt))
          .limit(12);
      })
    : [];

  const issuedCount = invoiceRows.filter((i) => i.status === 'issued').length;
  const pendingCount = invoiceRows.filter((i) => i.status !== 'issued').length;
  const issuedTotalCents = invoiceRows
    .filter((i) => i.status === 'issued')
    .reduce((sum, i) => sum + (i.invoiceType.startsWith('NC_') ? -i.totalCents : i.totalCents), 0);

  const creditedOriginalIds = new Set(
    invoiceRows
      .map((i) => i.creditNoteOfInvoiceId)
      .filter((id): id is string => Boolean(id)),
  );

  const exportQuery = new URLSearchParams({ range: range.preset });
  if (range.fromInput) exportQuery.set('from', range.fromInput);
  if (range.toInput) exportQuery.set('to', range.toInput);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Facturación ARCA / AFIP"
        description={`Comprobantes A, B y C con CAE, notas de crédito y Libro IVA Ventas · ${range.label}.`}
        actions={
          <a
            className={buttonVariants({ size: 'sm', variant: 'outline' })}
            href={`/api/fiscal/iva-export?${exportQuery.toString()}`}
          >
            <Download className="size-4" />
            Libro IVA Ventas CSV
          </a>
        }
      />

      <DateRangeFilter fromInput={range.fromInput} preset={range.preset} toInput={range.toInput} />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Emitidos ({range.label})</CardDescription>
            <CardTitle className="font-mono text-3xl tabular-nums">{issuedCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Facturado neto (menos NC)</CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {formatARS(issuedTotalCents)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Pendientes / Reintentar</CardDescription>
            <CardTitle className="font-mono text-3xl tabular-nums">{pendingCount}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      {canConfigure ? (
        <Card className="mb-6">
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle>Configuración fiscal del comercio</CardTitle>
              <CardDescription>
                Usá modo <strong>Simulación</strong> para emitir comprobantes de prueba al instante,
                o cargá tu certificado X.509 cifrado para Homologación / Producción ARCA.
              </CardDescription>
            </div>
            {config ? (
              <Badge className="gap-1" variant="secondary">
                <ShieldCheck className="size-3.5" />
                {config.environment === 'simulation'
                  ? 'Simulación activa'
                  : config.environment === 'homologacion'
                    ? 'ARCA Homologación'
                    : 'ARCA Producción'}
              </Badge>
            ) : (
              <Badge variant="outline">Sin configurar</Badge>
            )}
          </CardHeader>
          <CardContent>
            <ActionForm
              action={saveFiscalConfig}
              className="grid gap-4"
              success={{ title: 'Configuración fiscal guardada' }}
            >
              <div className="grid gap-4 sm:grid-cols-3">
                <TextField
                  defaultValue={config?.cuit ?? ''}
                  label="CUIT (11 dígitos)"
                  name="cuit"
                  placeholder="20-12345678-9"
                  required
                />
                <TextField
                  defaultValue={config?.businessName ?? ctx.tenant.name}
                  label="Razón social"
                  name="businessName"
                  required
                />
                <TextField
                  defaultValue={String(config?.pointOfSale ?? 1)}
                  label="Punto de venta"
                  name="pointOfSale"
                  placeholder="1"
                  required
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField
                  defaultValue={config?.taxCondition ?? 'monotributo'}
                  label="Condición frente al IVA"
                  name="taxCondition"
                  options={[
                    { value: 'monotributo', label: 'Monotributista (Factura C)' },
                    {
                      value: 'responsable_inscripto',
                      label: 'Responsable Inscripto (Factura A / B)',
                    },
                  ]}
                />
                <SelectField
                  defaultValue={config?.environment ?? 'simulation'}
                  label="Entorno ARCA"
                  name="environment"
                  options={[
                    { value: 'simulation', label: 'Simulación local (pruebas sin certificado)' },
                    { value: 'homologacion', label: 'ARCA Homologación (WSAA/WSFEv1)' },
                    { value: 'produccion', label: 'ARCA Producción (WSAA/WSFEv1)' },
                  ]}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="certPem">
                    Certificado PEM (opcional —{' '}
                    {config?.certPemEncrypted ? 'ya cargado y cifrado' : 'sin cargar'})
                  </FieldLabel>
                  <Textarea
                    id="certPem"
                    name="certPem"
                    placeholder="-----BEGIN CERTIFICATE----- (dejar vacío para conservar el actual)"
                    rows={2}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="privateKey">
                    Clave privada PEM (opcional —{' '}
                    {config?.privateKeyEncrypted ? 'ya cargada y cifrada' : 'sin cargar'})
                  </FieldLabel>
                  <Textarea
                    id="privateKey"
                    name="privateKey"
                    placeholder="-----BEGIN PRIVATE KEY----- (se guarda cifrada con AES-256-GCM)"
                    rows={2}
                  />
                </Field>
              </div>

              <Field
                className="rounded-[10px] border border-border bg-paper px-3 py-2.5"
                orientation="horizontal"
              >
                <FieldLabel htmlFor="autoIssueOnSale">
                  Emitir factura automáticamente al cobrar cada venta (sin marcar la casilla en
                  Ventas)
                </FieldLabel>
                <input
                  className="size-4 accent-lime-voltage"
                  defaultChecked={config?.autoIssueOnSale ?? false}
                  id="autoIssueOnSale"
                  name="autoIssueOnSale"
                  type="checkbox"
                />
              </Field>
              <p className="text-xs text-muted-foreground">
                Si lo dejás desactivado, cada venta se puede facturar opcionalmente tildando
                &ldquo;Facturar esta venta&rdquo; en el mostrador, o después desde el ticket o esta
                pantalla.
              </p>

              <Button className="w-fit" type="submit">
                Guardar configuración fiscal
              </Button>
            </ActionForm>
          </CardContent>
        </Card>
      ) : null}

      {config && uninvoicedSales.length > 0 ? (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Ventas sin facturar</CardTitle>
            <CardDescription>
              Emití el comprobante eligiendo la condición y los datos del receptor (por defecto
              Consumidor Final).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {uninvoicedSales.map((sale) => (
                <InvoiceSaleButton
                  emitterTaxCondition={config.taxCondition as TaxCondition}
                  key={sale.id}
                  label={`Facturar #${sale.number} · ${formatARS(sale.totalCents)}`}
                  saleId={sale.id}
                  saleNumber={sale.number}
                  size="sm"
                  totalCents={sale.totalCents}
                  variant="outline"
                />
              ))}
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <div className="space-y-1">
            <CardTitle>Comprobantes</CardTitle>
            <CardDescription>Últimos 100 comprobantes del período.</CardDescription>
          </div>
          <Badge variant="secondary">{invoiceRows.length}</Badge>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Comprobante</TableHead>
                <TableHead>Fecha</TableHead>
                <TableHead>Receptor</TableHead>
                <TableHead>CAE</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoiceRows.length === 0 ? (
                <TableRow>
                  <TableCell className="h-24 text-center text-muted-foreground" colSpan={7}>
                    Todavía no emitiste comprobantes en este período.
                  </TableCell>
                </TableRow>
              ) : (
                invoiceRows.map((inv) => {
                  const isCreditNote = Boolean(inv.creditNoteOfInvoiceId);
                  const canCredit =
                    canCancel &&
                    inv.status === 'issued' &&
                    !isCreditNote &&
                    !creditedOriginalIds.has(inv.id);

                  return (
                    <TableRow key={inv.id}>
                      <TableCell>
                        <p className="font-mono text-sm font-medium tabular-nums">
                          {INVOICE_TYPE_LABELS[inv.invoiceType as InvoiceType] ?? inv.invoiceType}{' '}
                          {formatInvoiceNumber(inv.pointOfSale, inv.number)}
                        </p>
                        <p className="text-xs text-muted-foreground">Venta #{inv.saleNumber}</p>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                        {formatDateTime(inv.issuedAt ?? inv.createdAt, tz)}
                      </TableCell>
                      <TableCell>{inv.customerName ?? 'Consumidor Final'}</TableCell>
                      <TableCell className="font-mono text-xs tabular-nums">
                        {inv.cae ? (
                          <div>
                            <p>{inv.cae}</p>
                            {inv.caeExpiresAt ? (
                              <p className="text-[11px] text-muted-foreground">
                                Vto {formatDateNumeric(inv.caeExpiresAt, tz)}
                              </p>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant={inv.status === 'issued' ? 'secondary' : 'destructive'}>
                          {inv.status === 'issued' ? 'Emitida' : 'Pendiente ARCA'}
                        </Badge>
                        {inv.errorMessage ? (
                          <p className="mt-1 max-w-[200px] truncate text-[11px] text-destructive">
                            {inv.errorMessage}
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right font-mono font-medium tabular-nums">
                        {isCreditNote ? '−' : ''}
                        {formatARS(inv.totalCents)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1">
                          {inv.status !== 'issued' ? (
                            <ActionForm action={retryInvoiceAction} silent>
                              <input name="invoiceId" type="hidden" value={inv.id} />
                              <Button size="xs" type="submit" variant="outline">
                                <RefreshCw className="size-3.5" />
                                Reintentar
                              </Button>
                            </ActionForm>
                          ) : (
                            <Link
                              className={buttonVariants({ size: 'xs', variant: 'outline' })}
                              href={`/facturacion/${inv.id}`}
                            >
                              <FileText className="size-3.5" />
                              PDF
                            </Link>
                          )}
                          {canCredit ? (
                            <ActionForm
                              action={issueCreditNoteAction}
                              silent
                            >
                              <input name="invoiceId" type="hidden" value={inv.id} />
                              <input name="reason" type="hidden" value="Anulación manual" />
                              <Button size="xs" type="submit" variant="ghost">
                                Nota de crédito
                              </Button>
                            </ActionForm>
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
