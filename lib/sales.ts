import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { withTenant } from '@/db';
import {
  auditLog,
  cashSessions,
  productBatches,
  productPresentations,
  products,
  saleItems,
  salePayments,
  sales,
  stockMovements,
} from '@/db/schema';
import { allocateBatchDeductions } from '@/lib/batches';
import { formatARS } from '@/lib/format';
import {
  computeChangeCents,
  normalizeCartItems,
  normalizeSalePayments,
  roundQuantity,
  type CartItem,
  type PaymentMethod,
  type SalePaymentInput,
} from '@/lib/sales-validation';

export type { CartItem, PaymentMethod, SalePaymentInput };

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Registers a sale (catalog + free items, single or mixed payments) and its stock movements
 * atomically inside the tenant context.
 * Uses a tenant-scoped advisory lock and row-level FOR UPDATE locks to prevent
 * concurrent sale number collisions and overselling races.
 * Supports idempotent offline sync via optional clientSaleId.
 */
export async function registerSale(input: {
  tenantId: string;
  userId: string;
  items: CartItem[];
  method?: PaymentMethod;
  payments?: SalePaymentInput[];
  discountCents: number;
  cashReceivedCents?: number | null;
  clientSaleId?: string | null;
  notes?: string | null;
}) {
  const { tenantId, userId, items, method = 'cash', payments, discountCents } = input;
  if (!Number.isFinite(discountCents) || discountCents < 0) {
    throw new Error('Descuento inválido');
  }

  const rawClientSaleId = input.clientSaleId?.trim() ?? '';
  if (rawClientSaleId && !UUID_REGEX.test(rawClientSaleId)) {
    throw new Error('Identificador de venta inválido');
  }
  const clientSaleId = rawClientSaleId ? rawClientSaleId.toLowerCase() : null;

  const { catalogItems, freeItems } = normalizeCartItems(items);

  return withTenant(tenantId, async (tx) => {
    // Serialize sale numbering and stock mutations per tenant inside this transaction.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId}))`);

    // Idempotency check for offline synced sales.
    if (clientSaleId) {
      const [existing] = await tx
        .select()
        .from(sales)
        .where(and(eq(sales.tenantId, tenantId), eq(sales.clientSaleId, clientSaleId)))
        .limit(1);
      if (existing) {
        return existing;
      }
    }

    // Toda venta pertenece obligatoriamente a una caja abierta del comercio.
    // FOR SHARE frena un cierre concurrente hasta que esta venta confirme; el cierre
    // adquiere el mismo advisory lock del tenant y bloquea la fila FOR UPDATE.
    const [openSession] = await tx
      .select({ id: cashSessions.id })
      .from(cashSessions)
      .where(and(eq(cashSessions.tenantId, tenantId), isNull(cashSessions.closedAt)))
      .orderBy(desc(cashSessions.openedAt))
      .for('share')
      .limit(1);
    if (!openSession) {
      throw new Error('La caja está cerrada. Abrí la caja antes de cobrar.');
    }

    const [row] = await tx
      .select({ next: sql<number>`coalesce(max(${sales.number}), 0) + 1` })
      .from(sales)
      .where(eq(sales.tenantId, tenantId));

    const pricedCatalog: Array<{
      productId: string;
      quantity: number;
      stockDeductQty: number;
      name: string;
      cost: number;
      price: number;
      trackStock: boolean;
      batchStrategy: 'fifo' | 'fefo';
    }> = [];

    const lockedProducts = new Map<
      string,
      {
        product: typeof products.$inferSelect;
        remainingStock: number;
      }
    >();

    for (const item of catalogItems) {
      let locked = lockedProducts.get(item.productId);
      if (!locked) {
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

        if (!product) throw new Error('Producto no encontrado');
        locked = { product, remainingStock: Number(product.stockQuantity) };
        lockedProducts.set(item.productId, locked);
      }

      let name = locked.product.name;
      let price = locked.product.salePriceCents;
      let cost = locked.product.purchasePriceCents;
      let unitsPerPack = 1;

      if (item.presentationId) {
        const [presentation] = await tx
          .select()
          .from(productPresentations)
          .where(
            and(
              eq(productPresentations.id, item.presentationId),
              eq(productPresentations.productId, locked.product.id),
              eq(productPresentations.tenantId, tenantId),
              eq(productPresentations.active, true),
            ),
          )
          .limit(1);
        if (!presentation) throw new Error('Presentación/pack no encontrado');
        unitsPerPack = Number(presentation.unitsPerPack);
        name = `${locked.product.name} (${presentation.name})`;
        price = presentation.salePriceCents;
        cost = Math.round(locked.product.purchasePriceCents * unitsPerPack);
      }

      const stockDeductQty = roundQuantity(item.quantity * unitsPerPack);
      if (locked.product.trackStock && locked.remainingStock < stockDeductQty) {
        throw new Error(`Stock insuficiente: ${locked.product.name}`);
      }
      locked.remainingStock = roundQuantity(locked.remainingStock - stockDeductQty);

      pricedCatalog.push({
        productId: item.productId,
        quantity: item.quantity,
        stockDeductQty,
        name,
        cost,
        price,
        trackStock: locked.product.trackStock,
        batchStrategy: locked.product.batchStrategy,
      });
    }

    const catalogSubtotalCents = pricedCatalog.reduce(
      (sum, p) => sum + Math.round(p.price * p.quantity),
      0,
    );
    const freeSubtotalCents = freeItems.reduce(
      (sum, f) => sum + Math.round(f.unitPriceCents * f.quantity),
      0,
    );
    const subtotalCents = catalogSubtotalCents + freeSubtotalCents;
    const safeDiscountCents = Math.round(discountCents);
    if (safeDiscountCents > subtotalCents) {
      throw new Error('El descuento no puede ser mayor al subtotal de la venta');
    }
    const totalCents = Math.max(0, subtotalCents - safeDiscountCents);

    const normalizedPayments = normalizeSalePayments(totalCents, payments, method);
    const cashDueCents = normalizedPayments
      .filter((p) => p.method === 'cash')
      .reduce((sum, p) => sum + p.amountCents, 0);

    const cashReceivedCents =
      typeof input.cashReceivedCents === 'number' &&
      Number.isFinite(input.cashReceivedCents) &&
      input.cashReceivedCents > 0
        ? Math.round(input.cashReceivedCents)
        : null;
    const { changeCents, missingCents } =
      cashReceivedCents !== null && cashDueCents > 0
        ? computeChangeCents(cashDueCents, cashReceivedCents)
        : { changeCents: 0, missingCents: 0 };
    if (missingCents > 0) {
      throw new Error(`El efectivo recibido no alcanza: faltan ${formatARS(missingCents)}`);
    }

    const [sale] = await tx
      .insert(sales)
      .values({
        tenantId,
        number: Number(row.next),
        userId,
        cashSessionId: openSession.id,
        subtotalCents,
        discountCents: safeDiscountCents,
        totalCents,
        clientSaleId,
        notes: input.notes?.trim() || null,
      })
      .returning();

    // Track running stock per productId when multiple presentations of the same product are sold.
    const runningStock = new Map<string, number>();
    for (const [productId, entry] of lockedProducts.entries()) {
      runningStock.set(productId, Number(entry.product.stockQuantity));
    }

    for (const p of pricedCatalog) {
      const lineSubtotalCents = Math.round(p.price * p.quantity);
      await tx.insert(saleItems).values({
        tenantId,
        saleId: sale.id,
        productId: p.productId,
        nameSnapshot: p.name,
        quantity: String(p.stockDeductQty),
        unitCostCents: p.cost,
        unitPriceCents: p.price,
        subtotalCents: lineSubtotalCents,
      });

      const currentBalance = runningStock.get(p.productId) ?? 0;
      const balanceAfter = roundQuantity(currentBalance - p.stockDeductQty);
      runningStock.set(p.productId, balanceAfter);

      if (p.trackStock) {
        await tx
          .update(products)
          .set({ stockQuantity: String(balanceAfter), updatedAt: new Date() })
          .where(and(eq(products.id, p.productId), eq(products.tenantId, tenantId)));

        // Deduct from tracked batches (FEFO/FIFO) if batches exist for this product.
        const activeBatches = await tx
          .select()
          .from(productBatches)
          .where(
            and(
              eq(productBatches.tenantId, tenantId),
              eq(productBatches.productId, p.productId),
              gt(productBatches.quantity, '0'),
            ),
          )
          .for('update');

        if (activeBatches.length > 0) {
          const deductions = allocateBatchDeductions(
            activeBatches.map((b) => ({
              id: b.id,
              quantity: Number(b.quantity),
              receivedAt: b.receivedAt,
              expiresAt: b.expiresAt,
            })),
            p.stockDeductQty,
            p.batchStrategy,
          );
          for (const deduction of deductions) {
            await tx
              .update(productBatches)
              .set({ quantity: String(deduction.remaining), updatedAt: new Date() })
              .where(
                and(
                  eq(productBatches.id, deduction.batchId),
                  eq(productBatches.tenantId, tenantId),
                ),
              );
          }
        }
      }

      await tx.insert(stockMovements).values({
        tenantId,
        productId: p.productId,
        saleId: sale.id,
        userId,
        type: 'sale',
        quantityDelta: String(-p.stockDeductQty),
        balanceAfter: String(p.trackStock ? balanceAfter : currentBalance),
      });
    }

    for (const free of freeItems) {
      await tx.insert(saleItems).values({
        tenantId,
        saleId: sale.id,
        productId: null,
        nameSnapshot: free.name,
        quantity: String(free.quantity),
        unitCostCents: 0,
        unitPriceCents: free.unitPriceCents,
        subtotalCents: Math.round(free.unitPriceCents * free.quantity),
      });
    }

    for (const payment of normalizedPayments) {
      await tx.insert(salePayments).values({
        tenantId,
        saleId: sale.id,
        method: payment.method,
        amountCents: payment.amountCents,
        reference: payment.reference ?? null,
      });
    }

    const totalItemCount = roundQuantity(
      pricedCatalog.reduce((sum, p) => sum + p.quantity, 0) +
        freeItems.reduce((sum, f) => sum + f.quantity, 0),
    );

    await tx.insert(auditLog).values({
      tenantId,
      userId,
      action: 'sale.created',
      entity: 'sale',
      entityId: sale.id,
      metadata: {
        number: sale.number,
        cashSessionId: openSession.id,
        totalCents,
        discountCents: safeDiscountCents,
        method: normalizedPayments.length === 1 ? normalizedPayments[0].method : 'mixed',
        payments: normalizedPayments.map((p) => ({ method: p.method, amountCents: p.amountCents })),
        cashReceivedCents,
        changeCents,
        itemCount: totalItemCount,
        items: [
          ...pricedCatalog.map((p) => ({
            productId: p.productId,
            name: p.name,
            quantity: p.quantity,
          })),
          ...freeItems.map((f) => ({
            productId: null,
            name: f.name,
            quantity: f.quantity,
          })),
        ],
      },
    });
    return sale;
  });
}

/**
 * Cancels a completed sale, restores stock for tracked catalog items,
 * and records stock movements and an audit trail entry atomically.
 */
export async function cancelSale(input: {
  tenantId: string;
  userId: string;
  saleId: string;
  reason: string;
}) {
  const { tenantId, userId, saleId } = input;
  const reason = input.reason.trim().slice(0, 240);
  if (!reason) throw new Error('Indicá el motivo de la anulación');

  return withTenant(tenantId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId}))`);

    const [sale] = await tx
      .select()
      .from(sales)
      .where(and(eq(sales.id, saleId), eq(sales.tenantId, tenantId)))
      .for('update')
      .limit(1);

    if (!sale) throw new Error('Venta no encontrada');
    if (sale.status === 'cancelled') throw new Error('La venta ya está anulada');

    const items = await tx
      .select()
      .from(saleItems)
      .where(and(eq(saleItems.saleId, sale.id), eq(saleItems.tenantId, tenantId)));

    const now = new Date();
    await tx
      .update(sales)
      .set({
        status: 'cancelled',
        cancelledAt: now,
        cancelledByUserId: userId,
        cancellationReason: reason,
        updatedAt: now,
      })
      .where(and(eq(sales.id, sale.id), eq(sales.tenantId, tenantId)));

    for (const item of items) {
      if (!item.productId) continue;
      const qty = roundQuantity(Number(item.quantity));
      if (qty <= 0) continue;

      const [product] = await tx
        .select()
        .from(products)
        .where(and(eq(products.id, item.productId), eq(products.tenantId, tenantId)))
        .for('update')
        .limit(1);

      if (!product) continue;

      const currentStock = Number(product.stockQuantity);
      const restoredBalance = product.trackStock ? roundQuantity(currentStock + qty) : currentStock;

      if (product.trackStock) {
        await tx
          .update(products)
          .set({ stockQuantity: String(restoredBalance), updatedAt: now })
          .where(and(eq(products.id, product.id), eq(products.tenantId, tenantId)));
      }

      await tx.insert(stockMovements).values({
        tenantId,
        productId: product.id,
        saleId: sale.id,
        userId,
        type: 'adjustment',
        quantityDelta: String(qty),
        balanceAfter: String(restoredBalance),
        reason: `Anulación venta #${sale.number}: ${reason}`,
      });
    }

    await tx.insert(auditLog).values({
      tenantId,
      userId,
      action: 'sale.cancelled',
      entity: 'sale',
      entityId: sale.id,
      metadata: {
        number: sale.number,
        totalCents: sale.totalCents,
        reason,
      },
    });

    return { id: sale.id, number: sale.number };
  });
}
