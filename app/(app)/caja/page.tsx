import { and, desc, isNotNull, isNull, sql } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { closeCashSession, openCashSession } from '@/app/actions/cash';
import { TextField as Field } from '@/components/forms/text-field';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { withTenant } from '@/db';
import { cashSessions } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';
import { salesInSession } from '@/lib/cash';
import { formatARS } from '@/lib/format';

export const instant = false;

const METHODS: Record<string, string> = {
  cash: 'Efectivo',
  debit: 'Débito',
  credit: 'Crédito',
  transfer: 'Transferencia',
  mercadopago: 'Mercado Pago',
  other: 'Otro',
};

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
  const soldCents = byMethod.reduce((sum, row) => sum + (row.totalCents ?? 0), 0);
  const expectedCents = (session?.openingAmountCents ?? 0) + soldCents;

  const [lastClosed] = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(cashSessions)
      .where(and(sql`${cashSessions.tenantId} = ${tenantId}`, isNotNull(cashSessions.closedAt)))
      .orderBy(desc(cashSessions.openedAt))
      .limit(1),
  );
  const lastByMethod = lastClosed ? await salesInSession(tenantId, lastClosed.id) : [];
  const lastSoldCents = lastByMethod.reduce((sum, row) => sum + (row.totalCents ?? 0), 0);
  const lastExpectedCents = (lastClosed?.openingAmountCents ?? 0) + lastSoldCents;
  const lastCountedCents = lastClosed?.closingAmountCents ?? 0;
  const lastDifferenceCents = lastCountedCents - lastExpectedCents;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Caja"
        description="Abrí, vendé y cerrá con el monto contado. Sin papel ni Excel."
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
            <CardDescription>Ingresá el efectivo con el que arrancás.</CardDescription>
          </CardHeader>
          <CardContent>
            <form action={openCashSession} className="flex flex-col gap-4">
              <Field label="Monto inicial" name="openingAmount" placeholder="0,00" />
              <Button type="submit" size="lg">
                Abrir caja
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Monto inicial</CardDescription>
                <CardTitle className="font-mono text-2xl tabular-nums">{formatARS(session.openingAmountCents)}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Vendido</CardDescription>
                <CardTitle className="font-mono text-2xl tabular-nums">{formatARS(soldCents)}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Esperado en caja</CardDescription>
                <CardTitle className="font-mono text-2xl tabular-nums">{formatARS(expectedCents)}</CardTitle>
              </CardHeader>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Ventas por método</CardTitle>
              <CardDescription>Desde {session.openedAt.toLocaleString('es-AR')}.</CardDescription>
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
                        <TableCell>{METHODS[row.method] ?? row.method}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">{row.count}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">{formatARS(row.totalCents)}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card className="max-w-xl">
            <CardHeader>
              <CardTitle>Cerrar caja</CardTitle>
              <CardDescription>Contá el efectivo real y registrá la diferencia.</CardDescription>
            </CardHeader>
            <CardContent>
              <form action={closeCashSession} className="flex flex-col gap-4">
                <Field label="Monto contado" name="closingAmount" placeholder="0,00" />
                <Field label="Notas (opcional)" name="notes" placeholder="Observaciones del cierre" />
                <Button type="submit" size="lg">
                  Cerrar caja
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {lastClosed ? (
        <Card className="mt-6">
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle>Último cierre</CardTitle>
              <CardDescription>
                {lastClosed.openedAt.toLocaleString('es-AR')} →{' '}
                {lastClosed.closedAt?.toLocaleString('es-AR')}
              </CardDescription>
            </div>
            <Badge variant={lastDifferenceCents === 0 ? 'secondary' : 'destructive'}>
              {lastDifferenceCents === 0
                ? 'Caja cuadrada'
                : `Atención: diferencia de ${formatARS(Math.abs(lastDifferenceCents))}`}
            </Badge>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <p className="text-sm text-muted-foreground">Esperado</p>
                <p className="font-mono text-2xl font-semibold tabular-nums">{formatARS(lastExpectedCents)}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Contado</p>
                <p className="font-mono text-2xl font-semibold tabular-nums">{formatARS(lastCountedCents)}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Diferencia</p>
                <p
                  className={`font-mono text-2xl font-semibold tabular-nums ${
                    lastDifferenceCents === 0 ? 'text-forest-ink' : 'text-destructive'
                  }`}
                >
                  {lastDifferenceCents > 0 ? '+' : ''}
                  {formatARS(lastDifferenceCents)}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

