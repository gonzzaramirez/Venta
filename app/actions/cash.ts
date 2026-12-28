'use server';

import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { withTenant } from '@/db';
import { auditLog, cashMovements, cashSessions, mpConnections, users } from '@/db/schema';
import { computeCloseSummaryInTx } from '@/lib/cash';
import { requireActionContext } from '@/lib/auth-context';
import { reconcileCashSessionWithMp } from '@/lib/mercadopago';
import { formatARS } from '@/lib/format';
import { hasPermission } from '@/lib/permissions';
import { userFacingErrorMessage } from '@/lib/error-message';
import { isRedirectError } from '@/lib/router-errors';
import type { ActionResult } from '@/lib/action-result';
import { fitsIntegerCents, parseMoneyCents } from '@/lib/money-validation';

function revalidateCashSurfaces() {
  revalidatePath('/caja');
  revalidatePath('/ventas');
  revalidatePath('/ventas/kiosco');
  revalidatePath('/');
  revalidatePath('/', 'layout');
}

function toCents(value: FormDataEntryValue | null, options: { requirePositive?: boolean } = {}) {
  return parseMoneyCents(value, options);
}

export async function openCashSession(formData: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireActionContext('cash:operate');
    const tenantId = ctx.tenantId;
    const openingAmountCents = toCents(formData.get('openingAmount'));

    await withTenant(tenantId, async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId}))`);

      const [open] = await tx
        .select({
          id: cashSessions.id,
          actorName: users.name,
          actorEmail: users.email,
        })
        .from(cashSessions)
        .leftJoin(users, eq(cashSessions.userId, users.id))
        .where(and(eq(cashSessions.tenantId, tenantId), isNull(cashSessions.closedAt)))
        .orderBy(desc(cashSessions.openedAt))
        .limit(1);
      if (open) {
        throw new Error(
          `Ya hay una caja abierta por ${open.actorName ?? open.actorEmail ?? 'otro usuario'}. Cerrala antes de abrir otra.`,
        );
      }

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

    revalidateCashSurfaces();
    return {
      ok: true,
      title: 'Caja abierta',
      description: `Fondo inicial: ${formatARS(openingAmountCents)}`,
    };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    return {
      ok: false,
      title: 'No se pudo abrir la caja',
      description:
        code === '23505'
          ? 'Ya hay una caja abierta en este comercio. Recargá la página.'
          : userFacingErrorMessage(error, 'Revisá el monto inicial e intentá de nuevo.'),
    };
  }
}

/**
 * Registra un retiro (`out`) o ingreso (`in`) de efectivo en la caja abierta.
 * No redirige para poder usarse tanto en /caja como desde un modal en Ventas sin perder el carrito.
 */
export async function recordCashMovement(formData: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireActionContext('cash:operate');
    const tenantId = ctx.tenantId;
    const rawType = String(formData.get('type') ?? 'out');
    const type = rawType === 'in' ? 'in' : 'out';
    const amountCents = toCents(formData.get('amount'), { requirePositive: true });
    const reason = String(formData.get('reason') ?? '').trim().slice(0, 240);
    if (!reason) throw new Error('Indicá el motivo del movimiento');

    await withTenant(tenantId, async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId}))`);
      const [session] = await tx
        .select({ id: cashSessions.id })
        .from(cashSessions)
        .where(and(eq(cashSessions.tenantId, tenantId), isNull(cashSessions.closedAt)))
        .orderBy(desc(cashSessions.openedAt))
        .for('update')
        .limit(1);
      if (!session) throw new Error('No hay una caja abierta. Abrí caja antes de cargar retiros o ingresos.');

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

    revalidateCashSurfaces();
    return {
      ok: true,
      title: type === 'out' ? 'Retiro registrado' : 'Ingreso registrado',
      description: `${formatARS(amountCents)} · ${reason}`,
    };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {
      ok: false,
      title: 'No se pudo registrar el movimiento',
      description: userFacingErrorMessage(
        error,
        'Revisá el monto y el motivo, o que haya una caja abierta.',
      ),
    };
  }
}

export async function closeCashSession(formData: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireActionContext('cash:operate');
    const tenantId = ctx.tenantId;
    const closingAmountCents = toCents(formData.get('closingAmount'));
    const notes = String(formData.get('notes') ?? '').trim() || null;
    const blindClose = !hasPermission(ctx.role, 'cash:view_expected');

    let closedSessionId: string | null = null;
    let closeSummary: { expectedCents: number; differenceCents: number } | null = null;

    await withTenant(tenantId, async (tx) => {
      // Mismo lock que registerSale: serializa ventas concurrentes contra el cierre.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId}))`);

      const [session] = await tx
        .select()
        .from(cashSessions)
        .where(and(eq(cashSessions.tenantId, tenantId), isNull(cashSessions.closedAt)))
        .orderBy(desc(cashSessions.openedAt))
        .for('update')
        .limit(1);
      if (!session) throw new Error('No hay una caja abierta para cerrar.');
      closedSessionId = session.id;

      const closedAt = new Date();

      // Ventas vinculadas por cash_session_id: todas las que obtuvieron el lock compartido
      // antes de este cierre ya están incluidas; ninguna venta nueva puede entrar al turno.
      const summary = await computeCloseSummaryInTx(tx, tenantId, session, closingAmountCents);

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
          closedByUserId: ctx.user.id,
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

      closeSummary = {
        expectedCents: summary.expectedCashCents,
        differenceCents: summary.differenceCents ?? 0,
      };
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

    revalidateCashSurfaces();
    const summary = closeSummary as { expectedCents: number; differenceCents: number } | null;
    return {
      ok: true,
      title: 'Caja cerrada',
      description:
        blindClose
          ? 'El cierre quedó registrado. La diferencia se revisa del lado de supervisión.'
          : summary
            ? `Esperado ${formatARS(summary.expectedCents)} · Diferencia ${formatARS(summary.differenceCents)}`
            : undefined,
    };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {
      ok: false,
      title: 'No se pudo cerrar la caja',
      description: userFacingErrorMessage(
        error,
        'Revisá el monto contado e intentá de nuevo.',
      ),
    };
  }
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
