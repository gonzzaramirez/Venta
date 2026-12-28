'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { withTenant } from '@/db';
import { auditLog, mpConnections, mpReconciliations } from '@/db/schema';
import { requireActionContext } from '@/lib/auth-context';
import { encryptSecret } from '@/lib/crypto';
import { reconcileCashSessionWithMp } from '@/lib/mercadopago';

export async function saveMpConnection(formData: FormData) {
  const ctx = await requireActionContext('integrations:manage');
  const mode = String(formData.get('mode') ?? 'simulation') === 'live' ? 'live' : 'simulation';
  const active = formData.get('active') === 'on';
  const accessToken = String(formData.get('accessToken') ?? '').trim();
  const posExternalId = String(formData.get('posExternalId') ?? '').trim() || null;
  const storeExternalId = String(formData.get('storeExternalId') ?? '').trim() || null;

  await withTenant(ctx.tenantId, async (tx) => {
    const [existing] = await tx
      .select()
      .from(mpConnections)
      .where(eq(mpConnections.tenantId, ctx.tenantId))
      .limit(1);

    const accessTokenEncrypted = accessToken
      ? encryptSecret(accessToken)
      : (existing?.accessTokenEncrypted ?? null);

    if (mode === 'live' && active && !accessTokenEncrypted) {
      throw new Error('Ingresá tu Access Token de Mercado Pago para activar el modo producción.');
    }

    const now = new Date();
    await tx
      .insert(mpConnections)
      .values({
        tenantId: ctx.tenantId,
        mode,
        active,
        accessTokenEncrypted,
        posExternalId,
        storeExternalId,
      })
      .onConflictDoUpdate({
        target: mpConnections.tenantId,
        set: {
          mode,
          active,
          accessTokenEncrypted,
          posExternalId,
          storeExternalId,
          updatedAt: now,
        },
      });

    await tx.insert(auditLog).values({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      action: 'mercadopago.config_updated',
      entity: 'mp_connection',
      entityId: ctx.tenantId,
      metadata: { mode, active, posExternalId, storeExternalId },
    });
  });

  revalidatePath('/integraciones');
  revalidatePath('/caja');
}

export async function runMpReconciliationAction(formData: FormData) {
  const ctx = await requireActionContext('cash:reconcile');
  const sessionId = String(formData.get('sessionId') ?? '').trim();
  if (!sessionId) throw new Error('Turno de caja inválido');

  await reconcileCashSessionWithMp({
    tenantId: ctx.tenantId,
    sessionId,
  });

  revalidatePath('/caja');
  revalidatePath(`/caja/${sessionId}/resumen`);
}

export async function approveMpReconciliationAction(formData: FormData) {
  const ctx = await requireActionContext('cash:reconcile');
  const reconciliationId = String(formData.get('reconciliationId') ?? '').trim();
  const note = String(formData.get('note') ?? '').trim().slice(0, 240);
  if (!reconciliationId) throw new Error('Conciliación inválida');
  if (!note) throw new Error('Indicá el motivo para aprobar la diferencia de Mercado Pago');

  await withTenant(ctx.tenantId, async (tx) => {
    await tx
      .update(mpReconciliations)
      .set({
        status: 'approved',
        approvedByUserId: ctx.user.id,
        approvedAt: new Date(),
        approvalNote: note,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(mpReconciliations.id, reconciliationId),
          eq(mpReconciliations.tenantId, ctx.tenantId),
        ),
      );

    await tx.insert(auditLog).values({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      action: 'mercadopago.reconciliation_approved',
      entity: 'mp_reconciliation',
      entityId: reconciliationId,
      metadata: { note },
    });
  });

  revalidatePath('/caja');
}
