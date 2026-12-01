import { desc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { createCustomer } from '@/app/actions/customers';
import { TextField as Field } from '@/components/forms/text-field';
import { Nav } from '@/components/nav';
import { HaloButton } from '@/components/ui/halo-button';
import {
  HaloCard,
  HaloCardContent,
  HaloCardHeader,
  HaloCardTitle,
} from '@/components/ui/halo-card';
import { withTenant } from '@/db';
import { customers } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';

export const instant = false;

export default async function CustomersPage() {
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;

  const items = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(customers)
      .where(eq(customers.tenantId, tenantId))
      .orderBy(desc(customers.createdAt)),
  );

  return (
    <main className="min-h-screen bg-background px-6 py-12 text-foreground">
      <div className="mx-auto max-w-5xl">
        <Nav />
        <h1 className="text-2xl font-semibold tracking-tight">Clientes</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Guardá tus clientes para registrar cada venta rápidamente.
        </p>

        <div className="mt-8 grid gap-8 lg:grid-cols-[360px_1fr]">
          <HaloCard>
            <HaloCardHeader>
              <HaloCardTitle>Nuevo cliente</HaloCardTitle>
            </HaloCardHeader>
            <HaloCardContent>
              <form action={createCustomer} className="flex flex-col gap-5">
                <Field label="Nombre" name="name" placeholder="Juan Pérez" required />
                <Field label="Teléfono" name="phone" placeholder="11 5555 5555" />
                <Field label="Email" name="email" type="email" placeholder="juan@ejemplo.com" />
                <Field label="Documento" name="document" placeholder="DNI" />
                <HaloButton type="submit">Agregar cliente</HaloButton>
              </form>
            </HaloCardContent>
          </HaloCard>

          <HaloCard>
            <HaloCardHeader>
              <HaloCardTitle>Clientes ({items.length})</HaloCardTitle>
            </HaloCardHeader>
            <HaloCardContent>
              {items.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  Todavía no cargaste clientes.
                </p>
              ) : (
                <table className="w-full text-sm">
                  <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="border-b border-border px-3 py-2 font-medium">Nombre</th>
                      <th className="border-b border-border px-3 py-2 font-medium">Teléfono</th>
                      <th className="border-b border-border px-3 py-2 font-medium">Email</th>
                      <th className="border-b border-border px-3 py-2 font-medium">Documento</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {items.map((item) => (
                      <tr key={item.id}>
                        <td className="px-3 py-2 font-medium">{item.name}</td>
                        <td className="px-3 py-2 text-muted-foreground">{item.phone ?? '—'}</td>
                        <td className="px-3 py-2 text-muted-foreground">{item.email ?? '—'}</td>
                        <td className="px-3 py-2 text-muted-foreground">{item.document ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </HaloCardContent>
          </HaloCard>
        </div>
      </div>
    </main>
  );
}
