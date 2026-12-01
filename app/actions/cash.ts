'use server';

import { and, isNull, sql } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { withTenant } from '@/db';
import { cashSessions } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';
import type { ActionResult } from '@/lib/action-result';
import { formatARS, centsFromInput } from '@/lib/format';

function toCents(value: FormDataEntryValue | null) {
  const cents = centsFromInput(String(value ?? ''));
  if (!Number.isFinite(cents) || cents < 0) throw new Error('Monto inválido');
  return cents;
}

export async function openCashSession(formData: FormData): Promise<ActionResult> {
  const ctx = await getAuthContext();
  if (!ctx?.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;
  const openingAmountCents = toCents(formData.get('openingAmount'));

  await withTenant(tenantId, async (tx) => {
    const [open] = await tx
      .select({ id: cashSessions.id })
      .from(cashSessions)
      .where(and(sql`${cashSessions.tenantId} = ${tenantId}`, isNull(cashSessions.closedAt)))
      .limit(1);
    if (open) throw new Error('Ya hay una caja abierta');
    await tx.insert(cashSessions).values({ tenantId, userId: ctx.user.id, openingAmountCents });
  });

  return {
    ok: true,
    title: 'Caja abierta',
    description: `Arrancás con ${formatARS(openingAmountCents)} en efectivo.`,
  };
}

export async function closeCashSession(formData: FormData): Promise<ActionResult> {
  const ctx = await getAuthContext();
  if (!ctx?.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;
  const closingAmountCents = toCents(formData.get('closingAmount'));

  await withTenant(tenantId, async (tx) => {
    const [session] = await tx
      .select()
      .from(cashSessions)
      .where(and(sql`${cashSessions.tenantId} = ${tenantId}`, isNull(cashSessions.closedAt)))
      .limit(1);
    if (!session) throw new Error('No hay una caja abierta para cerrar');
    await tx
      .update(cashSessions)
      .set({
        closedAt: new Date(),
        closingAmountCents,
        notes: String(formData.get('notes') ?? '').trim() || null,
      })
      .where(sql`${cashSessions.id} = ${session.id} and ${cashSessions.tenantId} = ${tenantId}`);
  });

  return {
    ok: true,
    title: 'Caja cerrada',
    description: `Contaste ${formatARS(closingAmountCents)}. El cierre quedó en el historial.`,
  };
}
