'use server';

import { and, desc, eq, isNull } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { withTenant } from '@/db';
import { auditLog, cashMovements, cashSessions, expenses } from '@/db/schema';
import { requireActionContext } from '@/lib/auth-context';
import { isPaymentMethod, type PaymentMethod } from '@/lib/sales-validation';

const EXPENSE_CATEGORIES = [
  'alquiler',
  'servicios',
  'proveedores',
  'impuestos',
  'sueldos',
  'mantenimiento',
  'otros',
] as const;
type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

function readCategory(value: FormDataEntryValue | null): ExpenseCategory {
  const raw = String(value ?? 'otros');
  return (EXPENSE_CATEGORIES as readonly string[]).includes(raw)
    ? (raw as ExpenseCategory)
    : 'otros';
}

export async function createExpense(formData: FormData) {
  const ctx = await requireActionContext('reports:view');
  const tenantId = ctx.tenantId;

  const category = readCategory(formData.get('category'));
  const description = String(formData.get('description') ?? '').trim().slice(0, 180);
  if (!description) throw new Error('Indicá una descripción para el gasto');

  const rawAmount = Number(String(formData.get('amount') ?? '0').replace(',', '.').trim());
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
    throw new Error('El monto del gasto debe ser mayor a cero');
  }
  const amountCents = Math.round(rawAmount * 100);

  const rawMethod = String(formData.get('paymentMethod') ?? 'cash');
  const paymentMethod: PaymentMethod = isPaymentMethod(rawMethod) ? rawMethod : 'cash';
  const deductFromCash = formData.get('deductFromCash') === 'on' && paymentMethod === 'cash';
  const notes = String(formData.get('notes') ?? '').trim().slice(0, 240) || null;
  const rawSpentAt = String(formData.get('spentAt') ?? '').trim();
  const spentAt = rawSpentAt ? new Date(`${rawSpentAt}T12:00:00`) : new Date();

  await withTenant(tenantId, async (tx) => {
    let linkedSessionId: string | null = null;
    if (deductFromCash) {
      const [openSession] = await tx
        .select({ id: cashSessions.id })
        .from(cashSessions)
        .where(and(eq(cashSessions.tenantId, tenantId), isNull(cashSessions.closedAt)))
        .orderBy(desc(cashSessions.openedAt))
        .limit(1);
      if (openSession) {
        linkedSessionId = openSession.id;
      }
    }

    const [created] = await tx
      .insert(expenses)
      .values({
        tenantId,
        userId: ctx.user.id,
        cashSessionId: linkedSessionId,
        category,
        description,
        amountCents,
        paymentMethod,
        spentAt: Number.isNaN(spentAt.getTime()) ? new Date() : spentAt,
        notes,
      })
      .returning({ id: expenses.id });

    if (linkedSessionId) {
      await tx.insert(cashMovements).values({
        tenantId,
        cashSessionId: linkedSessionId,
        userId: ctx.user.id,
        type: 'out',
        amountCents,
        reason: `Gasto: ${description}`,
      });
    }

    await tx.insert(auditLog).values({
      tenantId,
      userId: ctx.user.id,
      action: 'expense.created',
      entity: 'expense',
      entityId: created.id,
      metadata: { category, description, amountCents, paymentMethod, deductedFromCash: Boolean(linkedSessionId) },
    });
  });

  revalidatePath('/gastos');
  revalidatePath('/caja');
  revalidatePath('/reportes');
  revalidatePath('/actividad');
}

export async function deleteExpense(formData: FormData) {
  const ctx = await requireActionContext('reports:view');
  const id = String(formData.get('id') ?? '').trim();
  if (!id) throw new Error('Gasto inválido');

  await withTenant(ctx.tenantId, async (tx) => {
    const [existing] = await tx
      .select({ id: expenses.id, description: expenses.description, amountCents: expenses.amountCents })
      .from(expenses)
      .where(and(eq(expenses.id, id), eq(expenses.tenantId, ctx.tenantId)))
      .limit(1);
    if (!existing) throw new Error('Gasto no encontrado');

    await tx
      .delete(expenses)
      .where(and(eq(expenses.id, id), eq(expenses.tenantId, ctx.tenantId)));

    await tx.insert(auditLog).values({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      action: 'expense.deleted',
      entity: 'expense',
      entityId: id,
      metadata: { description: existing.description, amountCents: existing.amountCents },
    });
  });

  revalidatePath('/gastos');
  revalidatePath('/reportes');
}
