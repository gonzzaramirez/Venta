import { desc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { finishOnboarding, createProduct } from '@/app/actions/products';
import { Nav } from '@/components/nav';
import { TextField as Field } from '@/components/forms/text-field';
import { HaloBadge } from '@/components/ui/halo-badge';
import { HaloButton } from '@/components/ui/halo-button';
import { HaloCard, HaloCardButton } from '@/components/ui/halo-card';
import { HaloField, HaloFieldContent, HaloFieldLabel } from '@/components/ui/halo-field';
import {
  HaloSelect,
  HaloSelectContent,
  HaloSelectItem,
  HaloSelectTrailingIndicator,
  HaloSelectTrigger,
  HaloSelectValue,
} from '@/components/ui/halo-select';
import { HaloSwitch } from '@/components/ui/halo-switch';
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
    <main className="min-h-screen bg-background px-6 py-12">
      <div className="mx-auto max-w-5xl">
        <Nav />
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">Mercadería</h1>
            <p className="mt-1 text-sm text-muted-foreground">Cargá tus productos una vez y vendelos rápido.</p>
          </div>
          {tenant?.onboardingStep === 'products' && (
            <form action={finishOnboarding}>
              <HaloCardButton type="submit" variant="secondary">
                Terminar configuración
              </HaloCardButton>
            </form>
          )}
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[360px_1fr]">
          <HaloCard aria-label="Nuevo producto" interactive={false} translucent={false}>
            <div className="flex flex-col gap-4">
              <h2 className="text-base font-semibold text-foreground">Nuevo producto</h2>
              <form action={createProduct} className="flex flex-col gap-4">
                <Field label="Nombre" name="name" placeholder="Coca Cola 500ml" required />
                <Field label="Código de barras" name="barcode" placeholder="779..." />
                <Field label="Cantidad / stock inicial" name="quantity" placeholder="0" />
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Precio compra" name="purchasePrice" placeholder="0,00" />
                  <Field label="Precio venta" name="salePrice" placeholder="0,00" />
                </div>
                <HaloField>
                  <HaloFieldLabel htmlFor="unit">Unidad</HaloFieldLabel>
                  <HaloFieldContent>
                    <HaloSelect defaultValue="unit" name="unit" translucent={false}>
                      <HaloSelectTrigger id="unit">
                        <HaloSelectValue />
                        <HaloSelectTrailingIndicator />
                      </HaloSelectTrigger>
                      <HaloSelectContent>
                        <HaloSelectItem value="unit">Unidad</HaloSelectItem>
                        <HaloSelectItem value="kg">Kilo</HaloSelectItem>
                      </HaloSelectContent>
                    </HaloSelect>
                  </HaloFieldContent>
                </HaloField>
                <div className="flex items-center gap-3">
                  <HaloSwitch aria-label="Mostrar en venta rápida" name="quickSale" size="sm" translucent={false} />
                  <span className="text-sm text-muted-foreground">Mostrar en venta rápida</span>
                </div>
                <div className="pt-1">
                  <HaloButton translucent={false} type="submit">
                    Agregar producto
                  </HaloButton>
                </div>
              </form>
            </div>
          </HaloCard>

          <HaloCard
            aria-label="Listado de productos"
            className="self-start"
            interactive={false}
            padding="none"
            translucent={false}
          >
            <div>
              <div className="flex items-center justify-between gap-3 px-6 py-4">
                <h2 className="text-base font-semibold text-foreground">Productos</h2>
                <HaloBadge interactive={false} tabularNums translucent={false} variant="secondary">
                  {items.length}
                </HaloBadge>
              </div>
              {items.length === 0 ? (
                <p className="px-6 pb-8 text-center text-sm text-muted-foreground">
                  Todavía no cargaste mercadería.
                </p>
              ) : (
                <table className="w-full text-sm">
                  <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-6 py-3 font-medium">Producto</th>
                      <th className="px-6 py-3 font-medium">Código</th>
                      <th className="px-6 py-3 text-right font-medium">Stock</th>
                      <th className="px-6 py-3 text-right font-medium">Precio</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {items.map((item) => (
                      <tr key={item.id} className="text-muted-foreground">
                        <td className="px-6 py-3 font-medium text-foreground">{item.name}</td>
                        <td className="px-6 py-3">{item.barcode ?? '—'}</td>
                        <td className="px-6 py-3 text-right tabular-nums">{item.stockQuantity}</td>
                        <td className="px-6 py-3 text-right tabular-nums">
                          ${(item.salePriceCents / 100).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </HaloCard>
        </div>
      </div>
    </main>
  );
}
