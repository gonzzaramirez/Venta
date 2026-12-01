'use server';

import { eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { db } from '@/db';
import { tenants } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';

export async function finishOnboarding() {
  const ctx = await getAuthContext();
  if (!ctx?.tenantId) redirect('/onboarding');
  await db
    .update(tenants)
    .set({ onboardingStep: 'done', onboardingCompletedAt: new Date() })
    .where(eq(tenants.id, ctx.tenantId));
  redirect('/productos');
}
