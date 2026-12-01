'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getAuthContext } from '@/lib/auth-context';
import { registerSale, type CartItem, type PaymentMethod } from '@/lib/sales';

const PAYMENT_METHODS: PaymentMethod[] = ['cash', 'debit', 'credit', 'transfer', 'mercadopago', 'other'];

export async function createSale(formData: FormData) {
  const result = await registerFromForm(formData);
  revalidatePath('/productos');
  revalidatePath('/ventas');
  redirect(`/ventas?sold=${result.number}`);
}

/**
 * Cobra sin salir del mostrador: devuelve el número y el total para que el POS
 * encadene la próxima venta sin recargar la página.
 */
export async function createSaleInline(formData: FormData) {
  const result = await registerFromForm(formData);
  revalidatePath('/productos');
  revalidatePath('/ventas');
  revalidatePath('/');
  return result;
}

async function registerFromForm(formData: FormData) {
  const ctx = await getAuthContext();
  if (!ctx?.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;

  let cart: CartItem[] = [];
  try {
    cart = JSON.parse(String(formData.get('items') ?? '[]')) as CartItem[];
  } catch {
    throw new Error('Carrito inválido');
  }
  if (!Array.isArray(cart) || cart.length === 0) throw new Error('El carrito está vacío');

  const method = String(formData.get('method') ?? 'cash') as PaymentMethod;
  if (!PAYMENT_METHODS.includes(method)) throw new Error('Método de pago inválido');
  const discountCents = Math.max(0, Math.round(Number(formData.get('discount') ?? 0) * 100));

  const sale = await registerSale({ tenantId, userId: ctx.user.id, items: cart, method, discountCents });
  return { number: sale.number, totalCents: sale.totalCents };
}
