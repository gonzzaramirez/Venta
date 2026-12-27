import 'dotenv/config';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { db, withTenant } from '../db';
import {
  cashSessions,
  products,
  saleItems,
  salePayments,
  sales,
  stockMovements,
  tenants,
  users,
} from '../db/schema';
import { cancelSale, registerSale } from '../lib/sales';

const tenantIds: string[] = [];
const userIds: string[] = [];

// Borrado por tenant: las FK ON DELETE CASCADE limpian ventas, pagos, ítems, movimientos y productos.
afterEach(async () => {
  for (const id of tenantIds.splice(0)) {
    await db.delete(tenants).where(eq(tenants.id, id));
  }
  for (const id of userIds.splice(0)) {
    await db.delete(users).where(eq(users.id, id));
  }
});

async function fixture(stock: string) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const [tenant] = await db.insert(tenants).values({ slug: suffix, name: 'Test' }).returning();
  tenantIds.push(tenant.id);

  const [user] = await db
    .insert(users)
    .values({ googleSub: suffix, email: `${suffix}@example.com`, name: 'Tester', imageUrl: null })
    .returning();
  userIds.push(user.id);

  // Producto y caja abierta dentro de withTenant para respetar RLS con rol venta_app (NOBYPASSRLS).
  const [product] = await withTenant(tenant.id, (tx) =>
    tx
      .insert(products)
      .values({
        tenantId: tenant.id,
        name: 'Producto',
        purchasePriceCents: 750,
        salePriceCents: 1250,
        stockQuantity: stock,
      })
      .returning(),
  );

  const [openSession] = await withTenant(tenant.id, (tx) =>
    tx
      .insert(cashSessions)
      .values({ tenantId: tenant.id, userId: user.id, openingAmountCents: 0 })
      .returning({ id: cashSessions.id }),
  );

  return { tenant, user, product, cashSessionId: openSession.id };
}

test('a sale records totals, payment, items, session and reduces stock', async () => {
  const { tenant, user, product, cashSessionId } = await fixture('5');
  const sale = await registerSale({
    tenantId: tenant.id,
    userId: user.id,
    items: [{ productId: product.id, quantity: 2 }],
    method: 'cash',
    discountCents: 100,
  });

  assert.equal(sale.subtotalCents, 2500);
  assert.equal(sale.discountCents, 100);
  assert.equal(sale.totalCents, 2400);
  assert.equal(sale.cashSessionId, cashSessionId);

  const [updated, items, payments, movements] = await withTenant(tenant.id, async (tx) => {
    const [p] = await tx.select().from(products).where(eq(products.id, product.id));
    const it = await tx.select().from(saleItems).where(eq(saleItems.saleId, sale.id));
    const pay = await tx.select().from(salePayments).where(eq(salePayments.saleId, sale.id));
    const mov = await tx.select().from(stockMovements).where(eq(stockMovements.saleId, sale.id));
    return [p, it, pay, mov] as const;
  });

  assert.ok(updated);
  assert.equal(Number(updated.stockQuantity), 3);

  assert.equal(items.length, 1);
  assert.equal(items[0].nameSnapshot, 'Producto');
  assert.equal(items[0].unitCostCents, 750);

  assert.equal(payments.length, 1);
  assert.equal(payments[0].amountCents, 2400);

  assert.equal(movements.length, 1);
  assert.equal(Number(movements[0].balanceAfter), 3);
});

test('insufficient stock rejects the sale without writing anything', async () => {
  const { tenant, user, product } = await fixture('1');
  await assert.rejects(
    registerSale({
      tenantId: tenant.id,
      userId: user.id,
      items: [{ productId: product.id, quantity: 2 }],
      method: 'debit',
      discountCents: 0,
    }),
    /Stock insuficiente/,
  );

  const [rows, unchanged] = await withTenant(tenant.id, async (tx) => {
    const s = await tx.select().from(sales).where(eq(sales.tenantId, tenant.id));
    const [p] = await tx.select().from(products).where(eq(products.id, product.id));
    return [s, p] as const;
  });
  assert.equal(rows.length, 0);
  assert.ok(unchanged);
  assert.equal(Number(unchanged.stockQuantity), 1);
});

test('mixed payments, free items, idempotent clientSaleId and cancellation restore stock', async () => {
  const { tenant, user, product } = await fixture('10');
  const clientSaleId = '11111111-1111-4111-8111-111111111111';

  const sale = await registerSale({
    tenantId: tenant.id,
    userId: user.id,
    items: [
      { productId: product.id, quantity: 2 },
      { name: 'Artículo libre', unitPriceCents: 500, quantity: 1 },
    ],
    payments: [
      { method: 'cash', amountCents: 2000 },
      { method: 'mercadopago', amountCents: 1000 },
    ],
    discountCents: 0,
    clientSaleId,
  });

  assert.equal(sale.totalCents, 3000);

  // Idempotent retry returns the same sale without deducting stock twice.
  const retry = await registerSale({
    tenantId: tenant.id,
    userId: user.id,
    items: [{ productId: product.id, quantity: 2 }],
    method: 'cash',
    discountCents: 0,
    clientSaleId,
  });
  assert.equal(retry.id, sale.id);

  const afterSale = await withTenant(tenant.id, async (tx) => {
    const [p] = await tx.select().from(products).where(eq(products.id, product.id));
    const payments = await tx.select().from(salePayments).where(eq(salePayments.saleId, sale.id));
    return { product: p, payments };
  });
  assert.ok(afterSale.product);
  assert.equal(Number(afterSale.product.stockQuantity), 8);
  assert.equal(afterSale.payments.length, 2);

  // Cancel sale restores stock back to 10.
  await cancelSale({
    tenantId: tenant.id,
    userId: user.id,
    saleId: sale.id,
    reason: 'Devolución en prueba',
  });

  const afterCancel = await withTenant(tenant.id, (tx) =>
    tx.select().from(products).where(eq(products.id, product.id)),
  );
  assert.ok(afterCancel[0]);
  assert.equal(Number(afterCancel[0].stockQuantity), 10);
});
