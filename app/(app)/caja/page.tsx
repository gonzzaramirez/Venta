import { and, desc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import Link from 'next/link';
import { connection } from 'next/server';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  FileText,
  RefreshCw,
} from 'lucide-react';
import {
  closeCashSession,
  openCashSession,
  reconcileCashSession,
  recordCashMovement,
} from '@/app/actions/cash';
import {
  approveMpReconciliationAction,
  runMpReconciliationAction,
} from '@/app/actions/mercadopago';
import { SelectField } from '@/components/forms/select-field';
import { TextField as Field } from '@/components/forms/text-field';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { withTenant } from '@/db';
import { cashSessions, mpConnections, mpReconciliations, users } from '@/db/schema';
import { requirePageContext } from '@/lib/auth-context';
import { movementsInSession, salesInSession, summarizeCashSession } from '@/lib/cash';
import { formatARS } from '@/lib/format';
import type { ReconciliationIssue } from '@/lib/mp-reconciliation';
import { hasPermission } from '@/lib/permissions';
import { PAYMENT_METHOD_LABELS } from '@/lib/pos';

export const instant = false;

export default async function CashPage() {
  await connection();
  const ctx = await requirePageContext('cash:operate');
  const tenantId = ctx.tenantId;
  const tz = ctx.timezone;
  const canViewExpected = hasPermission(ctx.role, 'cash:view_expected');
  const canReconcile = hasPermission(ctx.role, 'cash:reconcile');

  const [[session], closedSessions, [mpConn]] = await Promise.all([
    withTenant(tenantId, (tx) =>
      tx
        .select()
        .from(cashSessions)
        .where(and(eq(cashSessions.tenantId, tenantId), isNull(cashSessions.closedAt)))
        .orderBy(desc(cashSessions.openedAt))
        .limit(1),
    ),
    canViewExpected
      ? withTenant(tenantId, (tx) =>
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
            })
            .from(cashSessions)
            .leftJoin(users, eq(cashSessions.userId, users.id))
            .where(and(eq(cashSessions.tenantId, tenantId), isNotNull(cashSessions.closedAt)))
            .orderBy(desc(cashSessions.closedAt))
            .limit(15),
        )
      : Promise.resolve([]),
    canViewExpected
      ? withTenant(tenantId, (tx) =>
          tx
            .select({ id: mpConnections.id, active: mpConnections.active, mode: mpConnections.mode })
            .from(mpConnections)
            .where(eq(mpConnections.tenantId, tenantId))
            .limit(1),
        )
      : Promise.resolve([]),
  ]);

  const closedSessionIds = closedSessions.map((c) => c.id);

  const [byMethod, sessionMovements, reconciliations] = await Promise.all([
    session && canViewExpected ? salesInSession(tenantId, session.id) : Promise.resolve([]),
    session ? movementsInSession(tenantId, session.id) : Promise.resolve([]),
    canViewExpected && closedSessionIds.length > 0
      ? withTenant(tenantId, (tx) =>
          tx
            .select()
            .from(mpReconciliations)
            .where(
              and(
                eq(mpReconciliations.tenantId, tenantId),
                inArray(mpReconciliations.cashSessionId, closedSessionIds),
              ),
            ),
        )
      : Promise.resolve([]),
  ]);

  const mpEnabled = Boolean(mpConn?.active);
  const mpBySession = new Map(reconciliations.map((rec) => [rec.cashSessionId, rec]));
  const showMpColumn = mpEnabled || mpBySession.size > 0;

  const currentSummary = session
    ? summarizeCashSession(session.openingAmountCents, byMethod, null, sessionMovements)
    : null;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Caja"
        description="Turnos, ingresos/retiros con motivo, cierre ciego y conciliación de diferencias."
        actions={
          session ? (
            <Badge className="gap-1.5" variant="secondary">
              <span className="size-1.5 rounded-full bg-primary" />
              Caja abierta
            </Badge>
          ) : (
            <Badge variant="outline">Caja cerrada</Badge>
          )
        }
      />

      {!session ? (
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle>Abrir caja</CardTitle>
            <CardDescription>Ingresá el efectivo con el que arrancás el turno.</CardDescription>
          </CardHeader>
          <CardContent>
            <form action={openCashSession} className="flex flex-col gap-4">
              <Field label="Fondo inicial en efectivo" name="openingAmount" placeholder="0,00" />
              <Button type="submit" size="lg">
                Abrir caja
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {canViewExpected && currentSummary ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Fondo inicial</CardDescription>
                  <CardTitle className="font-mono text-xl tabular-nums">
                    {formatARS(currentSummary.openingAmountCents)}
                  </CardTitle>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Ventas efectivo</CardDescription>
                  <CardTitle className="font-mono text-xl tabular-nums">
                    {formatARS(currentSummary.cashSoldCents)}
                  </CardTitle>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Movimientos neto</CardDescription>
                  <CardTitle className="font-mono text-xl tabular-nums">
                    {currentSummary.cashInCents - currentSummary.cashOutCents >= 0 ? '+' : ''}
                    {formatARS(currentSummary.cashInCents - currentSummary.cashOutCents)}
                  </CardTitle>
                  <p className="text-[11px] text-muted-foreground">
                    +{formatARS(currentSummary.cashInCents)} / −
                    {formatARS(currentSummary.cashOutCents)}
                  </p>
                </CardHeader>
              </Card>
              <Card className="border-0 bg-forest-ink text-paper ring-0">
                <CardHeader className="pb-2">
                  <CardDescription className="text-linen-mist/80">
                    Efectivo esperado
                  </CardDescription>
                  <CardTitle className="font-mono text-xl text-lime-voltage tabular-nums">
                    {formatARS(currentSummary.expectedCashCents)}
                  </CardTitle>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Total vendido</CardDescription>
                  <CardTitle className="font-mono text-xl tabular-nums">
                    {formatARS(currentSummary.totalSoldCents)}
                  </CardTitle>
                  <p className="text-[11px] text-muted-foreground">
                    Digital: {formatARS(currentSummary.digitalSoldCents)}
                  </p>
                </CardHeader>
              </Card>
            </div>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Turno abierto (cierre ciego)</CardTitle>
                <CardDescription>
                  Abierto el {session.openedAt.toLocaleString('es-AR', { timeZone: tz })} con fondo
                  inicial de {formatARS(session.openingAmountCents)}. Registrá cualquier retiro o
                  ingreso de efectivo y, al terminar, contá el efectivo real del cajón.
                </CardDescription>
              </CardHeader>
            </Card>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Ingresos y retiros de caja</CardTitle>
                <CardDescription>
                  Todo movimiento de efectivo fuera de ventas queda documentado con su motivo.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form action={recordCashMovement} className="grid gap-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <SelectField
                      defaultValue="out"
                      label="Tipo"
                      name="type"
                      options={[
                        { value: 'out', label: 'Retiro de efectivo' },
                        { value: 'in', label: 'Ingreso de efectivo' },
                      ]}
                    />
                    <Field label="Monto ($)" name="amount" placeholder="0,00" required />
                  </div>
                  <Field
                    label="Motivo"
                    name="reason"
                    placeholder="Pago a proveedor, cambio, retiro del dueño..."
                    required
                  />
                  <Button type="submit" variant="outline">
                    Registrar movimiento
                  </Button>
                </form>

                {sessionMovements.length > 0 ? (
                  <div className="divide-y divide-border rounded-[10px] border border-border bg-paper">
                    {sessionMovements.map((mov) => (
                      <div
                        className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm"
                        key={mov.id}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {mov.type === 'in' ? (
                            <ArrowDownLeft className="size-4 shrink-0 text-forest-ink" />
                          ) : (
                            <ArrowUpRight className="size-4 shrink-0 text-destructive" />
                          )}
                          <div className="min-w-0">
                            <p className="truncate font-medium">{mov.reason}</p>
                            <p className="text-xs text-muted-foreground">
                              {mov.actorName ?? mov.actorEmail ?? 'Usuario'} ·{' '}
                              {mov.createdAt.toLocaleTimeString('es-AR', {
                                hour: '2-digit',
                                minute: '2-digit',
                                timeZone: tz,
                              })}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 font-mono font-medium tabular-nums ${
                            mov.type === 'in' ? 'text-forest-ink' : 'text-destructive'
                          }`}
                        >
                          {mov.type === 'in' ? '+' : '−'}
                          {formatARS(mov.amountCents)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Todavía no hay ingresos ni retiros en este turno.
                  </p>
                )}
              </CardContent>
            </Card>

            <Card className="h-fit">
              <CardHeader>
                <CardTitle>Cerrar caja</CardTitle>
                <CardDescription>
                  {canViewExpected
                    ? 'Contá el efectivo real en cajón (sin pagos digitales) para registrar el cierre.'
                    : 'Cierre ciego: contá el efectivo físico en el cajón. El encargado revisará las diferencias.'}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form action={closeCashSession} className="flex flex-col gap-4">
                  <Field
                    label="Efectivo contado ($)"
                    name="closingAmount"
                    placeholder="0,00"
                    required
                  />
                  <Field
                    label="Notas (opcional)"
                    name="notes"
                    placeholder="Observaciones del cierre"
                  />
                  <Button type="submit" size="lg">
                    Cerrar turno
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>

          {canViewExpected ? (
            <Card>
              <CardHeader>
                <CardTitle>Ventas por método (turno actual)</CardTitle>
                <CardDescription>
                  Desde {session.openedAt.toLocaleString('es-AR', { timeZone: tz })}. Solo ventas
                  completadas.
                </CardDescription>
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
                          Todavía no hay ventas en esta caja.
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
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}

      {canViewExpected && closedSessions.length > 0 ? (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Historial de turnos cerrados</CardTitle>
            <CardDescription>
              Revisá diferencias, aprobá cierres ciegos, conciliá cobros de Mercado Pago y descargá
              el resumen en PDF.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Turno</TableHead>
                  <TableHead>Cajero</TableHead>
                  <TableHead className="text-right">Esperado</TableHead>
                  <TableHead className="text-right">Contado</TableHead>
                  <TableHead className="text-right">Diferencia</TableHead>
                  <TableHead>Estado</TableHead>
                  {showMpColumn ? <TableHead>Mercado Pago</TableHead> : null}
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {closedSessions.map((closed) => {
                  const expected = closed.expectedCashCents ?? closed.openingAmountCents;
                  const counted = closed.closingAmountCents ?? 0;
                  const diff = closed.differenceCents ?? counted - expected;
                  const needsApproval = !closed.reconciledAt && (diff !== 0 || closed.blindClose);
                  const mpRec = mpBySession.get(closed.id);
                  const mpDetails = mpRec?.details as
                    | { issues?: ReconciliationIssue[]; mode?: string }
                    | undefined;
                  const mpIssues = Array.isArray(mpDetails?.issues) ? mpDetails.issues : [];

                  return (
                    <TableRow key={closed.id}>
                      <TableCell className="font-mono text-xs tabular-nums">
                        <p>{closed.openedAt.toLocaleDateString('es-AR', { timeZone: tz })}</p>
                        <p className="text-muted-foreground">
                          {closed.openedAt.toLocaleTimeString('es-AR', {
                            hour: '2-digit',
                            minute: '2-digit',
                            timeZone: tz,
                          })}{' '}
                          →{' '}
                          {closed.closedAt?.toLocaleTimeString('es-AR', {
                            hour: '2-digit',
                            minute: '2-digit',
                            timeZone: tz,
                          })}
                        </p>
                      </TableCell>
                      <TableCell>
                        <p className="font-medium">
                          {closed.cashierName ?? closed.cashierEmail ?? 'Usuario'}
                        </p>
                        {closed.blindClose ? (
                          <span className="text-[11px] text-muted-foreground">Cierre ciego</span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatARS(expected)}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatARS(counted)}
                      </TableCell>
                      <TableCell
                        className={`text-right font-mono font-medium tabular-nums ${
                          diff === 0 ? 'text-forest-ink' : 'text-destructive'
                        }`}
                      >
                        {diff > 0 ? '+' : ''}
                        {formatARS(diff)}
                      </TableCell>
                      <TableCell>
                        {closed.reconciledAt ? (
                          <Badge className="gap-1" variant="secondary">
                            <CheckCircle2 className="size-3" />
                            Aprobado
                          </Badge>
                        ) : diff === 0 ? (
                          <Badge variant="secondary">Cuadrada</Badge>
                        ) : (
                          <Badge variant="destructive">Pendiente revisar</Badge>
                        )}
                        {closed.reconciliationNote ? (
                          <p className="mt-1 max-w-[180px] truncate text-xs text-muted-foreground">
                            {closed.reconciliationNote}
                          </p>
                        ) : null}
                      </TableCell>
                      {showMpColumn ? (
                        <TableCell>
                          {mpRec ? (
                            <div className="space-y-1">
                              {mpRec.status === 'matched' ? (
                                <Badge className="gap-1" variant="secondary">
                                  <CheckCircle2 className="size-3" />
                                  Verificado MP
                                </Badge>
                              ) : mpRec.status === 'approved' ? (
                                <Badge className="gap-1" variant="secondary">
                                  <CheckCircle2 className="size-3" />
                                  Aprobado MP
                                </Badge>
                              ) : (
                                <Badge className="gap-1" variant="destructive">
                                  <AlertTriangle className="size-3" />
                                  Revisar MP
                                </Badge>
                              )}
                              <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                Neto {formatARS(mpRec.netTotalCents)} · Com.{' '}
                                {formatARS(mpRec.feeTotalCents)}
                                {mpRec.taxWithholdingCents > 0
                                  ? ` · Ret. ${formatARS(mpRec.taxWithholdingCents)}`
                                  : ''}
                              </p>
                              {mpRec.differenceCents !== 0 ? (
                                <p className="font-mono text-[11px] font-medium text-destructive tabular-nums">
                                  Dif. MP: {mpRec.differenceCents > 0 ? '+' : ''}
                                  {formatARS(mpRec.differenceCents)}
                                </p>
                              ) : null}
                              {mpRec.status === 'mismatch' && mpIssues.length > 0 ? (
                                <ul className="max-w-[240px] space-y-0.5 text-[11px] text-destructive">
                                  {mpIssues.slice(0, 2).map((issue, idx) => (
                                    <li className="truncate" key={`${issue.kind}-${idx}`}>
                                      {issue.message}
                                    </li>
                                  ))}
                                  {mpIssues.length > 2 ? (
                                    <li className="text-muted-foreground">
                                      +{mpIssues.length - 2} novedades más
                                    </li>
                                  ) : null}
                                </ul>
                              ) : null}
                              {mpRec.approvalNote ? (
                                <p className="max-w-[220px] truncate text-[11px] text-muted-foreground">
                                  {mpRec.approvalNote}
                                </p>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">Sin conciliar</span>
                          )}
                        </TableCell>
                      ) : null}
                      <TableCell className="text-right">
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {canReconcile && needsApproval ? (
                            <form
                              action={reconcileCashSession}
                              className="inline-flex items-center gap-1.5"
                            >
                              <input name="sessionId" type="hidden" value={closed.id} />
                              <Input
                                aria-label="Motivo de aprobación"
                                className="h-7 w-36 bg-paper text-xs"
                                name="note"
                                placeholder={diff !== 0 ? 'Motivo...' : 'Nota (opc.)'}
                                required={diff !== 0}
                              />
                              <Button size="xs" type="submit" variant="default">
                                Aprobar
                              </Button>
                            </form>
                          ) : null}
                          {canReconcile && mpRec && mpRec.status === 'mismatch' ? (
                            <form
                              action={approveMpReconciliationAction}
                              className="inline-flex items-center gap-1.5"
                            >
                              <input name="reconciliationId" type="hidden" value={mpRec.id} />
                              <Input
                                aria-label="Motivo diferencia Mercado Pago"
                                className="h-7 w-36 bg-paper text-xs"
                                name="note"
                                placeholder="Motivo MP..."
                                required
                              />
                              <Button size="xs" type="submit" variant="secondary">
                                Aprobar MP
                              </Button>
                            </form>
                          ) : null}
                          {canReconcile && mpEnabled ? (
                            <form action={runMpReconciliationAction}>
                              <input name="sessionId" type="hidden" value={closed.id} />
                              <Button size="xs" type="submit" variant="outline">
                                <RefreshCw className="size-3.5" />
                                Conciliar MP
                              </Button>
                            </form>
                          ) : null}
                          <Link
                            className={buttonVariants({ size: 'xs', variant: 'outline' })}
                            href={`/caja/${closed.id}/resumen`}
                          >
                            <FileText className="size-3.5" />
                            PDF
                          </Link>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
