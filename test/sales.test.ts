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
import { registerSale } from '../lib/sales';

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
    .values({ tenantId: tenant.id, name: 'Producto', salePriceCents: 1250, stockQuantity: stock })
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
