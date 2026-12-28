import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { db } from '@/db';
import { withTenant } from '@/db';
import {
  auditLog,
  priceChangeBatches,
  priceChangeItems,
  priceChangePackItems,
  pricingRules,
  productPresentations,
  productSuppliers,
  products,
} from '@/db/schema';
import { withIdempotency } from '@/lib/idempotency';
import {
  computePackSaleFromMargin,
  computeSaleFromMargin,
  previewBulkPriceChange,
  previewPackBulkPriceChange,
  type PricingScopeType,
  type RoundingMode,
} from '@/lib/pricing';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function lockTenant(tx: Tx, tenantId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId}))`);
}

async function lockScopeProducts(
  tx: Tx,
  tenantId: string,
  scopeType: PricingScopeType,
  scopeId: string | null,
): Promise<Array<typeof products.$inferSelect>> {
  let targetProductIds: string[] | null = null;
  if (scopeType === 'supplier' && scopeId) {
    const linked = await tx
      .select({ productId: productSuppliers.productId })
      .from(productSuppliers)
      .where(
        and(
          eq(productSuppliers.tenantId, tenantId),
          eq(productSuppliers.supplierId, scopeId),
        ),
      );
    targetProductIds = [...new Set(linked.map((r) => r.productId))];
    if (targetProductIds.length === 0) {
      throw new Error('Ese proveedor todavía no tiene productos vinculados.');
    }
  }

  const conditions = [
    eq(products.tenantId, tenantId),
    eq(products.active, true),
    isNull(products.deletedAt),
  ];
  if (scopeType === 'category' && scopeId) {
    conditions.push(eq(products.categoryId, scopeId));
  }
  if (targetProductIds) {
    conditions.push(inArray(products.id, targetProductIds));
  }

  return tx
    .select()
    .from(products)
    .where(and(...conditions))
    .orderBy(products.id)
    .for('update');
}

async function loadActivePacksForProducts(
  tx: Tx,
  tenantId: string,
  productIds: string[],
): Promise<Array<typeof productPresentations.$inferSelect>> {
  if (productIds.length === 0) return [];
  return tx
    .select()
    .from(productPresentations)
    .where(
      and(
        eq(productPresentations.tenantId, tenantId),
        eq(productPresentations.active, true),
        inArray(productPresentations.productId, [...new Set(productIds)]),
      ),
    )
    .orderBy(productPresentations.id)
    .for('update');
}

async function insertPriceChangeRecords(
  tx: Tx,
  input: {
    tenantId: string;
    userId: string;
    source: 'manual' | 'bulk' | 'supplier' | 'rule' | 'import';
    description: string;
    productChanges: Array<{
      productId: string;
      oldPurchaseCents: number;
      newPurchaseCents: number;
      oldSaleCents: number;
      newSaleCents: number;
    }>;
    packChanges: Array<{
      presentationId: string;
      productId: string;
      oldSaleCents: number;
      newSaleCents: number;
    }>;
    purchaseId?: string | null;
  },
): Promise<string> {
  const [batch] = await tx
    .insert(priceChangeBatches)
    .values({
      tenantId: input.tenantId,
      userId: input.userId,
      source: input.source,
      description: input.description,
      itemCount: input.productChanges.length,
      purchaseId: input.purchaseId ?? null,
    })
    .returning({ id: priceChangeBatches.id });

  if (input.productChanges.length > 0) {
    await tx.insert(priceChangeItems).values(
      input.productChanges.map((change) => ({
        tenantId: input.tenantId,
        batchId: batch.id,
        ...change,
      })),
    );
  }

  if (input.packChanges.length > 0) {
    await tx.insert(priceChangePackItems).values(
      input.packChanges.map((change) => ({
        tenantId: input.tenantId,
        batchId: batch.id,
        ...change,
      })),
    );
  }

  return batch.id;
}

export async function updateProductPriceInlineRecord(input: {
  tenantId: string;
  userId: string;
  productId: string;
  purchasePriceCents: number;
  salePriceCents: number;
}) {
  const { tenantId, userId, productId, purchasePriceCents, salePriceCents } = input;

  await withTenant(tenantId, async (tx) => {
    await lockTenant(tx, tenantId);
    const [current] = await tx
      .select()
      .from(products)
      .where(
        and(
          eq(products.id, productId),
          eq(products.tenantId, tenantId),
          eq(products.active, true),
          isNull(products.deletedAt),
        ),
      )
      .for('update')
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
      .where(and(eq(products.id, productId), eq(products.tenantId, tenantId)));

    const batchId = await insertPriceChangeRecords(tx, {
      tenantId,
      userId,
      source: 'manual',
      description: `Precio de ${current.name}`,
      productChanges: [
        {
          productId: current.id,
          oldPurchaseCents: current.purchasePriceCents,
          newPurchaseCents: purchasePriceCents,
          oldSaleCents: current.salePriceCents,
          newSaleCents: salePriceCents,
        },
      ],
      packChanges: [],
    });

    await tx.insert(auditLog).values({
      tenantId,
      userId,
      action: 'product.updated',
      entity: 'product',
      entityId: current.id,
      metadata: { name: current.name, changed: ['Centro de precios'], batchId },
    });
  });
}

export async function applyBulkPriceChangeRecord(input: {
  tenantId: string;
  userId: string;
  scopeType: PricingScopeType;
  scopeId: string | null;
  target: 'cost' | 'sale';
  percent: number;
  keepMargin: boolean;
  roundingMode: RoundingMode;
  scopeLabel: string;
  idempotencyKey?: string | null;
}): Promise<{ changedCount: number; packCount: number }> {
  const { tenantId, userId, scopeType, scopeId } = input;

  return withTenant(tenantId, async (tx) => {
    await lockTenant(tx, tenantId);

    const { result } = await withIdempotency(
      tx,
      tenantId,
      'pricing:bulk',
      input.idempotencyKey,
      async () => {
        const matched = await lockScopeProducts(tx, tenantId, scopeType, scopeId);

        const preview = previewBulkPriceChange(matched, {
          target: input.target,
          percent: input.percent,
          keepMargin: input.keepMargin,
          roundingMode: input.roundingMode,
        });
        const changedRows = preview.rows.filter((row) => row.changed);

        // Packs de todos los productos del alcance (aunque el redondeo deje igual alguna unidad base).
        const matchedIds = matched.map((p) => p.id);
        const packs = await loadActivePacksForProducts(tx, tenantId, matchedIds);
        const packChanges = previewPackBulkPriceChange(
          packs.map((p) => ({
            id: p.id,
            productId: p.productId,
            unitsPerPack: Number(p.unitsPerPack),
            salePriceCents: p.salePriceCents,
          })),
          {
            target: input.target,
            percent: input.percent,
            keepMargin: input.keepMargin,
            roundingMode: input.roundingMode,
          },
        );

        if (changedRows.length === 0 && packChanges.length === 0) {
          throw new Error('Ningún producto cambia con los parámetros elegidos.');
        }

        const sign = input.percent > 0 ? '+' : '';
        const source = scopeType === 'supplier' ? 'supplier' : 'bulk';
        const targetText = input.target === 'cost' ? 'costo' : 'precio';
        const description = `${input.scopeLabel}: ${targetText} ${sign}${input.percent}%`;

        const batchId = await insertPriceChangeRecords(tx, {
          tenantId,
          userId,
          source,
          description,
          productChanges: changedRows.map((row) => ({
            productId: row.id,
            oldPurchaseCents: row.oldPurchaseCents,
            newPurchaseCents: row.newPurchaseCents,
            oldSaleCents: row.oldSaleCents,
            newSaleCents: row.newSaleCents,
          })),
          packChanges: packChanges,
        });

        const now = new Date();
        const packNewPriceById = new Map(packChanges.map((c) => [c.presentationId, c.newSaleCents]));
        for (const row of changedRows) {
          await tx
            .update(products)
            .set({
              purchasePriceCents: row.newPurchaseCents,
              salePriceCents: row.newSaleCents,
              updatedAt: now,
            })
            .where(and(eq(products.id, row.id), eq(products.tenantId, tenantId)));
        }
        for (const pack of packs) {
          const nextPrice = packNewPriceById.get(pack.id);
          if (nextPrice === undefined) continue;
          await tx
            .update(productPresentations)
            .set({ salePriceCents: nextPrice, updatedAt: now })
            .where(
              and(
                eq(productPresentations.id, pack.id),
                eq(productPresentations.tenantId, tenantId),
              ),
            );
        }

        await tx.insert(auditLog).values({
          tenantId,
          userId,
          action: 'prices.bulk_applied',
          entity: 'price_batch',
          entityId: batchId,
          metadata: {
            description,
            itemCount: changedRows.length,
            packCount: packChanges.length,
            roundingMode: input.roundingMode,
          },
        });

        return { changedCount: changedRows.length, packCount: packChanges.length };
      },
    );

    return result;
  });
}

export async function applyPricingRuleRecord(input: {
  tenantId: string;
  userId: string;
  ruleId: string;
  label: string;
  idempotencyKey?: string | null;
}): Promise<{ changedCount: number; packCount: number }> {
  const { tenantId, userId, ruleId } = input;
  if (!UUID_REGEX.test(ruleId)) throw new Error('Regla inválida.');

  return withTenant(tenantId, async (tx) => {
    await lockTenant(tx, tenantId);

    const { result } = await withIdempotency(
      tx,
      tenantId,
      'pricing:rule',
      input.idempotencyKey,
      async () => {
        const [rule] = await tx
          .select()
          .from(pricingRules)
          .where(and(eq(pricingRules.id, ruleId), eq(pricingRules.tenantId, tenantId)))
          .limit(1);
        if (!rule) throw new Error('Regla no encontrada');

        const matched = await lockScopeProducts(
          tx,
          tenantId,
          rule.scopeType as PricingScopeType,
          rule.scopeId,
        );

        const markup = Number(rule.markupPercent);
        const roundingMode = rule.roundingMode as RoundingMode;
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
            roundingMode,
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

        const productById = new Map(matched.map((p) => [p.id, p]));
        const packs = await loadActivePacksForProducts(
          tx,
          tenantId,
          matched.map((p) => p.id),
        );
        const packChanges: Array<{
          presentationId: string;
          productId: string;
          oldSaleCents: number;
          newSaleCents: number;
        }> = [];
        for (const pack of packs) {
          const base = productById.get(pack.productId);
          if (!base || base.purchasePriceCents <= 0) continue;
          const nextSale = computePackSaleFromMargin(
            base.purchasePriceCents,
            Number(pack.unitsPerPack),
            markup,
            roundingMode,
          );
          if (nextSale !== pack.salePriceCents) {
            packChanges.push({
              presentationId: pack.id,
              productId: pack.productId,
              oldSaleCents: pack.salePriceCents,
              newSaleCents: nextSale,
            });
          }
        }

        if (changes.length === 0 && packChanges.length === 0) {
          throw new Error('Todos los productos con costo ya coinciden con esa ganancia.');
        }

        const scopeLabel = (input.label ?? '').trim() || 'Regla de ganancia';
        const description = `Regla ${scopeLabel} (${markup}% sobre costo)`;
        const batchId = await insertPriceChangeRecords(tx, {
          tenantId,
          userId,
          source: 'rule',
          description,
          productChanges: changes,
          packChanges,
        });

        const now = new Date();
        for (const ch of changes) {
          await tx
            .update(products)
            .set({ salePriceCents: ch.newSaleCents, updatedAt: now })
            .where(and(eq(products.id, ch.productId), eq(products.tenantId, tenantId)));
        }
        for (const ch of packChanges) {
          await tx
            .update(productPresentations)
            .set({ salePriceCents: ch.newSaleCents, updatedAt: now })
            .where(
              and(
                eq(productPresentations.id, ch.presentationId),
                eq(productPresentations.tenantId, tenantId),
              ),
            );
        }

        // Auditoría explícita de la aplicación de la regla.
        await tx.insert(auditLog).values({
          tenantId,
          userId,
          action: 'prices.rule_applied',
          entity: 'price_batch',
          entityId: batchId,
          metadata: {
            ruleId: rule.id,
            label: scopeLabel,
            scopeType: rule.scopeType,
            scopeId: rule.scopeId,
            markupPercent: markup,
            roundingMode: rule.roundingMode,
            itemCount: changes.length,
            packCount: packChanges.length,
          },
        });

        return { changedCount: changes.length, packCount: packChanges.length };
      },
    );

    return result;
  });
}

export async function undoPriceBatchRecord(input: {
  tenantId: string;
  userId: string;
  batchId: string;
}): Promise<{ revertedCount: number; packRevertedCount: number; skippedCount: number }> {
  const { tenantId, userId, batchId } = input;
  if (!UUID_REGEX.test(batchId)) throw new Error('Tanda inválida.');

  return withTenant(tenantId, async (tx) => {
    await lockTenant(tx, tenantId);

    const [batch] = await tx
      .select()
      .from(priceChangeBatches)
      .where(and(eq(priceChangeBatches.id, batchId), eq(priceChangeBatches.tenantId, tenantId)))
      .for('update')
      .limit(1);

    if (!batch) throw new Error('Tanda de precios no encontrada');
    if (batch.revertedAt) throw new Error('Esta tanda ya fue deshecha');

    const rawItems = await tx
      .select()
      .from(priceChangeItems)
      .where(
        and(eq(priceChangeItems.batchId, batch.id), eq(priceChangeItems.tenantId, tenantId)),
      )
      .orderBy(priceChangeItems.productId);

    // Defensa extra: un solo ítem por producto aunque datos históricos tuvieran duplicados.
    const itemByProduct = new Map<string, (typeof rawItems)[number]>();
    for (const item of rawItems) {
      const prev = itemByProduct.get(item.productId);
      if (!prev) {
        itemByProduct.set(item.productId, item);
      } else {
        itemByProduct.set(item.productId, {
          ...prev,
          newPurchaseCents: item.newPurchaseCents,
          newSaleCents: item.newSaleCents,
        });
      }
    }
    const items = [...itemByProduct.values()];

    const rawPackItems = await tx
      .select()
      .from(priceChangePackItems)
      .where(
        and(
          eq(priceChangePackItems.batchId, batch.id),
          eq(priceChangePackItems.tenantId, tenantId),
        ),
      )
      .orderBy(priceChangePackItems.presentationId);
    const packItemById = new Map<string, (typeof rawPackItems)[number]>();
    for (const item of rawPackItems) {
      const prev = packItemById.get(item.presentationId);
      packItemById.set(
        item.presentationId,
        prev ? { ...prev, newSaleCents: item.newSaleCents } : item,
      );
    }
    const packItems = [...packItemById.values()];

    const now = new Date();
    let revertedCount = 0;
    let packRevertedCount = 0;
    let skippedCount = 0;

    if (items.length > 0) {
      const currentProducts = await tx
        .select()
        .from(products)
        .where(
          and(
            eq(products.tenantId, tenantId),
            inArray(
              products.id,
              items.map((i) => i.productId),
            ),
          ),
        )
        .orderBy(products.id)
        .for('update');
      const currentById = new Map(currentProducts.map((p) => [p.id, p]));

      for (const item of items) {
        const current = currentById.get(item.productId);
        if (!current) {
          skippedCount++;
          continue;
        }

        // Sólo revierte campos cuyo valor actual sigue siendo exactamente el que dejó esta tanda.
        const costMatches = current.purchasePriceCents === item.newPurchaseCents;
        const saleMatches = current.salePriceCents === item.newSaleCents;
        const nextPurchase =
          costMatches && item.oldPurchaseCents !== item.newPurchaseCents
            ? item.oldPurchaseCents
            : current.purchasePriceCents;
        const nextSale =
          saleMatches && item.oldSaleCents !== item.newSaleCents
            ? item.oldSaleCents
            : current.salePriceCents;

        const costSkipped =
          item.oldPurchaseCents !== item.newPurchaseCents && !costMatches;
        const saleSkipped = item.oldSaleCents !== item.newSaleCents && !saleMatches;
        if (costSkipped || saleSkipped) skippedCount++;

        if (nextPurchase !== current.purchasePriceCents || nextSale !== current.salePriceCents) {
          await tx
            .update(products)
            .set({
              purchasePriceCents: nextPurchase,
              salePriceCents: nextSale,
              updatedAt: now,
            })
            .where(and(eq(products.id, item.productId), eq(products.tenantId, tenantId)));
          revertedCount++;
        }
      }
    }

    if (packItems.length > 0) {
      const currentPacks = await tx
        .select()
        .from(productPresentations)
        .where(
          and(
            eq(productPresentations.tenantId, tenantId),
            inArray(
              productPresentations.id,
              packItems.map((i) => i.presentationId),
            ),
          ),
        )
        .orderBy(productPresentations.id)
        .for('update');
      const packById = new Map(currentPacks.map((p) => [p.id, p]));

      for (const item of packItems) {
        const current = packById.get(item.presentationId);
        if (!current || !current.active) {
          skippedCount++;
          continue;
        }
        if (
          item.oldSaleCents !== item.newSaleCents &&
          current.salePriceCents === item.newSaleCents
        ) {
          await tx
            .update(productPresentations)
            .set({ salePriceCents: item.oldSaleCents, updatedAt: now })
            .where(
              and(
                eq(productPresentations.id, item.presentationId),
                eq(productPresentations.tenantId, tenantId),
              ),
            );
          packRevertedCount++;
        } else if (item.oldSaleCents !== item.newSaleCents) {
          skippedCount++;
        }
      }
    }

    const totalTargets = items.length + packItems.length;
    if (totalTargets > 0 && revertedCount + packRevertedCount === 0) {
      throw new Error(
        'No se puede deshacer: los precios de esta tanda ya fueron modificados por cambios posteriores.',
      );
    }

    await tx
      .update(priceChangeBatches)
      .set({ revertedAt: now, revertedByUserId: userId })
      .where(
        and(eq(priceChangeBatches.id, batch.id), eq(priceChangeBatches.tenantId, tenantId)),
      );

    await tx.insert(auditLog).values({
      tenantId,
      userId,
      action: 'prices.batch_reverted',
      entity: 'price_batch',
      entityId: batch.id,
      metadata: {
        description: batch.description,
        itemCount: revertedCount,
        packCount: packRevertedCount,
        skippedCount,
      },
    });

    return { revertedCount, packRevertedCount, skippedCount };
  });
}

/**
 * Registra una tanda de cambios de costo provenientes de una compra o recepción
 * (una fila por producto, garantizado por el caller).
 */
export async function recordSupplierCostPriceBatchInTx(
  tx: Tx,
  input: {
    tenantId: string;
    userId: string;
    purchaseId: string;
    description: string;
    costChanges: Array<{
      productId: string;
      oldPurchaseCents: number;
      newPurchaseCents: number;
      oldSaleCents: number;
      newSaleCents: number;
    }>;
  },
): Promise<string | null> {
  if (input.costChanges.length === 0) return null;
  return insertPriceChangeRecords(tx, {
    tenantId: input.tenantId,
    userId: input.userId,
    source: 'supplier',
    description: input.description,
    productChanges: input.costChanges,
    packChanges: [],
    purchaseId: input.purchaseId,
  });
}

/**
 * Reversa segura de cambios de costo de una compra anulada (sólo si el costo actual
 * sigue siendo el que quedó de esa compra y la tanda no fue deshecha antes).
 */
export async function revertPurchasePriceBatchInTx(
  tx: Tx,
  tenantId: string,
  userId: string,
  purchaseId: string,
): Promise<number> {
  const batches = await tx
    .select()
    .from(priceChangeBatches)
    .where(
      and(
        eq(priceChangeBatches.tenantId, tenantId),
        eq(priceChangeBatches.purchaseId, purchaseId),
        isNull(priceChangeBatches.revertedAt),
      ),
    )
    .orderBy(priceChangeBatches.createdAt)
    .for('update');

  let reverted = 0;
  for (const batch of batches) {
    const items = await tx
      .select()
      .from(priceChangeItems)
      .where(
        and(eq(priceChangeItems.tenantId, tenantId), eq(priceChangeItems.batchId, batch.id)),
      )
      .orderBy(priceChangeItems.productId);

    const now = new Date();
    let batchReverted = 0;
    for (const item of items) {
      const [current] = await tx
        .select()
        .from(products)
        .where(and(eq(products.id, item.productId), eq(products.tenantId, tenantId)))
        .for('update')
        .limit(1);
      if (!current || current.purchasePriceCents !== item.newPurchaseCents) continue;

      // Sólo restaura el costo (esta tanda no modificó venta); no pisa ventas editadas a mano.
      await tx
        .update(products)
        .set({ purchasePriceCents: item.oldPurchaseCents, updatedAt: now })
        .where(and(eq(products.id, current.id), eq(products.tenantId, tenantId)));
      batchReverted++;
    }
    await tx
      .update(priceChangeBatches)
      .set({ revertedAt: now, revertedByUserId: userId })
      .where(and(eq(priceChangeBatches.id, batch.id), eq(priceChangeBatches.tenantId, tenantId)));
    reverted += batchReverted;
  }
  return reverted;
}
