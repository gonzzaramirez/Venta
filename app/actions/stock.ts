'use server';

import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { withTenant } from '@/db';
import { auditLog, categories, products, stockMovements } from '@/db/schema';
import { requireActionContext } from '@/lib/auth-context';
import { withIdempotency } from '@/lib/idempotency';
import { lookupGlobalBarcode } from '@/lib/global-catalog-seed';
import type { ProductUnit } from '@/lib/pos';
import { sanitizeProductImageUrl } from '@/lib/product-image';

function revalidateInventorySurfaces() {
  revalidatePath('/');
  revalidatePath('/productos');
  revalidatePath('/precios');
  revalidatePath('/ventas');
  revalidatePath('/ventas/kiosco');
  revalidatePath('/actividad');
}

export type AddFromGlobalCatalogItem = {
  barcode: string;
  name: string;
  categoryHint?: string | null;
  imageUrl?: string | null;
  purchasePriceCents?: number;
  salePriceCents: number;
  stockQuantity?: number;
  minStockQuantity?: number;
  unit?: ProductUnit;
  quickSale?: boolean;
};

export type AddFromGlobalCatalogResult =
  | {
      ok: true;
      added: number;
      reactivated: number;
      skippedExisting: number;
    }
  | {
      ok: false;
      error: string;
    };

export async function addFromGlobalCatalogAction(
  items: AddFromGlobalCatalogItem[],
): Promise<AddFromGlobalCatalogResult> {
  const ctx = await requireActionContext('catalog:manage');

  if (!Array.isArray(items) || items.length === 0) {
    return { ok: false, error: 'Seleccioná al menos un producto para agregar.' };
  }
  if (items.length > 200) {
    return { ok: false, error: 'Podés agregar hasta 200 productos por vez.' };
  }

  const sanitized: Array<{
    barcode: string;
    name: string;
    categoryHint: string | null;
    imageUrl: string | null;
    purchasePriceCents: number;
    salePriceCents: number;
    stockQuantity: number;
    minStockQuantity: number;
    unit: ProductUnit;
    quickSale: boolean;
  }> = [];

  for (const item of items) {
    const barcode = String(item.barcode ?? '').trim().slice(0, 64);
    const name = String(item.name ?? '').trim().slice(0, 120);
    if (!barcode || !name) {
      return { ok: false, error: 'Todos los productos deben tener código de barras y nombre.' };
    }

    const salePriceCents = Math.round(Number(item.salePriceCents ?? 0));
    const purchasePriceCents = Math.round(Number(item.purchasePriceCents ?? 0));
    const stockQuantity = Math.round(Number(item.stockQuantity ?? 0) * 1000) / 1000;
    const minStockQuantity = Math.round(Number(item.minStockQuantity ?? 0) * 1000) / 1000;

    if (!Number.isFinite(salePriceCents) || salePriceCents < 0) {
      return { ok: false, error: `Precio de venta inválido para "${name}".` };
    }
    if (!Number.isFinite(purchasePriceCents) || purchasePriceCents < 0) {
      return { ok: false, error: `Precio de compra inválido para "${name}".` };
    }
    if (!Number.isFinite(stockQuantity) || stockQuantity < 0) {
      return { ok: false, error: `Stock inicial inválido para "${name}".` };
    }
    if (!Number.isFinite(minStockQuantity) || minStockQuantity < 0) {
      return { ok: false, error: `Stock mínimo inválido para "${name}".` };
    }

    const unit: ProductUnit =
      item.unit === 'kg' || item.unit === 'gram' || item.unit === 'liter' ? item.unit : 'unit';

    let imageUrl: string | null = null;
    if (item.imageUrl) {
      try {
        imageUrl = sanitizeProductImageUrl(item.imageUrl);
      } catch {
        imageUrl = null;
      }
    }

    sanitized.push({
      barcode,
      name,
      categoryHint: item.categoryHint?.trim().slice(0, 80) || null,
      imageUrl,
      purchasePriceCents,
      salePriceCents,
      stockQuantity,
      minStockQuantity,
      unit,
      quickSale: Boolean(item.quickSale),
    });
  }

  try {
    const result = await withTenant(ctx.tenantId, async (tx) => {
      const existingCats = await tx
        .select()
        .from(categories)
        .where(eq(categories.tenantId, ctx.tenantId));
      const catByName = new Map(existingCats.map((c) => [c.name.toLowerCase(), c.id]));
      let nextPos = existingCats.length;

      for (const item of sanitized) {
        if (!item.categoryHint) continue;
        const key = item.categoryHint.toLowerCase();
        if (catByName.has(key)) continue;
        const [createdCat] = await tx
          .insert(categories)
          .values({
            tenantId: ctx.tenantId,
            name: item.categoryHint,
            position: nextPos++,
          })
          .returning({ id: categories.id });
        catByName.set(key, createdCat.id);
      }

      const barcodes = sanitized.map((item) => item.barcode);
      const existingProducts = await tx
        .select()
        .from(products)
        .where(and(eq(products.tenantId, ctx.tenantId), inArray(products.barcode, barcodes)));
      const byBarcode = new Map(
        existingProducts
          .filter((p) => Boolean(p.barcode))
          .map((p) => [p.barcode!.toLowerCase(), p]),
      );

      let added = 0;
      let reactivated = 0;
      let skippedExisting = 0;
      const now = new Date();

      for (const item of sanitized) {
        const key = item.barcode.toLowerCase();
        const existing = byBarcode.get(key);
        const categoryId = item.categoryHint
          ? (catByName.get(item.categoryHint.toLowerCase()) ?? null)
          : null;

        if (existing && existing.active && !existing.deletedAt) {
          skippedExisting++;
          continue;
        }

        if (existing) {
          const prevStock = Number(existing.stockQuantity);
          const delta = Math.round((item.stockQuantity - prevStock) * 1000) / 1000;
          await tx
            .update(products)
            .set({
              name: item.name,
              categoryId: categoryId ?? existing.categoryId,
              purchasePriceCents: item.purchasePriceCents,
              salePriceCents: item.salePriceCents,
              stockQuantity: String(item.stockQuantity),
              minStockQuantity: String(item.minStockQuantity),
              unit: item.unit,
              quickSale: item.quickSale,
              imageUrl: item.imageUrl ?? existing.imageUrl,
              active: true,
              deletedAt: null,
              updatedAt: now,
            })
            .where(and(eq(products.id, existing.id), eq(products.tenantId, ctx.tenantId)));

          if (delta !== 0) {
            await tx.insert(stockMovements).values({
              tenantId: ctx.tenantId,
              productId: existing.id,
              type: 'adjustment',
              quantityDelta: String(delta),
              balanceAfter: String(item.stockQuantity),
              userId: ctx.user.id,
              reason: 'Reactivado desde catálogo base',
            });
          }
          reactivated++;
          continue;
        }

        const [inserted] = await tx
          .insert(products)
          .values({
            tenantId: ctx.tenantId,
            categoryId,
            barcode: item.barcode,
            name: item.name,
            purchasePriceCents: item.purchasePriceCents,
            salePriceCents: item.salePriceCents,
            stockQuantity: String(item.stockQuantity),
            minStockQuantity: String(item.minStockQuantity),
            unit: item.unit,
            quickSale: item.quickSale,
            imageUrl: item.imageUrl,
          })
          .returning();

        byBarcode.set(key, inserted);

        if (item.stockQuantity > 0) {
          await tx.insert(stockMovements).values({
            tenantId: ctx.tenantId,
            productId: inserted.id,
            type: 'adjustment',
            quantityDelta: String(item.stockQuantity),
            balanceAfter: String(item.stockQuantity),
            userId: ctx.user.id,
            reason: 'Alta desde catálogo base',
          });
        }
        added++;
      }

      if (added > 0 || reactivated > 0) {
        await tx.insert(auditLog).values({
          tenantId: ctx.tenantId,
          userId: ctx.user.id,
          action: 'product.added_from_global_catalog',
          entity: 'product',
          entityId: null,
          metadata: {
            added,
            reactivated,
            skippedExisting,
            sample: sanitized.slice(0, 5).map((item) => item.name),
          },
        });
      }

      return { added, reactivated, skippedExisting };
    });

    revalidateInventorySurfaces();
    return { ok: true, ...result };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'No se pudieron agregar los productos.',
    };
  }
}

export type QuickAdjustStockResult =
  | { ok: true; balance: number; delta: number }
  | { ok: false; error: string };

export async function quickAdjustStockAction(input: {
  productId: string;
  mode: 'delta' | 'absolute';
  quantity: number;
  reason?: string;
  idempotencyKey?: string | null;
}): Promise<QuickAdjustStockResult> {
  const ctx = await requireActionContext('catalog:manage');

  const productId = String(input.productId ?? '').trim();
  if (!productId) return { ok: false, error: 'Producto inválido.' };

  const mode = input.mode === 'absolute' ? 'absolute' : 'delta';
  const quantity = Number(input.quantity);
  if (!Number.isFinite(quantity)) return { ok: false, error: 'Cantidad inválida.' };
  if (mode === 'absolute' && quantity < 0) {
    return { ok: false, error: 'El stock no puede ser negativo.' };
  }
  const reason = (input.reason ?? '').trim().slice(0, 160) || 'Ajuste rápido';

  try {
    const result = await withTenant(ctx.tenantId, async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${ctx.tenantId}))`);
      const { result: adjusted } = await withIdempotency(
        tx,
        ctx.tenantId,
        'stock:quick-adjust',
        input.idempotencyKey,
        async () => {
          const [current] = await tx
            .select()
            .from(products)
            .where(and(eq(products.id, productId), eq(products.tenantId, ctx.tenantId)))
            .for('update')
            .limit(1);
          if (!current) throw new Error('Producto no encontrado.');

          const currentStock = Number(current.stockQuantity);
          const target = mode === 'absolute' ? quantity : currentStock + quantity;
          if (target < 0) throw new Error('El stock no puede quedar negativo.');

          const balance = Math.round(target * 1000) / 1000;
          const delta = Math.round((balance - currentStock) * 1000) / 1000;
          if (delta === 0) return { balance, delta: 0 };

          await tx
            .update(products)
            .set({ stockQuantity: String(balance), updatedAt: new Date() })
            .where(and(eq(products.id, productId), eq(products.tenantId, ctx.tenantId)));

          await tx.insert(stockMovements).values({
            tenantId: ctx.tenantId,
            productId,
            type: 'adjustment',
            quantityDelta: String(delta),
            balanceAfter: String(balance),
            userId: ctx.user.id,
            reason,
          });

          await tx.insert(auditLog).values({
            tenantId: ctx.tenantId,
            userId: ctx.user.id,
            action: 'product.stock_adjusted',
            entity: 'product',
            entityId: productId,
            metadata: { name: current.name, delta, balance, reason },
          });

          return { balance, delta };
        },
      );
      return adjusted;
    });

    revalidateInventorySurfaces();
    return { ok: true, ...result };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'No se pudo actualizar el stock.',
    };
  }
}

export type BatchStockAdjustmentResult =
  | { ok: true; updated: number }
  | { ok: false; error: string };

export async function batchAdjustStockAction(input: {
  mode: 'delta' | 'absolute';
  reason?: string;
  items: Array<{ productId: string; quantity: number }>;
  idempotencyKey?: string | null;
}): Promise<BatchStockAdjustmentResult> {
  const ctx = await requireActionContext('catalog:manage');

  if (!Array.isArray(input.items) || input.items.length === 0) {
    return { ok: false, error: 'Escaneá o agregá al menos un producto.' };
  }
  if (input.items.length > 500) {
    return { ok: false, error: 'El límite por lote es de 500 productos.' };
  }

  const mode = input.mode === 'absolute' ? 'absolute' : 'delta';
  const defaultReason = mode === 'delta' ? 'Ingreso rápido de stock' : 'Conteo rápido de stock';
  const reason = (input.reason ?? '').trim().slice(0, 160) || defaultReason;

  const aggregated = new Map<string, number>();
  for (const row of input.items) {
    const id = String(row.productId ?? '').trim();
    const qty = Number(row.quantity);
    if (!id || !Number.isFinite(qty)) {
      return { ok: false, error: 'Hay cantidades inválidas en el listado.' };
    }
    if (mode === 'absolute') {
      if (qty < 0) return { ok: false, error: 'El stock final no puede ser negativo.' };
      aggregated.set(id, qty);
    } else {
      aggregated.set(id, (aggregated.get(id) ?? 0) + qty);
    }
  }

  try {
    const updated = await withTenant(ctx.tenantId, async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${ctx.tenantId}))`);
      const { result: out } = await withIdempotency(
        tx,
        ctx.tenantId,
        'stock:batch-adjust',
        input.idempotencyKey,
        async () => {
          const ids = [...aggregated.keys()];
          const existingRows = await tx
            .select()
            .from(products)
            .where(and(eq(products.tenantId, ctx.tenantId), inArray(products.id, ids)))
            .orderBy(products.id)
            .for('update');
          const byId = new Map(existingRows.map((p) => [p.id, p]));

          let changedCount = 0;
          const now = new Date();
          const movementRows: Array<{
            tenantId: string;
            productId: string;
            type: 'adjustment';
            quantityDelta: string;
            balanceAfter: string;
            userId: string;
            reason: string;
          }> = [];

          for (const [productId, value] of aggregated.entries()) {
            const current = byId.get(productId);
            if (!current) continue;
            const currentStock = Number(current.stockQuantity);
            const target = mode === 'absolute' ? value : currentStock + value;
            if (target < 0) {
              throw new Error(`El stock de "${current.name}" no puede quedar negativo.`);
            }
            const balance = Math.round(target * 1000) / 1000;
            const delta = Math.round((balance - currentStock) * 1000) / 1000;
            if (delta === 0) continue;

            await tx
              .update(products)
              .set({ stockQuantity: String(balance), updatedAt: now })
              .where(and(eq(products.id, productId), eq(products.tenantId, ctx.tenantId)));

            movementRows.push({
              tenantId: ctx.tenantId,
              productId,
              type: 'adjustment',
              quantityDelta: String(delta),
              balanceAfter: String(balance),
              userId: ctx.user.id,
              reason,
            });
            changedCount++;
          }

          if (movementRows.length > 0) {
            await tx.insert(stockMovements).values(movementRows);
            await tx.insert(auditLog).values({
              tenantId: ctx.tenantId,
              userId: ctx.user.id,
              action: 'product.stock_batch_adjusted',
              entity: 'product',
              entityId: null,
              metadata: { mode, reason, updated: changedCount },
            });
          }

          return { updated: changedCount };
        },
      );
      return out.updated;
    });

    revalidateInventorySurfaces();
    return { ok: true, updated };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'No se pudieron guardar los ajustes de stock.',
    };
  }
}

export type EnrichCatalogImagesResult =
  | {
      ok: true;
      updated: number;
      checked: number;
      remaining: number;
    }
  | {
      ok: false;
      error: string;
    };

/**
 * Looks up missing product photos for active tenant products that have a barcode,
 * using `global_barcodes`, optional GS1 Argentina, and Open Food Facts.
 */
export async function enrichCatalogImagesAction(): Promise<EnrichCatalogImagesResult> {
  const ctx = await requireActionContext('catalog:manage');
  const BATCH_LIMIT = 24;
  const CONCURRENCY = 6;

  try {
    const candidates = await withTenant(ctx.tenantId, (tx) =>
      tx
        .select({
          id: products.id,
          barcode: products.barcode,
        })
        .from(products)
        .where(
          and(
            eq(products.tenantId, ctx.tenantId),
            eq(products.active, true),
            isNull(products.deletedAt),
            isNull(products.imageUrl),
            isNotNull(products.barcode),
          ),
        )
        .limit(BATCH_LIMIT + 1),
    );

    const remaining = Math.max(0, candidates.length - BATCH_LIMIT);
    const toCheck = candidates.slice(0, BATCH_LIMIT);
    if (toCheck.length === 0) {
      return { ok: true, updated: 0, checked: 0, remaining: 0 };
    }

    const found: Array<{ id: string; imageUrl: string }> = [];
    for (let i = 0; i < toCheck.length; i += CONCURRENCY) {
      const slice = toCheck.slice(i, i + CONCURRENCY);
      const hits = await Promise.all(
        slice.map(async (item) => {
          if (!item.barcode) return null;
          const hit = await lookupGlobalBarcode(item.barcode, { requireImage: true });
          if (!hit?.imageUrl) return null;
          try {
            const safeUrl = sanitizeProductImageUrl(hit.imageUrl);
            return safeUrl ? { id: item.id, imageUrl: safeUrl } : null;
          } catch {
            return null;
          }
        }),
      );
      for (const hit of hits) {
        if (hit) found.push(hit);
      }
    }

    if (found.length > 0) {
      const now = new Date();
      await withTenant(ctx.tenantId, async (tx) => {
        for (const item of found) {
          await tx
            .update(products)
            .set({ imageUrl: item.imageUrl, updatedAt: now })
            .where(and(eq(products.id, item.id), eq(products.tenantId, ctx.tenantId)));
        }
      });
      revalidateInventorySurfaces();
    }

    return {
      ok: true,
      updated: found.length,
      checked: toCheck.length,
      remaining,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'No se pudieron buscar fotos automáticamente.',
    };
  }
}
