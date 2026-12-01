'use server';

import { eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { db, withTenant } from '@/db';
import { products, tenants } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';

function toCents(value: string) {
  const amount = Number(value.replace(',', '.'));
  if (!Number.isFinite(amount) || amount < 0) throw new Error('Precio inválido');
  return Math.round(amount * 100);
}

function toQuantity(value: string) {
  const quantity = Number(value.replace(',', '.'));
  if (!Number.isFinite(quantity) || quantity < 0) throw new Error('Cantidad inválida');
  return String(quantity);
}

export async function createProduct(formData: FormData) {
  const ctx = await getAuthContext();
  if (!ctx?.tenantId) redirect('/onboarding');

  const name = String(formData.get('name') ?? '').trim();
  if (!name) throw new Error('El nombre del producto es obligatorio');

  const barcode = String(formData.get('barcode') ?? '').trim();
  const tenantId = ctx.tenantId;
  await withTenant(tenantId, (tx) =>
    tx.insert(products).values({
      tenantId,
      name,
      barcode: barcode || null,
      purchasePriceCents: toCents(String(formData.get('purchasePrice') ?? '0')),
      salePriceCents: toCents(String(formData.get('salePrice') ?? '0')),
      stockQuantity: toQuantity(String(formData.get('quantity') ?? '0')),
      unit: String(formData.get('unit') ?? 'unit') === 'kg' ? 'kg' : 'unit',
      quickSale: formData.get('quickSale') === 'on',
    }),
  );
  redirect('/productos');
}

export async function finishOnboarding() {
  const ctx = await getAuthContext();
  if (!ctx?.tenantId) redirect('/onboarding');
  await db
    .update(tenants)
    .set({ onboardingStep: 'done', onboardingCompletedAt: new Date() })
    .where(eq(tenants.id, ctx.tenantId));
  redirect('/productos');
}
