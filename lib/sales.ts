import { sql } from 'drizzle-orm';
import { withTenant } from '@/db';
import { auditLog, products, saleItems, salePayments, sales, stockMovements } from '@/db/schema';

export type CartItem = { productId: string; quantity: number };
export type PaymentMethod = 'cash' | 'debit' | 'credit' | 'transfer' | 'mercadopago' | 'other';

/** Registers a sale and its stock movements atomically inside the tenant context. */
export async function registerSale(input: {
  tenantId: string;
  userId: string;
  items: CartItem[];
  method: PaymentMethod;
  discountCents: number;
}) {
  const { tenantId, userId, items, method, discountCents } = input;
  if (!items.length) throw new Error('El carrito está vacío');

  return withTenant(tenantId, async (tx) => {
    const [row] = await tx
      .select({ next: sql<number>`coalesce(max(${sales.number}), 0) + 1` })
      .from(sales)
      .where(sql`${sales.tenantId} = ${tenantId}`);

    const priced: Array<{ item: CartItem; name: string; price: number; stock: number }> = [];
    for (const item of items) {
      if (!Number.isFinite(item.quantity) || item.quantity <= 0) throw new Error('Cantidad inválida');
      const [product] = await tx
        .select()
        .from(products)
        .where(sql`${products.id} = ${item.productId} and ${products.tenantId} = ${tenantId}`)
        .limit(1);
      if (!product) throw new Error('Producto no encontrado');
      const stock = Number(product.stockQuantity);
      if (product.trackStock && stock < item.quantity) throw new Error(`Stock insuficiente: ${product.name}`);
      priced.push({ item, name: product.name, price: product.salePriceCents, stock });
    }

    const subtotalCents = priced.reduce((sum, p) => sum + p.price * p.item.quantity, 0);
    const totalCents = Math.max(0, subtotalCents - discountCents);

    const [sale] = await tx
      .insert(sales)
      .values({
        tenantId,
        number: Number(row.next),
        userId,
        subtotalCents,
        discountCents,
        totalCents,
      })
      .returning();

    for (const p of priced) {
      await tx.insert(saleItems).values({
        tenantId,
        saleId: sale.id,
        productId: p.item.productId,
        nameSnapshot: p.name,
        quantity: String(p.item.quantity),
        unitPriceCents: p.price,
        subtotalCents: p.price * p.item.quantity,
      });

      const balanceAfter = p.stock - p.item.quantity;
      await tx
        .update(products)
        .set({ stockQuantity: String(balanceAfter) })
        .where(sql`${products.id} = ${p.item.productId} and ${products.tenantId} = ${tenantId}`);
      await tx.insert(stockMovements).values({
        tenantId,
        productId: p.item.productId,
        saleId: sale.id,
        userId,
        type: 'sale',
        quantityDelta: String(-p.item.quantity),
        balanceAfter: String(balanceAfter),
      });
    }

    await tx.insert(salePayments).values({ tenantId, saleId: sale.id, method, amountCents: totalCents });
    await tx.insert(auditLog).values({
      tenantId,
      userId,
      action: 'sale.created',
      entity: 'sale',
      entityId: sale.id,
      metadata: {
        number: sale.number,
        totalCents,
        discountCents,
        method,
        itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
        items: priced.map((p) => ({ productId: p.item.productId, name: p.name, quantity: p.item.quantity })),
      },
    });
    return sale;
  });
}
