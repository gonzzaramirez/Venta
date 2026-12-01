'use server';

import { and, isNull, sql } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { withTenant } from '@/db';
import { cashSessions } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';

function toCents(value: FormDataEntryValue | null) {
  const amount = Number(String(value ?? '0').replace(',', '.'));
  if (!Number.isFinite(amount) || amount < 0) throw new Error('Monto inválido');
  return Math.round(amount * 100);
}

export async function openCashSession(formData: FormData) {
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
    if (open) return;
    await tx.insert(cashSessions).values({ tenantId, userId: ctx.user.id, openingAmountCents });
  });
  redirect('/caja');
}

export async function closeCashSession(formData: FormData) {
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
    if (!session) return;
    await tx
      .update(cashSessions)
      .set({ closedAt: new Date(), closingAmountCents, notes: String(formData.get('notes') ?? '').trim() || null })
      .where(sql`${cashSessions.id} = ${session.id} and ${cashSessions.tenantId} = ${tenantId}`);
  });
  redirect('/caja');
}
