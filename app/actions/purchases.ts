'use server';

import { and, eq, isNull, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { withTenant } from '@/db';
import {
  auditLog,
  priceChangeBatches,
  priceChangeItems,
  productBatches,
  productSuppliers,
  products,
  purchaseItems,
  purchases,
  stockMovements,
  suppliers,
} from '@/db/schema';
import { requireActionContext } from '@/lib/auth-context';
import { normalizePurchaseItems, type PurchaseItemInput } from '@/lib/purchases-validation';
import { roundQuantity } from '@/lib/sales-validation';

export type CreatePurchaseResult =
  | { ok: true; purchaseNumber: number; totalCents: number }
  | { ok: false; error: string };

export async function createPurchase(formData: FormData): Promise<CreatePurchaseResult> {
  const ctx = await requireActionContext('suppliers:manage');
  const tenantId = ctx.tenantId;

  const rawSupplierId = String(formData.get('supplierId') ?? '').trim();
  const supplierId = rawSupplierId && rawSupplierId !== 'none' ? rawSupplierId : null;
  const notes = String(formData.get('notes') ?? '').trim().slice(0, 240) || null;
  const updateCosts = formData.get('updateCosts') !== 'false';

  let rawItems: PurchaseItemInput[] = [];
  try {
    rawItems = JSON.parse(String(formData.get('items') ?? '[]')) as PurchaseItemInput[];
  } catch {
    return { ok: false, error: 'Los ítems de la compra tienen formato inválido.' };
  }

  let items;
  try {
    items = normalizePurchaseItems(rawItems);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Ítems inválidos.' };
  }

  try {
    const result = await withTenant(tenantId, async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId}))`);

      if (supplierId) {
        const [sup] = await tx
          .select({ id: suppliers.id })
          .from(suppliers)
          .where(and(eq(suppliers.id, supplierId), eq(suppliers.tenantId, tenantId)))
          .limit(1);
        if (!sup) throw new Error('Proveedor no encontrado');
      }

      const [numRow] = await tx
        .select({ next: sql<number>`coalesce(max(${purchases.number}), 0) + 1` })
        .from(purchases)
        .where(eq(purchases.tenantId, tenantId));

      const totalCents = items.reduce((sum, i) => sum + i.subtotalCents, 0);

      const [purchase] = await tx
        .insert(purchases)
        .values({
          tenantId,
          number: Number(numRow.next),
          supplierId,
          userId: ctx.user.id,
          totalCents,
          notes,
        })
        .returning();

      const now = new Date();
      const costChanges: Array<{
        productId: string;
        oldPurchaseCents: number;
        newPurchaseCents: number;
        oldSaleCents: number;
        newSaleCents: number;
      }> = [];

      for (const item of items) {
        const [product] = await tx
          .select()
          .from(products)
          .where(
            and(
              eq(products.id, item.productId),
              eq(products.tenantId, tenantId),
              eq(products.active, true),
              isNull(products.deletedAt),
            ),
          )
          .for('update')
          .limit(1);

        if (!product) throw new Error('Uno de los productos ya no existe en el catálogo');

        await tx.insert(purchaseItems).values({
          tenantId,
          purchaseId: purchase.id,
          productId: product.id,
          quantity: String(item.quantity),
          unitCostCents: item.unitCostCents,
          subtotalCents: item.subtotalCents,
        });

        const nextStock = roundQuantity(Number(product.stockQuantity) + item.quantity);
        const nextCost =
          updateCosts && item.unitCostCents > 0 ? item.unitCostCents : product.purchasePriceCents;

        await tx
          .update(products)
          .set({
            stockQuantity: String(nextStock),
            purchasePriceCents: nextCost,
            updatedAt: now,
          })
          .where(and(eq(products.id, product.id), eq(products.tenantId, tenantId)));

        if (nextCost !== product.purchasePriceCents) {
          costChanges.push({
            productId: product.id,
            oldPurchaseCents: product.purchasePriceCents,
            newPurchaseCents: nextCost,
            oldSaleCents: product.salePriceCents,
            newSaleCents: product.salePriceCents,
          });
        }

        await tx.insert(stockMovements).values({
          tenantId,
          productId: product.id,
          purchaseId: purchase.id,
          userId: ctx.user.id,
          type: 'purchase',
          quantityDelta: String(item.quantity),
          balanceAfter: String(nextStock),
          reason: notes ? `Compra #${purchase.number}: ${notes}` : `Compra #${purchase.number}`,
        });

        if (item.batchCode) {
          await tx.insert(productBatches).values({
            tenantId,
            productId: product.id,
            batchCode: item.batchCode,
            expiresAt: item.expiresAt,
            quantity: String(item.quantity),
            unitCostCents: item.unitCostCents,
            receivedAt: now,
          });
        }

        if (supplierId) {
          await tx
            .insert(productSuppliers)
            .values({
              tenantId,
              productId: product.id,
              supplierId,
              purchasePriceCents: item.unitCostCents,
            })
            .onConflictDoUpdate({
              target: [productSuppliers.productId, productSuppliers.supplierId],
              set: {
                purchasePriceCents: item.unitCostCents,
                updatedAt: now,
              },
            });
        }
      }

      if (costChanges.length > 0) {
        const [batch] = await tx
          .insert(priceChangeBatches)
          .values({
            tenantId,
            userId: ctx.user.id,
            source: 'supplier',
            description: `Ingreso de mercadería · Compra #${purchase.number}`,
            itemCount: costChanges.length,
          })
          .returning({ id: priceChangeBatches.id });

        await tx.insert(priceChangeItems).values(
          costChanges.map((change) => ({
            tenantId,
            batchId: batch.id,
            ...change,
          })),
        );
      }

      await tx.insert(auditLog).values({
        tenantId,
        userId: ctx.user.id,
        action: 'purchase.created',
        entity: 'purchase',
        entityId: purchase.id,
        metadata: {
          number: purchase.number,
          totalCents,
          itemCount: items.length,
          supplierId,
        },
      });

      return { purchaseNumber: purchase.number, totalCents };
    });

    revalidatePath('/compras');
    revalidatePath('/productos');
    revalidatePath('/precios');
    revalidatePath('/actividad');
    revalidatePath('/reportes');

    return { ok: true, ...result };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'No se pudo registrar la compra.',
    };
  }
}
