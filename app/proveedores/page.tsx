import { desc } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { createSupplier } from '@/app/actions/suppliers';
import { Nav } from '@/components/nav';
import { TextField as Field } from '@/components/forms/text-field';
import { HaloBadge } from '@/components/ui/halo-badge';
import { HaloButton } from '@/components/ui/halo-button';
import { HaloCard } from '@/components/ui/halo-card';
import { withTenant } from '@/db';
import { suppliers } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';

export const instant = false;

export default async function SuppliersPage() {
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;

  const items = await withTenant(tenantId, (tx) =>
    tx.select().from(suppliers).orderBy(desc(suppliers.createdAt)),
  );

  return (
    <main className="min-h-screen bg-background px-6 py-12">
      <div className="mx-auto max-w-5xl">
        <Nav />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Proveedores</h1>
          <p className="mt-1 text-sm text-muted-foreground">Cargá quienes te abastecen.</p>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[360px_1fr]">
          <HaloCard aria-label="Nuevo proveedor" interactive={false} translucent={false}>
            <div className="flex flex-col gap-4">
              <h2 className="text-base font-semibold text-foreground">Nuevo proveedor</h2>
              <form action={createSupplier} className="flex flex-col gap-4">
                <Field label="Nombre" name="name" placeholder="Distribuidora Sur" required />
                <Field label="CUIT" name="cuit" placeholder="20-12345678-9" />
                <Field label="Email" name="email" type="email" placeholder="ventas@..." />
                <Field label="Teléfono" name="phone" placeholder="11 5555 5555" />
                <div className="pt-1">
                  <HaloButton translucent={false} type="submit">
                    Agregar proveedor
                  </HaloButton>
                </div>
              </form>
            </div>
          </HaloCard>

          <HaloCard
            aria-label="Listado de proveedores"
            className="self-start"
            interactive={false}
            padding="none"
            translucent={false}
          >
            <div>
              <div className="flex items-center justify-between gap-3 px-6 py-4">
                <h2 className="text-base font-semibold text-foreground">Proveedores</h2>
                <HaloBadge interactive={false} tabularNums translucent={false} variant="secondary">
                  {items.length}
                </HaloBadge>
              </div>
              {items.length === 0 ? (
                <p className="px-6 pb-8 text-center text-sm text-muted-foreground">
                  Todavía no cargaste proveedores.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {items.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-4 px-6 py-4 text-sm">
                      <div className="min-w-0">
                        <p className="font-medium text-foreground">{item.name}</p>
                        <p className="text-muted-foreground">{item.email ?? item.phone ?? '—'}</p>
                      </div>
                      <span className="shrink-0 text-muted-foreground">{item.cuit ?? ''}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </HaloCard>
        </div>
      </div>
    </main>
  );
}
