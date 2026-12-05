import { and, desc, eq, gt, inArray, isNull } from 'drizzle-orm';
import Link from 'next/link';
import { connection } from 'next/server';
import { AlertTriangle, Percent } from 'lucide-react';
import { finishOnboarding } from '@/app/actions/products';
import { CreateProductDialog } from '@/components/catalog/barcode-create-dialog';
import { CatalogExportMenu } from '@/components/catalog/catalog-export-menu';
import { CategoriesDialog } from '@/components/catalog/categories-dialog';
import { CsvImportDialog } from '@/components/catalog/csv-import-dialog';
import { EnrichImagesButton } from '@/components/catalog/enrich-images-button';
import { GlobalCatalogDialog } from '@/components/catalog/global-catalog-dialog';
import { ProductAudit } from '@/components/catalog/product-audit';
import { ProductsTable } from '@/components/catalog/products-table';
import { QuickStockDialog } from '@/components/catalog/quick-stock-dialog';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { withTenant } from '@/db';
import {
  auditLog,
  categories,
  productBatches,
  productPresentations,
  products,
  users,
} from '@/db/schema';
import { requirePageContext } from '@/lib/auth-context';
import { classifyBatchExpiry } from '@/lib/batches';
import { formatARS, formatDate, formatNumber } from '@/lib/format';
import { hasPermission } from '@/lib/permissions';

export const instant = false;

export default async function ProductsPage() {
  await connection();
  const ctx = await requirePageContext('catalog:view');
  const tenantId = ctx.tenantId;
  const canManage = hasPermission(ctx.role, 'catalog:manage');
  const canViewCosts = hasPermission(ctx.role, 'catalog:view_costs');

  const { items, categoryItems, batchItems, presentationItems, auditItems } = await withTenant(
    tenantId,
    async (tx) => {
      const items = await tx
        .select()
        .from(products)
        .where(
          and(
            eq(products.tenantId, tenantId),
            eq(products.active, true),
            isNull(products.deletedAt),
          ),
        )
        .orderBy(desc(products.createdAt));

      const categoryItems = await tx
        .select()
        .from(categories)
        .where(eq(categories.tenantId, tenantId))
        .orderBy(categories.position, categories.name);

      if (!canManage) {
        return {
          items,
          categoryItems,
          batchItems: [],
          presentationItems: [],
          auditItems: [],
        };
      }

      const batchItems = await tx
        .select()
        .from(productBatches)
        .where(and(eq(productBatches.tenantId, tenantId), gt(productBatches.quantity, '0')))
        .orderBy(productBatches.expiresAt);

      const presentationItems = await tx
        .select()
        .from(productPresentations)
        .where(
          and(
            eq(productPresentations.tenantId, tenantId),
            eq(productPresentations.active, true),
          ),
        );

      const auditItems = await tx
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
        .where(
          and(eq(auditLog.tenantId, tenantId), inArray(auditLog.entity, ['product', 'category'])),
        )
        .orderBy(desc(auditLog.createdAt))
        .limit(50);

      return { items, categoryItems, batchItems, presentationItems, auditItems };
    },
  );

  const productCounts = new Map<string, number>();
  const productNames = new Map<string, string>();
  for (const item of items) {
    productNames.set(item.id, item.name);
    if (!item.categoryId) continue;
    productCounts.set(item.categoryId, (productCounts.get(item.categoryId) ?? 0) + 1);
  }

  const batchesByProduct = new Map<
    string,
    Array<{
      id: string;
      batchCode: string;
      expiresAt: string | null;
      quantity: string;
      unitCostCents: number;
    }>
  >();
  const expiringAlerts: Array<{
    id: string;
    productName: string;
    batchCode: string;
    expiresAt: Date;
    quantity: string;
    status: 'expired' | 'soon';
  }> = [];

  for (const batch of batchItems) {
    const list = batchesByProduct.get(batch.productId) ?? [];
    list.push({
      id: batch.id,
      batchCode: batch.batchCode,
      expiresAt: batch.expiresAt ? batch.expiresAt.toISOString() : null,
      quantity: batch.quantity,
      unitCostCents: batch.unitCostCents,
    });
    batchesByProduct.set(batch.productId, list);

    const status = classifyBatchExpiry(batch.expiresAt);
    if ((status === 'expired' || status === 'soon') && batch.expiresAt) {
      expiringAlerts.push({
        id: batch.id,
        productName: productNames.get(batch.productId) ?? 'Producto',
        batchCode: batch.batchCode,
        expiresAt: batch.expiresAt,
        quantity: batch.quantity,
        status,
      });
    }
  }

  const presentationsByProduct = new Map<
    string,
    Array<{
      id: string;
      name: string;
      barcode: string | null;
      unitsPerPack: string;
      salePriceCents: number;
    }>
  >();
  for (const pres of presentationItems) {
    const list = presentationsByProduct.get(pres.productId) ?? [];
    list.push({
      id: pres.id,
      name: pres.name,
      barcode: pres.barcode,
      unitsPerPack: pres.unitsPerPack,
      salePriceCents: pres.salePriceCents,
    });
    presentationsByProduct.set(pres.productId, list);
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
  const missingImagesCount = items.filter((item) => Boolean(item.barcode) && !item.imageUrl).length;
  const inventoryCents = canViewCosts
    ? items.reduce((sum, item) => sum + Number(item.stockQuantity) * item.purchasePriceCents, 0)
    : 0;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Productos"
        description={
          canManage
            ? 'Buscá productos online con foto y código de barras, ajustá stock rápido y descargá listas CSV.'
            : 'Consultá precios de venta, códigos de barras, stock disponible y descargá listas CSV.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canManage ? <GlobalCatalogDialog /> : null}
            {canManage ? <EnrichImagesButton missingCount={missingImagesCount} /> : null}
            {canManage ? (
              <QuickStockDialog
                products={items.map((item) => ({
                  id: item.id,
                  name: item.name,
                  barcode: item.barcode,
                  stockQuantity: item.stockQuantity,
                  minStockQuantity: item.minStockQuantity,
                  unit: item.unit,
                }))}
              />
            ) : null}
            <CatalogExportMenu canViewCosts={canViewCosts} />
            {canManage ? <CsvImportDialog /> : null}
            {canManage ? (
              <Link className={buttonVariants({ variant: 'outline' })} href="/precios">
                <Percent />
                Precios
              </Link>
            ) : null}
            {canManage ? <CategoriesDialog categories={categorySummaries} /> : null}
            {canManage && ctx.tenant.onboardingStep === 'products' ? (
              <form action={finishOnboarding}>
                <Button size="lg" type="submit" variant="outline">
                  Terminar configuración
                </Button>
              </form>
            ) : null}
            {canManage ? <CreateProductDialog categoryOptions={createCategoryOptions} /> : null}
          </div>
        }
      />

      {canManage && expiringAlerts.length > 0 ? (
        <div className="mb-6 rounded-[10px] border border-destructive/40 bg-destructive/5 p-4">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-destructive">
            <AlertTriangle className="size-4" />
            <span>
              Alertas de vencimiento ({expiringAlerts.length}{' '}
              {expiringAlerts.length === 1 ? 'lote' : 'lotes'} vencidos o por vencer en 30 días)
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {expiringAlerts.slice(0, 6).map((alert) => (
              <Badge key={alert.id} variant="destructive">
                {alert.productName} · {alert.batchCode} ({formatNumber(Number(alert.quantity))} u. ·{' '}
                {alert.status === 'expired' ? 'Vencido' : `Vence ${formatDate(alert.expiresAt)}`})
              </Badge>
            ))}
          </div>
        </div>
      ) : null}

      <div className={`mb-6 grid gap-4 ${canViewCosts ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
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
        {canViewCosts ? (
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Valor de inventario</CardDescription>
              <CardTitle className="font-mono text-2xl tabular-nums">
                {formatARS(inventoryCents)}
              </CardTitle>
            </CardHeader>
          </Card>
        ) : null}
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <div className="space-y-1">
            <CardTitle>Catálogo</CardTitle>
            <CardDescription>
              {canManage
                ? 'Filtrá por categoría, editá precios, cargá lotes/packs, ajustá stock o dá de baja un producto.'
                : 'Filtrá por categoría o buscá por nombre y código de barras.'}
            </CardDescription>
          </div>
          <Badge variant="secondary">{items.length}</Badge>
        </CardHeader>
        <CardContent>
          <ProductsTable
            canManage={canManage}
            canViewCosts={canViewCosts}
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
              ...(canViewCosts ? { purchasePriceCents: item.purchasePriceCents } : {}),
              salePriceCents: item.salePriceCents,
              quickSale: item.quickSale,
              imageUrl: item.imageUrl,
              batchStrategy: item.batchStrategy,
              batches: batchesByProduct.get(item.id) ?? [],
              presentations: presentationsByProduct.get(item.id) ?? [],
            }))}
          />
        </CardContent>
      </Card>

      {canManage ? (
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
      ) : null}
    </div>
  );
}
