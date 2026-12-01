'use server';

import { eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { tenants } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';
import type { ActionResult } from '@/lib/action-result';

export async function finishOnboarding(): Promise<ActionResult> {
  const ctx = await getAuthContext();
  if (!ctx?.tenantId) redirect('/onboarding');
  await db
    .update(tenants)
    .set({ onboardingStep: 'done', onboardingCompletedAt: new Date() })
    .where(eq(tenants.id, ctx.tenantId));
  return { ok: true, title: 'Configuración lista', description: 'Ya podés vender desde el mostrador.' };
}
