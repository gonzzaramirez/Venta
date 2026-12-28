import { and, eq, isNull, sql } from 'drizzle-orm';
import { withTenant } from '@/db';
import { auditLog, cashMovements, expenses } from '@/db/schema';
import { lockOpenCashSessionInTx, revertCashMovementsByIdsInTx } from '@/lib/cash';
import { argentinaDateKey, formatDateNumeric } from '@/lib/format';
import { fitsIntegerCents } from '@/lib/money-validation';
import { isPaymentMethod, type PaymentMethod } from '@/lib/sales-validation';
import { normalizeTimezone, zonedLocalDateTimeToUtc } from '@/lib/timezone';

export const EXPENSE_CATEGORIES = [
  'alquiler',
  'servicios',
  'proveedores',
  'impuestos',
  'sueldos',
  'mantenimiento',
  'otros',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function readExpenseCategory(raw: unknown): ExpenseCategory {
  const value = String(raw ?? 'otros');
  return (EXPENSE_CATEGORIES as readonly string[]).includes(value)
    ? (value as ExpenseCategory)
    : 'otros';
}

export async function createExpenseRecord(input: {
  tenantId: string;
  userId: string;
  timezone: string;
  category: string;
  description: string;
  amountCents: number;
  paymentMethod: string;
  deductFromCash: boolean;
  notes?: string | null;
  spentAtRaw?: string | null;
  now?: Date;
}) {
  const { tenantId, userId } = input;
  const tz = normalizeTimezone(input.timezone);
  const description = String(input.description ?? '').trim().slice(0, 180);
  if (!description) throw new Error('Indicá una descripción para el gasto');

  const amountCents = Math.round(Number(input.amountCents));
  if (!Number.isFinite(amountCents) || amountCents <= 0) {
    throw new Error('El monto del gasto debe ser mayor a cero');
  }
  if (!fitsIntegerCents(amountCents)) {
    throw new Error('El monto del gasto es demasiado alto. Revisá la cantidad de ceros.');
  }

  const paymentMethod: PaymentMethod = isPaymentMethod(input.paymentMethod)
    ? input.paymentMethod
    : 'cash';
  const deductFromCash = Boolean(input.deductFromCash) && paymentMethod === 'cash';
  const category = readExpenseCategory(input.category);
  const notes = String(input.notes ?? '').trim().slice(0, 240) || null;
  const rawSpentAt = String(input.spentAtRaw ?? '').trim();
  const now = input.now ?? new Date();

  return withTenant(tenantId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId}))`);

    let linkedSessionId: string | null = null;
    let spentAt: Date;

    if (deductFromCash) {
      const openSession = await lockOpenCashSessionInTx(tx, tenantId);
      if (!openSession) {
        throw new Error(
          'No hay una caja abierta para descontar el gasto. Abrí la caja o desmarcá "Descontar de la caja abierta".',
        );
      }

      const todayKey = argentinaDateKey(now, tz);
      const openedKey = argentinaDateKey(openSession.openedAt, tz);

      if (rawSpentAt) {
        // Valida formato YYYY-MM-DD y que la fecha exista en el calendario.
        const noonCandidate = zonedLocalDateTimeToUtc(rawSpentAt, 12, 0, tz);
        if (rawSpentAt > todayKey) {
          throw new Error(
            `La fecha del gasto (${formatDateNumeric(noonCandidate, tz)}) es posterior a hoy y no puede descontarse de la caja abierta.`,
          );
        }
        if (rawSpentAt < openedKey) {
          throw new Error(
            `La fecha del gasto (${formatDateNumeric(noonCandidate, tz)}) es anterior a la apertura de la caja actual (${formatDateNumeric(openSession.openedAt, tz)}). Poné la fecha de hoy o desmarcá "Descontar de la caja abierta".`,
          );
        }
        spentAt =
          rawSpentAt === todayKey
            ? now
            : new Date(Math.max(noonCandidate.getTime(), openSession.openedAt.getTime()));
      } else {
        spentAt = new Date(Math.max(now.getTime(), openSession.openedAt.getTime()));
      }
      linkedSessionId = openSession.id;
    } else {
      spentAt = rawSpentAt ? zonedLocalDateTimeToUtc(rawSpentAt, 12, 0, tz) : now;
    }

    const [created] = await tx
      .insert(expenses)
      .values({
        tenantId,
        userId,
        cashSessionId: linkedSessionId,
        category,
        description,
        amountCents,
        paymentMethod,
        spentAt,
        notes,
      })
      .returning({ id: expenses.id });

    if (linkedSessionId) {
      await tx.insert(cashMovements).values({
        tenantId,
        cashSessionId: linkedSessionId,
        userId,
        type: 'out',
        amountCents,
        reason: `Gasto: ${description}`,
        expenseId: created.id,
      });
    }

    await tx.insert(auditLog).values({
      tenantId,
      userId,
      action: 'expense.created',
      entity: 'expense',
      entityId: created.id,
      metadata: {
        category,
        description,
        amountCents,
        paymentMethod,
        cashSessionId: linkedSessionId,
        deductedFromCash: Boolean(linkedSessionId),
      },
    });

    return { id: created.id, cashSessionId: linkedSessionId, spentAt, amountCents };
  });
}

export async function deleteExpenseRecord(input: {
  tenantId: string;
  userId: string;
  expenseId: string;
}) {
  const { tenantId, userId, expenseId } = input;
  if (!expenseId || !UUID_REGEX.test(expenseId)) {
    throw new Error('El identificador del gasto no es válido.');
  }

  return withTenant(tenantId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId}))`);

    const [existing] = await tx
      .select({
        id: expenses.id,
        description: expenses.description,
        amountCents: expenses.amountCents,
        paymentMethod: expenses.paymentMethod,
        cashSessionId: expenses.cashSessionId,
      })
      .from(expenses)
      .where(and(eq(expenses.id, expenseId), eq(expenses.tenantId, tenantId)))
      .for('update')
      .limit(1);
    if (!existing) throw new Error('Gasto no encontrado o ya eliminado.');

    const linkedMovements = await tx
      .select({ id: cashMovements.id })
      .from(cashMovements)
      .where(
        and(
          eq(cashMovements.tenantId, tenantId),
          eq(cashMovements.expenseId, existing.id),
        ),
      );

    let movementIds = linkedMovements.map((m) => m.id);

    // Fallback defensivo para movimientos viejos sin expense_id (si no hubo match directo).
    if (movementIds.length === 0 && existing.cashSessionId) {
      const legacy = await tx
        .select({ id: cashMovements.id })
        .from(cashMovements)
        .where(
          and(
            eq(cashMovements.tenantId, tenantId),
            eq(cashMovements.cashSessionId, existing.cashSessionId),
            eq(cashMovements.type, 'out'),
            eq(cashMovements.amountCents, existing.amountCents),
            eq(cashMovements.reason, `Gasto: ${existing.description}`),
            isNull(cashMovements.expenseId),
          ),
        )
        .limit(1);
      movementIds = legacy.map((m) => m.id);
    }

    const reverted = await revertCashMovementsByIdsInTx(tx, tenantId, movementIds);

    await tx
      .delete(expenses)
      .where(and(eq(expenses.id, existing.id), eq(expenses.tenantId, tenantId)));

    await tx.insert(auditLog).values({
      tenantId,
      userId,
      action: 'expense.deleted',
      entity: 'expense',
      entityId: existing.id,
      metadata: {
        description: existing.description,
        amountCents: existing.amountCents,
        paymentMethod: existing.paymentMethod,
        cashSessionId: existing.cashSessionId,
        revertedCashCents: reverted.revertedOutCents,
        removedMovements: reverted.removedCount,
      },
    });

    return {
      description: existing.description,
      amountCents: existing.amountCents,
      revertedCashCents: reverted.revertedOutCents,
    };
  });
}
