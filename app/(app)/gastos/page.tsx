import { and, desc, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import { connection } from 'next/server';
import { Trash2 } from 'lucide-react';
import { createExpense, deleteExpense } from '@/app/actions/expenses';
import { DateRangeFilter } from '@/components/analytics/date-range-filter';
import { SelectField } from '@/components/forms/select-field';
import { TextField } from '@/components/forms/text-field';
import { PageHeader } from '@/components/layout/page-header';
import { ActionForm } from '@/components/ui/action-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldLabel } from '@/components/ui/field';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { withTenant } from '@/db';
import { cashSessions, expenses, users } from '@/db/schema';
import { requirePageContext } from '@/lib/auth-context';
import { resolveDateRange } from '@/lib/date-range';
import { formatARS } from '@/lib/format';
import { PAYMENT_METHOD_LABELS } from '@/lib/pos';
import { EXPENSE_CATEGORY_LABELS } from '@/lib/purchases-validation';

export const instant = false;

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  await connection();
  const [params, ctx] = await Promise.all([searchParams, requirePageContext('reports:view')]);
  const tenantId = ctx.tenantId;
  const tz = ctx.timezone;
  const range = resolveDateRange(params, tz, 'month');

  const conds = [eq(expenses.tenantId, tenantId)];
  if (range.fromDate) conds.push(gte(expenses.spentAt, range.fromDate));
  if (range.toDate) conds.push(lte(expenses.spentAt, range.toDate));

  const [rows, byCategory, [openSession]] = await Promise.all([
    withTenant(tenantId, (tx) =>
      tx
        .select({
          id: expenses.id,
          category: expenses.category,
          description: expenses.description,
          amountCents: expenses.amountCents,
          paymentMethod: expenses.paymentMethod,
          cashSessionId: expenses.cashSessionId,
          spentAt: expenses.spentAt,
          actorName: users.name,
          actorEmail: users.email,
        })
        .from(expenses)
        .leftJoin(users, eq(expenses.userId, users.id))
        .where(and(...conds))
        .orderBy(desc(expenses.spentAt))
        .limit(100),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({
          category: expenses.category,
          totalCents: sql<number>`coalesce(sum(${expenses.amountCents}), 0)::int`,
          count: sql<number>`count(*)::int`,
        })
        .from(expenses)
        .where(and(...conds))
        .groupBy(expenses.category)
        .orderBy(sql`2 desc`),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({ id: cashSessions.id })
        .from(cashSessions)
        .where(and(eq(cashSessions.tenantId, tenantId), isNull(cashSessions.closedAt)))
        .limit(1),
    ),
  ]);

  const totalCents = rows.reduce((sum, r) => sum + r.amountCents, 0);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Gastos operativos"
        description={`Registrá alquiler, servicios y retiros para conocer tu ganancia neta real · ${range.label}.`}
      />

      <DateRangeFilter fromInput={range.fromInput} preset={range.preset} toInput={range.toInput} />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total gastos ({range.label})</CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {formatARS(totalCents)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Registros</CardDescription>
            <CardTitle className="font-mono text-3xl tabular-nums">{rows.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Mayor rubro</CardDescription>
            <CardTitle className="text-lg">
              {byCategory[0]
                ? `${EXPENSE_CATEGORY_LABELS[byCategory[0].category] ?? byCategory[0].category} (${formatARS(byCategory[0].totalCents)})`
                : 'Sin gastos'}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Cargar gasto</CardTitle>
            <CardDescription>
              Si salió en efectivo de la caja abierta, podés descontarlo automáticamente del turno.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ActionForm
              action={createExpense}
              className="grid gap-4"
              resetOnSuccess
              success={{ title: 'Gasto registrado' }}
            >
              <SelectField
                defaultValue="servicios"
                label="Categoría"
                name="category"
                options={Object.entries(EXPENSE_CATEGORY_LABELS).map(([value, label]) => ({
                  value,
                  label,
                }))}
              />
              <TextField
                label="Descripción"
                name="description"
                placeholder="Ej. Boleta de luz, alquiler local..."
                required
              />
              <div className="grid grid-cols-2 gap-3">
                <TextField label="Monto ($)" money name="amount" placeholder="0,00" required />
                <TextField label="Fecha" name="spentAt" type="date" />
              </div>
              <SelectField
                defaultValue="cash"
                label="Medio de pago"
                name="paymentMethod"
                options={Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => ({
                  value,
                  label,
                }))}
              />
              {openSession ? (
                <Field
                  className="rounded-[10px] border border-border bg-paper px-3 py-2.5"
                  orientation="horizontal"
                >
                  <FieldLabel htmlFor="deductFromCash">
                    Descontar de la caja abierta (si es efectivo)
                  </FieldLabel>
                  <input
                    className="size-4 accent-lime-voltage"
                    defaultChecked
                    id="deductFromCash"
                    name="deductFromCash"
                    type="checkbox"
                  />
                </Field>
              ) : (
                <p className="rounded-[10px] border border-border bg-paper px-3 py-2.5 text-xs text-muted-foreground">
                  La caja está cerrada: el gasto quedará registrado en reportes sin descontar
                  efectivo de ningún turno.
                </p>
              )}
              <Button size="lg" type="submit">
                Registrar gasto
              </Button>
            </ActionForm>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div className="space-y-1">
              <CardTitle>Listado de gastos</CardTitle>
              <CardDescription>{range.label}</CardDescription>
            </div>
            <Badge variant="secondary">{rows.length}</Badge>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Descripción</TableHead>
                  <TableHead>Medio</TableHead>
                  <TableHead className="text-right">Monto</TableHead>
                  <TableHead className="text-right"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 ? (
                  <TableRow>
                    <TableCell className="h-24 text-center text-muted-foreground" colSpan={5}>
                      No hay gastos registrados en este período.
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                        {row.spentAt.toLocaleDateString('es-AR', { timeZone: tz })}
                      </TableCell>
                      <TableCell>
                        <p className="font-medium">{row.description}</p>
                        <p className="text-xs text-muted-foreground">
                          {EXPENSE_CATEGORY_LABELS[row.category] ?? row.category}
                          {row.cashSessionId ? ' · Descontado de caja' : ''}
                        </p>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {PAYMENT_METHOD_LABELS[row.paymentMethod] ?? row.paymentMethod}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono font-medium tabular-nums">
                        {formatARS(row.amountCents)}
                      </TableCell>
                      <TableCell className="text-right">
                        <ActionForm action={deleteExpense}>
                          <input name="id" type="hidden" value={row.id} />
                          <Button
                            aria-label={`Eliminar ${row.description}`}
                            size="icon-xs"
                            type="submit"
                            variant="ghost"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </ActionForm>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
