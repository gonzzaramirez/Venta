'use server';

import { and, eq, isNull, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { withTenant } from '@/db';
import { auditLog, cashMovements, cashSessions, mpConnections, salePayments, sales } from '@/db/schema';
import { requireActionContext } from '@/lib/auth-context';
import { summarizeCashSession } from '@/lib/cash-summary';
import { reconcileCashSessionWithMp } from '@/lib/mercadopago';
import { hasPermission } from '@/lib/permissions';
import { fitsIntegerCents, parseMoneyCents } from '@/lib/money-validation';

function toCents(value: FormDataEntryValue | null, options: { requirePositive?: boolean } = {}) {
  return parseMoneyCents(value, options);
}

export async function openCashSession(formData: FormData) {
  const ctx = await requireActionContext('cash:operate');
  const tenantId = ctx.tenantId;
  const openingAmountCents = toCents(formData.get('openingAmount'));

  await withTenant(tenantId, async (tx) => {
    const [open] = await tx
      .select({ id: cashSessions.id })
      .from(cashSessions)
      .where(and(eq(cashSessions.tenantId, tenantId), isNull(cashSessions.closedAt)))
      .limit(1);
    if (open) return;

    const [created] = await tx
      .insert(cashSessions)
      .values({ tenantId, userId: ctx.user.id, openingAmountCents })
      .returning({ id: cashSessions.id });

    await tx.insert(auditLog).values({
      tenantId,
      userId: ctx.user.id,
      action: 'cash.session_opened',
      entity: 'cash_session',
      entityId: created.id,
      metadata: { openingAmountCents },
    });
  });

  revalidatePath('/caja');
  revalidatePath('/');
  redirect('/caja');
}

export async function recordCashMovement(formData: FormData) {
  const ctx = await requireActionContext('cash:operate');
  const tenantId = ctx.tenantId;
  const rawType = String(formData.get('type') ?? 'out');
  const type = rawType === 'in' ? 'in' : 'out';
  const amountCents = toCents(formData.get('amount'), { requirePositive: true });
  const reason = String(formData.get('reason') ?? '').trim().slice(0, 240);
  if (!reason) throw new Error('Indicá el motivo del movimiento');

  await withTenant(tenantId, async (tx) => {
    const [session] = await tx
      .select({ id: cashSessions.id })
      .from(cashSessions)
      .where(and(eq(cashSessions.tenantId, tenantId), isNull(cashSessions.closedAt)))
      .limit(1);
    if (!session) throw new Error('No hay una caja abierta');

    const [created] = await tx
      .insert(cashMovements)
      .values({
        tenantId,
        cashSessionId: session.id,
        userId: ctx.user.id,
        type,
        amountCents,
        reason,
      })
      .returning({ id: cashMovements.id });

    await tx.insert(auditLog).values({
      tenantId,
      userId: ctx.user.id,
      action: 'cash.movement_created',
      entity: 'cash_movement',
      entityId: created.id,
      metadata: { sessionId: session.id, type, amountCents, reason },
    });
  });

  revalidatePath('/caja');
  redirect('/caja');
}

export async function closeCashSession(formData: FormData) {
  const ctx = await requireActionContext('cash:operate');
  const tenantId = ctx.tenantId;
  const closingAmountCents = toCents(formData.get('closingAmount'));
  const notes = String(formData.get('notes') ?? '').trim() || null;
  const blindClose = !hasPermission(ctx.role, 'cash:view_expected');

  let closedSessionId: string | null = null;

  await withTenant(tenantId, async (tx) => {
    const [session] = await tx
      .select()
      .from(cashSessions)
      .where(and(eq(cashSessions.tenantId, tenantId), isNull(cashSessions.closedAt)))
      .for('update')
      .limit(1);
    if (!session) return;
    closedSessionId = session.id;

    const closedAt = new Date();

    const byMethod = await tx
      .select({
        method: salePayments.method,
        totalCents: sql<number>`sum(${salePayments.amountCents})::int`,
        count: sql<number>`count(*)::int`,
      })
      .from(salePayments)
      .innerJoin(sales, eq(salePayments.saleId, sales.id))
      .where(
        and(
          eq(sales.tenantId, tenantId),
          eq(sales.status, 'completed'),
          sql`${sales.soldAt} >= ${session.openedAt}`,
          sql`${sales.soldAt} <= ${closedAt}`,
        ),
      )
      .groupBy(salePayments.method);

    const movements = await tx
      .select({
        type: cashMovements.type,
        amountCents: cashMovements.amountCents,
      })
      .from(cashMovements)
      .where(
        and(
          eq(cashMovements.tenantId, tenantId),
          eq(cashMovements.cashSessionId, session.id),
        ),
      );

    const summary = summarizeCashSession(
      session.openingAmountCents,
      byMethod,
      closingAmountCents,
      movements,
    );

    if (
      !fitsIntegerCents(summary.expectedCashCents) ||
      !fitsIntegerCents(summary.differenceCents ?? 0)
    ) {
      throw new Error(
        'El efectivo de la caja supera el máximo permitido. Registrá los retiros de efectivo antes de cerrar.',
      );
    }

    const autoReconciled = !blindClose && summary.differenceCents === 0;

    await tx
      .update(cashSessions)
      .set({
        closedAt,
        closingAmountCents,
        expectedCashCents: summary.expectedCashCents,
        differenceCents: summary.differenceCents,
        blindClose,
        reconciledByUserId: autoReconciled ? ctx.user.id : null,
        reconciledAt: autoReconciled ? closedAt : null,
        notes,
      })
      .where(and(eq(cashSessions.id, session.id), eq(cashSessions.tenantId, tenantId)));

    await tx.insert(auditLog).values({
      tenantId,
      userId: ctx.user.id,
      action: 'cash.session_closed',
      entity: 'cash_session',
      entityId: session.id,
      metadata: {
        openingAmountCents: session.openingAmountCents,
        expectedCashCents: summary.expectedCashCents,
        closingAmountCents,
        differenceCents: summary.differenceCents,
        blindClose,
      },
    });
  });

  // Trigger Mercado Pago reconciliation automatically if connected (best-effort).
  if (closedSessionId) {
    try {
      const [mp] = await withTenant(tenantId, (tx) =>
        tx
          .select({ active: mpConnections.active })
          .from(mpConnections)
          .where(eq(mpConnections.tenantId, tenantId))
          .limit(1),
      );
      if (mp?.active) {
        await reconcileCashSessionWithMp({ tenantId, sessionId: closedSessionId });
      }
    } catch {
      // Can be retried manually from /caja.
    }
  }

  revalidatePath('/caja');
  revalidatePath('/');
  redirect('/caja');
}

export async function reconcileCashSession(formData: FormData) {
  const ctx = await requireActionContext('cash:reconcile');
  const tenantId = ctx.tenantId;
  const sessionId = String(formData.get('sessionId') ?? '').trim();
  const note = String(formData.get('note') ?? '').trim().slice(0, 240);

  if (!sessionId) throw new Error('Turno de caja inválido');

  await withTenant(tenantId, async (tx) => {
    const [session] = await tx
      .select()
      .from(cashSessions)
      .where(and(eq(cashSessions.id, sessionId), eq(cashSessions.tenantId, tenantId)))
      .limit(1);

    if (!session || !session.closedAt) throw new Error('El turno todavía no fue cerrado');
    if (session.differenceCents && session.differenceCents !== 0 && !note) {
      throw new Error('Indicá un motivo para aprobar una diferencia de caja');
    }

    const now = new Date();
    await tx
      .update(cashSessions)
      .set({
        reconciledByUserId: ctx.user.id,
        reconciledAt: now,
        reconciliationNote: note || 'Conciliado sin observaciones',
      })
      .where(and(eq(cashSessions.id, sessionId), eq(cashSessions.tenantId, tenantId)));

    await tx.insert(auditLog).values({
      tenantId,
      userId: ctx.user.id,
      action: 'cash.session_reconciled',
      entity: 'cash_session',
      entityId: sessionId,
      metadata: {
        differenceCents: session.differenceCents ?? 0,
        note: note || 'Conciliado sin observaciones',
      },
    });
  });

  revalidatePath('/caja');
  revalidatePath(`/caja/${sessionId}/resumen`);
}
