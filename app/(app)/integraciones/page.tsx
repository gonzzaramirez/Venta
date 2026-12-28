import { eq } from 'drizzle-orm';
import Link from 'next/link';
import { connection } from 'next/server';
import { ArrowRight, CheckCircle2, CreditCard, FileCheck2 } from 'lucide-react';
import { saveMpConnection } from '@/app/actions/mercadopago';
import { SelectField } from '@/components/forms/select-field';
import { TextField } from '@/components/forms/text-field';
import { PageHeader } from '@/components/layout/page-header';
import { ActionForm } from '@/components/ui/action-form';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldLabel } from '@/components/ui/field';
import { withTenant } from '@/db';
import { fiscalConfigs, mpConnections } from '@/db/schema';
import { requirePageContext } from '@/lib/auth-context';

export const instant = false;

export default async function IntegrationsPage() {
  await connection();
  const ctx = await requirePageContext('integrations:manage');
  const tenantId = ctx.tenantId;

  const [[fiscal], [mp]] = await Promise.all([
    withTenant(tenantId, (tx) =>
      tx.select().from(fiscalConfigs).where(eq(fiscalConfigs.tenantId, tenantId)).limit(1),
    ),
    withTenant(tenantId, (tx) =>
      tx.select().from(mpConnections).where(eq(mpConnections.tenantId, tenantId)).limit(1),
    ),
  ]);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        title="Integraciones"
        description="Conectá facturación electrónica ARCA y conciliación automática con Mercado Pago."
      />

      <Card>
        <CardHeader className="flex-row items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-linen-mist text-forest-ink">
              <FileCheck2 className="size-5" />
            </div>
            <div className="space-y-1">
              <CardTitle>ARCA / AFIP — Facturación Electrónica</CardTitle>
              <CardDescription>
                Emisión de Facturas A, B y C con CAE, notas de crédito automáticas y Libro IVA
                Ventas.
              </CardDescription>
            </div>
          </div>
          {fiscal ? (
            <Badge className="gap-1" variant="secondary">
              <CheckCircle2 className="size-3.5" />
              {fiscal.environment === 'simulation' ? 'Simulación' : fiscal.environment}
            </Badge>
          ) : (
            <Badge variant="outline">Pendiente</Badge>
          )}
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {fiscal
              ? `CUIT ${fiscal.cuit} · Punto de venta ${String(fiscal.pointOfSale).padStart(4, '0')} · ${fiscal.autoIssueOnSale ? 'Emisión automática al cobrar' : 'Emisión manual'}`
              : 'Todavía no cargaste los datos fiscales del comercio.'}
          </p>
          <Link className={buttonVariants({ size: 'sm', variant: 'outline' })} href="/facturacion">
            Ir a Facturación
            <ArrowRight className="size-4" />
          </Link>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-linen-mist text-forest-ink">
              <CreditCard className="size-5" />
            </div>
            <div className="space-y-1">
              <CardTitle>Mercado Pago — Point, QR y Conciliación de Caja</CardTitle>
              <CardDescription>
                Al cerrar cada turno, cruza las ventas cobradas con Mercado Pago contra tus pagos
                reales (comisiones, retenciones SIRTAC y cobros sin venta).
              </CardDescription>
            </div>
          </div>
          {mp?.active ? (
            <Badge className="gap-1" variant="secondary">
              <CheckCircle2 className="size-3.5" />
              {mp.mode === 'live' ? 'Conectado (Live)' : 'Simulación activa'}
            </Badge>
          ) : (
            <Badge variant="outline">Desconectado</Badge>
          )}
        </CardHeader>
        <CardContent>
          <ActionForm
            action={saveMpConnection}
            className="grid gap-4"
            success={{ title: 'Integración de Mercado Pago guardada' }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                defaultValue={mp?.mode ?? 'simulation'}
                label="Modo"
                name="mode"
                options={[
                  { value: 'simulation', label: 'Simulación (pruebas de conciliación)' },
                  { value: 'live', label: 'Producción / Live (API Mercado Pago)' },
                ]}
              />
              <TextField
                label={`Access Token (${mp?.accessTokenEncrypted ? 'guardado cifrado' : 'solo modo Live'})`}
                name="accessToken"
                placeholder="APP_USR-... (dejar vacío para conservar actual)"
                type="password"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                defaultValue={mp?.storeExternalId ?? ''}
                label="External Store ID (opcional)"
                name="storeExternalId"
                placeholder="SUC001"
              />
              <TextField
                defaultValue={mp?.posExternalId ?? ''}
                label="External POS / Terminal Point ID (opcional)"
                name="posExternalId"
                placeholder="CAJA01"
              />
            </div>

            <Field
              className="rounded-[10px] border border-border bg-paper px-3 py-2.5"
              orientation="horizontal"
            >
              <FieldLabel htmlFor="mp-active">
                Activar conciliación automática de Mercado Pago al cerrar cada turno
              </FieldLabel>
              <input
                className="size-4 accent-lime-voltage"
                defaultChecked={mp?.active ?? true}
                id="mp-active"
                name="active"
                type="checkbox"
              />
            </Field>

            <div className="rounded-[10px] border border-border bg-fog/60 p-3 text-xs text-muted-foreground">
              Webhook para notificaciones Point / QR:{' '}
              <code className="font-mono text-foreground">/api/webhooks/mercadopago</code>
            </div>

            <Button className="w-fit" type="submit">
              Guardar configuración de Mercado Pago
            </Button>
          </ActionForm>
        </CardContent>
      </Card>
    </div>
  );
}
