import 'dotenv/config';
import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { and, eq } from 'drizzle-orm';
import { Client } from 'pg';
import { withTenant } from '../db';
import {
  auditLog,
  priceChangeBatches,
  priceChangeItems,
  pricingRules,
  processedRequests,
  productBatches,
  productPresentations,
  products,
  purchaseItems,
  purchases,
} from '../db/schema';
import { getOpenSessionOverview } from '../lib/cash';
import { normalizeIdempotencyKey, withIdempotency } from '../lib/idempotency';
import {
  cancelPurchaseRecord,
  createPurchaseRecord,
  receivePurchaseItems,
} from '../lib/purchases';
import { computeSaleFromMargin } from '../lib/pricing';
import {
  applyBulkPriceChangeRecord,
  applyPricingRuleRecord,
  undoPriceBatchRecord,
  updateProductPriceInlineRecord,
} from '../lib/pricing-ops';

let admin: Client;
const tenantIds: string[] = [];
const userIds: string[] = [];

before(async () => {
  const directUrl = process.env.DIRECT_URL;
  if (!directUrl) throw new Error('DIRECT_URL requerida para tests A8');
  admin = new Client({ connectionString: directUrl });
  await admin.connect();
});

afterEach(async () => {
  for (const id of tenantIds.splice(0)) {
    await admin.query('DELETE FROM tenants WHERE id = $1', [id]);
  }
  for (const id of userIds.splice(0)) {
    await admin.query('DELETE FROM users WHERE id = $1', [id]);
  }
});

after(async () => {
  await admin?.end();
});

async function fixture(openingAmountCents = 5_000_000) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const tenantRes = await admin.query<{ id: string }>(
    `INSERT INTO tenants (slug, name) VALUES ($1, $2) RETURNING id`,
    [`a8-${suffix}`, 'Kiosco Test A8'],
  );
  const tenantId = tenantRes.rows[0].id;
  tenantIds.push(tenantId);

  const userRes = await admin.query<{ id: string }>(
    `INSERT INTO users (google_sub, email, name) VALUES ($1, $2, $3) RETURNING id`,
    [`sub-a8-${suffix}`, `${suffix}@a8.test`, 'Encargado A8'],
  );
  const userId = userRes.rows[0].id;
  userIds.push(userId);

  await admin.query(
    `INSERT INTO cash_sessions (tenant_id, user_id, opening_amount_cents) VALUES ($1, $2, $3)`,
    [tenantId, userId, openingAmountCents],
  );

  return { tenantId, userId };
}

async function addProduct(
  tenantId: string,
  opts: { name: string; cost: number; sale: number; stock: string },
) {
  return withTenant(tenantId, (tx) =>
    tx
      .insert(products)
      .values({
        tenantId,
        name: opts.name,
        purchasePriceCents: opts.cost,
        salePriceCents: opts.sale,
        stockQuantity: opts.stock,
      })
      .returning(),
  ).then((rows) => rows[0]);
}

async function stockOf(productId: string) {
  const res = await admin.query<{ stock: string }>(
    'SELECT stock_quantity as stock FROM products WHERE id = $1',
    [productId],
  );
  return Number(res.rows[0].stock);
}

async function pricesOf(productId: string) {
  const res = await admin.query<{ cost: number; sale: number }>(
    'SELECT purchase_price_cents as cost, sale_price_cents as sale FROM products WHERE id = $1',
    [productId],
  );
  return res.rows[0];
}

test('compra idempotente por clientPurchaseId: reintentar no duplica stock, número ni costo', async () => {
  const { tenantId, userId } = await fixture();
  const prod = await addProduct(tenantId, {
    name: 'Gaseosa',
    cost: 80_000,
    sale: 120_000,
    stock: '5',
  });
  const clientPurchaseId = '11111111-1111-4111-8111-111111111111';

  const first = await createPurchaseRecord({
    tenantId,
    userId,
    supplierId: null,
    notes: 'Remito A',
    updateCosts: true,
    clientPurchaseId,
    items: [{ productId: prod.id, quantity: 10, unitCostCents: 100_000 }],
  });
  assert.equal(first.purchaseNumber, 1);
  assert.equal(first.duplicated, false);
  assert.equal(await stockOf(prod.id), 15);

  const retry = await createPurchaseRecord({
    tenantId,
    userId,
    supplierId: null,
    notes: 'Remito A',
    updateCosts: true,
    clientPurchaseId: clientPurchaseId.toUpperCase(),
    items: [{ productId: prod.id, quantity: 10, unitCostCents: 100_000 }],
  });
  assert.equal(retry.duplicated, true);
  assert.equal(retry.purchaseNumber, first.purchaseNumber);
  assert.equal(await stockOf(prod.id), 15, 'no suma stock dos veces');
  assert.deepEqual(await pricesOf(prod.id), { cost: 100_000, sale: 120_000 });

  const allPurchases = await withTenant(tenantId, (tx) =>
    tx.select().from(purchases).where(eq(purchases.tenantId, tenantId)),
  );
  assert.equal(allPurchases.length, 1);
});

test('ítems repetidos del mismo producto generan 1 fila de tanda con snapshot original y undoPriceBatch los restaura', async () => {
  const { tenantId, userId } = await fixture();
  const prod = await addProduct(tenantId, {
    name: 'Yerba',
    cost: 50_000,
    sale: 70_000,
    stock: '2',
  });

  const created = await createPurchaseRecord({
    tenantId,
    userId,
    supplierId: null,
    notes: null,
    updateCosts: true,
    items: [
      { productId: prod.id, quantity: 2, unitCostCents: 60_000, batchCode: 'L-1' },
      { productId: prod.id, quantity: 3, unitCostCents: 65_000, batchCode: 'L-2' },
    ],
  });
  assert.equal(created.totalCents, 2 * 60_000 + 3 * 65_000);
  assert.equal(await stockOf(prod.id), 7);
  assert.equal((await pricesOf(prod.id)).cost, 65_000);

  const batches = await withTenant(tenantId, (tx) =>
    tx.select().from(priceChangeBatches).where(eq(priceChangeBatches.tenantId, tenantId)),
  );
  assert.equal(batches.length, 1);

  const batchItems = await withTenant(tenantId, (tx) =>
    tx.select().from(priceChangeItems).where(eq(priceChangeItems.batchId, batches[0].id)),
  );
  assert.equal(batchItems.length, 1, 'una sola fila por producto en la tanda');
  assert.equal(batchItems[0].oldPurchaseCents, 50_000, 'snapshot del costo original previo');
  assert.equal(batchItems[0].newPurchaseCents, 65_000);

  const undone = await undoPriceBatchRecord({ tenantId, userId, batchId: batches[0].id });
  assert.equal(undone.revertedCount, 1);
  assert.equal((await pricesOf(prod.id)).cost, 50_000, 'restaura costo original');

  await assert.rejects(
    undoPriceBatchRecord({ tenantId, userId, batchId: batches[0].id }),
    /ya fue deshecha/,
  );
});

test('undoPriceBatch no pisa cambios manuales ni tandas posteriores (omite o aborta seguro)', async () => {
  const { tenantId, userId } = await fixture();
  const p1 = await addProduct(tenantId, {
    name: 'Producto 1',
    cost: 100_000,
    sale: 150_000,
    stock: '10',
  });
  const p2 = await addProduct(tenantId, {
    name: 'Producto 2',
    cost: 100_000,
    sale: 200_000,
    stock: '10',
  });

  // Tanda A (todo el catálogo, +10% sobre precio de venta).
  const key = 'bulk-key-test-0001';
  const firstBulk = await applyBulkPriceChangeRecord({
    tenantId,
    userId,
    scopeType: 'all',
    scopeId: null,
    target: 'sale',
    percent: 10,
    keepMargin: true,
    roundingMode: 'none',
    scopeLabel: 'Todo el catálogo',
    idempotencyKey: key,
  });
  assert.equal(firstBulk.changedCount, 2);

  // Reintento con misma clave idempotente de servidor: no aplica otro 10% encima.
  const retryBulk = await applyBulkPriceChangeRecord({
    tenantId,
    userId,
    scopeType: 'all',
    scopeId: null,
    target: 'sale',
    percent: 10,
    keepMargin: true,
    roundingMode: 'none',
    scopeLabel: 'Todo el catálogo',
    idempotencyKey: key,
  });
  assert.equal(retryBulk.changedCount, 2);
  assert.equal((await pricesOf(p1.id)).sale, 165_000, 'idempotencia evita duplicar aumento');

  const [batchA] = await withTenant(tenantId, (tx) =>
    tx.select().from(priceChangeBatches).where(eq(priceChangeBatches.tenantId, tenantId)),
  );

  // Cambio manual posterior sobre p1: no debe pisarse al deshacer la tanda A.
  await updateProductPriceInlineRecord({
    tenantId,
    userId,
    productId: p1.id,
    purchasePriceCents: 100_000,
    salePriceCents: 172_000,
  });

  const undoneA = await undoPriceBatchRecord({ tenantId, userId, batchId: batchA.id });
  assert.equal(undoneA.revertedCount, 1);
  assert.equal(undoneA.skippedCount, 1);
  assert.equal((await pricesOf(p1.id)).sale, 172_000, 'se respeta el cambio manual posterior');
  assert.equal((await pricesOf(p2.id)).sale, 200_000, 'el ítem intacto sí vuelve atrás');
});

test('undoPriceBatch sobre producto exclusivamente pisado por tanda posterior aborta sin marcar deshecha', async () => {
  const { tenantId, userId } = await fixture();
  const p = await addProduct(tenantId, {
    name: 'Único',
    cost: 100_000,
    sale: 200_000,
    stock: '1',
  });

  const bulk1 = await applyBulkPriceChangeRecord({
    tenantId,
    userId,
    scopeType: 'all',
    scopeId: null,
    target: 'sale',
    percent: 10,
    keepMargin: true,
    roundingMode: 'none',
    scopeLabel: 'Tanda B1',
    idempotencyKey: 'tanda-b1-unique',
  });
  assert.equal(bulk1.changedCount, 1);
  assert.equal((await pricesOf(p.id)).sale, 220_000);

  const allB1 = await withTenant(tenantId, (tx) =>
    tx.select().from(priceChangeBatches).where(eq(priceChangeBatches.tenantId, tenantId)),
  );
  const batchB1 = allB1.find((b) => b.description.includes('Tanda B1'))!;

  await applyBulkPriceChangeRecord({
    tenantId,
    userId,
    scopeType: 'all',
    scopeId: null,
    target: 'sale',
    percent: 5,
    keepMargin: true,
    roundingMode: 'none',
    scopeLabel: 'Tanda B2',
    idempotencyKey: 'tanda-b2-unique',
  });
  assert.equal((await pricesOf(p.id)).sale, 231_000); // 220.000 + 5%

  await assert.rejects(
    undoPriceBatchRecord({ tenantId, userId, batchId: batchB1.id }),
    /No se puede deshacer/,
  );
  assert.equal((await pricesOf(p.id)).sale, 231_000, 'precio posterior intacto');
  const [check] = await withTenant(tenantId, (tx) =>
    tx.select().from(priceChangeBatches).where(eq(priceChangeBatches.id, batchB1.id)),
  );
  assert.equal(check.revertedAt, null, 'no quedó marcada como deshecha');
});

test('aumentos y reglas actualizan precios de packs, regla audita, idempotencia y undo restaura packs', async () => {
  const { tenantId, userId } = await fixture();
  const prod = await addProduct(tenantId, {
    name: 'Lata',
    cost: 100_000,
    sale: 130_000,
    stock: '24',
  });
  const [pack] = await withTenant(tenantId, (tx) =>
    tx
      .insert(productPresentations)
      .values({
        tenantId,
        productId: prod.id,
        name: 'Pack x6',
        unitsPerPack: '6',
        salePriceCents: 800_000, // $8.000 (por debajo de 6 * $1.500)
      })
      .returning(),
  );

  // Regla de ganancia 50%: unidad 100.000 * 1.5 = 150.000; pack x6 costo 600.000 * 1.5 = 900.000.
  const [rule] = await withTenant(tenantId, (tx) =>
    tx
      .insert(pricingRules)
      .values({ tenantId, scopeType: 'all', markupPercent: '50', roundingMode: 'unit' })
      .returning(),
  );

  const ruleRes = await applyPricingRuleRecord({
    tenantId,
    userId,
    ruleId: rule.id,
    label: 'General',
    idempotencyKey: 'rule-key-001',
  });
  assert.equal(ruleRes.changedCount, 1);
  assert.equal(ruleRes.packCount, 1);
  assert.equal((await pricesOf(prod.id)).sale, 150_000);

  const [updatedPack] = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(productPresentations)
      .where(eq(productPresentations.id, pack.id)),
  );
  const expectedPackPrice = computeSaleFromMargin(100_000 * 6, 50, 'unit');
  assert.equal(updatedPack.salePriceCents, expectedPackPrice);
  assert.equal(updatedPack.salePriceCents, 900_000);

  // Auditoría de applyPricingRuleAction.
  const ruleLogs = await withTenant(tenantId, (tx) =>
    tx.select().from(auditLog).where(eq(auditLog.action, 'prices.rule_applied')),
  );
  assert.equal(ruleLogs.length, 1);
  assert.ok(ruleLogs[0].entityId);

  // Reintento de la misma regla con misma clave no crea otra tanda ni otra auditoría.
  await applyPricingRuleRecord({
    tenantId,
    userId,
    ruleId: rule.id,
    label: 'General',
    idempotencyKey: 'rule-key-001',
  });
  const ruleLogsAfterRetry = await withTenant(tenantId, (tx) =>
    tx.select().from(auditLog).where(eq(auditLog.action, 'prices.rule_applied')),
  );
  assert.equal(ruleLogsAfterRetry.length, 1);

  // Undo de la tanda de regla revierte producto y pack.
  const [ruleBatch] = await withTenant(tenantId, (tx) =>
    tx.select().from(priceChangeBatches).where(eq(priceChangeBatches.tenantId, tenantId)),
  );
  const undoneRule = await undoPriceBatchRecord({
    tenantId,
    userId,
    batchId: ruleBatch.id,
  });
  assert.equal(undoneRule.revertedCount, 1);
  assert.equal(undoneRule.packRevertedCount, 1);
  assert.equal((await pricesOf(prod.id)).sale, 130_000);
  const [restoredPack] = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(productPresentations)
      .where(eq(productPresentations.id, pack.id)),
  );
  assert.equal(restoredPack.salePriceCents, 800_000);

  // Aumento directo de precio de venta +20% también escala el pack (800.000 * 1.2 = 960.000).
  await applyBulkPriceChangeRecord({
    tenantId,
    userId,
    scopeType: 'all',
    scopeId: null,
    target: 'sale',
    percent: 20,
    keepMargin: true,
    roundingMode: 'unit',
    scopeLabel: 'Todo',
    idempotencyKey: 'bulk-pack-20pct',
  });
  const [packAfterBulk] = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(productPresentations)
      .where(eq(productPresentations.id, pack.id)),
  );
  assert.equal(packAfterBulk.salePriceCents, 960_000);

  // Absorber costo (keepMargin=false) no toca venta ni pack.
  const packBeforeAbsorb = packAfterBulk.salePriceCents;
  await applyBulkPriceChangeRecord({
    tenantId,
    userId,
    scopeType: 'all',
    scopeId: null,
    target: 'cost',
    percent: 15,
    keepMargin: false,
    roundingMode: 'unit',
    scopeLabel: 'Todo',
    idempotencyKey: 'bulk-cost-absorb',
  });
  const [packAfterAbsorb] = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(productPresentations)
      .where(eq(productPresentations.id, pack.id)),
  );
  assert.equal(packAfterAbsorb.salePriceCents, packBeforeAbsorb);
});

test('recepción parcial y recepción posterior con idempotencia y pago en caja', async () => {
  const { tenantId, userId } = await fixture(2_000_000); // $20.000 fondo
  const prod = await addProduct(tenantId, {
    name: 'Fideos',
    cost: 100_000,
    sale: 150_000,
    stock: '10',
  });

  const created = await createPurchaseRecord({
    tenantId,
    userId,
    supplierId: null,
    notes: 'Remito 0001-123',
    updateCosts: true,
    payInCash: true,
    items: [
      {
        productId: prod.id,
        quantity: 10,
        receivedQuantity: 4,
        unitCostCents: 120_000,
        batchCode: 'R-1',
      },
    ],
  });
  assert.equal(created.totalCents, 1_200_000);
  assert.equal(created.receivedTotalCents, 480_000);
  assert.equal(created.paidCashCents, 480_000);
  assert.equal(await stockOf(prod.id), 14); // 10 + 4

  const overviewAfterCreate = await getOpenSessionOverview(tenantId);
  assert.equal(overviewAfterCreate.summary?.expectedCashCents, 2_000_000 - 480_000);
  assert.equal(overviewAfterCreate.summary?.cashOutCents, 480_000);

  const batches = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(productBatches)
      .where(eq(productBatches.batchCode, 'R-1')),
  );
  assert.equal(batches.length, 1);
  assert.equal(Number(batches[0].quantity), 4);
  assert.equal(batches[0].purchaseId, created.purchaseId);

  const [purchaseItem] = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(purchaseItems)
      .where(eq(purchaseItems.purchaseId, created.purchaseId)),
  );
  assert.equal(Number(purchaseItem.receivedQuantity), 4);

  // Recibir 3 de los 6 que faltan sin pagar en caja.
  const recvKey = 'receive-idem-key-01';
  const r1 = await receivePurchaseItems({
    tenantId,
    userId,
    purchaseId: created.purchaseId,
    items: [{ purchaseItemId: purchaseItem.id, quantity: 3 }],
    idempotencyKey: recvKey,
  });
  assert.equal(r1.fullyReceived, false);
  assert.equal(r1.duplicate, false);
  assert.equal(await stockOf(prod.id), 17);

  // Reintentar la misma recepción con la misma clave: no suma de nuevo.
  const r1Retry = await receivePurchaseItems({
    tenantId,
    userId,
    purchaseId: created.purchaseId,
    items: [{ purchaseItemId: purchaseItem.id, quantity: 3 }],
    idempotencyKey: recvKey,
  });
  assert.equal(r1Retry.duplicate, true);
  assert.equal(await stockOf(prod.id), 17, 'reintento no duplica recepción parcial');

  // Completar los últimos 3 pagados en caja.
  const r2 = await receivePurchaseItems({
    tenantId,
    userId,
    purchaseId: created.purchaseId,
    items: [{ purchaseItemId: purchaseItem.id, quantity: 3 }],
    payInCash: true,
    idempotencyKey: 'receive-idem-key-02',
  });
  assert.equal(r2.fullyReceived, true);
  assert.equal(r2.paidCashCents, 360_000);
  assert.equal(await stockOf(prod.id), 20);

  const overviewAfterAll = await getOpenSessionOverview(tenantId);
  assert.equal(overviewAfterAll.summary?.expectedCashCents, 2_000_000 - 480_000 - 360_000);

  // Ya no queda pendiente.
  await assert.rejects(
    receivePurchaseItems({
      tenantId,
      userId,
      purchaseId: created.purchaseId,
      items: [{ purchaseItemId: purchaseItem.id, quantity: 1 }],
      idempotencyKey: 'receive-idem-key-03',
    }),
    /supera lo pendiente/,
  );
});

test('pago en caja exige caja abierta: sin caja la compra se revierte entera (atómica)', async () => {
  const { tenantId, userId } = await fixture();
  await admin.query(
    `UPDATE cash_sessions SET closed_at = now(), closing_amount_cents = opening_amount_cents WHERE tenant_id = $1`,
    [tenantId],
  );
  const prod = await addProduct(tenantId, {
    name: 'Café',
    cost: 100_000,
    sale: 150_000,
    stock: '3',
  });

  await assert.rejects(
    createPurchaseRecord({
      tenantId,
      userId,
      supplierId: null,
      notes: null,
      updateCosts: true,
      payInCash: true,
      items: [{ productId: prod.id, quantity: 5, unitCostCents: 100_000 }],
    }),
    /No hay una caja abierta/,
  );

  assert.equal(await stockOf(prod.id), 3);
  const allPurchases = await withTenant(tenantId, (tx) =>
    tx.select().from(purchases).where(eq(purchases.tenantId, tenantId)),
  );
  assert.equal(allPurchases.length, 0);
});

test('anulación de compra revierte stock recibido, lotes, costos y pagos de caja; y protege stock ya vendido', async () => {
  const { tenantId, userId } = await fixture(2_000_000);
  const prod = await addProduct(tenantId, {
    name: 'Arroz',
    cost: 90_000,
    sale: 130_000,
    stock: '5',
  });

  const created = await createPurchaseRecord({
    tenantId,
    userId,
    supplierId: null,
    notes: null,
    updateCosts: true,
    payInCash: true,
    items: [
      {
        productId: prod.id,
        quantity: 10,
        receivedQuantity: 6,
        unitCostCents: 120_000,
        batchCode: 'ANU-1',
      },
    ],
  });
  assert.equal(await stockOf(prod.id), 11);

  const cancelled = await cancelPurchaseRecord({
    tenantId,
    userId,
    purchaseId: created.purchaseId,
    reason: 'Devolución al proveedor',
  });
  assert.equal(cancelled.revertedCashCents, 720_000);
  assert.equal(await stockOf(prod.id), 5, 'stock vuelve al valor previo a la compra');

  const batch = (
    await withTenant(tenantId, (tx) =>
      tx.select().from(productBatches).where(eq(productBatches.batchCode, 'ANU-1')),
    )
  )[0];
  assert.equal(Number(batch.quantity), 0, 'el lote de esta compra no queda con stock fantasma');

  assert.equal((await pricesOf(prod.id)).cost, 90_000, 'costo revertido si nadie lo tocó');

  const overview = await getOpenSessionOverview(tenantId);
  assert.equal(overview.summary?.expectedCashCents, 2_000_000, 'efectivo de caja restaurado');
  assert.equal(overview.summary?.cashOutCents, 0);

  await assert.rejects(
    cancelPurchaseRecord({ tenantId, userId, purchaseId: created.purchaseId }),
    /ya fue anulada/,
  );

  // Compra B: recibido ya vendido parcialmente -> anulación rechazada sin efectos parciales.
  const prodB = await addProduct(tenantId, {
    name: 'Harina',
    cost: 80_000,
    sale: 110_000,
    stock: '0',
  });
  const createdB = await createPurchaseRecord({
    tenantId,
    userId,
    supplierId: null,
    notes: null,
    updateCosts: false,
    items: [{ productId: prodB.id, quantity: 5, unitCostCents: 80_000 }],
  });
  assert.equal(await stockOf(prodB.id), 5);
  await admin.query('UPDATE products SET stock_quantity = 2 WHERE id = $1', [prodB.id]); // vendieron 3

  await assert.rejects(
    cancelPurchaseRecord({ tenantId, userId, purchaseId: createdB.purchaseId, reason: 'Prueba' }),
    /menor a lo ingresado por esta compra/,
  );
  assert.equal(await stockOf(prodB.id), 2);
  const [rowB] = await withTenant(tenantId, (tx) =>
    tx.select().from(purchases).where(eq(purchases.id, createdB.purchaseId)),
  );
  assert.equal(rowB.cancelledAt, null, 'rollback completo: no quedó anulada a medias');

  // Pero un remito pendiente sin recepción (receivedQuantity=0) sí se puede anular sin tocar stock.
  const createdC = await createPurchaseRecord({
    tenantId,
    userId,
    supplierId: null,
    notes: null,
    updateCosts: false,
    items: [
      { productId: prodB.id, quantity: 8, receivedQuantity: 0, unitCostCents: 80_000 },
    ],
  });
  await cancelPurchaseRecord({
    tenantId,
    userId,
    purchaseId: createdC.purchaseId,
    reason: 'Proveedor canceló pedido',
  });
  assert.equal(await stockOf(prodB.id), 2);
});

test('withIdempotency ejecuta el trabajo una sola vez por clave y respeta scope/tenant', async () => {
  const { tenantId, userId } = await fixture();
  const key = 'generic-idempotency-1';

  const runOnce = (rawKey: string | null) =>
    withTenant(tenantId, async (tx) => {
      return withIdempotency(tx, tenantId, 'test:op', rawKey, async () => {
        await tx.insert(processedRequests).values({
          tenantId,
          scope: 'side-effect-marker',
          requestId: crypto.randomUUID(),
        });
        return { marker: userId };
      });
    });

  const r1 = await runOnce(key);
  assert.equal(r1.duplicate, false);
  const r2 = await runOnce(key);
  assert.equal(r2.duplicate, true);
  assert.equal(r2.result.marker, userId);

  const markers = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(processedRequests)
      .where(
        and(
          eq(processedRequests.tenantId, tenantId),
          eq(processedRequests.scope, 'side-effect-marker'),
        ),
      ),
  );
  assert.equal(markers.length, 1, 'work se ejecutó una única vez');

  // Sin clave (clientes viejos) ejecuta siempre.
  await runOnce(null);
  await runOnce('');
  const markersAfterNoKey = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(processedRequests)
      .where(
        and(
          eq(processedRequests.tenantId, tenantId),
          eq(processedRequests.scope, 'side-effect-marker'),
        ),
      ),
  );
  assert.equal(markersAfterNoKey.length, 3);

  assert.throws(() => normalizeIdempotencyKey('x'), /formato inválido/);
});
