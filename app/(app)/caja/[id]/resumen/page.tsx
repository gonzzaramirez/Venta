import { and, eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { ArrowLeft } from 'lucide-react';
import { PrintButton } from '@/components/print/print-button';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { withTenant } from '@/db';
import { cashSessions, tenants, users } from '@/db/schema';
import { requirePageContext } from '@/lib/auth-context';
import { movementsInSession, salesInSession, summarizeCashSession } from '@/lib/cash';
import { formatARS, formatDateTime } from '@/lib/format';
import { PAYMENT_METHOD_LABELS } from '@/lib/pos';

export const instant = false;

const sessionCloser = alias(users, 'session_closer');

export default async function CashSessionSummaryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const [{ id }, ctx] = await Promise.all([params, requirePageContext('cash:view_expected')]);
  const tenantId = ctx.tenantId;
  const tz = ctx.timezone;

  const [[tenant], [session], byMethod, movements] = await Promise.all([
    withTenant(tenantId, (tx) =>
      tx
        .select({ name: tenants.name, address: tenants.address, cuit: tenants.cuit })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({
          id: cashSessions.id,
          openedAt: cashSessions.openedAt,
          closedAt: cashSessions.closedAt,
          openingAmountCents: cashSessions.openingAmountCents,
          closingAmountCents: cashSessions.closingAmountCents,
          expectedCashCents: cashSessions.expectedCashCents,
          differenceCents: cashSessions.differenceCents,
          blindClose: cashSessions.blindClose,
          reconciledAt: cashSessions.reconciledAt,
          reconciliationNote: cashSessions.reconciliationNote,
          notes: cashSessions.notes,
          cashierName: users.name,
          cashierEmail: users.email,
          closedByName: sessionCloser.name,
          closedByEmail: sessionCloser.email,
        })
        .from(cashSessions)
        .leftJoin(users, eq(cashSessions.userId, users.id))
        .leftJoin(sessionCloser, eq(cashSessions.closedByUserId, sessionCloser.id))
        .where(and(eq(cashSessions.id, id), eq(cashSessions.tenantId, tenantId)))
        .limit(1),
    ),
    salesInSession(tenantId, id),
    movementsInSession(tenantId, id),
  ]);

  if (!session) notFound();

  const summary = summarizeCashSession(
    session.openingAmountCents,
    byMethod,
    session.closingAmountCents,
    movements,
  );

  const expectedCash = session.expectedCashCents ?? summary.expectedCashCents;
  const diff = session.differenceCents ?? summary.differenceCents;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="no-print flex items-center justify-between gap-2">
        <Link className={buttonVariants({ size: 'sm', variant: 'outline' })} href="/caja">
          <ArrowLeft />
          Volver a Caja
        </Link>
        <PrintButton />
      </div>

      <Card className="bg-paper print:border-0 print:shadow-none">
        <CardContent className="space-y-6 p-6 md:p-8 print:p-2">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Resumen de turno de caja
              </p>
              <h1 className="text-2xl font-black tracking-[-0.03em] text-obsidian">
                {tenant?.name ?? ctx.tenant.name}
              </h1>
              {tenant?.address ? (
                <p className="text-xs text-muted-foreground">{tenant.address}</p>
              ) : null}
              {tenant?.cuit ? (
                <p className="text-xs text-muted-foreground">CUIT: {tenant.cuit}</p>
              ) : null}
            </div>
            <div className="text-right text-xs text-muted-foreground">
              <p className="font-medium text-foreground">
                Abrió: {session.cashierName ?? session.cashierEmail ?? 'Usuario'}
              </p>
              {session.closedAt ? (
                <p className="font-medium text-foreground">
                  Cerró: {session.closedByName ?? session.closedByEmail ?? '—'}
                </p>
              ) : null}
              <p>Apertura: {formatDateTime(session.openedAt, tz)}</p>
              <p>
                Cierre:{' '}
                {session.closedAt
                  ? formatDateTime(session.closedAt, tz)
                  : 'Turno abierto'}
              </p>
            </div>
          </div>

          <Separator />

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <p className="text-xs text-muted-foreground">Efectivo esperado</p>
              <p className="font-mono text-xl font-semibold tabular-nums">
                {formatARS(expectedCash)}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Efectivo contado</p>
              <p className="font-mono text-xl font-semibold tabular-nums">
                {session.closingAmountCents !== null
                  ? formatARS(session.closingAmountCents)
                  : 'Pendiente'}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Diferencia</p>
              <p
                className={`font-mono text-xl font-semibold tabular-nums ${
                  diff === 0 || diff === null ? 'text-forest-ink' : 'text-destructive'
                }`}
              >
                {diff === null ? '—' : `${diff > 0 ? '+' : ''}${formatARS(diff)}`}
              </p>
            </div>
          </div>

          <div className="rounded-[10px] border border-border bg-fog/50 p-4 text-sm">
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Fondo inicial</span>
                <span className="font-mono tabular-nums">
                  {formatARS(summary.openingAmountCents)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Ventas en efectivo</span>
                <span className="font-mono tabular-nums">+{formatARS(summary.cashSoldCents)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Ingresos de caja</span>
                <span className="font-mono tabular-nums">+{formatARS(summary.cashInCents)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Retiros de caja</span>
                <span className="font-mono tabular-nums">−{formatARS(summary.cashOutCents)}</span>
              </div>
              <div className="flex justify-between border-t border-border pt-2 font-medium sm:col-span-2">
                <span>Total vendido (todos los medios)</span>
                <span className="font-mono tabular-nums">{formatARS(summary.totalSoldCents)}</span>
              </div>
            </div>
          </div>

          <div>
            <h2 className="mb-2 text-sm font-semibold text-obsidian">Ventas por medio de pago</h2>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Medio</TableHead>
                  <TableHead className="text-right">Ventas</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {byMethod.length === 0 ? (
                  <TableRow>
                    <TableCell className="text-center text-muted-foreground" colSpan={3}>
                      Sin ventas registradas en este turno.
                    </TableCell>
                  </TableRow>
                ) : (
                  byMethod.map((row) => (
                    <TableRow key={row.method}>
                      <TableCell>{PAYMENT_METHOD_LABELS[row.method] ?? row.method}</TableCell>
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
          </div>

          <div>
            <h2 className="mb-2 text-sm font-semibold text-obsidian">
              Ingresos y retiros de efectivo
            </h2>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Hora</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Motivo</TableHead>
                  <TableHead className="text-right">Monto</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {movements.length === 0 ? (
                  <TableRow>
                    <TableCell className="text-center text-muted-foreground" colSpan={4}>
                      Sin movimientos manuales en este turno.
                    </TableCell>
                  </TableRow>
                ) : (
                  movements.map((mov) => (
                    <TableRow key={mov.id}>
                      <TableCell className="font-mono text-xs tabular-nums">
                        {mov.createdAt.toLocaleTimeString('es-AR', {
                          hour: '2-digit',
                          minute: '2-digit',
                          timeZone: tz,
                        })}
                      </TableCell>
                      <TableCell>
                        <Badge variant={mov.type === 'in' ? 'secondary' : 'outline'}>
                          {mov.type === 'in' ? 'Ingreso' : 'Retiro'}
                        </Badge>
                      </TableCell>
                      <TableCell>{mov.reason}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {mov.type === 'in' ? '+' : '−'}
                        {formatARS(mov.amountCents)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          {session.notes || session.reconciledAt ? (
            <>
              <Separator />
              <div className="space-y-1 text-xs text-muted-foreground">
                {session.notes ? <p>Notas del cajero: {session.notes}</p> : null}
                {session.reconciledAt ? (
                  <p>
                    Conciliado el {session.reconciledAt.toLocaleString('es-AR', { timeZone: tz })}
                    {session.reconciliationNote ? ` · ${session.reconciliationNote}` : ''}
                  </p>
                ) : null}
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
