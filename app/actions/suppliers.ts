'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { withTenant } from '@/db';
import { auditLog, suppliers } from '@/db/schema';
import { requireActionContext } from '@/lib/auth-context';

export async function createSupplier(formData: FormData) {
  const ctx = await requireActionContext('suppliers:manage');

  const name = String(formData.get('name') ?? '').trim();
  if (!name) throw new Error('El nombre del proveedor es obligatorio');
  const tenantId = ctx.tenantId;

  await withTenant(tenantId, async (tx) => {
    const [created] = await tx
      .insert(suppliers)
      .values({
        tenantId,
        name: name.slice(0, 120),
        cuit: String(formData.get('cuit') ?? '').trim().slice(0, 20) || null,
        email: String(formData.get('email') ?? '').trim() || null,
        phone: String(formData.get('phone') ?? '').trim() || null,
        notes: String(formData.get('notes') ?? '').trim() || null,
      })
      .returning({ id: suppliers.id });

    await tx.insert(auditLog).values({
      tenantId,
      userId: ctx.user.id,
      action: 'supplier.created',
      entity: 'supplier',
      entityId: created.id,
      metadata: { name },
    });
  });

  revalidatePath('/proveedores');
  revalidatePath('/compras');
  revalidatePath('/precios');
  redirect('/proveedores');
}

export async function updateSupplier(formData: FormData) {
  const ctx = await requireActionContext('suppliers:manage');
  const id = String(formData.get('id') ?? '').trim();
  const name = String(formData.get('name') ?? '').trim();
  if (!id) throw new Error('Proveedor inválido');
  if (!name) throw new Error('El nombre del proveedor es obligatorio');

  await withTenant(ctx.tenantId, async (tx) => {
    const [existing] = await tx
      .select({ id: suppliers.id })
      .from(suppliers)
      .where(and(eq(suppliers.id, id), eq(suppliers.tenantId, ctx.tenantId)))
      .limit(1);
    if (!existing) throw new Error('Proveedor no encontrado');

    await tx
      .update(suppliers)
      .set({
        name: name.slice(0, 120),
        cuit: String(formData.get('cuit') ?? '').trim().slice(0, 20) || null,
        email: String(formData.get('email') ?? '').trim() || null,
        phone: String(formData.get('phone') ?? '').trim() || null,
        notes: String(formData.get('notes') ?? '').trim() || null,
        updatedAt: new Date(),
      })
      .where(and(eq(suppliers.id, id), eq(suppliers.tenantId, ctx.tenantId)));

    await tx.insert(auditLog).values({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      action: 'supplier.updated',
      entity: 'supplier',
      entityId: id,
      metadata: { name },
    });
  });

  revalidatePath('/proveedores');
  revalidatePath('/compras');
  revalidatePath('/precios');
}

export async function deactivateSupplier(formData: FormData) {
  const ctx = await requireActionContext('suppliers:manage');
  const id = String(formData.get('id') ?? '').trim();
  if (!id) throw new Error('Proveedor inválido');

  await withTenant(ctx.tenantId, async (tx) => {
    const [existing] = await tx
      .select({ id: suppliers.id, name: suppliers.name })
      .from(suppliers)
      .where(and(eq(suppliers.id, id), eq(suppliers.tenantId, ctx.tenantId)))
      .limit(1);
    if (!existing) throw new Error('Proveedor no encontrado');

    await tx
      .update(suppliers)
      .set({ active: false, updatedAt: new Date() })
      .where(and(eq(suppliers.id, id), eq(suppliers.tenantId, ctx.tenantId)));

    await tx.insert(auditLog).values({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      action: 'supplier.deactivated',
      entity: 'supplier',
      entityId: id,
      metadata: { name: existing.name },
    });
  });

  revalidatePath('/proveedores');
  revalidatePath('/compras');
  revalidatePath('/precios');
}
