import 'dotenv/config';
import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { eq } from 'drizzle-orm';
import { Client } from 'pg';
import { withTenant } from '../db';
import { auditLog, cashMovements, expenses } from '../db/schema';
import {
  computeCloseSummaryInTx,
  getOpenSessionOverview,
  movementsInSession,
} from '../lib/cash';
import { createExpenseRecord, deleteExpenseRecord } from '../lib/expenses';
import { shiftDateKey, argentinaDateKey } from '../lib/format';
import { zonedLocalDateTimeToUtc } from '../lib/timezone';

const TZ = 'America/Argentina/Buenos_Aires';

let admin: Client;
const tenantIds: string[] = [];
const userIds: string[] = [];

before(async () => {
  const directUrl = process.env.DIRECT_URL;
  if (!directUrl) throw new Error('DIRECT_URL requerida para tests A7');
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

async function fixture(options: { openingAmountCents?: number | null; openedAt?: Date } = {}) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const tenantRes = await admin.query<{ id: string }>(
    `INSERT INTO tenants (slug, name) VALUES ($1, $2) RETURNING id`,
    [`a7-${suffix}`, 'Kiosco Test A7'],
  );
  const tenantId = tenantRes.rows[0].id;
  tenantIds.push(tenantId);

  const userRes = await admin.query<{ id: string }>(
    `INSERT INTO users (google_sub, email, name) VALUES ($1, $2, $3) RETURNING id`,
    [`sub-a7-${suffix}`, `${suffix}@a7.test`, 'Encargado A7'],
  );
  const userId = userRes.rows[0].id;
  userIds.push(userId);

  let cashSessionId: string | null = null;
  if (options.openingAmountCents !== null) {
    const openedAt = options.openedAt ?? new Date(Date.now() - 60_000);
    const sessionRes = await admin.query<{ id: string }>(
      `INSERT INTO cash_sessions (tenant_id, user_id, opening_amount_cents, opened_at)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [tenantId, userId, options.openingAmountCents ?? 100_000, openedAt],
    );
    cashSessionId = sessionRes.rows[0].id;
  }

  return { tenantId, userId, cashSessionId: cashSessionId! };
}

test('eliminar gasto en efectivo revierte su movimiento de caja sin tocar retiros/ingresos manuales', async () => {
  const { tenantId, userId } = await fixture({ openingAmountCents: 100_000 });

  const created = await createExpenseRecord({
    tenantId,
    userId,
    timezone: TZ,
    category: 'servicios',
    description: 'Boleta de luz',
    amountCents: 25_000,
    paymentMethod: 'cash',
    deductFromCash: true,
  });
  assert.equal(created.cashSessionId !== null, true);

  const [mov] = await withTenant(tenantId, (tx) =>
    tx.select().from(cashMovements).where(eq(cashMovements.tenantId, tenantId)),
  );
  assert.equal(mov.expenseId, created.id, 'cash_movements guarda expense_id');

  // Ingreso manual ajeno al gasto: no debe tocarse al borrar el gasto.
  await admin.query(
    `INSERT INTO cash_movements (tenant_id, cash_session_id, user_id, type, amount_cents, reason)
     VALUES ($1, $2, $3, 'in', 10000, 'Cambio de denominación')`,
    [tenantId, created.cashSessionId, userId],
  );

  const beforeDelete = await getOpenSessionOverview(tenantId);
  assert.equal(beforeDelete.summary?.expectedCashCents, 85_000); // 100k - 25k + 10k

  const deleted = await deleteExpenseRecord({ tenantId, userId, expenseId: created.id });
  assert.equal(deleted.revertedCashCents, 25_000);

  const afterDelete = await getOpenSessionOverview(tenantId);
  assert.equal(afterDelete.summary?.expectedCashCents, 110_000); // 100k + 10k sin el gasto
  assert.equal(afterDelete.summary?.cashOutCents, 0);
  assert.equal(afterDelete.movements.length, 1);
  assert.equal(afterDelete.movements[0].reason, 'Cambio de denominación');

  const remainingExpenses = await withTenant(tenantId, (tx) =>
    tx.select().from(expenses).where(eq(expenses.tenantId, tenantId)),
  );
  assert.equal(remainingExpenses.length, 0);

  const logs = await withTenant(tenantId, (tx) =>
    tx.select().from(auditLog).where(eq(auditLog.action, 'expense.deleted')),
  );
  assert.equal(logs.length, 1);
  assert.equal((logs[0].metadata as { revertedCashCents: number }).revertedCashCents, 25_000);

  await assert.rejects(
    deleteExpenseRecord({ tenantId, userId, expenseId: created.id }),
    /ya eliminado/,
  );
});

test('deductFromCash sin caja abierta rechaza el gasto (no lo guarda silenciosamente)', async () => {
  const { tenantId, userId } = await fixture({ openingAmountCents: null });

  await assert.rejects(
    createExpenseRecord({
      tenantId,
      userId,
      timezone: TZ,
      category: 'proveedores',
      description: 'Flete sin caja',
      amountCents: 15_000,
      paymentMethod: 'cash',
      deductFromCash: true,
    }),
    /No hay una caja abierta/,
  );

  const allExpenses = await withTenant(tenantId, (tx) =>
    tx.select().from(expenses).where(eq(expenses.tenantId, tenantId)),
  );
  assert.equal(allExpenses.length, 0, 'no quedó ningún gasto huérfano guardado');

  // Sin deductFromCash el gasto en efectivo se registra como gasto operativo sin tocar caja.
  const saved = await createExpenseRecord({
    tenantId,
    userId,
    timezone: TZ,
    category: 'proveedores',
    description: 'Flete pagado de otro bolsillo',
    amountCents: 15_000,
    paymentMethod: 'cash',
    deductFromCash: false,
  });
  assert.equal(saved.cashSessionId, null);
});

test('deductFromCash rechaza gastos con fecha anterior al turno o futura y ubica la de hoy dentro del turno', async () => {
  const todayKey = argentinaDateKey(new Date(), TZ);
  const yesterdayKey = shiftDateKey(todayKey, -1);
  const tomorrowKey = shiftDateKey(todayKey, 1);

  // Turno abierto hoy a las 09:00 ART.
  const openedAt = zonedLocalDateTimeToUtc(todayKey, 9, 0, TZ);
  const now = zonedLocalDateTimeToUtc(todayKey, 15, 30, TZ);
  const { tenantId, userId, cashSessionId } = await fixture({
    openingAmountCents: 50_000,
    openedAt,
  });

  await assert.rejects(
    createExpenseRecord({
      tenantId,
      userId,
      timezone: TZ,
      category: 'otros',
      description: 'Gasto de ayer',
      amountCents: 5_000,
      paymentMethod: 'cash',
      deductFromCash: true,
      spentAtRaw: yesterdayKey,
      now,
    }),
    /anterior a la apertura de la caja actual/,
  );

  await assert.rejects(
    createExpenseRecord({
      tenantId,
      userId,
      timezone: TZ,
      category: 'otros',
      description: 'Gasto futuro',
      amountCents: 5_000,
      paymentMethod: 'cash',
      deductFromCash: true,
      spentAtRaw: tomorrowKey,
      now,
    }),
    /posterior a hoy/,
  );

  await assert.rejects(
    createExpenseRecord({
      tenantId,
      userId,
      timezone: TZ,
      category: 'otros',
      description: 'Fecha inexistente',
      amountCents: 5_000,
      paymentMethod: 'cash',
      deductFromCash: true,
      spentAtRaw: '2026-02-31',
      now,
    }),
    /no existe en el calendario|no tiene un formato/,
  );

  const created = await createExpenseRecord({
    tenantId,
    userId,
    timezone: TZ,
    category: 'otros',
    description: 'Gasto de hoy',
    amountCents: 5_000,
    paymentMethod: 'cash',
    deductFromCash: true,
    spentAtRaw: todayKey,
    now,
  });
  assert.equal(created.cashSessionId, cashSessionId);
  assert.equal(created.spentAt.toISOString(), now.toISOString(), 'usa hora real del momento');
});

test('deductFromCash en medio no efectivo no descuenta caja aunque venga marcado', async () => {
  const { tenantId, userId } = await fixture({ openingAmountCents: 40_000 });
  const created = await createExpenseRecord({
    tenantId,
    userId,
    timezone: TZ,
    category: 'servicios',
    description: 'Internet por transferencia',
    amountCents: 12_000,
    paymentMethod: 'transfer',
    deductFromCash: true,
  });
  assert.equal(created.cashSessionId, null);
  const overview = await getOpenSessionOverview(tenantId);
  assert.equal(overview.summary?.expectedCashCents, 40_000);
});

test('revertir un gasto de un turno ya cerrado deja consistente expectedCash y diferencia persistidos', async () => {
  const { tenantId, userId, cashSessionId } = await fixture({ openingAmountCents: 100_000 });

  const created = await createExpenseRecord({
    tenantId,
    userId,
    timezone: TZ,
    category: 'otros',
    description: 'Gasto turno cerrado',
    amountCents: 20_000,
    paymentMethod: 'cash',
    deductFromCash: true,
  });

  // Cerrar turno: contado = esperado (80.000) -> diferencia 0 al cierre.
  await admin.query(
    `UPDATE cash_sessions SET closed_at = now(), closing_amount_cents = 80000, expected_cash_cents = 80000, difference_cents = 0 WHERE id = $1`,
    [cashSessionId],
  );

  await deleteExpenseRecord({ tenantId, userId, expenseId: created.id });

  const res = await admin.query<{
    expected: number;
    closing: number;
    difference: number;
  }>(
    `SELECT expected_cash_cents as expected, closing_amount_cents as closing, difference_cents as difference FROM cash_sessions WHERE id = $1`,
    [cashSessionId],
  );
  assert.equal(res.rows[0].expected, 100_000);
  assert.equal(res.rows[0].closing, 80_000);
  assert.equal(res.rows[0].difference, -20_000);

  const movements = await movementsInSession(tenantId, cashSessionId);
  assert.equal(movements.length, 0);

  // computeCloseSummaryInTx coincide con lo persistido.
  await withTenant(tenantId, async (tx) => {
    const summary = await computeCloseSummaryInTx(
      tx,
      tenantId,
      { id: cashSessionId, openingAmountCents: 100_000 },
      80_000,
    );
    assert.equal(summary.expectedCashCents, res.rows[0].expected);
    assert.equal(summary.differenceCents, res.rows[0].difference);
  });
});
