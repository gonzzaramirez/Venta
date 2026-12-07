'use server';

import { eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { tenants } from '@/db/schema';
import { requireActionContext } from '@/lib/auth-context';

export async function finishOnboarding() {
  const ctx = await requireActionContext('catalog:manage');
  await db
    .update(tenants)
    .set({ onboardingStep: 'done', onboardingCompletedAt: new Date() })
    .where(eq(tenants.id, ctx.tenantId));
  return { ok: true, title: 'Configuración lista', description: 'Ya podés vender desde el mostrador.' };
}
