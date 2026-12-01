import { desc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { finishOnboarding, createProduct } from '@/app/actions/products';
import { Nav } from '@/components/nav';
import { Field } from '@/components/ui/field';
import { withTenant } from '@/db';
import { products, tenants } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';

export const instant = false;

export default async function ProductsPage() {
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;

  const [tenant] = await withTenant(tenantId, (tx) =>
    tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1),
  );
  const items = await withTenant(tenantId, (tx) =>
    tx.select().from(products).where(eq(products.tenantId, tenantId)).orderBy(desc(products.createdAt)),
  );

  return (
    <main className="min-h-screen bg-neutral-50 px-6 py-12">
      <div className="mx-auto max-w-5xl">
        <Nav />
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">Mercadería</h1>
            <p className="mt-1 text-sm text-neutral-600">Cargá tus productos una vez y vendelos rápido.</p>
          </div>
          {tenant?.onboardingStep === 'products' && (
            <form action={finishOnboarding}>
              <button type="submit" className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-900 hover:bg-neutral-50">
                Terminar configuración
              </button>
            </form>
          )}
        </div>

        <div className="mt-8 grid gap-8 lg:grid-cols-[360px_1fr]">
          <section className="rounded-xl border border-neutral-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-neutral-900">Nuevo producto</h2>
            <form action={createProduct} className="mt-5 flex flex-col gap-4">
              <Field label="Nombre" name="name" placeholder="Coca Cola 500ml" required />
              <Field label="Código de barras" name="barcode" placeholder="779..." />
              <Field label="Cantidad / stock inicial" name="quantity" placeholder="0" />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Precio compra" name="purchasePrice" placeholder="0,00" />
                <Field label="Precio venta" name="salePrice" placeholder="0,00" />
              </div>
              <label className="flex flex-col gap-2 text-sm text-neutral-700">
                <span className="font-medium text-neutral-900">Unidad</span>
                <select name="unit" className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 outline-none focus:border-neutral-900">
                  <option value="unit">Unidad</option>
                  <option value="kg">Kilo</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm text-neutral-700">
                <input type="checkbox" name="quickSale" className="size-4 accent-neutral-900" />
                Mostrar en venta rápida
              </label>
              <button type="submit" className="rounded-lg bg-neutral-900 px-4 py-3 text-sm font-medium text-white hover:bg-neutral-800">
                Agregar producto
              </button>
            </form>
          </section>

          <section className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm">
            <div className="border-b border-neutral-200 px-6 py-4">
              <h2 className="text-base font-semibold text-neutral-900">Productos ({items.length})</h2>
            </div>
            {items.length === 0 ? (
              <p className="px-6 py-12 text-center text-sm text-neutral-500">Todavía no cargaste mercadería.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-neutral-500">
                  <tr>
                    <th className="px-6 py-3 font-medium">Producto</th>
                    <th className="px-6 py-3 font-medium">Código</th>
                    <th className="px-6 py-3 text-right font-medium">Stock</th>
                    <th className="px-6 py-3 text-right font-medium">Precio</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {items.map((item) => (
                    <tr key={item.id} className="text-neutral-700">
                      <td className="px-6 py-3 font-medium text-neutral-900">{item.name}</td>
                      <td className="px-6 py-3 text-neutral-500">{item.barcode ?? '—'}</td>
                      <td className="px-6 py-3 text-right">{item.stockQuantity}</td>
                      <td className="px-6 py-3 text-right">${(item.salePriceCents / 100).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
