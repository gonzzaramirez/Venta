'use server';

import { revalidatePath } from 'next/cache';
import { requireActionContext } from '@/lib/auth-context';
import { createExpenseRecord, deleteExpenseRecord, readExpenseCategory } from '@/lib/expenses';
import { userFacingErrorMessage } from '@/lib/error-message';
import { formatARS } from '@/lib/format';
import { parseMoneyCents } from '@/lib/money-validation';
import { isRedirectError } from '@/lib/router-errors';
import type { ActionResult } from '@/lib/action-result';

function revalidateExpenseSurfaces() {
  revalidatePath('/gastos');
  revalidatePath('/caja');
  revalidatePath('/reportes');
  revalidatePath('/actividad');
  // Actualiza el efectivo esperado mostrado en Topbar/Sidebar en la misma respuesta.
  revalidatePath('/', 'layout');
}

export async function createExpense(formData: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireActionContext('reports:view');
    const paymentMethod = String(formData.get('paymentMethod') ?? 'cash');
    const deductFromCash = formData.get('deductFromCash') === 'on' && paymentMethod === 'cash';
    const amountCents = parseMoneyCents(formData.get('amount'), {
      label: 'El monto del gasto',
      requirePositive: true,
    });

    const created = await createExpenseRecord({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      timezone: ctx.timezone,
      category: readExpenseCategory(formData.get('category')),
      description: String(formData.get('description') ?? ''),
      amountCents,
      paymentMethod,
      deductFromCash,
      notes: String(formData.get('notes') ?? '') || null,
      spentAtRaw: String(formData.get('spentAt') ?? ''),
    });

    revalidateExpenseSurfaces();
    return {
      ok: true,
      title: 'Gasto registrado',
      description: created.cashSessionId
        ? 'Se descontó automáticamente del efectivo de la caja abierta.'
        : 'Quedó registrado sin modificar el efectivo de caja.',
    };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {
      ok: false,
      title: 'No se pudo registrar el gasto',
      description: userFacingErrorMessage(error, 'Revisá los datos del gasto e intentá de nuevo.'),
    };
  }
}

export async function deleteExpense(formData: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireActionContext('reports:view');
    const id = String(formData.get('id') ?? '').trim();
    if (!id) throw new Error('Gasto inválido');

    const deleted = await deleteExpenseRecord({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      expenseId: id,
    });

    revalidateExpenseSurfaces();
    return {
      ok: true,
      title: 'Gasto eliminado',
      description:
        deleted.revertedCashCents > 0
          ? `Se reintegraron ${formatARS(deleted.revertedCashCents)} al efectivo de la caja.`
          : 'El gasto no descontaba efectivo de caja.',
    };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {
      ok: false,
      title: 'No se pudo eliminar el gasto',
      description: userFacingErrorMessage(error, 'No se pudo eliminar el gasto. Reintentá.'),
    };
  }
}
