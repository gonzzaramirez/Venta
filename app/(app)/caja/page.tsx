import { and, desc, isNotNull, isNull, sql } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { OpenCashForm } from '@/components/cash/open-cash-form';
import { CloseCashForm } from '@/components/cash/close-cash-form';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { MethodChip, methodColor } from '@/components/ui/data';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { withTenant } from '@/db';
import { cashSessions } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';
import { salesInSession } from '@/lib/cash';
import { formatARS, formatDateTimeFull } from '@/lib/format';

export const instant = false;

export default async function CashPage() {
  await connection();
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;

  const [session] = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(cashSessions)
      .where(and(sql`${cashSessions.tenantId} = ${tenantId}`, isNull(cashSessions.closedAt)))
      .orderBy(desc(cashSessions.openedAt))
      .limit(1),
  );

  const byMethod = session ? await salesInSession(tenantId, session.id) : [];
  const cashCents = byMethod.find((row) => row.method === 'cash')?.totalCents ?? 0;
  const totalCents = byMethod.reduce((sum, row) => sum + row.totalCents, 0);
  const expectedCents = (session?.openingAmountCents ?? 0) + cashCents;
  const otherCents = totalCents - cashCents;

  const closed = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(cashSessions)
      .where(and(sql`${cashSessions.tenantId} = ${tenantId}`, isNotNull(cashSessions.closedAt)))
      .orderBy(desc(cashSessions.openedAt))
      .limit(8),
  );

  const closedRows = await Promise.all(
    closed.map(async (row) => {
      const methods = await salesInSession(tenantId, row.id);
      const cash = methods.find((item) => item.method === 'cash')?.totalCents ?? 0;
      const expected = row.openingAmountCents + cash;
      const counted = row.closingAmountCents ?? 0;
      return {
        id: row.id,
        openedAt: row.openedAt,
        closedAt: row.closedAt,
        expected,
        counted,
        difference: counted - expected,
        notes: row.notes,
      };
    }),
  );

  return (
    <div className="mx-auto max-w-[1100px]">
      <PageHeader
        description="Apertura, cobros por medio y cierre con el efectivo real. El esperado se calcula solo: apertura + ventas en efectivo."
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
              <CardTitle>Cuando cerrás, queda registrado</CardTitle>
              <CardDescription>Cada cierre guarda esperado, contado y diferencia.</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Apertura</TableHead>
                    <TableHead className="text-right">Esperado</TableHead>
                    <TableHead className="text-right">Contado</TableHead>
                    <TableHead className="text-right">Diferencia</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {closedRows.length === 0 ? (
                    <TableRow>
                      <TableCell className="h-20 text-center text-muted-foreground" colSpan={4}>
                        Todavía no hay cierres.
                      </TableCell>
                    </TableRow>
                  ) : (
                    closedRows.slice(0, 4).map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="text-muted-foreground">{formatDateTimeFull(row.openedAt)}</TableCell>
                        <TableCell className="nums text-right">{formatARS(row.expected)}</TableCell>
                        <TableCell className="nums text-right">{formatARS(row.counted)}</TableCell>
                        <TableCell
                          className={`nums text-right font-medium ${row.difference === 0 ? 'text-forest-ink' : 'text-warn'}`}
                        >
                          {row.difference === 0
                            ? 'Cuadrada'
                            : `${row.difference > 0 ? '+' : '-'}${formatARS(Math.abs(row.difference))}`}
                        </TableCell>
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
                {formatDateTimeFull(session.openedAt)}
              </p>
            </div>
            <div className="rounded-2xl bg-card px-4 py-3.5 ring-1 ring-line">
              <p className="text-[11.5px] font-medium text-muted-foreground">Efectivo vendido</p>
              <p className="nums display mt-1 text-[24px] leading-none font-semibold text-ink">
                {formatARS(cashCents)}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {formatARS(otherCents)} en otros medios
              </p>
            </div>
            <div className="rounded-2xl bg-forest-deep px-4 py-3.5 text-paper">
              <p className="text-[11.5px] font-medium text-paper/50">Efectivo esperado</p>
              <p className="nums display mt-1 text-[24px] leading-none font-bold text-lime-voltage">
                {formatARS(expectedCents)}
              </p>
              <p className="mt-1 text-[11px] text-paper/40">Apertura + efectivo vendido</p>
            </div>
          </div>

          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
            <Card>
              <CardHeader>
                <CardTitle>Cobros de la caja</CardTitle>
                <CardDescription>
                  Total {formatARS(totalCents)} desde la apertura · {formatDateTimeFull(session.openedAt)}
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
                            <TableCell className="nums text-right text-muted-foreground">{row.count}</TableCell>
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
                <CardTitle>Cerrar caja</CardTitle>
                <CardDescription>Contá el efectivo real. La diferencia aparece al instante.</CardDescription>
              </CardHeader>
              <CardContent>
                <CloseCashForm expectedCents={expectedCents} />
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      <Card className="mt-5">
        <CardHeader>
          <CardTitle>Cierres anteriores</CardTitle>
          <CardDescription>Últimos 8 cierres, con su diferencia.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Apertura</TableHead>
                <TableHead>Cierre</TableHead>
                <TableHead className="text-right">Esperado</TableHead>
                <TableHead className="text-right">Contado</TableHead>
                <TableHead className="text-right">Diferencia</TableHead>
                <TableHead>Notas</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {closedRows.length === 0 ? (
                <TableRow>
                  <TableCell className="h-20 text-center text-muted-foreground" colSpan={6}>
                    Todavía no hay cierres registrados.
                  </TableCell>
                </TableRow>
              ) : (
                closedRows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="text-muted-foreground">{formatDateTimeFull(row.openedAt)}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {row.closedAt ? formatDateTimeFull(row.closedAt) : '—'}
                    </TableCell>
                    <TableCell className="nums text-right">{formatARS(row.expected)}</TableCell>
                    <TableCell className="nums text-right">{formatARS(row.counted)}</TableCell>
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
                    <TableCell className="max-w-40 truncate text-muted-foreground">{row.notes ?? '—'}</TableCell>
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


