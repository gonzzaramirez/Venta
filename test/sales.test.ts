import 'dotenv/config';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { db } from '../db';
import {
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
const productIds: string[] = [];
const saleIds: string[] = [];

afterEach(async () => {
  for (const saleId of saleIds) {
    await db.delete(salePayments).where(eq(salePayments.saleId, saleId));
    await db.delete(stockMovements).where(eq(stockMovements.saleId, saleId));
    await db.delete(saleItems).where(eq(saleItems.saleId, saleId));
    await db.delete(sales).where(eq(sales.id, saleId));
  }
  for (const id of productIds) await db.delete(products).where(eq(products.id, id));
  for (const id of userIds) await db.delete(users).where(eq(users.id, id));
  for (const id of tenantIds) await db.delete(tenants).where(eq(tenants.id, id));
  tenantIds.length = userIds.length = productIds.length = saleIds.length = 0;
});

async function fixture(stock: string) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const [tenant] = await db.insert(tenants).values({ slug: suffix, name: 'Test' }).returning();
  const [user] = await db
    .insert(users)
    .values({ googleSub: suffix, email: `${suffix}@example.com`, name: 'Tester', imageUrl: null })
    .returning();
  const [product] = await db
    .insert(products)
    .values({
      tenantId: tenant.id,
      name: 'Producto',
      purchasePriceCents: 750,
      salePriceCents: 1250,
      stockQuantity: stock,
    })
    .returning();
  tenantIds.push(tenant.id);
  userIds.push(user.id);
  productIds.push(product.id);
  return { tenant, user, product };
}

test('a sale records totals, payment, items and reduces stock', async () => {
  const { tenant, user, product } = await fixture('5');
  const sale = await registerSale({
    tenantId: tenant.id,
    userId: user.id,
    items: [{ productId: product.id, quantity: 2 }],
    method: 'cash',
    discountCents: 100,
  });
  saleIds.push(sale.id);

  assert.equal(sale.subtotalCents, 2500);
  assert.equal(sale.discountCents, 100);
  assert.equal(sale.totalCents, 2400);

  const [updated] = await db.select().from(products).where(eq(products.id, product.id));
  assert.equal(Number(updated.stockQuantity), 3);

  const items = await db.select().from(saleItems).where(eq(saleItems.saleId, sale.id));
  assert.equal(items.length, 1);
  assert.equal(items[0].nameSnapshot, 'Producto');
  assert.equal(items[0].unitCostCents, 750);

  const payments = await db.select().from(salePayments).where(eq(salePayments.saleId, sale.id));
  assert.equal(payments.length, 1);
  assert.equal(payments[0].amountCents, 2400);

  const movements = await db.select().from(stockMovements).where(eq(stockMovements.saleId, sale.id));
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

  const rows = await db.select().from(sales).where(eq(sales.tenantId, tenant.id));
  assert.equal(rows.length, 0);
  const [unchanged] = await db.select().from(products).where(eq(products.id, product.id));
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
  saleIds.push(sale.id);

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

  const [afterSale] = await db.select().from(products).where(eq(products.id, product.id));
  assert.equal(Number(afterSale.stockQuantity), 8);

  const payments = await db.select().from(salePayments).where(eq(salePayments.saleId, sale.id));
  assert.equal(payments.length, 2);

  // Cancel sale restores stock back to 10.
  await cancelSale({
    tenantId: tenant.id,
    userId: user.id,
    saleId: sale.id,
    reason: 'Devolución en prueba',
  });

  const [afterCancel] = await db.select().from(products).where(eq(products.id, product.id));
  assert.equal(Number(afterCancel.stockQuantity), 10);
});
