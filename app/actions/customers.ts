'use server';

import { redirect } from 'next/navigation';
import { withTenant } from '@/db';
import { customers } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';

function optional(formData: FormData, key: string) {
  const value = String(formData.get(key) ?? '').trim();
  return value || null;
}

export async function createCustomer(formData: FormData) {
  const ctx = await getAuthContext();
  if (!ctx?.tenantId) redirect('/onboarding');

  const name = String(formData.get('name') ?? '').trim();
  if (!name) throw new Error('El nombre del cliente es obligatorio');

  const tenantId = ctx.tenantId;
  await withTenant(tenantId, (tx) =>
    tx.insert(customers).values({
      tenantId,
      name,
      phone: optional(formData, 'phone'),
      email: optional(formData, 'email'),
      document: optional(formData, 'document'),
      notes: optional(formData, 'notes'),
    }),
  );
  redirect('/clientes');
}
