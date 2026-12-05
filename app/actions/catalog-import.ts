'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { withTenant } from '@/db';
import {
  auditLog,
  categories,
  priceChangeBatches,
  priceChangeItems,
  products,
  stockMovements,
} from '@/db/schema';
import { requireActionContext } from '@/lib/auth-context';
import { parseCatalogCsv, parseStockCsv } from '@/lib/csv';

export type ImportCsvResult =
  | {
      ok: true;
      created: number;
      updated: number;
      skippedErrors: number;
    }
  | {
      ok: false;
      error: string;
    };

export async function importCatalogCsv(formData: FormData): Promise<ImportCsvResult> {
  const ctx = await requireActionContext('catalog:manage');
  const csvText = String(formData.get('csv') ?? '');
  if (!csvText.trim()) {
    return { ok: false, error: 'Subí un archivo CSV con al menos un producto.' };
  }

  const { rows, errors } = parseCatalogCsv(csvText);
  if (rows.length === 0) {
    return {
      ok: false,
      error: errors[0]?.message ?? 'No se encontraron filas válidas en el CSV.',
    };
  }

  if (rows.length > 2000) {
    return { ok: false, error: 'El límite por importación es de 2.000 productos.' };
  }

  try {
    const result = await withTenant(ctx.tenantId, async (tx) => {
      const existingCategories = await tx
        .select()
        .from(categories)
        .where(eq(categories.tenantId, ctx.tenantId));
      const catByName = new Map(existingCategories.map((c) => [c.name.toLowerCase(), c.id]));
      let nextPosition = existingCategories.length;

      for (const row of rows) {
        if (!row.categoryName) continue;
        const key = row.categoryName.toLowerCase();
        if (catByName.has(key)) continue;
        const [createdCat] = await tx
          .insert(categories)
          .values({
            tenantId: ctx.tenantId,
            name: row.categoryName,
            position: nextPosition++,
          })
          .returning({ id: categories.id });
        catByName.set(key, createdCat.id);
      }

      const existingProducts = await tx
        .select()
        .from(products)
        .where(eq(products.tenantId, ctx.tenantId));
      const byBarcode = new Map(
        existingProducts
          .filter((p) => Boolean(p.barcode))
          .map((p) => [p.barcode!.toLowerCase(), p]),
      );

      let created = 0;
      let updated = 0;
      const priceChanges: Array<{
        productId: string;
        oldPurchaseCents: number;
        newPurchaseCents: number;
        oldSaleCents: number;
        newSaleCents: number;
      }> = [];
      const now = new Date();

      for (const row of rows) {
        const categoryId = row.categoryName
          ? (catByName.get(row.categoryName.toLowerCase()) ?? null)
          : null;
        const existing = row.barcode ? byBarcode.get(row.barcode.toLowerCase()) : undefined;

        if (existing) {
          await tx
            .update(products)
            .set({
              name: row.name,
              categoryId,
              purchasePriceCents: row.purchasePriceCents,
              salePriceCents: row.salePriceCents,
              stockQuantity: String(row.stockQuantity),
              minStockQuantity: String(row.minStockQuantity),
              unit: row.unit,
              quickSale: row.quickSale,
              active: true,
              deletedAt: null,
              updatedAt: now,
            })
            .where(and(eq(products.id, existing.id), eq(products.tenantId, ctx.tenantId)));

          const previousStock = Number(existing.stockQuantity);
          const stockDelta = Math.round((row.stockQuantity - previousStock) * 1000) / 1000;
          if (stockDelta !== 0) {
            await tx.insert(stockMovements).values({
              tenantId: ctx.tenantId,
              productId: existing.id,
              type: 'adjustment',
              quantityDelta: String(stockDelta),
              balanceAfter: String(row.stockQuantity),
              userId: ctx.user.id,
              reason: 'Importación CSV de catálogo',
            });
          }

          if (
            existing.purchasePriceCents !== row.purchasePriceCents ||
            existing.salePriceCents !== row.salePriceCents
          ) {
            priceChanges.push({
              productId: existing.id,
              oldPurchaseCents: existing.purchasePriceCents,
              newPurchaseCents: row.purchasePriceCents,
              oldSaleCents: existing.salePriceCents,
              newSaleCents: row.salePriceCents,
            });
          }
          updated++;
        } else {
          const [inserted] = await tx
            .insert(products)
            .values({
              tenantId: ctx.tenantId,
              categoryId,
              barcode: row.barcode,
              name: row.name,
              purchasePriceCents: row.purchasePriceCents,
              salePriceCents: row.salePriceCents,
              stockQuantity: String(row.stockQuantity),
              minStockQuantity: String(row.minStockQuantity),
              unit: row.unit,
              quickSale: row.quickSale,
            })
            .returning();

          if (row.stockQuantity > 0) {
            await tx.insert(stockMovements).values({
              tenantId: ctx.tenantId,
              productId: inserted.id,
              type: 'adjustment',
              quantityDelta: String(row.stockQuantity),
              balanceAfter: String(row.stockQuantity),
              userId: ctx.user.id,
              reason: 'Alta por importación CSV',
            });
          }

          if (inserted.barcode) {
            byBarcode.set(inserted.barcode.toLowerCase(), inserted);
          }
          created++;
        }
      }

      if (priceChanges.length > 0) {
        const [batch] = await tx
          .insert(priceChangeBatches)
          .values({
            tenantId: ctx.tenantId,
            userId: ctx.user.id,
            source: 'import',
            description: `Importación CSV (${created} nuevos, ${updated} actualizados)`,
            itemCount: priceChanges.length,
          })
          .returning({ id: priceChangeBatches.id });

        await tx.insert(priceChangeItems).values(
          priceChanges.map((change) => ({
            tenantId: ctx.tenantId,
            batchId: batch.id,
            ...change,
          })),
        );
      }

      await tx.insert(auditLog).values({
        tenantId: ctx.tenantId,
        userId: ctx.user.id,
        action: 'product.csv_imported',
        entity: 'product',
        entityId: null,
        metadata: { created, updated, skippedErrors: errors.length },
      });

      return { created, updated };
    });

    revalidatePath('/productos');
    revalidatePath('/precios');
    revalidatePath('/ventas');
    revalidatePath('/actividad');

    return {
      ok: true,
      created: result.created,
      updated: result.updated,
      skippedErrors: errors.length,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Error al importar el CSV.',
    };
  }
}

export type ImportStockCsvResult =
  | {
      ok: true;
      updated: number;
      notFound: number;
      unchanged: number;
      skippedErrors: number;
    }
  | {
      ok: false;
      error: string;
    };

export async function importStockCsv(formData: FormData): Promise<ImportStockCsvResult> {
  const ctx = await requireActionContext('catalog:manage');
  const csvText = String(formData.get('csv') ?? '');
  if (!csvText.trim()) {
    return { ok: false, error: 'Subí un archivo CSV de stock con al menos un producto.' };
  }

  const { rows, errors } = parseStockCsv(csvText);
  if (rows.length === 0) {
    return {
      ok: false,
      error: errors[0]?.message ?? 'No se encontraron filas válidas en el CSV de stock.',
    };
  }
  if (rows.length > 2000) {
    return { ok: false, error: 'El límite por importación es de 2.000 filas.' };
  }

  try {
    const summary = await withTenant(ctx.tenantId, async (tx) => {
      const existingProducts = await tx
        .select()
        .from(products)
        .where(eq(products.tenantId, ctx.tenantId));
      const byBarcode = new Map(
        existingProducts
          .filter((p) => p.active && !p.deletedAt && Boolean(p.barcode))
          .map((p) => [p.barcode!.toLowerCase(), p]),
      );

      let updated = 0;
      let notFound = 0;
      let unchanged = 0;
      const now = new Date();

      for (const row of rows) {
        const existing = byBarcode.get(row.barcode.toLowerCase());
        if (!existing) {
          notFound++;
          continue;
        }

        const currentStock = Number(existing.stockQuantity);
        const target = row.mode === 'absolute' ? row.quantity : currentStock + row.quantity;
        if (target < 0) {
          unchanged++;
          continue;
        }
        const balance = Math.round(target * 1000) / 1000;
        const delta = Math.round((balance - currentStock) * 1000) / 1000;
        const nextMinStock =
          row.minStockQuantity !== null ? String(row.minStockQuantity) : existing.minStockQuantity;

        if (delta === 0 && nextMinStock === existing.minStockQuantity) {
          unchanged++;
          continue;
        }

        await tx
          .update(products)
          .set({
            stockQuantity: String(balance),
            minStockQuantity: nextMinStock,
            updatedAt: now,
          })
          .where(and(eq(products.id, existing.id), eq(products.tenantId, ctx.tenantId)));

        existing.stockQuantity = String(balance);
        existing.minStockQuantity = nextMinStock;

        if (delta !== 0) {
          await tx.insert(stockMovements).values({
            tenantId: ctx.tenantId,
            productId: existing.id,
            type: 'adjustment',
            quantityDelta: String(delta),
            balanceAfter: String(balance),
            userId: ctx.user.id,
            reason: row.mode === 'delta' ? 'Ingreso masivo CSV' : 'Conteo de stock CSV',
          });
        }
        updated++;
      }

      if (updated > 0) {
        await tx.insert(auditLog).values({
          tenantId: ctx.tenantId,
          userId: ctx.user.id,
          action: 'product.stock_csv_imported',
          entity: 'product',
          entityId: null,
          metadata: { updated, notFound, unchanged, skippedErrors: errors.length },
        });
      }

      return { updated, notFound, unchanged };
    });

    revalidatePath('/productos');
    revalidatePath('/ventas');
    revalidatePath('/ventas/kiosco');
    revalidatePath('/actividad');
    revalidatePath('/');

    return {
      ok: true,
      ...summary,
      skippedErrors: errors.length,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Error al actualizar stock desde CSV.',
    };
  }
}
