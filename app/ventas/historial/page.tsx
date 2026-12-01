import { desc, sql } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { HaloBadge } from '@/components/ui/halo-badge';
import { HaloCard, HaloCardContent, HaloCardHeader, HaloCardTitle } from '@/components/ui/halo-card';
import { withTenant } from '@/db';
import { sales } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';

export const instant = false;

export default async function SalesHistoryPage() {
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;

  const rows = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(sales)
      .where(sql`${sales.tenantId} = ${tenantId}`)
      .orderBy(desc(sales.soldAt))
      .limit(50),
  );

  return (
    <main className="min-h-screen bg-background px-6 py-12 text-foreground">
      <div className="mx-auto max-w-4xl">
        <h1 className="text-2xl font-semibold tracking-tight">Historial de ventas</h1>
        <p className="mt-1 text-sm text-muted-foreground">Cada venta registrada, sin los papeles.</p>

        <HaloCard className="mt-8">
          <HaloCardHeader>
            <HaloCardTitle>Últimas ventas</HaloCardTitle>
            <HaloBadge tabularNums variant="secondary">{rows.length}</HaloBadge>
          </HaloCardHeader>
          <HaloCardContent>
            {rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">Todavía no registraste ventas.</p>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {rows.map((sale) => (
                  <li key={sale.id} className="flex items-center justify-between gap-4 py-3">
                    <div>
                      <p className="font-medium">Venta #{sale.number}</p>
                      <p className="text-muted-foreground">{sale.soldAt.toLocaleString('es-AR')}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-medium tabular-nums">${(sale.totalCents / 100).toFixed(2)}</p>
                      <p className="text-xs text-muted-foreground capitalize">{sale.status}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </HaloCardContent>
        </HaloCard>
      </div>
    </main>
  );
}
