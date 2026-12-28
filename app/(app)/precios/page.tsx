import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { connection } from 'next/server';
import { PageHeader } from '@/components/layout/page-header';
import { PricingCenter } from '@/components/pricing/pricing-center';
import { withTenant } from '@/db';
import {
  categories,
  priceChangeBatches,
  pricingRules,
  productSuppliers,
  products,
  suppliers,
  users,
} from '@/db/schema';
import { requirePageContext } from '@/lib/auth-context';
import type { PricingScopeType, RoundingMode } from '@/lib/pricing';

export const instant = false;

export default async function PricingPage() {
  await connection();
  const ctx = await requirePageContext('catalog:manage');
  const tenantId = ctx.tenantId;

  const [productRows, categoryRows, supplierRows, linkRows, ruleRows, batchRows] =
    await Promise.all([
      withTenant(tenantId, (tx) =>
        tx
          .select({
            id: products.id,
            name: products.name,
            barcode: products.barcode,
            categoryId: products.categoryId,
            categoryName: categories.name,
            purchasePriceCents: products.purchasePriceCents,
            salePriceCents: products.salePriceCents,
          })
          .from(products)
          .leftJoin(categories, eq(products.categoryId, categories.id))
          .where(
            and(
              eq(products.tenantId, tenantId),
              eq(products.active, true),
              isNull(products.deletedAt),
            ),
          )
          .orderBy(products.name),
      ),
      withTenant(tenantId, (tx) =>
        tx
          .select({ id: categories.id, name: categories.name })
          .from(categories)
          .where(and(eq(categories.tenantId, tenantId), eq(categories.active, true)))
          .orderBy(categories.position, categories.name),
      ),
      withTenant(tenantId, (tx) =>
        tx
          .select({ id: suppliers.id, name: suppliers.name })
          .from(suppliers)
          .where(and(eq(suppliers.tenantId, tenantId), eq(suppliers.active, true)))
          .orderBy(suppliers.name),
      ),
      withTenant(tenantId, (tx) =>
        tx
          .select({
            productId: productSuppliers.productId,
            supplierId: productSuppliers.supplierId,
          })
          .from(productSuppliers)
          .where(eq(productSuppliers.tenantId, tenantId)),
      ),
      withTenant(tenantId, (tx) =>
        tx
          .select()
          .from(pricingRules)
          .where(eq(pricingRules.tenantId, tenantId))
          .orderBy(desc(pricingRules.updatedAt)),
      ),
      withTenant(tenantId, (tx) =>
        tx
          .select({
            id: priceChangeBatches.id,
            source: priceChangeBatches.source,
            description: priceChangeBatches.description,
            itemCount: priceChangeBatches.itemCount,
            packItemCount: sql<number>`(select count(*)::int from price_change_pack_items where batch_id = ${priceChangeBatches.id})`,
            createdAt: priceChangeBatches.createdAt,
            revertedAt: priceChangeBatches.revertedAt,
            actorName: users.name,
            actorEmail: users.email,
          })
          .from(priceChangeBatches)
          .leftJoin(users, eq(priceChangeBatches.userId, users.id))
          .where(eq(priceChangeBatches.tenantId, tenantId))
          .orderBy(desc(priceChangeBatches.createdAt))
          .limit(30),
      ),
    ]);

  const suppliersByProduct = new Map<string, string[]>();
  for (const link of linkRows) {
    const list = suppliersByProduct.get(link.productId) ?? [];
    list.push(link.supplierId);
    suppliersByProduct.set(link.productId, list);
  }

  const categoryNameById = new Map(categoryRows.map((c) => [c.id, c.name]));
  const supplierNameById = new Map(supplierRows.map((s) => [s.id, s.name]));

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Centro de Precios"
        description="Costo, ganancia y precio en un solo lugar. Ajustes masivos con vista previa, redondeo y deshacer."
      />

      <PricingCenter
        batches={batchRows.map((batch) => ({
          id: batch.id,
          source: batch.source,
          description: batch.description,
          itemCount: batch.itemCount,
          packItemCount: batch.packItemCount,
          createdAt: batch.createdAt.toISOString(),
          revertedAt: batch.revertedAt ? batch.revertedAt.toISOString() : null,
          actorName: batch.actorName,
          actorEmail: batch.actorEmail,
        }))}
        categories={categoryRows}
        products={productRows.map((p) => ({
          ...p,
          supplierIds: suppliersByProduct.get(p.id) ?? [],
        }))}
        rules={ruleRows.map((r) => ({
          id: r.id,
          scopeType: r.scopeType as PricingScopeType,
          scopeId: r.scopeId,
          scopeLabel:
            r.scopeType === 'all'
              ? 'Todo el catálogo'
              : r.scopeType === 'category'
                ? (categoryNameById.get(r.scopeId ?? '') ?? 'Categoría')
                : (supplierNameById.get(r.scopeId ?? '') ?? 'Proveedor'),
          markupPercent: Number(r.markupPercent),
          roundingMode: r.roundingMode as RoundingMode,
        }))}
        suppliers={supplierRows}
      />
    </div>
  );
}
