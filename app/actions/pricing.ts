'use server';

import { and, eq, inArray, isNull } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { withTenant } from '@/db';
import {
  auditLog,
  priceChangeBatches,
  priceChangeItems,
  pricingRules,
  productSuppliers,
  products,
} from '@/db/schema';
import { requireActionContext } from '@/lib/auth-context';
import {
  computeSaleFromMargin,
  previewBulkPriceChange,
  type PricingScopeType,
  type RoundingMode,
} from '@/lib/pricing';

const ROUNDING_MODES: ReadonlySet<RoundingMode> = new Set([
  'none',
  'unit',
  'ends_90',
  'ends_99',
  'nearest_50',
  'nearest_100',
]);

function readRounding(value: FormDataEntryValue | null): RoundingMode {
  const raw = String(value ?? 'unit') as RoundingMode;
  return ROUNDING_MODES.has(raw) ? raw : 'unit';
}

function toCents(value: FormDataEntryValue | null, label: string) {
  const raw = String(value ?? '0').replace(',', '.').trim();
  const parsed = raw === '' ? 0 : Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) throw new Error(`${label} inválido`);
  return Math.round(parsed * 100);
}

function revalidatePriceSurfaces() {
  revalidatePath('/precios');
  revalidatePath('/productos');
  revalidatePath('/ventas');
  revalidatePath('/ventas/kiosco');
  revalidatePath('/actividad');
}

export async function updateProductPriceInline(formData: FormData): Promise<{
  ok: boolean;
  error?: string;
}> {
  const ctx = await requireActionContext('catalog:manage');
  const productId = String(formData.get('productId') ?? '').trim();
  if (!productId) return { ok: false, error: 'Producto inválido.' };

  let purchasePriceCents = 0;
  let salePriceCents = 0;
  try {
    purchasePriceCents = toCents(formData.get('purchasePrice'), 'Costo');
    salePriceCents = toCents(formData.get('salePrice'), 'Precio de venta');
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Valores inválidos.' };
  }

  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const [current] = await tx
        .select()
        .from(products)
        .where(
          and(
            eq(products.id, productId),
            eq(products.tenantId, ctx.tenantId),
            eq(products.active, true),
            isNull(products.deletedAt),
          ),
        )
        .limit(1);
      if (!current) throw new Error('Producto no encontrado');

      if (
        current.purchasePriceCents === purchasePriceCents &&
        current.salePriceCents === salePriceCents
      ) {
        return;
      }

      const now = new Date();
      await tx
        .update(products)
        .set({ purchasePriceCents, salePriceCents, updatedAt: now })
        .where(and(eq(products.id, productId), eq(products.tenantId, ctx.tenantId)));

      const [batch] = await tx
        .insert(priceChangeBatches)
        .values({
          tenantId: ctx.tenantId,
          userId: ctx.user.id,
          source: 'manual',
          description: `Precio de ${current.name}`,
          itemCount: 1,
        })
        .returning({ id: priceChangeBatches.id });

      await tx.insert(priceChangeItems).values({
        tenantId: ctx.tenantId,
        batchId: batch.id,
        productId: current.id,
        oldPurchaseCents: current.purchasePriceCents,
        newPurchaseCents: purchasePriceCents,
        oldSaleCents: current.salePriceCents,
        newSaleCents: salePriceCents,
      });

      await tx.insert(auditLog).values({
        tenantId: ctx.tenantId,
        userId: ctx.user.id,
        action: 'product.updated',
        entity: 'product',
        entityId: current.id,
        metadata: {
          name: current.name,
          changed: ['Centro de precios'],
          batchId: batch.id,
        },
      });
    });

    revalidatePriceSurfaces();
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'No se pudo actualizar el precio.',
    };
  }
}

export async function applyBulkPriceChange(formData: FormData): Promise<{
  ok: boolean;
  changedCount?: number;
  error?: string;
}> {
  const ctx = await requireActionContext('catalog:manage');
  const scopeType = String(formData.get('scopeType') ?? 'all') as PricingScopeType;
  const scopeId = String(formData.get('scopeId') ?? '').trim() || null;
  const target = String(formData.get('target') ?? 'cost') === 'sale' ? 'sale' : 'cost';
  const direction = String(formData.get('direction') ?? 'up') === 'down' ? -1 : 1;
  const rawPercent = Number(String(formData.get('percent') ?? '0').replace(',', '.').trim());
  const keepMargin = formData.get('keepMargin') === 'true' || formData.get('keepMargin') === 'on';
  const roundingMode = readRounding(formData.get('roundingMode'));
  const scopeLabel = String(formData.get('scopeLabel') ?? 'Todo el catálogo').trim();

  if (!Number.isFinite(rawPercent) || rawPercent <= 0 || rawPercent > 500) {
    return { ok: false, error: 'Ingresá un porcentaje válido (entre 0,1% y 500%).' };
  }
  const percent = direction * rawPercent;

  try {
    const changedCount = await withTenant(ctx.tenantId, async (tx) => {
      let targetProductIds: string[] | null = null;
      if (scopeType === 'supplier' && scopeId) {
        const linked = await tx
          .select({ productId: productSuppliers.productId })
          .from(productSuppliers)
          .where(
            and(
              eq(productSuppliers.tenantId, ctx.tenantId),
              eq(productSuppliers.supplierId, scopeId),
            ),
          );
        targetProductIds = linked.map((r) => r.productId);
        if (targetProductIds.length === 0) {
          throw new Error('Ese proveedor todavía no tiene productos vinculados.');
        }
      }

      const conditions = [
        eq(products.tenantId, ctx.tenantId),
        eq(products.active, true),
        isNull(products.deletedAt),
      ];
      if (scopeType === 'category' && scopeId) {
        conditions.push(eq(products.categoryId, scopeId));
      }
      if (targetProductIds) {
        conditions.push(inArray(products.id, targetProductIds));
      }

      const matched = await tx
        .select({
          id: products.id,
          name: products.name,
          categoryId: products.categoryId,
          purchasePriceCents: products.purchasePriceCents,
          salePriceCents: products.salePriceCents,
        })
        .from(products)
        .where(and(...conditions));

      const preview = previewBulkPriceChange(matched, {
        target,
        percent,
        keepMargin,
        roundingMode,
      });

      const changedRows = preview.rows.filter((row) => row.changed);
      if (changedRows.length === 0) {
        throw new Error('Ningún producto cambia con los parámetros elegidos.');
      }

      const sign = percent > 0 ? '+' : '';
      const source = scopeType === 'supplier' ? 'supplier' : 'bulk';
      const targetText = target === 'cost' ? 'costo' : 'precio';
      const description = `${scopeLabel}: ${targetText} ${sign}${percent}%`;

      const [batch] = await tx
        .insert(priceChangeBatches)
        .values({
          tenantId: ctx.tenantId,
          userId: ctx.user.id,
          source,
          description,
          itemCount: changedRows.length,
        })
        .returning({ id: priceChangeBatches.id });

      const now = new Date();
      for (const row of changedRows) {
        await tx
          .update(products)
          .set({
            purchasePriceCents: row.newPurchaseCents,
            salePriceCents: row.newSaleCents,
            updatedAt: now,
          })
          .where(and(eq(products.id, row.id), eq(products.tenantId, ctx.tenantId)));
      }

      await tx.insert(priceChangeItems).values(
        changedRows.map((row) => ({
          tenantId: ctx.tenantId,
          batchId: batch.id,
          productId: row.id,
          oldPurchaseCents: row.oldPurchaseCents,
          newPurchaseCents: row.newPurchaseCents,
          oldSaleCents: row.oldSaleCents,
          newSaleCents: row.newSaleCents,
        })),
      );

      await tx.insert(auditLog).values({
        tenantId: ctx.tenantId,
        userId: ctx.user.id,
        action: 'prices.bulk_applied',
        entity: 'price_batch',
        entityId: batch.id,
        metadata: { description, itemCount: changedRows.length, roundingMode },
      });

      return changedRows.length;
    });

    revalidatePriceSurfaces();
    return { ok: true, changedCount };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'No se pudo aplicar el ajuste masivo.',
    };
  }
}

export async function undoPriceBatch(formData: FormData): Promise<{
  ok: boolean;
  revertedCount?: number;
  error?: string;
}> {
  const ctx = await requireActionContext('catalog:manage');
  const batchId = String(formData.get('batchId') ?? '').trim();
  if (!batchId) return { ok: false, error: 'Tanda inválida.' };

  try {
    const revertedCount = await withTenant(ctx.tenantId, async (tx) => {
      const [batch] = await tx
        .select()
        .from(priceChangeBatches)
        .where(
          and(
            eq(priceChangeBatches.id, batchId),
            eq(priceChangeBatches.tenantId, ctx.tenantId),
          ),
        )
        .for('update')
        .limit(1);

      if (!batch) throw new Error('Tanda de precios no encontrada');
      if (batch.revertedAt) throw new Error('Esta tanda ya fue deshecha');

      const items = await tx
        .select()
        .from(priceChangeItems)
        .where(
          and(
            eq(priceChangeItems.batchId, batch.id),
            eq(priceChangeItems.tenantId, ctx.tenantId),
          ),
        );

      const now = new Date();
      for (const item of items) {
        await tx
          .update(products)
          .set({
            purchasePriceCents: item.oldPurchaseCents,
            salePriceCents: item.oldSaleCents,
            updatedAt: now,
          })
          .where(and(eq(products.id, item.productId), eq(products.tenantId, ctx.tenantId)));
      }

      await tx
        .update(priceChangeBatches)
        .set({ revertedAt: now, revertedByUserId: ctx.user.id })
        .where(
          and(
            eq(priceChangeBatches.id, batch.id),
            eq(priceChangeBatches.tenantId, ctx.tenantId),
          ),
        );

      await tx.insert(auditLog).values({
        tenantId: ctx.tenantId,
        userId: ctx.user.id,
        action: 'prices.batch_reverted',
        entity: 'price_batch',
        entityId: batch.id,
        metadata: { description: batch.description, itemCount: items.length },
      });

      return items.length;
    });

    revalidatePriceSurfaces();
    return { ok: true, revertedCount };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'No se pudo deshacer la tanda.',
    };
  }
}

export async function upsertPricingRule(formData: FormData) {
  const ctx = await requireActionContext('catalog:manage');
  const rawScopeType = String(formData.get('scopeType') ?? 'category');
  const scopeType: PricingScopeType =
    rawScopeType === 'all' || rawScopeType === 'supplier' ? rawScopeType : 'category';
  const scopeId = scopeType === 'all' ? null : String(formData.get('scopeId') ?? '').trim() || null;
  if (scopeType !== 'all' && !scopeId) {
    throw new Error('Seleccioná una categoría o proveedor para la regla');
  }

  const markup = Number(String(formData.get('markupPercent') ?? '0').replace(',', '.').trim());
  if (!Number.isFinite(markup) || markup < 0 || markup > 1000) {
    throw new Error('Porcentaje de ganancia inválido');
  }
  const roundingMode = readRounding(formData.get('roundingMode'));

  await withTenant(ctx.tenantId, async (tx) => {
    const existingCondition =
      scopeType === 'all'
        ? and(eq(pricingRules.tenantId, ctx.tenantId), eq(pricingRules.scopeType, 'all'))
        : and(
            eq(pricingRules.tenantId, ctx.tenantId),
            eq(pricingRules.scopeType, scopeType),
            eq(pricingRules.scopeId, scopeId!),
          );

    const [existing] = await tx.select().from(pricingRules).where(existingCondition).limit(1);

    if (existing) {
      await tx
        .update(pricingRules)
        .set({
          markupPercent: markup.toFixed(2),
          roundingMode,
          updatedAt: new Date(),
        })
        .where(and(eq(pricingRules.id, existing.id), eq(pricingRules.tenantId, ctx.tenantId)));
    } else {
      await tx.insert(pricingRules).values({
        tenantId: ctx.tenantId,
        scopeType,
        scopeId,
        markupPercent: markup.toFixed(2),
        roundingMode,
      });
    }
  });

  revalidatePath('/precios');
}

export async function deletePricingRule(formData: FormData) {
  const ctx = await requireActionContext('catalog:manage');
  const id = String(formData.get('id') ?? '').trim();
  if (!id) throw new Error('Regla inválida');

  await withTenant(ctx.tenantId, (tx) =>
    tx
      .delete(pricingRules)
      .where(and(eq(pricingRules.id, id), eq(pricingRules.tenantId, ctx.tenantId))),
  );
  revalidatePath('/precios');
}

export async function applyPricingRuleAction(formData: FormData): Promise<{
  ok: boolean;
  changedCount?: number;
  error?: string;
}> {
  const ctx = await requireActionContext('catalog:manage');
  const ruleId = String(formData.get('ruleId') ?? '').trim();
  const label = String(formData.get('label') ?? 'Regla de ganancia').trim();
  if (!ruleId) return { ok: false, error: 'Regla inválida.' };

  try {
    const changedCount = await withTenant(ctx.tenantId, async (tx) => {
      const [rule] = await tx
        .select()
        .from(pricingRules)
        .where(and(eq(pricingRules.id, ruleId), eq(pricingRules.tenantId, ctx.tenantId)))
        .limit(1);
      if (!rule) throw new Error('Regla no encontrada');

      let supplierProductIds: string[] | null = null;
      if (rule.scopeType === 'supplier' && rule.scopeId) {
        const linked = await tx
          .select({ productId: productSuppliers.productId })
          .from(productSuppliers)
          .where(
            and(
              eq(productSuppliers.tenantId, ctx.tenantId),
              eq(productSuppliers.supplierId, rule.scopeId),
            ),
          );
        supplierProductIds = linked.map((r) => r.productId);
        if (supplierProductIds.length === 0) {
          throw new Error('Ese proveedor no tiene productos vinculados.');
        }
      }

      const conditions = [
        eq(products.tenantId, ctx.tenantId),
        eq(products.active, true),
        isNull(products.deletedAt),
      ];
      if (rule.scopeType === 'category' && rule.scopeId) {
        conditions.push(eq(products.categoryId, rule.scopeId));
      }
      if (supplierProductIds) {
        conditions.push(inArray(products.id, supplierProductIds));
      }

      const matched = await tx.select().from(products).where(and(...conditions));
      const markup = Number(rule.markupPercent);
      const changes: Array<{
        productId: string;
        oldPurchaseCents: number;
        newPurchaseCents: number;
        oldSaleCents: number;
        newSaleCents: number;
      }> = [];

      for (const product of matched) {
        if (product.purchasePriceCents <= 0) continue;
        const newSaleCents = computeSaleFromMargin(
          product.purchasePriceCents,
          markup,
          rule.roundingMode as RoundingMode,
        );
        if (newSaleCents !== product.salePriceCents) {
          changes.push({
            productId: product.id,
            oldPurchaseCents: product.purchasePriceCents,
            newPurchaseCents: product.purchasePriceCents,
            oldSaleCents: product.salePriceCents,
            newSaleCents,
          });
        }
      }

      if (changes.length === 0) {
        throw new Error('Todos los productos con costo ya coinciden con esa ganancia.');
      }

      const description = `Regla ${label} (${markup}% sobre costo)`;
      const [batch] = await tx
        .insert(priceChangeBatches)
        .values({
          tenantId: ctx.tenantId,
          userId: ctx.user.id,
          source: 'rule',
          description,
          itemCount: changes.length,
        })
        .returning({ id: priceChangeBatches.id });

      const now = new Date();
      for (const ch of changes) {
        await tx
          .update(products)
          .set({ salePriceCents: ch.newSaleCents, updatedAt: now })
          .where(and(eq(products.id, ch.productId), eq(products.tenantId, ctx.tenantId)));
      }

      await tx.insert(priceChangeItems).values(
        changes.map((ch) => ({
          tenantId: ctx.tenantId,
          batchId: batch.id,
          ...ch,
        })),
      );

      return changes.length;
    });

    revalidatePriceSurfaces();
    return { ok: true, changedCount };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'No se pudo aplicar la regla.',
    };
  }
}
