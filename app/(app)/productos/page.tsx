import { and, desc, eq, isNull } from 'drizzle-orm';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { connection } from 'next/server';
import { createProduct } from '@/app/actions/catalog-admin';
import { finishOnboarding } from '@/app/actions/products';
import { ActionForm } from '@/components/ui/action-form';
import { CategoriesDialog } from '@/components/catalog/categories-dialog';
import { CreateDialog } from '@/components/catalog/create-dialog';
import { ProductsTable } from '@/components/catalog/products-table';
import { SelectField } from '@/components/forms/select-field';
import { TextField } from '@/components/forms/text-field';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldLabel } from '@/components/ui/field';
import { withTenant } from '@/db';
import { categories, products, tenants } from '@/db/schema';
import { requirePageContext } from '@/lib/auth-context';
import { formatARS } from '@/lib/format';
import { hasPermission } from '@/lib/permissions';

export const instant = false;

export default async function ProductsPage() {
  await connection();
  const ctx = await requirePageContext('catalog:view');
  const tenantId = ctx.tenantId;
  const canViewCosts = hasPermission(ctx.role, 'catalog:view_costs');
  const canManageCatalog = hasPermission(ctx.role, 'catalog:manage');
  const canViewActivity = hasPermission(ctx.role, 'activity:view');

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
  const inventoryCents = canViewCosts
    ? items.reduce(
        (sum, item) => sum + Number(item.stockQuantity) * item.purchasePriceCents,
        0,
      )
    : null;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Productos"
        description="Cargá tu mercadería una vez y vendela desde el POS en dos toques."
        actions={
          canManageCatalog ? (
          <>
            <CategoriesDialog categories={categorySummaries} />
            {items.length === 0 && tenant?.onboardingStep === 'products' ? (
              <ActionForm action={finishOnboarding}>
                <Button size="sm" type="submit" variant="outline">
                  Terminar configuración
                </Button>
              </ActionForm>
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
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <TextField label="Precio de compra" money name="purchasePrice" placeholder="0,00" />
                <TextField label="Precio de venta" money name="salePrice" placeholder="0,00" required />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <TextField label="Stock inicial" name="quantity" placeholder="0" />
                <SelectField
                  label="Unidad"
                  name="unit"
                  defaultValue="unit"
                  options={[
                    { value: 'unit', label: 'Unidad' },
                    { value: 'kg', label: 'Kilo (por kg)' },
                    { value: 'liter', label: 'Litro (por L)' },
                  ]}
                />
              </div>
              <SelectField
                label="Categoría"
                name="categoryId"
                defaultValue="none"
                options={[{ value: 'none', label: 'Sin categoría' }, ...createCategoryOptions]}
              />
              <p className="rounded-lg bg-muted/60 px-3 py-2 text-[11.5px] leading-relaxed text-muted-foreground">
                Si elegís <strong className="font-medium text-foreground">Kilo</strong>, el precio de
                venta es por kilo y el stock se carga en kilos. En el mostrador se pesa en gramos y el
                importe se calcula solo.
              </p>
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
          ) : undefined
        }
      />

      <div className={`mb-5 grid gap-4 ${canViewCosts ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
        <SlimStat label="Productos activos" value={String(items.length)} />
        <SlimStat
          hint={lowStock.length > 0 ? 'Revisá la lista del catálogo' : 'Todo por encima del mínimo'}
          label="Para reponer"
          tone={lowStock.length > 0 ? 'warn' : 'ok'}
          value={String(lowStock.length)}
        />
        {canViewCosts && inventoryCents !== null ? (
          <SlimStat
            hint="A precio de compra"
            label="Valor de inventario"
            value={formatARS(inventoryCents)}
          />
        ) : null}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Catálogo</CardTitle>
          <CardDescription>
            Filtrá por categoría, editá precios, ajustá stock o dá de baja un producto.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ProductsTable
            canManage={canManageCatalog}
            canViewCosts={canViewCosts}
            categories={categorySummaries}
            data={items.map((item) => ({
              id: item.id,
              name: item.name,
              barcode: item.barcode,
              imageUrl: item.imageUrl,
              unit: item.unit,
              categoryId: item.categoryId,
              categoryName: item.categoryId
                ? (categoryNames.get(item.categoryId) ?? null)
                : null,
              stockQuantity: item.stockQuantity,
              minStockQuantity: item.minStockQuantity,
              purchasePriceCents: canViewCosts ? item.purchasePriceCents : null,
              salePriceCents: item.salePriceCents,
              quickSale: item.quickSale,
            }))}
          />
        </CardContent>
      </Card>

      <div className="mt-4 flex items-center justify-between text-[12.5px] text-muted-foreground">
        <span>
          {canManageCatalog
            ? 'Los cambios de catálogo quedan registrados en Actividad.'
            : 'Catálogo en modo solo lectura.'}
        </span>
        {canViewActivity ? (
          <Link className="inline-flex items-center gap-1 font-medium text-forest-ink hover:underline" href="/actividad">
            Ver actividad
            <ArrowRight className="size-3" />
          </Link>
        ) : null}
      </div>
    </div>
  );
}

function SlimStat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'ok' | 'warn';
}) {
  return (
    <div className="rounded-2xl bg-card px-4 py-3.5 ring-1 ring-line">
      <p className="text-[11.5px] font-medium text-muted-foreground">{label}</p>
      <p
        className={`nums display mt-1 text-[24px] leading-none font-semibold ${
          tone === 'warn' ? 'text-warn' : 'text-ink'
        }`}
      >
        {value}
      </p>
      {hint ? <p className="mt-1 text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}







