import 'server-only';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { withTenant } from '@/db';
import { categories, productPresentations, products } from '@/db/schema';
import type { PosProduct } from '@/lib/pos';

/**
 * Loads active products plus active pack/box presentations for a tenant
 * in a unified PosProduct array ready for QuickSale and Kiosk mode.
 */
export async function loadPosCatalog(tenantId: string): Promise<PosProduct[]> {
  const [baseRows, presentationRows] = await Promise.all([
    withTenant(tenantId, (tx) =>
      tx
        .select({
          id: products.id,
          name: products.name,
          barcode: products.barcode,
          unit: products.unit,
          salePriceCents: products.salePriceCents,
          stockQuantity: products.stockQuantity,
          minStockQuantity: products.minStockQuantity,
          trackStock: products.trackStock,
          quickSale: products.quickSale,
          categoryName: categories.name,
          imageUrl: products.imageUrl,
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
        .orderBy(desc(products.quickSale), products.name),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({
          id: productPresentations.id,
          productId: productPresentations.productId,
          name: productPresentations.name,
          barcode: productPresentations.barcode,
          unitsPerPack: productPresentations.unitsPerPack,
          salePriceCents: productPresentations.salePriceCents,
        })
        .from(productPresentations)
        .where(
          and(
            eq(productPresentations.tenantId, tenantId),
            eq(productPresentations.active, true),
          ),
        ),
    ),
  ]);

  const byId = new Map(baseRows.map((row) => [row.id, row]));
  const presentationEntries: PosProduct[] = [];

  for (const pres of presentationRows) {
    const base = byId.get(pres.productId);
    if (!base) continue;
    const units = Number(pres.unitsPerPack);
    if (!Number.isFinite(units) || units <= 0) continue;
    const packStock = Math.floor(Number(base.stockQuantity) / units);

    presentationEntries.push({
      id: `pack:${pres.id}`,
      baseProductId: base.id,
      presentationId: pres.id,
      unitsPerPack: units,
      name: `${base.name} (${pres.name})`,
      barcode: pres.barcode,
      unit: 'unit',
      salePriceCents: pres.salePriceCents,
      stockQuantity: String(Math.max(0, packStock)),
      minStockQuantity: base.minStockQuantity,
      trackStock: base.trackStock,
      quickSale: base.quickSale,
      categoryName: base.categoryName,
      imageUrl: base.imageUrl,
    });
  }

  return [...baseRows, ...presentationEntries];
}
