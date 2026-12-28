import { and, eq, inArray, sql } from 'drizzle-orm';
import { db, withTenant } from '@/db';
import {
  auditLog,
  cashMovements,
  productBatches,
  productSuppliers,
  products,
  purchaseItems,
  purchases,
  stockMovements,
  suppliers,
} from '@/db/schema';
import {
  lockOpenCashSessionInTx,
  revertCashMovementsByIdsInTx,
} from '@/lib/cash';
import { withIdempotency } from '@/lib/idempotency';
import { fitsIntegerCents } from '@/lib/money-validation';
import {
  normalizePurchaseItems,
  type PurchaseItemInput,
} from '@/lib/purchases-validation';
import {
  recordSupplierCostPriceBatchInTx,
  revertPurchasePriceBatchInTx,
} from '@/lib/pricing-ops';
import { roundQuantity } from '@/lib/sales-validation';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ReceptionLine = {
  productId: string;
  quantity: number;
  unitCostCents: number;
  batchCode: string | null;
  expiresAt: Date | null;
};

async function lockProductsByIds(tx: Tx, tenantId: string, productIds: string[]) {
  if (productIds.length === 0) return [];
  return tx
    .select()
    .from(products)
    .where(and(eq(products.tenantId, tenantId), inArray(products.id, [...new Set(productIds)])))
    .orderBy(products.id)
    .for('update');
}

/**
 * Suma al stock y a lotes el tramo efectivamente recibido, actualiza costos de producto
 * (si corresponde) y devuelve los cambios de costo agregados por producto (sin duplicados).
 */
async function applyReceptionInTx(
  tx: Tx,
  params: {
    tenantId: string;
    userId: string;
    purchaseId: string;
    supplierId: string | null;
    updateCosts: boolean;
    requireActiveProducts: boolean;
    lines: ReceptionLine[];
    reason: string;
  },
): Promise<{
  costChanges: Array<{
    productId: string;
    oldPurchaseCents: number;
    newPurchaseCents: number;
    oldSaleCents: number;
    newSaleCents: number;
  }>;
}> {
  const { tenantId, userId, purchaseId, updateCosts } = params;
  const lines = params.lines.filter((l) => l.quantity > 0);
  if (lines.length === 0) return { costChanges: [] };

  const byProductLines = new Map<string, ReceptionLine[]>();
  for (const line of lines) {
    const list = byProductLines.get(line.productId) ?? [];
    list.push(line);
    byProductLines.set(line.productId, list);
  }

  const productIds = [...byProductLines.keys()].sort((a, b) => a.localeCompare(b));
  const lockedProducts = await lockProductsByIds(tx, tenantId, productIds);
  const productById = new Map(lockedProducts.map((p) => [p.id, p]));

  const now = new Date();
  const costChanges: Array<{
    productId: string;
    oldPurchaseCents: number;
    newPurchaseCents: number;
    oldSaleCents: number;
    newSaleCents: number;
  }> = [];
  const supplierCostByProduct = new Map<string, number>();

  for (const productId of productIds) {
    const product = productById.get(productId);
    if (!product) throw new Error('Uno de los productos ya no existe en el catálogo.');
    if (params.requireActiveProducts && (!product.active || product.deletedAt)) {
      throw new Error(`El producto "${product.name}" ya no está activo en el catálogo.`);
    }

    const groupLines = byProductLines.get(productId)!;
    const groupQty = roundQuantity(groupLines.reduce((sum, l) => sum + l.quantity, 0));
    const nextStock = roundQuantity(Number(product.stockQuantity) + groupQty);

    let nextCost = product.purchasePriceCents;
    if (updateCosts) {
      for (const line of groupLines) {
        if (line.unitCostCents > 0) nextCost = line.unitCostCents;
      }
    }

    await tx
      .update(products)
      .set({ stockQuantity: String(nextStock), purchasePriceCents: nextCost, updatedAt: now })
      .where(and(eq(products.id, product.id), eq(products.tenantId, tenantId)));

    await tx.insert(stockMovements).values({
      tenantId,
      productId: product.id,
      purchaseId,
      userId,
      type: 'purchase',
      quantityDelta: String(groupQty),
      balanceAfter: String(nextStock),
      reason: params.reason,
    });

    for (const line of groupLines) {
      if (line.batchCode) {
        await tx.insert(productBatches).values({
          tenantId,
          productId: product.id,
          purchaseId,
          batchCode: line.batchCode,
          expiresAt: line.expiresAt,
          quantity: String(roundQuantity(line.quantity)),
          unitCostCents: line.unitCostCents,
          receivedAt: now,
        });
      }
      supplierCostByProduct.set(productId, line.unitCostCents);
    }

    if (nextCost !== product.purchasePriceCents) {
      costChanges.push({
        productId: product.id,
        oldPurchaseCents: product.purchasePriceCents,
        newPurchaseCents: nextCost,
        oldSaleCents: product.salePriceCents,
        newSaleCents: product.salePriceCents,
      });
    }
  }

  if (params.supplierId) {
    for (const [productId, unitCostCents] of supplierCostByProduct.entries()) {
      await tx
        .insert(productSuppliers)
        .values({
          tenantId,
          productId,
          supplierId: params.supplierId,
          purchasePriceCents: unitCostCents,
        })
        .onConflictDoUpdate({
          target: [productSuppliers.productId, productSuppliers.supplierId],
          set: {
            purchasePriceCents: unitCostCents,
            updatedAt: now,
          },
        });
    }
  }

  return { costChanges };
}

async function requireOpenSessionForCashPayment(tx: Tx, tenantId: string) {
  const session = await lockOpenCashSessionInTx(tx, tenantId);
  if (!session) {
    throw new Error(
      'No hay una caja abierta para pagar en efectivo. Abrí la caja o desmarcá el pago desde caja.',
    );
  }
  return session;
}

export async function createPurchaseRecord(input: {
  tenantId: string;
  userId: string;
  supplierId: string | null;
  notes: string | null;
  updateCosts: boolean;
  items: PurchaseItemInput[];
  payInCash?: boolean;
  clientPurchaseId?: string | null;
}) {
  const { tenantId, userId } = input;
  const rawClientPurchaseId = String(input.clientPurchaseId ?? '').trim();
  if (rawClientPurchaseId && !UUID_REGEX.test(rawClientPurchaseId)) {
    throw new Error('El identificador de la compra no es válido. Recargá el formulario.');
  }
  const clientPurchaseId = rawClientPurchaseId ? rawClientPurchaseId.toLowerCase() : null;

  if (input.supplierId && !UUID_REGEX.test(input.supplierId)) {
    throw new Error('Proveedor inválido.');
  }

  const items = normalizePurchaseItems(input.items);
  const totalCents = items.reduce((sum, i) => sum + i.subtotalCents, 0);
  const receivedTotalCents = items.reduce((sum, i) => sum + i.receivedSubtotalCents, 0);
  if (!fitsIntegerCents(totalCents) || !fitsIntegerCents(receivedTotalCents)) {
    throw new Error('El total de la compra supera el máximo permitido.');
  }
  const payInCash = Boolean(input.payInCash);
  if (payInCash && receivedTotalCents <= 0) {
    throw new Error('No hay mercadería recibida ahora para pagar desde la caja.');
  }

  const notes = String(input.notes ?? '').trim().slice(0, 240) || null;

  return withTenant(tenantId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId}))`);

    // Idempotencia de servidor: reintento con la misma clave devuelve la compra ya creada
    // sin volver a sumar stock, costos ni egresos de caja.
    if (clientPurchaseId) {
      const [existing] = await tx
        .select()
        .from(purchases)
        .where(
          and(eq(purchases.tenantId, tenantId), eq(purchases.clientPurchaseId, clientPurchaseId)),
        )
        .limit(1);
      if (existing) {
        const existingItems = await tx
          .select({
            unitCostCents: purchaseItems.unitCostCents,
            receivedQuantity: purchaseItems.receivedQuantity,
          })
          .from(purchaseItems)
          .where(
            and(
              eq(purchaseItems.tenantId, tenantId),
              eq(purchaseItems.purchaseId, existing.id),
            ),
          );
        const existingReceivedTotalCents = existingItems.reduce(
          (sum, i) => sum + Math.round(i.unitCostCents * Number(i.receivedQuantity)),
          0,
        );
        const existingMovements = await tx
          .select({ amountCents: cashMovements.amountCents })
          .from(cashMovements)
          .where(
            and(
              eq(cashMovements.tenantId, tenantId),
              eq(cashMovements.purchaseId, existing.id),
              eq(cashMovements.type, 'out'),
            ),
          );
        return {
          purchaseId: existing.id,
          purchaseNumber: existing.number,
          totalCents: existing.totalCents,
          receivedTotalCents: existingReceivedTotalCents,
          paidCashCents: existingMovements.reduce((sum, m) => sum + m.amountCents, 0),
          duplicated: true,
        };
      }
    }

    let supplierName: string | null = null;
    if (input.supplierId) {
      const [sup] = await tx
        .select({ id: suppliers.id, name: suppliers.name })
        .from(suppliers)
        .where(and(eq(suppliers.id, input.supplierId), eq(suppliers.tenantId, tenantId)))
        .limit(1);
      if (!sup) throw new Error('Proveedor no encontrado');
      supplierName = sup.name;
    }

    const openSession = payInCash
      ? await requireOpenSessionForCashPayment(tx, tenantId)
      : null;

    const [numRow] = await tx
      .select({ next: sql<number>`coalesce(max(${purchases.number}), 0) + 1` })
      .from(purchases)
      .where(eq(purchases.tenantId, tenantId));
    const purchaseNumber = Number(numRow.next);

    const [purchase] = await tx
      .insert(purchases)
      .values({
        tenantId,
        number: purchaseNumber,
        supplierId: input.supplierId,
        userId,
        totalCents,
        updateCosts: input.updateCosts,
        clientPurchaseId,
        notes,
      })
      .returning({ id: purchases.id, number: purchases.number });

    for (const item of items) {
      await tx.insert(purchaseItems).values({
        tenantId,
        purchaseId: purchase.id,
        productId: item.productId,
        quantity: String(item.quantity),
        receivedQuantity: String(item.receivedQuantity),
        unitCostCents: item.unitCostCents,
        subtotalCents: item.subtotalCents,
        batchCode: item.batchCode,
        expiresAt: item.expiresAt,
      });
    }

    const receivedLines: ReceptionLine[] = items
      .filter((item) => item.receivedQuantity > 0)
      .map((item) => ({
        productId: item.productId,
        quantity: item.receivedQuantity,
        unitCostCents: item.unitCostCents,
        batchCode: item.batchCode,
        expiresAt: item.expiresAt,
      }));

    if (receivedLines.length > 0) {
      const partial = items.some((item) => item.receivedQuantity < item.quantity);
      const reason = `${partial ? 'Recepción parcial' : 'Compra'} #${purchase.number}${notes ? `: ${notes}` : ''}`;
      const { costChanges } = await applyReceptionInTx(tx, {
        tenantId,
        userId,
        purchaseId: purchase.id,
        supplierId: input.supplierId,
        updateCosts: input.updateCosts,
        requireActiveProducts: true,
        lines: receivedLines,
        reason,
      });

      await recordSupplierCostPriceBatchInTx(tx, {
        tenantId,
        userId,
        purchaseId: purchase.id,
        description: `Ingreso de mercadería · Compra #${purchase.number}`,
        costChanges,
      });
    }

    const paidCashCents = openSession ? receivedTotalCents : 0;
    if (openSession && paidCashCents > 0) {
      await tx.insert(cashMovements).values({
        tenantId,
        cashSessionId: openSession.id,
        userId,
        type: 'out',
        amountCents: paidCashCents,
        purchaseId: purchase.id,
        reason: supplierName
          ? `Pago compra #${purchase.number} · ${supplierName}`
          : `Pago compra #${purchase.number}`,
      });
    }

    await tx.insert(auditLog).values({
      tenantId,
      userId,
      action: 'purchase.created',
      entity: 'purchase',
      entityId: purchase.id,
      metadata: {
        number: purchase.number,
        totalCents,
        receivedTotalCents,
        paidCashCents,
        itemCount: items.length,
        supplierId: input.supplierId,
        clientPurchaseId,
      },
    });

    return {
      purchaseId: purchase.id,
      purchaseNumber: purchase.number,
      totalCents,
      receivedTotalCents,
      paidCashCents,
      duplicated: false,
    };
  });
}

export type ReceivePurchaseLineInput = {
  purchaseItemId: string;
  quantity: number;
};

export async function receivePurchaseItems(input: {
  tenantId: string;
  userId: string;
  purchaseId: string;
  items: ReceivePurchaseLineInput[];
  payInCash?: boolean;
  idempotencyKey?: string | null;
}) {
  const { tenantId, userId, purchaseId } = input;
  if (!purchaseId || !UUID_REGEX.test(purchaseId)) throw new Error('Compra inválida.');
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new Error('No hay ítems para recibir.');
  }

  return withTenant(tenantId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId}))`);

    const { result, duplicate } = await withIdempotency(
      tx,
      tenantId,
      'purchase:receive',
      input.idempotencyKey,
      async () => {
        const [purchase] = await tx
          .select()
          .from(purchases)
          .where(and(eq(purchases.id, purchaseId), eq(purchases.tenantId, tenantId)))
          .for('update')
          .limit(1);
        if (!purchase) throw new Error('Compra no encontrada.');
        if (purchase.cancelledAt) {
          throw new Error(`La compra #${purchase.number} está anulada.`);
        }

        const dbItems = await tx
          .select()
          .from(purchaseItems)
          .where(
            and(
              eq(purchaseItems.tenantId, tenantId),
              eq(purchaseItems.purchaseId, purchase.id),
            ),
          )
          .orderBy(purchaseItems.id)
          .for('update');
        const dbItemById = new Map(dbItems.map((i) => [i.id, i]));

        const receiveByItemId = new Map<string, number>();
        for (const raw of input.items) {
          const itemId = String(raw?.purchaseItemId ?? '').trim();
          const qty = roundQuantity(Number(raw?.quantity));
          if (!itemId || !Number.isFinite(qty) || qty < 0) {
            throw new Error('Las cantidades a recibir deben ser números válidos mayores o iguales a cero.');
          }
          if (!dbItemById.has(itemId)) {
            throw new Error('Uno de los ítems no pertenece a esta compra.');
          }
          receiveByItemId.set(itemId, roundQuantity((receiveByItemId.get(itemId) ?? 0) + qty));
        }

        const receives: Array<{ item: (typeof dbItems)[number]; qty: number }> = [];
        for (const [itemId, qty] of receiveByItemId.entries()) {
          if (qty <= 0) continue;
          const item = dbItemById.get(itemId)!;
          const pending = roundQuantity(Number(item.quantity) - Number(item.receivedQuantity));
          if (qty - pending > 0.0005) {
            throw new Error(
              `La cantidad a recibir supera lo pendiente del remito (pendiente: ${pending}).`,
            );
          }
          receives.push({ item, qty: Math.min(qty, pending) });
        }

        if (receives.length === 0) {
          throw new Error('Ingresá al menos una cantidad mayor a cero para recibir.');
        }

        const receivedTotalCents = receives.reduce(
          (sum, r) => sum + Math.round(r.item.unitCostCents * r.qty),
          0,
        );
        if (!fitsIntegerCents(receivedTotalCents)) {
          throw new Error('El importe recibido supera el máximo permitido.');
        }

        const payInCash = Boolean(input.payInCash);
        const openSession =
          payInCash && receivedTotalCents > 0
            ? await requireOpenSessionForCashPayment(tx, tenantId)
            : null;

        const receiveQtyByItem = new Map<string, number>();
        for (const r of receives) {
          const nextReceived = roundQuantity(Number(r.item.receivedQuantity) + r.qty);
          receiveQtyByItem.set(r.item.id, nextReceived);
          await tx
            .update(purchaseItems)
            .set({ receivedQuantity: String(nextReceived) })
            .where(
              and(
                eq(purchaseItems.id, r.item.id),
                eq(purchaseItems.tenantId, tenantId),
              ),
            );
        }

        const { costChanges } = await applyReceptionInTx(tx, {
          tenantId,
          userId,
          purchaseId: purchase.id,
          supplierId: purchase.supplierId,
          updateCosts: purchase.updateCosts,
          requireActiveProducts: false,
          lines: receives.map((r) => ({
            productId: r.item.productId,
            quantity: r.qty,
            unitCostCents: r.item.unitCostCents,
            batchCode: r.item.batchCode,
            expiresAt: r.item.expiresAt,
          })),
          reason: `Recepción compra #${purchase.number}`,
        });

        await recordSupplierCostPriceBatchInTx(tx, {
          tenantId,
          userId,
          purchaseId: purchase.id,
          description: `Recepción parcial · Compra #${purchase.number}`,
          costChanges,
        });

        const paidCashCents = openSession ? receivedTotalCents : 0;
        if (openSession && paidCashCents > 0) {
          await tx.insert(cashMovements).values({
            tenantId,
            cashSessionId: openSession.id,
            userId,
            type: 'out',
            amountCents: paidCashCents,
            purchaseId: purchase.id,
            reason: `Pago recepción compra #${purchase.number}`,
          });
        }

        const fullyReceived = dbItems.every((item) => {
          const nextReceived = receiveQtyByItem.get(item.id) ?? Number(item.receivedQuantity);
          return nextReceived >= Number(item.quantity) - 0.0005;
        });

        await tx.insert(auditLog).values({
          tenantId,
          userId,
          action: 'purchase.received',
          entity: 'purchase',
          entityId: purchase.id,
          metadata: {
            number: purchase.number,
            itemLinesReceived: receives.length,
            receivedTotalCents,
            paidCashCents,
            fullyReceived,
          },
        });

        return {
          receivedLinesCount: receives.length,
          receivedTotalCents,
          paidCashCents,
          fullyReceived,
        };
      },
    );

    return { ...result, duplicate };
  });
}

export async function cancelPurchaseRecord(input: {
  tenantId: string;
  userId: string;
  purchaseId: string;
  reason?: string | null;
}) {
  const { tenantId, userId, purchaseId } = input;
  if (!purchaseId || !UUID_REGEX.test(purchaseId)) throw new Error('Compra inválida.');
  const reason = String(input.reason ?? '').trim().slice(0, 240) || 'Sin motivo informado';

  return withTenant(tenantId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId}))`);

    const [purchase] = await tx
      .select()
      .from(purchases)
      .where(and(eq(purchases.id, purchaseId), eq(purchases.tenantId, tenantId)))
      .for('update')
      .limit(1);
    if (!purchase) throw new Error('Compra no encontrada.');
    if (purchase.cancelledAt) {
      throw new Error(`La compra #${purchase.number} ya fue anulada.`);
    }

    const dbItems = await tx
      .select()
      .from(purchaseItems)
      .where(
        and(
          eq(purchaseItems.tenantId, tenantId),
          eq(purchaseItems.purchaseId, purchase.id),
        ),
      );

    const qtyToReverseByProduct = new Map<string, number>();
    for (const item of dbItems) {
      const received = Number(item.receivedQuantity);
      if (received <= 0) continue;
      qtyToReverseByProduct.set(
        item.productId,
        roundQuantity((qtyToReverseByProduct.get(item.productId) ?? 0) + received),
      );
    }

    const productIds = [...qtyToReverseByProduct.keys()].sort((a, b) => a.localeCompare(b));
    const reversedProducts = productIds.length;
    const now = new Date();

    if (productIds.length > 0) {
      const lockedProducts = await lockProductsByIds(tx, tenantId, productIds);
      const productById = new Map(lockedProducts.map((p) => [p.id, p]));

      for (const productId of productIds) {
        const product = productById.get(productId);
        if (!product) throw new Error('Uno de los productos de la compra ya no existe.');
        const toReverse = qtyToReverseByProduct.get(productId)!;
        const currentStock = Number(product.stockQuantity);
        if (currentStock - toReverse < -0.0005) {
          throw new Error(
            `No se puede anular la compra #${purchase.number}: el stock actual de "${product.name}" (${currentStock}) es menor a lo ingresado por esta compra (${toReverse}), posiblemente porque ya vendiste parte de esa mercadería.`,
          );
        }

        const nextStock = roundQuantity(currentStock - toReverse);
        await tx
          .update(products)
          .set({ stockQuantity: String(nextStock), updatedAt: now })
          .where(and(eq(products.id, product.id), eq(products.tenantId, tenantId)));

        await tx.insert(stockMovements).values({
          tenantId,
          productId: product.id,
          purchaseId: purchase.id,
          userId,
          type: 'adjustment',
          quantityDelta: String(-toReverse),
          balanceAfter: String(nextStock),
          reason: `Anulación compra #${purchase.number}`,
        });
      }

      // Ajusta también las cantidades de los lotes que generó esta compra sin dejarlos negativos.
      const remainingByProduct = new Map(qtyToReverseByProduct);
      const purchaseBatches = await tx
        .select()
        .from(productBatches)
        .where(
          and(
            eq(productBatches.tenantId, tenantId),
            eq(productBatches.purchaseId, purchase.id),
          ),
        )
        .orderBy(productBatches.receivedAt)
        .for('update');

      for (const batch of purchaseBatches) {
        const remaining = remainingByProduct.get(batch.productId) ?? 0;
        if (remaining <= 0) continue;
        const batchQty = Number(batch.quantity);
        const take = Math.min(batchQty, remaining);
        if (take <= 0) continue;
        await tx
          .update(productBatches)
          .set({ quantity: String(roundQuantity(batchQty - take)), updatedAt: now })
          .where(and(eq(productBatches.id, batch.id), eq(productBatches.tenantId, tenantId)));
        remainingByProduct.set(batch.productId, roundQuantity(remaining - take));
      }
    }

    // Revierte los egresos de efectivo asociados a esta compra (pagos iniciales o de recepciones).
    const cashRows = await tx
      .select({ id: cashMovements.id })
      .from(cashMovements)
      .where(
        and(
          eq(cashMovements.tenantId, tenantId),
          eq(cashMovements.purchaseId, purchase.id),
          eq(cashMovements.type, 'out'),
        ),
      );
    const revertedCash = await revertCashMovementsByIdsInTx(
      tx,
      tenantId,
      cashRows.map((r) => r.id),
    );

    // Reversa segura de los costos que haya actualizado la compra (sólo los que nadie volvió a tocar).
    const revertedCostProducts = await revertPurchasePriceBatchInTx(
      tx,
      tenantId,
      userId,
      purchase.id,
    );

    await tx
      .update(purchases)
      .set({
        cancelledAt: now,
        cancelledByUserId: userId,
        cancelReason: reason,
      })
      .where(and(eq(purchases.id, purchase.id), eq(purchases.tenantId, tenantId)));

    await tx.insert(auditLog).values({
      tenantId,
      userId,
      action: 'purchase.cancelled',
      entity: 'purchase',
      entityId: purchase.id,
      metadata: {
        number: purchase.number,
        reason,
        reversedProducts,
        revertedCashCents: revertedCash.revertedOutCents,
        revertedCostProducts,
      },
    });

    return {
      number: purchase.number,
      revertedCashCents: revertedCash.revertedOutCents,
      reversedProducts,
      revertedCostProducts,
    };
  });
}
