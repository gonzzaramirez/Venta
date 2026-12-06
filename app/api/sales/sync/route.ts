import { revalidatePath } from 'next/cache';
import { connection, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth-context';
import { hasPermission } from '@/lib/permissions';
import { registerSale, type CartItem, type PaymentMethod } from '@/lib/sales';
import { isPaymentMethod } from '@/lib/sales-validation';

type OfflineSalePayload = {
  clientSaleId: string;
  items: CartItem[];
  method: PaymentMethod;
  discountCents: number;
  cashReceivedCents?: number | null;
};

export async function POST(request: Request) {
  await connection();
  const ctx = await getAuthContext();
  if (!ctx || !ctx.tenantId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }
  if (!hasPermission(ctx.role, 'sales:create')) {
    return NextResponse.json({ error: 'Sin permisos para registrar ventas' }, { status: 403 });
  }

  let body: { sales?: OfflineSalePayload[] };
  try {
    body = (await request.json()) as { sales?: OfflineSalePayload[] };
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const queue = Array.isArray(body.sales) ? body.sales.slice(0, 50) : [];
  if (queue.length === 0) {
    return NextResponse.json({ results: [] });
  }

  const results: Array<{
    clientSaleId: string;
    ok: boolean;
    saleId?: string;
    saleNumber?: number;
    error?: string;
  }> = [];

  for (const item of queue) {
    const clientSaleId = String(item?.clientSaleId ?? '').trim();
    if (!clientSaleId) {
      results.push({ clientSaleId: '', ok: false, error: 'Falta clientSaleId' });
      continue;
    }

    const method = isPaymentMethod(String(item.method)) ? item.method : 'cash';
    try {
      const sale = await registerSale({
        tenantId: ctx.tenantId,
        userId: ctx.user.id,
        items: item.items,
        method,
        discountCents: Math.max(0, Math.round(Number(item.discountCents ?? 0))),
        cashReceivedCents: item.cashReceivedCents ?? null,
        clientSaleId,
      });
      results.push({
        clientSaleId,
        ok: true,
        saleId: sale.id,
        saleNumber: sale.number,
      });
    } catch (error) {
      results.push({
        clientSaleId,
        ok: false,
        error: error instanceof Error ? error.message : 'Error al sincronizar venta',
      });
    }
  }

  if (results.some((r) => r.ok)) {
    revalidatePath('/');
    revalidatePath('/productos');
    revalidatePath('/ventas');
    revalidatePath('/ventas/historial');
    revalidatePath('/caja');
    revalidatePath('/actividad');
    revalidatePath('/reportes');
  }

  return NextResponse.json({ results });
}
