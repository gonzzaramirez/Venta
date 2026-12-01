import { and, desc, isNull, sql } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { closeCashSession, openCashSession } from '@/app/actions/cash';
import { TextField as Field } from '@/components/forms/text-field';
import { HaloBadge } from '@/components/ui/halo-badge';
import { HaloButton } from '@/components/ui/halo-button';
import { HaloCard, HaloCardContent, HaloCardHeader, HaloCardTitle } from '@/components/ui/halo-card';
import { withTenant } from '@/db';
import { cashSessions } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';
import { salesInSession } from '@/lib/cash';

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

  return (
    <main className="min-h-screen bg-background px-6 py-12 text-foreground">
      <div className="mx-auto max-w-4xl">
        <h1 className="text-2xl font-semibold tracking-tight">Caja</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Abrí la caja, vendé y cerrá con el monto contado. Sin papel, sin Excel.
        </p>

        {!session ? (
          <HaloCard className="mt-8">
            <HaloCardHeader>
              <HaloCardTitle>Abrir caja</HaloCardTitle>
            </HaloCardHeader>
            <HaloCardContent>
              <form action={openCashSession} className="flex flex-col gap-5">
                <Field label="Monto inicial" name="openingAmount" placeholder="0,00" />
                <HaloButton type="submit">Abrir caja</HaloButton>
              </form>
            </HaloCardContent>
          </HaloCard>
        ) : (
          <>
            <div className="mt-8 flex items-center gap-3">
              <HaloBadge live variant="secondary">Caja abierta</HaloBadge>
              <span className="text-sm text-muted-foreground">
                Desde {session.openedAt.toLocaleString('es-AR')}
              </span>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-3">
              <HaloCard interactive={false}>
                <HaloCardHeader><HaloCardTitle>Monto inicial</HaloCardTitle></HaloCardHeader>
                <HaloCardContent><span className="text-2xl font-semibold tabular-nums">${(session.openingAmountCents / 100).toFixed(2)}</span></HaloCardContent>
              </HaloCard>
              <HaloCard interactive={false}>
                <HaloCardHeader><HaloCardTitle>Vendido</HaloCardTitle></HaloCardHeader>
                <HaloCardContent><span className="text-2xl font-semibold tabular-nums">${(soldCents / 100).toFixed(2)}</span></HaloCardContent>
              </HaloCard>
              <HaloCard interactive={false}>
                <HaloCardHeader><HaloCardTitle>Esperado</HaloCardTitle></HaloCardHeader>
                <HaloCardContent><span className="text-2xl font-semibold tabular-nums">${(expectedCents / 100).toFixed(2)}</span></HaloCardContent>
              </HaloCard>
            </div>

            <HaloCard className="mt-6">
              <HaloCardHeader><HaloCardTitle>Ventas por método</HaloCardTitle></HaloCardHeader>
              <HaloCardContent>
                {byMethod.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Todavía no hay ventas en esta caja.</p>
                ) : (
                  <ul className="divide-y divide-border text-sm">
                    {byMethod.map((row) => (
                      <li key={row.method} className="flex justify-between py-2">
                        <span className="text-muted-foreground">{METHODS[row.method] ?? row.method}</span>
                        <span className="font-medium tabular-nums">${(row.totalCents / 100).toFixed(2)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </HaloCardContent>
            </HaloCard>

            <HaloCard className="mt-6">
              <HaloCardHeader><HaloCardTitle>Cerrar caja</HaloCardTitle></HaloCardHeader>
              <HaloCardContent>
                <form action={closeCashSession} className="flex flex-col gap-5">
                  <Field label="Monto contado" name="closingAmount" placeholder="0,00" />
                  <Field label="Notas (opcional)" name="notes" placeholder="Observaciones del cierre" />
                  <HaloButton type="submit">Cerrar caja</HaloButton>
                </form>
              </HaloCardContent>
            </HaloCard>
          </>
        )}
      </div>
    </main>
  );
}
