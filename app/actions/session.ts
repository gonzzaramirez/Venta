'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { signOut } from '@/auth';
import { ACTIVE_TENANT_COOKIE, getAuthContext } from '@/lib/auth-context';

export async function signOutAction() {
  const cookieStore = await cookies();
  cookieStore.delete(ACTIVE_TENANT_COOKIE);
  await signOut({ redirectTo: '/login' });
}

export async function switchTenantAction(formData: FormData) {
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');

  const tenantId = String(formData.get('tenantId') ?? '').trim();
  const isMember = ctx.tenants.some((tenant) => tenant.id === tenantId);
  if (!isMember) {
    throw new Error('No pertenecés a ese comercio.');
  }

  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_TENANT_COOKIE, tenantId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && process.env.APP_ENV !== 'development',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  });

  revalidatePath('/', 'layout');
  redirect('/');
}
