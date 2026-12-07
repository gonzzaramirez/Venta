'use server';

import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { withTenant } from '@/db';
import { fiscalConfigs, invoices } from '@/db/schema';
import { issueCreditNoteForInvoice, issueInvoiceForSale } from '@/lib/arca';
import { requireActionContext } from '@/lib/auth-context';
import {
  cancelSale,
  registerSale,
  type CartItem,
  type PaymentMethod,
  type SalePaymentInput,
} from '@/lib/sales';
import { isPaymentMethod } from '@/lib/sales-validation';

export type CreateSaleResult =
  | {
      ok: true;
      saleId: string;
      saleNumber: number;
      totalCents: number;
      changeCents: number;
    }
  | { ok: false; error: string };

export type CancelSaleResult =
  | { ok: true; saleNumber: number }
  | { ok: false; error: string };

function revalidateSalesSurfaces() {
  revalidatePath('/');
  revalidatePath('/productos');
  revalidatePath('/ventas');
  revalidatePath('/ventas/historial');
  revalidatePath('/ventas/kiosco');
  revalidatePath('/caja');
  revalidatePath('/actividad');
  revalidatePath('/reportes');
  revalidatePath('/facturacion');
}

export async function createSale(formData: FormData): Promise<CreateSaleResult> {
  const ctx = await requireActionContext('sales:create');
  const tenantId = ctx.tenantId;

  let cart: CartItem[] = [];
  try {
    cart = JSON.parse(String(formData.get('items') ?? '[]')) as CartItem[];
  } catch {
    return { ok: false, error: 'El carrito tiene un formato inválido.' };
  }
  if (!Array.isArray(cart) || cart.length === 0) {
    return { ok: false, error: 'El carrito está vacío.' };
  }

  let payments: SalePaymentInput[] | undefined;
  const rawPayments = String(formData.get('payments') ?? '').trim();
  if (rawPayments) {
    try {
      const parsed = JSON.parse(rawPayments) as SalePaymentInput[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        payments = parsed;
      }
    } catch {
      return { ok: false, error: 'Los medios de pago tienen un formato inválido.' };
    }
  }

  const rawMethod = String(formData.get('method') ?? 'cash');
  const method: PaymentMethod = isPaymentMethod(rawMethod) ? rawMethod : 'cash';

  const rawDiscount = String(formData.get('discount') ?? '0').replace(',', '.').trim();
  const parsedDiscount = rawDiscount === '' ? 0 : Number(rawDiscount);
  if (!Number.isFinite(parsedDiscount) || parsedDiscount < 0) {
    return { ok: false, error: 'El descuento debe ser un número mayor o igual a cero.' };
  }
  const discountCents = Math.round(parsedDiscount * 100);

  const rawCashReceived = String(formData.get('cashReceived') ?? '').replace(',', '.').trim();
  const parsedCashReceived = rawCashReceived === '' ? null : Number(rawCashReceived);
  if (
    parsedCashReceived !== null &&
    (!Number.isFinite(parsedCashReceived) || parsedCashReceived < 0)
  ) {
    return { ok: false, error: 'El monto recibido en efectivo es inválido.' };
  }
  const cashReceivedCents =
    parsedCashReceived !== null ? Math.round(parsedCashReceived * 100) : null;

  const clientSaleId = String(formData.get('clientSaleId') ?? '').trim() || null;

  try {
    const sale = await registerSale({
      tenantId,
      userId: ctx.user.id,
      items: cart,
      method,
      payments,
      discountCents,
      cashReceivedCents,
      clientSaleId,
    });

    // Optional automatic ARCA invoicing (best-effort; never blocks checkout).
    try {
      const [fiscal] = await withTenant(tenantId, (tx) =>
        tx
          .select({ autoIssueOnSale: fiscalConfigs.autoIssueOnSale })
          .from(fiscalConfigs)
          .where(eq(fiscalConfigs.tenantId, tenantId))
          .limit(1),
      );
      if (fiscal?.autoIssueOnSale) {
        await issueInvoiceForSale({ tenantId, userId: ctx.user.id, saleId: sale.id });
      }
    } catch {
      // Errors are queued or retried manually in /facturacion.
    }

    const cashDueCents = payments
      ? payments.filter((p) => p.method === 'cash').reduce((sum, p) => sum + p.amountCents, 0)
      : method === 'cash'
        ? sale.totalCents
        : 0;
    const changeCents =
      cashReceivedCents !== null && cashDueCents > 0
        ? Math.max(0, cashReceivedCents - cashDueCents)
        : 0;

    revalidateSalesSurfaces();

    return {
      ok: true,
      saleId: sale.id,
      saleNumber: sale.number,
      totalCents: sale.totalCents,
      changeCents,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'No se pudo registrar la venta.';
    return { ok: false, error: message };
  }
}

/**
 * Cobra sin salir del mostrador: devuelve el número y el total para que el POS
 * encadene la próxima venta sin recargar la página.
 */
export async function createSaleInline(formData: FormData) {
  const result = await createSale(formData);
  if (!result.ok) throw new Error(result.error);
  return { number: result.saleNumber, totalCents: result.totalCents };
}

export async function cancelSaleAction(formData: FormData): Promise<CancelSaleResult> {
  const ctx = await requireActionContext('sales:cancel');
  const saleId = String(formData.get('saleId') ?? '').trim();
  const reason = String(formData.get('reason') ?? '').trim();

  if (!saleId) return { ok: false, error: 'Venta inválida.' };
  if (!reason) return { ok: false, error: 'Indicá el motivo de la anulación.' };

  try {
    const result = await cancelSale({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      saleId,
      reason,
    });

    // If the cancelled sale had an issued ARCA invoice, emit its linked Credit Note automatically.
    try {
      const [issuedInvoice] = await withTenant(ctx.tenantId, (tx) =>
        tx
          .select({ id: invoices.id })
          .from(invoices)
          .where(
            and(
              eq(invoices.tenantId, ctx.tenantId),
              eq(invoices.saleId, saleId),
              eq(invoices.status, 'issued'),
              sql`${invoices.creditNoteOfInvoiceId} is null`,
            ),
          )
          .limit(1),
      );
      if (issuedInvoice) {
        await issueCreditNoteForInvoice({
          tenantId: ctx.tenantId,
          userId: ctx.user.id,
          invoiceId: issuedInvoice.id,
          reason,
        });
      }
    } catch {
      // Credit note can be emitted manually from /facturacion if ARCA was unreachable.
    }

    revalidateSalesSurfaces();
    return { ok: true, saleNumber: result.number };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'No se pudo anular la venta.';
    return { ok: false, error: message };
  }
}
