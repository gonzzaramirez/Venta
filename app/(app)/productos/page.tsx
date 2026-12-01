import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createProduct } from '@/app/actions/catalog-admin';
import { finishOnboarding } from '@/app/actions/products';
import { CategoriesDialog } from '@/components/catalog/categories-dialog';
import { CreateDialog } from '@/components/catalog/create-dialog';
import { ProductAudit } from '@/components/catalog/product-audit';
import { ProductsTable } from '@/components/catalog/products-table';
import { SelectField } from '@/components/forms/select-field';
import { TextField } from '@/components/forms/text-field';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldLabel } from '@/components/ui/field';
import { withTenant } from '@/db';
import { auditLog, categories, products, tenants, users } from '@/db/schema';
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
    tx
      .select()
      .from(products)
      .where(
        and(
          eq(products.tenantId, tenantId),
          eq(products.active, true),
          isNull(products.deletedAt),
        ),
      )
      .orderBy(desc(products.createdAt)),
  );
  const categoryItems = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(categories)
      .where(eq(categories.tenantId, tenantId))
      .orderBy(categories.position, categories.name),
  );
  const auditItems = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: auditLog.id,
        action: auditLog.action,
        entity: auditLog.entity,
        entityId: auditLog.entityId,
        metadata: auditLog.metadata,
        createdAt: auditLog.createdAt,
        actorName: users.name,
        actorEmail: users.email,
      })
      .from(auditLog)
      .leftJoin(users, eq(users.id, auditLog.userId))
      .where(and(eq(auditLog.tenantId, tenantId), inArray(auditLog.entity, ['product', 'category'])))
      .orderBy(desc(auditLog.createdAt))
      .limit(50),
  );

  const productCounts = new Map<string, number>();
  for (const item of items) {
    if (!item.categoryId) continue;
    productCounts.set(item.categoryId, (productCounts.get(item.categoryId) ?? 0) + 1);
  }

  const categorySummaries = categoryItems.map((category) => ({
    id: category.id,
    name: category.name,
    active: category.active,
    productCount: productCounts.get(category.id) ?? 0,
  }));
  const categoryNames = new Map(categorySummaries.map((category) => [category.id, category.name]));
  const createCategoryOptions = categorySummaries
    .filter((category) => category.active)
    .map((category) => ({ value: category.id, label: category.name }));

  const lowStock = items.filter(
    (item) => Number(item.stockQuantity) <= Number(item.minStockQuantity),
  );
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
            <CategoriesDialog categories={categorySummaries} />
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
              <SelectField
                label="Categoría"
                name="categoryId"
                defaultValue="none"
                options={[{ value: 'none', label: 'Sin categoría' }, ...createCategoryOptions]}
              />
              <Field
                className="rounded-[10px] border border-border bg-paper px-3 py-2.5"
                orientation="horizontal"
              >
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
            <CardTitle className="font-mono text-2xl tabular-nums">
              {formatARS(inventoryCents)}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <div className="space-y-1">
            <CardTitle>Catálogo</CardTitle>
            <CardDescription>
              Filtrá por categoría, editá precios, ajustá stock o dá de baja un producto.
            </CardDescription>
          </div>
          <Badge variant="secondary">{items.length}</Badge>
        </CardHeader>
        <CardContent>
          <ProductsTable
            categories={categorySummaries}
            data={items.map((item) => ({
              id: item.id,
              name: item.name,
              barcode: item.barcode,
              unit: item.unit,
              categoryId: item.categoryId,
              categoryName: item.categoryId
                ? (categoryNames.get(item.categoryId) ?? null)
                : null,
              stockQuantity: item.stockQuantity,
              minStockQuantity: item.minStockQuantity,
              purchasePriceCents: item.purchasePriceCents,
              salePriceCents: item.salePriceCents,
              quickSale: item.quickSale,
            }))}
          />
        </CardContent>
      </Card>

      <div className="mt-6">
        <ProductAudit
          entries={auditItems.map((entry) => ({
            id: entry.id,
            action: entry.action,
            entity: entry.entity,
            entityId: entry.entityId,
            metadata: (entry.metadata as Record<string, unknown> | null) ?? null,
            createdAt: entry.createdAt.toISOString(),
            actorName: entry.actorName,
            actorEmail: entry.actorEmail,
          }))}
        />
      </div>
    </div>
  );
}
