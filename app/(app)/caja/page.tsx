import { and, desc, eq, isNotNull } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import Link from 'next/link';
import { connection } from 'next/server';
import { OpenCashForm } from '@/components/cash/open-cash-form';
import { CloseCashForm } from '@/components/cash/close-cash-form';
import { CashMovementButton } from '@/components/cash/cash-movement-dialog';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { MethodChip, methodColor } from '@/components/ui/data';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { withTenant } from '@/db';
import { cashSessions, users } from '@/db/schema';
import { requirePageContext } from '@/lib/auth-context';
import { getOpenSessionOverview } from '@/lib/cash';
import { formatARS, formatDateTimeFull, formatTime } from '@/lib/format';
import { hasPermission } from '@/lib/permissions';

export const instant = false;

const sessionOpener = alias(users, 'session_opener');
const sessionCloser = alias(users, 'session_closer');

function userLabel(name: string | null, email: string | null) {
  return name ?? email ?? null;
}

function ActorLine({ role, name }: { role: string; name: string | null }) {
  if (!name) return null;
  return (
    <span
      className="mt-0.5 block max-w-32 truncate text-[11px] leading-snug font-normal text-muted-foreground"
      title={`${role}: ${name}`}
    >
      {role} <span className="font-medium text-ink/80">{name}</span>
    </span>
  );
}

export default async function CashPage() {
  await connection();
  const ctx = await requirePageContext('cash:operate');
  const tenantId = ctx.tenantId;
  const tz = ctx.timezone;
  const canViewExpected = hasPermission(ctx.role, 'cash:view_expected');

  const { session, byMethod, movements, summary } = await getOpenSessionOverview(tenantId);
  const cashCents = summary?.cashSoldCents ?? 0;
  const totalCents = summary?.totalSoldCents ?? 0;
  const expectedCents = summary?.expectedCashCents ?? 0;
  const otherCents = summary?.digitalSoldCents ?? 0;
  const cashInCents = summary?.cashInCents ?? 0;
  const cashOutCents = summary?.cashOutCents ?? 0;

  const closedRows = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: cashSessions.id,
        openedAt: cashSessions.openedAt,
        closedAt: cashSessions.closedAt,
        expectedCashCents: cashSessions.expectedCashCents,
        closingAmountCents: cashSessions.closingAmountCents,
        differenceCents: cashSessions.differenceCents,
        notes: cashSessions.notes,
        openedByName: sessionOpener.name,
        openedByEmail: sessionOpener.email,
        closedByName: sessionCloser.name,
        closedByEmail: sessionCloser.email,
      })
      .from(cashSessions)
      .leftJoin(sessionOpener, eq(cashSessions.userId, sessionOpener.id))
      .leftJoin(sessionCloser, eq(cashSessions.closedByUserId, sessionCloser.id))
      .where(and(eq(cashSessions.tenantId, tenantId), isNotNull(cashSessions.closedAt)))
      .orderBy(desc(cashSessions.closedAt))
      .limit(8),
  ).then((rows) =>
    rows.map((row) => {
      const expected = row.expectedCashCents ?? 0;
      const counted = row.closingAmountCents ?? 0;
      const difference = row.differenceCents ?? counted - expected;
      return {
        id: row.id,
        openedAt: row.openedAt,
        closedAt: row.closedAt,
        expected,
        counted,
        difference,
        notes: row.notes,
        openedBy: userLabel(row.openedByName, row.openedByEmail) ?? 'Usuario',
        closedBy: userLabel(row.closedByName, row.closedByEmail),
      };
    }),
  );

  const renderDateLink = (date: Date, rowId: string) =>
    canViewExpected ? (
      <Link className="hover:text-forest-ink hover:underline" href={`/caja/${rowId}/resumen`}>
        {formatDateTimeFull(date, tz)}
      </Link>
    ) : (
      formatDateTimeFull(date, tz)
    );

  return (
    <div className="mx-auto max-w-[1100px]">
      <PageHeader
        description="Apertura, ventas en efectivo, retiros/ingresos y cierre. El esperado es apertura + efectivo vendido + ingresos - retiros."
        meta={
          <Badge variant={session ? 'ok' : 'neutral'}>
            <span
              className={`size-1.5 rounded-full ${session ? 'bg-[#5fbf35]' : 'bg-muted-foreground/50'}`}
            />
            {session ? 'Caja abierta' : 'Caja cerrada'}
          </Badge>
        }
        title="Caja"
      />

      {!session ? (
        <div className="grid gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
          <Card>
            <CardHeader>
              <CardTitle>Abrir caja</CardTitle>
              <CardDescription>Ingresá el efectivo con el que arrancás el día.</CardDescription>
            </CardHeader>
            <CardContent>
              <OpenCashForm />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Últimos cierres registrados</CardTitle>
              <CardDescription>
                Quién abrió y cerró cada turno, con los valores que quedaron guardados al cerrar.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="px-1.5">Apertura</TableHead>
                    {canViewExpected ? (
                      <TableHead className="px-1.5 text-right">Esperado</TableHead>
                    ) : null}
                    <TableHead className="px-1.5 text-right">Contado</TableHead>
                    {canViewExpected ? (
                      <TableHead className="px-1.5 text-right">Diferencia</TableHead>
                    ) : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {closedRows.length === 0 ? (
                    <TableRow>
                      <TableCell
                        className="h-20 px-1.5 text-center text-muted-foreground"
                        colSpan={canViewExpected ? 4 : 2}
                      >
                        Todavía no hay cierres.
                      </TableCell>
                    </TableRow>
                  ) : (
                    closedRows.slice(0, 4).map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="px-1.5 text-muted-foreground">
                          <div className="leading-tight">
                            <div>{renderDateLink(row.openedAt, row.id)}</div>
                            <ActorLine name={row.openedBy} role="Abrió" />
                            <ActorLine name={row.closedBy} role="Cerró" />
                          </div>
                        </TableCell>
                        {canViewExpected ? (
                          <TableCell className="nums px-1.5 text-right">
                            {formatARS(row.expected)}
                          </TableCell>
                        ) : null}
                        <TableCell className="nums px-1.5 text-right">
                          {formatARS(row.counted)}
                        </TableCell>
                        {canViewExpected ? (
                          <TableCell
                            className={`nums px-1.5 text-right font-medium ${row.difference === 0 ? 'text-forest-ink' : 'text-warn'}`}
                          >
                            {row.difference === 0
                              ? 'Cuadrada'
                              : `${row.difference > 0 ? '+' : '-'}${formatARS(Math.abs(row.difference))}`}
                          </TableCell>
                        ) : null}
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl bg-card px-4 py-3.5 ring-1 ring-line">
              <p className="text-[11.5px] font-medium text-muted-foreground">Apertura</p>
              <p className="nums display mt-1 text-[24px] leading-none font-semibold text-ink">
                {formatARS(session.openingAmountCents)}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {formatDateTimeFull(session.openedAt, tz)} · Abrió{' '}
                {session.openedByName ?? session.openedByEmail ?? 'Usuario'}
              </p>
            </div>
            <div className="rounded-2xl bg-card px-4 py-3.5 ring-1 ring-line">
              <p className="text-[11.5px] font-medium text-muted-foreground">Efectivo vendido</p>
              <p className="nums display mt-1 text-[24px] leading-none font-semibold text-ink">
                {formatARS(cashCents)}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {formatARS(otherCents)} en otros medios · ingresos {formatARS(cashInCents)} · retiros{' '}
                {formatARS(cashOutCents)}
              </p>
            </div>
            {canViewExpected ? (
              <div className="rounded-2xl bg-forest-deep px-4 py-3.5 text-paper">
                <p className="text-[11.5px] font-medium text-paper/50">Efectivo esperado</p>
                <p className="nums display mt-1 text-[24px] leading-none font-bold text-lime-voltage">
                  {formatARS(expectedCents)}
                </p>
                <p className="mt-1 text-[11px] text-paper/50">
                  Apertura + efectivo vendido {cashInCents > 0 ? `+ ${formatARS(cashInCents)}` : ''}{' '}
                  {cashOutCents > 0 ? `- ${formatARS(cashOutCents)}` : ''}
                </p>
              </div>
            ) : (
              <div className="rounded-2xl bg-muted px-4 py-3.5 ring-1 ring-line">
                <p className="text-[11.5px] font-medium text-muted-foreground">Cierre a ciegas</p>
                <p className="display mt-1 text-[18px] leading-tight font-semibold text-ink">
                  Contá el efectivo real
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  El esperado y la diferencia los revisa un responsable.
                </p>
              </div>
            )}
          </div>

          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="space-y-5">
              <Card>
                <CardHeader>
                  <CardTitle>Cobros de la caja</CardTitle>
                  <CardDescription>
                    Total {formatARS(totalCents)} desde la apertura · {formatDateTimeFull(session.openedAt, tz)}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {byMethod.length === 0 ? (
                    <p className="rounded-xl bg-muted/50 px-4 py-8 text-center text-[12.5px] text-muted-foreground">
                      Todavía no hay ventas en esta caja.
                    </p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Medio</TableHead>
                          <TableHead className="text-right">Ventas</TableHead>
                          <TableHead className="text-right">Total</TableHead>
                          <TableHead className="w-32 text-right">Parte</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {byMethod.map((row) => {
                          const share = totalCents > 0 ? Math.round((row.totalCents / totalCents) * 100) : 0;
                          return (
                            <TableRow key={row.method}>
                              <TableCell>
                                <MethodChip method={row.method} />
                              </TableCell>
                              <TableCell className="nums text-right text-muted-foreground">
                                {row.count}
                              </TableCell>
                              <TableCell className="nums text-right font-medium text-ink">
                                {formatARS(row.totalCents)}
                              </TableCell>
                              <TableCell>
                                <div className="flex items-center justify-end gap-2">
                                  <span className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                                    <span
                                      className="block h-full rounded-full"
                                      style={{
                                        width: `${Math.max(2, share)}%`,
                                        backgroundColor: methodColor(row.method),
                                      }}
                                    />
                                  </span>
                                  <span className="nums w-8 text-right text-[11.5px] text-muted-foreground">
                                    {share}%
                                  </span>
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Retiros e ingresos de efectivo</CardTitle>
                  <CardDescription>
                    Plata que sale o entra del cajón por fuera de las ventas. Suma o resta del esperado.
                  </CardDescription>
                  <div className="col-start-2 row-span-2 row-start-1 justify-self-end">
                    <CashMovementButton defaultType="out" label="Registrar retiro / ingreso" size="sm" />
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-2 text-[12px]">
                    <span className="rounded-full bg-ok-soft px-2.5 py-1 font-medium text-forest-ink">
                      Ingresos: +{formatARS(cashInCents)}
                    </span>
                    <span className="rounded-full bg-danger-soft px-2.5 py-1 font-medium text-danger">
                      Retiros: -{formatARS(cashOutCents)}
                    </span>
                  </div>

                  {movements.length === 0 ? (
                    <p className="rounded-xl bg-muted/50 px-4 py-6 text-center text-[12.5px] text-muted-foreground">
                      Sin movimientos manuales en este turno.
                    </p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Hora</TableHead>
                          <TableHead>Tipo</TableHead>
                          <TableHead>Motivo</TableHead>
                          <TableHead className="hidden sm:table-cell">Registró</TableHead>
                          <TableHead className="text-right">Monto</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {movements.map((movement) => (
                          <TableRow key={movement.id}>
                            <TableCell className="nums text-muted-foreground">
                              {formatTime(movement.createdAt, tz)}
                            </TableCell>
                            <TableCell>
                              <Badge variant={movement.type === 'in' ? 'ok' : 'destructive'}>
                                {movement.type === 'in' ? 'Ingreso' : 'Retiro'}
                              </Badge>
                            </TableCell>
                            <TableCell className="max-w-[220px] truncate text-ink" title={movement.reason}>
                              {movement.reason}
                            </TableCell>
                            <TableCell className="hidden text-muted-foreground sm:table-cell">
                              {movement.actorName ?? movement.actorEmail ?? 'Usuario'}
                            </TableCell>
                            <TableCell
                              className={`nums text-right font-medium ${movement.type === 'in' ? 'text-forest-ink' : 'text-danger'}`}
                            >
                              {movement.type === 'in' ? '+' : '-'}
                              {formatARS(movement.amountCents)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Cerrar caja</CardTitle>
                <CardDescription>
                  {canViewExpected
                    ? 'Contá el efectivo real del cajón. La diferencia aparece al instante.'
                    : 'Contá el efectivo real del cajón. El estado de la caja se registra a ciegas.'}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <CloseCashForm expectedCents={canViewExpected ? expectedCents : null} />
                <div className="rounded-xl border border-dashed border-line p-3">
                  <p className="mb-2 text-[11.5px] text-muted-foreground">
                    ¿Falta cargar un retiro de último momento? Registralo acá antes de cerrar para que la
                    diferencia sea real.
                  </p>
                  <CashMovementButton
                    className="w-full"
                    defaultType="out"
                    label="Agregar retiro o ingreso antes de cerrar"
                    size="sm"
                    variant="outline"
                  />
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      <Card className="mt-5">
        <CardHeader>
          <CardTitle>Cierres anteriores</CardTitle>
          <CardDescription>
            Últimos 8 cierres con quién los abrió y cerró y los montos guardados al cerrar
            {canViewExpected ? ' (tocá la apertura para ver o imprimir el resumen)' : ''}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Apertura</TableHead>
                <TableHead>Cierre</TableHead>
                {canViewExpected ? (
                  <TableHead className="text-right">Esperado</TableHead>
                ) : null}
                <TableHead className="text-right">Contado</TableHead>
                {canViewExpected ? (
                  <TableHead className="text-right">Diferencia</TableHead>
                ) : null}
                <TableHead>Notas</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {closedRows.length === 0 ? (
                <TableRow>
                  <TableCell
                    className="h-20 text-center text-muted-foreground"
                    colSpan={canViewExpected ? 6 : 4}
                  >
                    Todavía no hay cierres registrados.
                  </TableCell>
                </TableRow>
              ) : (
                closedRows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="text-muted-foreground">
                      <div className="leading-tight">
                        <div>{renderDateLink(row.openedAt, row.id)}</div>
                        <ActorLine name={row.openedBy} role="Abrió" />
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      <div className="leading-tight">
                        <div>{row.closedAt ? formatDateTimeFull(row.closedAt, tz) : '—'}</div>
                        <ActorLine name={row.closedBy} role="Cerró" />
                      </div>
                    </TableCell>
                    {canViewExpected ? (
                      <TableCell className="nums text-right">{formatARS(row.expected)}</TableCell>
                    ) : null}
                    <TableCell className="nums text-right">{formatARS(row.counted)}</TableCell>
                    {canViewExpected ? (
                      <TableCell className="text-right">
                        <span
                          className={
                            row.difference === 0
                              ? 'nums rounded-full bg-ok-soft px-2 py-0.5 text-[11.5px] font-medium text-forest-ink'
                              : 'nums rounded-full bg-warn-soft px-2 py-0.5 text-[11.5px] font-medium text-warn'
                          }
                        >
                          {row.difference === 0
                            ? 'Cuadrada'
                            : `${row.difference > 0 ? '+' : '-'}${formatARS(Math.abs(row.difference))}`}
                        </span>
                      </TableCell>
                    ) : null}
                    <TableCell className="max-w-40 truncate text-muted-foreground">
                      {row.notes ?? '—'}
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
