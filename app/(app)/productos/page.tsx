import { desc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createProduct, finishOnboarding } from '@/app/actions/products';
import { CreateDialog } from '@/components/catalog/create-dialog';
import { ProductsTable } from '@/components/catalog/products-table';
import { SelectField } from '@/components/forms/select-field';
import { TextField } from '@/components/forms/text-field';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldLabel } from '@/components/ui/field';
import { withTenant } from '@/db';
import { products, tenants } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';
import { formatARS } from '@/lib/format';

export const instant = false;

export default async function ProductsPage() {
  await connection();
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

  const lowStock = items.filter((item) => Number(item.stockQuantity) <= Number(item.minStockQuantity));
  const inventoryCents = items.reduce(
    (sum, item) => sum + Number(item.stockQuantity) * item.purchasePriceCents,
    0,
  );

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Productos"
        description="Cargá tu mercadería una vez y vendela desde el POS en dos toques."
        actions={
          <>
            {tenant?.onboardingStep === 'products' ? (
              <form action={finishOnboarding}>
                <Button size="lg" type="submit" variant="outline">
                  Terminar configuración
                </Button>
              </form>
            ) : null}
            <CreateDialog
              action={createProduct}
              description="Con nombre y precio de venta ya podés venderlo. El resto lo completás después."
              submitLabel="Agregar producto"
              title="Nuevo producto"
              triggerLabel="Nuevo producto"
            >
              <TextField label="Nombre" name="name" placeholder="Coca-Cola 500 ml" required />
              <TextField label="Código de barras" name="barcode" placeholder="7791234567890" />
              <div className="grid grid-cols-2 gap-3">
                <TextField label="Precio de compra" name="purchasePrice" placeholder="0,00" />
                <TextField label="Precio de venta" name="salePrice" placeholder="0,00" required />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <TextField label="Stock inicial" name="quantity" placeholder="0" />
                <SelectField
                  label="Unidad"
                  name="unit"
                  defaultValue="unit"
                  options={[
                    { value: 'unit', label: 'Unidad' },
                    { value: 'kg', label: 'Kilo' },
                  ]}
                />
              </div>
              <Field className="rounded-[10px] border border-border bg-paper px-3 py-2.5" orientation="horizontal">
                <FieldLabel htmlFor="quickSale">Mostrar en venta rápida</FieldLabel>
                <input
                  className="size-4 accent-lime-voltage"
                  id="quickSale"
                  name="quickSale"
                  type="checkbox"
                />
              </Field>
            </CreateDialog>
          </>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Productos</CardDescription>
            <CardTitle className="font-mono text-3xl tabular-nums">{items.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Stock bajo</CardDescription>
            <CardTitle className="font-mono text-3xl tabular-nums">{lowStock.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Valor de inventario</CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">{formatARS(inventoryCents)}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <div className="space-y-1">
            <CardTitle>Catálogo</CardTitle>
            <CardDescription>Buscá, ordená y controlá el stock desde un solo lugar.</CardDescription>
          </div>
          <Badge variant="secondary">{items.length}</Badge>
        </CardHeader>
        <CardContent>
          <ProductsTable
            data={items.map((item) => ({
              id: item.id,
              name: item.name,
              barcode: item.barcode,
              unit: item.unit,
              stockQuantity: item.stockQuantity,
              minStockQuantity: item.minStockQuantity,
              purchasePriceCents: item.purchasePriceCents,
              salePriceCents: item.salePriceCents,
              quickSale: item.quickSale,
            }))}
          />
        </CardContent>
      </Card>
    </div>
  );
}

