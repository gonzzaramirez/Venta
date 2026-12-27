import 'dotenv/config';
import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { Client } from 'pg';
import { withTenant } from '../db';
import { cashMovements } from '../db/schema';
import { getOpenSessionOverview, computeCloseSummaryInTx } from '../lib/cash';
import { cancelSale, registerSale } from '../lib/sales';
import { parseMoneyCents } from '../lib/money-validation';

/**
 * Tests de integración de Fase 1 corriendo con la conexión de la app (venta_app via PgBouncer,
 * RLS activo). La creación y el borrado de fixtures usa DIRECT_URL (superuser) para garantizar
 * limpieza total incluso si un assert falla en el medio.
 */
let admin: Client;
const tenantIds: string[] = [];
const userIds: string[] = [];

before(async () => {
  const directUrl = process.env.DIRECT_URL;
  if (!directUrl) throw new Error('DIRECT_URL requerida para limpieza de fixtures de test');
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

async function fixture(openingAmountCents = 0) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const tenantRes = await admin.query<{ id: string }>(
    `INSERT INTO tenants (slug, name) VALUES ($1, $2) RETURNING id`,
    [`fase1-${suffix}`, 'Kiosco Test Fase 1'],
  );
  const tenantId = tenantRes.rows[0].id;
  tenantIds.push(tenantId);

  const userRes = await admin.query<{ id: string }>(
    `INSERT INTO users (google_sub, email, name) VALUES ($1, $2, $3) RETURNING id`,
    [`sub-${suffix}`, `${suffix}@fase1.test`, 'Cajero Test'],
  );
  const userId = userRes.rows[0].id;
  userIds.push(userId);

  const prodRes = await admin.query<{ id: string }>(
    `INSERT INTO products (tenant_id, name, purchase_price_cents, sale_price_cents, stock_quantity, min_stock_quantity)
     VALUES ($1, 'Producto Test', 100000, 150000, '10', '2') RETURNING id`,
    [tenantId],
  );
  const productId = prodRes.rows[0].id;

  const sessionRes = await admin.query<{ id: string }>(
    `INSERT INTO cash_sessions (tenant_id, user_id, opening_amount_cents) VALUES ($1, $2, $3) RETURNING id`,
    [tenantId, userId, openingAmountCents],
  );
  const cashSessionId = sessionRes.rows[0].id;

  return { tenantId, userId, productId, cashSessionId };
}

async function stockOf(productId: string) {
  const res = await admin.query<{ stock: string }>(
    'SELECT stock_quantity as stock FROM products WHERE id = $1',
    [productId],
  );
  return Number(res.rows[0].stock);
}

test('pago mixto + vuelto sobre la parte efectivo + idempotencia + anulación sin duplicar stock', async () => {
  const { tenantId, userId, productId, cashSessionId } = await fixture();
  const clientSaleId = '22222222-2222-4222-8222-222222222222';

  const sale = await registerSale({
    tenantId,
    userId,
    items: [{ productId, quantity: 2 }],
    discountCents: 0,
    method: 'cash',
    payments: [
      { method: 'cash', amountCents: 200000 }, // $2.000 en efectivo
      { method: 'mercadopago', amountCents: 100000 }, // $1.000 por MP
    ],
    cashReceivedCents: 250000, // paga $2.500 en efectivo -> vuelto $500
    clientSaleId,
  });

  assert.equal(sale.totalCents, 300000);
  assert.equal(sale.cashSessionId, cashSessionId);
  assert.equal(await stockOf(productId), 8);

  // Mismo cálculo que hace createSale tras registrar: efectivo debido y vuelto desde pagos guardados.
  const { salePayments } = await import('../db/schema');
  const { eq } = await import('drizzle-orm');
  const persisted = await withTenant(tenantId, (tx) =>
    tx.select().from(salePayments).where(eq(salePayments.saleId, sale.id)),
  );
  assert.equal(persisted.length, 2);
  const cashDue = persisted.filter((p) => p.method === 'cash').reduce((s, p) => s + p.amountCents, 0);
  assert.equal(cashDue, 200000);
  assert.equal(Math.max(0, 250000 - cashDue), 50000); // vuelto $500

  // Reintento con el mismo clientSaleId (por ejemplo tras timeout): no cobra ni descuenta de nuevo.
  const retry = await registerSale({
    tenantId,
    userId,
    items: [{ productId, quantity: 5 }],
    discountCents: 0,
    method: 'cash',
    clientSaleId,
  });
  assert.equal(retry.id, sale.id);
  assert.equal(await stockOf(productId), 8);

  await cancelSale({ tenantId, userId, saleId: sale.id, reason: 'Error de prueba' });
  assert.equal(await stockOf(productId), 10);

  // Segunda anulación se rechaza y no reintegra stock por duplicado.
  await assert.rejects(
    cancelSale({ tenantId, userId, saleId: sale.id, reason: 'Repetida' }),
    /ya está anulada/,
  );
  assert.equal(await stockOf(productId), 10);
});

test('rechaza descuento mayor al subtotal, recibido insuficiente e IDs no UUID sin persistir nada', async () => {
  const { tenantId, userId, productId } = await fixture();

  await assert.rejects(
    registerSale({
      tenantId,
      userId,
      items: [{ productId, quantity: 2 }], // subtotal $3.000
      discountCents: 400000, // $4.000 descuento > subtotal
      method: 'cash',
    }),
    /subtotal/,
  );

  await assert.rejects(
    registerSale({
      tenantId,
      userId,
      items: [{ productId, quantity: 2 }],
      discountCents: 0,
      method: 'cash',
      payments: [
        { method: 'cash', amountCents: 200000 },
        { method: 'mercadopago', amountCents: 100000 },
      ],
      cashReceivedCents: 150000, // paga $1.500 menos de $2.000 que tocan en efectivo
    }),
    /efectivo recibido/,
  );

  await assert.rejects(
    registerSale({
      tenantId,
      userId,
      items: [{ productId, quantity: 1 }],
      discountCents: 0,
      method: 'cash',
      clientSaleId: 'offline-no-uuid',
    }),
    /Identificador de venta/,
  );

  assert.equal(await stockOf(productId), 10);
});

test('efectivo esperado unificado: preview de caja abierta y cierre guardan exactamente el mismo número', async () => {
  const { tenantId, userId, productId } = await fixture(500000);

  // Venta A: $3.000 todo en efectivo -> suma $3.000 de efectivo
  await registerSale({
    tenantId,
    userId,
    items: [{ productId, quantity: 2 }],
    discountCents: 0,
    method: 'cash',
  });

  // Venta B: $1.500 MIXTA ($500 efectivo + $1.000 MP) -> solo suma $500 al efectivo físico
  const mixed = await registerSale({
    tenantId,
    userId,
    items: [{ productId, quantity: 1 }],
    discountCents: 0,
    method: 'cash',
    payments: [
      { method: 'cash', amountCents: 50000 },
      { method: 'mercadopago', amountCents: 100000 },
    ],
  });

  // Venta C en efectivo ($1.500) que luego se ANULA -> no debe sumar en el esperado
  const cancelled = await registerSale({
    tenantId,
    userId,
    items: [{ productId, quantity: 1 }],
    discountCents: 0,
    method: 'cash',
  });
  await cancelSale({ tenantId, userId, saleId: cancelled.id, reason: 'Cliente desistió' });

  assert.ok(mixed.id !== cancelled.id);

  const overviewBeforeMovements = await getOpenSessionOverview(tenantId);
  assert.ok(overviewBeforeMovements.session);

  await withTenant(tenantId, (tx) =>
    tx.insert(cashMovements).values([
      {
        tenantId,
        cashSessionId: overviewBeforeMovements.session!.id,
        userId,
        type: 'out',
        amountCents: 100000,
        reason: 'Pago proveedor test',
      },
      {
        tenantId,
        cashSessionId: overviewBeforeMovements.session!.id,
        userId,
        type: 'in',
        amountCents: 50000,
        reason: 'Ingreso cambio test',
      },
    ]),
  );

  // Esperado: 5.000 apertura + (3.000 + 500) ventas efectivo + 500 ingreso - 1.000 retiro = $8.000 (800.000 cents)
  const overview = await getOpenSessionOverview(tenantId);
  assert.ok(overview.summary && overview.session);
  assert.equal(overview.summary.cashSoldCents, 350000, 'solo efectivo cobrado y no anulado');
  assert.equal(overview.summary.cashInCents, 50000);
  assert.equal(overview.summary.cashOutCents, 100000);
  assert.equal(overview.summary.expectedCashCents, 800000);

  const cashRow = overview.byMethod.find((r) => r.method === 'cash');
  assert.equal(cashRow?.count, 2, 'cuenta ventas distintas (no filas de pago) y excluye anuladas');

  // Lo que guarda closeCashSession internamente con contado exacto:
  const closeSummary = await withTenant(tenantId, (tx) =>
    computeCloseSummaryInTx(tx, tenantId, overview.session!, 800000),
  );
  assert.equal(closeSummary.expectedCashCents, overview.summary.expectedCashCents);
  assert.equal(closeSummary.differenceCents, 0);

  // Parser de servidor consistente para "36.000" tecleado o input limpio:
  assert.equal(parseMoneyCents('36.000'), 3600000);
  assert.equal(parseMoneyCents('36000'), 3600000);
  assert.equal(parseMoneyCents('1.500,50'), 150050);
});

test('requiere caja abierta: sin sesión abierta no se puede cobrar y solo puede haber una abierta por comercio', async () => {
  const { tenantId, userId, productId } = await fixture();

  // La sesión ya está abierta por el fixture: el índice único parcial debe impedir otra.
  await assert.rejects(
    admin.query(
      `INSERT INTO cash_sessions (tenant_id, user_id, opening_amount_cents) VALUES ($1, $2, 0)`,
      [tenantId, userId],
    ),
    /duplicate key|unique/i,
  );

  // Cerrar la única caja abierta: cobrar ahora debe fallar y no dejar venta escrita.
  await admin.query(
    `UPDATE cash_sessions SET closed_at = now(), closing_amount_cents = 0 WHERE tenant_id = $1 AND closed_at IS NULL`,
    [tenantId],
  );
  await assert.rejects(
    registerSale({
      tenantId,
      userId,
      items: [{ productId, quantity: 1 }],
      discountCents: 0,
      method: 'cash',
    }),
    /caja está cerrada/i,
  );
  const salesRes = await admin.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM sales WHERE tenant_id = $1`,
    [tenantId],
  );
  assert.equal(salesRes.rows[0].count, 0);
});

test('dos usuarios pueden vender en la misma caja abierta y cada venta guarda su cajero', async () => {
  const { tenantId, userId, productId, cashSessionId } = await fixture();
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const user2Res = await admin.query<{ id: string }>(
    `INSERT INTO users (google_sub, email, name) VALUES ($1, $2, $3) RETURNING id`,
    [`sub2-${suffix}`, `${suffix}-2@fase1.test`, 'Segundo Cajero'],
  );
  const user2Id = user2Res.rows[0].id;
  userIds.push(user2Id);

  const sale1 = await registerSale({
    tenantId,
    userId,
    items: [{ productId, quantity: 1 }],
    discountCents: 0,
    method: 'cash',
  });
  const sale2 = await registerSale({
    tenantId,
    userId: user2Id,
    items: [{ productId, quantity: 1 }],
    discountCents: 0,
    method: 'cash',
  });

  assert.equal(sale1.cashSessionId, cashSessionId);
  assert.equal(sale2.cashSessionId, cashSessionId);
  assert.notEqual(sale1.userId, sale2.userId);
  assert.equal(sale1.userId, userId);
  assert.equal(sale2.userId, user2Id);

  const overview = await getOpenSessionOverview(tenantId);
  assert.equal(overview.summary?.cashSoldCents, 300000);
  assert.equal(overview.byMethod.find((row) => row.method === 'cash')?.count, 2);
});
