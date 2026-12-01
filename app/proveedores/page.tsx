import { desc } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { createSupplier } from '@/app/actions/suppliers';
import { Nav } from '@/components/nav';
import { Field } from '@/components/ui/field';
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
    <main className="min-h-screen bg-neutral-50 px-6 py-12">
      <div className="mx-auto max-w-5xl">
        <Nav />
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">Proveedores</h1>
        <p className="mt-1 text-sm text-neutral-600">Cargá quienes te abastecen.</p>

        <div className="mt-8 grid gap-8 lg:grid-cols-[360px_1fr]">
          <section className="rounded-xl border border-neutral-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-neutral-900">Nuevo proveedor</h2>
            <form action={createSupplier} className="mt-5 flex flex-col gap-4">
              <Field label="Nombre" name="name" placeholder="Distribuidora Sur" required />
              <Field label="CUIT" name="cuit" placeholder="20-12345678-9" />
              <Field label="Email" name="email" type="email" placeholder="ventas@..." />
              <Field label="Teléfono" name="phone" placeholder="11 5555 5555" />
              <button type="submit" className="rounded-lg bg-neutral-900 px-4 py-3 text-sm font-medium text-white hover:bg-neutral-800">
                Agregar proveedor
              </button>
            </form>
          </section>

          <section className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm">
            <div className="border-b border-neutral-200 px-6 py-4">
              <h2 className="text-base font-semibold text-neutral-900">Proveedores ({items.length})</h2>
            </div>
            {items.length === 0 ? (
              <p className="px-6 py-12 text-center text-sm text-neutral-500">Todavía no cargaste proveedores.</p>
            ) : (
              <ul className="divide-y divide-neutral-100">
                {items.map((item) => (
                  <li key={item.id} className="flex items-center justify-between px-6 py-4 text-sm">
                    <div>
                      <p className="font-medium text-neutral-900">{item.name}</p>
                      <p className="text-neutral-500">{item.email ?? item.phone ?? '—'}</p>
                    </div>
                    <span className="text-neutral-500">{item.cuit ?? ''}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
