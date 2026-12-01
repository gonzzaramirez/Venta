'use server';

import { redirect } from 'next/navigation';
import { withTenant } from '@/db';
import { suppliers } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';
import type { ActionResult } from '@/lib/action-result';

export async function createSupplier(formData: FormData): Promise<ActionResult> {
  const ctx = await getAuthContext();
  if (!ctx?.tenantId) redirect('/onboarding');

  const name = String(formData.get('name') ?? '').trim();
  if (!name) throw new Error('El nombre del proveedor es obligatorio');
  const tenantId = ctx.tenantId;

  await withTenant(tenantId, (tx) =>
    tx.insert(suppliers).values({
      tenantId,
      name,
      cuit: String(formData.get('cuit') ?? '').trim() || null,
      email: String(formData.get('email') ?? '').trim() || null,
      phone: String(formData.get('phone') ?? '').trim() || null,
    }),
  );

  return { ok: true, title: 'Proveedor agregado', description: `${name} quedó en la lista.` };
}
