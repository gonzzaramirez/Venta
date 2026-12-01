'use server';

import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { db, withTenant } from '@/db';
import { invitations, memberships, tenants } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';

function slugify(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
}

export async function createTenant(formData: FormData) {
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (ctx.tenantId) redirect('/onboarding');

  const name = String(formData.get('name') ?? '').trim();
  const address = String(formData.get('address') ?? '').trim();
  const cuit = String(formData.get('cuit') ?? '').trim();
  if (!name) throw new Error('El nombre del comercio es obligatorio');

  const slug = `${slugify(name) || 'comercio'}-${randomBytes(3).toString('hex')}`;
  const [tenant] = await db
    .insert(tenants)
    .values({ name, address: address || null, cuit: cuit || null, slug, onboardingStep: 'branding' })
    .returning();

  await db.insert(memberships).values({ tenantId: tenant.id, userId: ctx.user.id, role: 'owner' });
  redirect('/onboarding');
}

export async function saveBranding(formData: FormData) {
  const ctx = await getAuthContext();
  if (!ctx?.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;

  const logoUrl = String(formData.get('logoUrl') ?? '').trim();
  const imageUrl = String(formData.get('imageUrl') ?? '').trim();
  await db
    .update(tenants)
    .set({ logoUrl: logoUrl || null, imageUrl: imageUrl || null, onboardingStep: 'employees' })
    .where(eq(tenants.id, tenantId));
  redirect('/onboarding');
}

export async function inviteEmployee(formData: FormData) {
  const ctx = await getAuthContext();
  if (!ctx?.tenantId) redirect('/onboarding');

  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const role = String(formData.get('role') ?? 'employee') === 'admin' ? 'admin' : 'employee';
  if (!email.includes('@')) throw new Error('Ingresá un email válido');
  const tenantId = ctx.tenantId;

  await withTenant(tenantId, (tx) =>
    tx.insert(invitations).values({ tenantId, email, role }),
  );
  redirect(String(formData.get('returnTo') ?? '') === '/empleados' ? '/empleados' : '/onboarding');
}

export async function finishEmployees() {
  const ctx = await getAuthContext();
  if (!ctx?.tenantId) redirect('/onboarding');
  await db
    .update(tenants)
    .set({ onboardingStep: 'products' })
    .where(eq(tenants.id, ctx.tenantId));
  redirect('/onboarding');
}
