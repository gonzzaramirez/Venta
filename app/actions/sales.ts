'use server';

import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { withTenant } from '@/db';
import { fiscalConfigs, invoices, salePayments } from '@/db/schema';
import { issueCreditNoteForInvoice, issueInvoiceForSale } from '@/lib/arca';
import { requireActionContext } from '@/lib/auth-context';
import { userFacingErrorMessage } from '@/lib/error-message';
import {
  parseInvoiceRecipient,
  type ParsedInvoiceRecipient,
} from '@/lib/invoice-recipient';
import { isRedirectError } from '@/lib/router-errors';
import { parseMoneyCents } from '@/lib/money-validation';
import {
  cancelSale,
  registerSale,
  type CartItem,
  type PaymentMethod,
  type SalePaymentInput,
} from '@/lib/sales';
import { isPaymentMethod } from '@/lib/sales-validation';

export type SaleInvoiceResult =
  | { requested: false }
  | {
      requested: true;
      ok: boolean;
      status: string;
      invoiceId?: string;
      invoiceType?: string;
      pointOfSale?: number;
      number?: number;
      cae?: string | null;
      error?: string | null;
    };

export type CreateSaleResult =
  | {
      ok: true;
      saleId: string;
      saleNumber: number;
      totalCents: number;
      changeCents: number;
      invoice: SaleInvoiceResult;
    }
  | { ok: false; error: string };

export type CancelSaleResult =
  | { ok: true; saleNumber: number }
  | { ok: false; error: string };

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  // Revalida el layout (app) para actualizar el efectivo esperado de Topbar/Sidebar en la misma respuesta.
  revalidatePath('/', 'layout');
}

export async function createSale(formData: FormData): Promise<CreateSaleResult> {
  try {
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
    if (!isPaymentMethod(rawMethod)) {
      return { ok: false, error: 'Elegí un medio de pago válido.' };
    }
    const method: PaymentMethod = rawMethod;

    const discountCents = parseMoneyCents(formData.get('discount') ?? '0', {
      label: 'El descuento',
    });
    const rawCashReceived = String(formData.get('cashReceived') ?? '').trim();
    const cashReceivedCents = rawCashReceived
      ? parseMoneyCents(rawCashReceived, { label: 'El monto recibido' })
      : null;

    const rawClientSaleId = String(formData.get('clientSaleId') ?? '').trim();
    if (rawClientSaleId && !UUID_REGEX.test(rawClientSaleId)) {
      return { ok: false, error: 'El identificador de la venta es inválido. Recargá el ticket e intentá de nuevo.' };
    }
    const clientSaleId = rawClientSaleId ? rawClientSaleId.toLowerCase() : null;

    // Facturación opcional por venta (casilla "Facturar esta venta" del mostrador).
    const rawInvoice = String(formData.get('invoice') ?? '').trim();
    const invoiceRequested = rawInvoice === 'true' || rawInvoice === 'on';
    let invoiceRecipient: ParsedInvoiceRecipient | null = null;
    if (invoiceRequested) {
      try {
        invoiceRecipient = parseInvoiceRecipient({
          taxCondition: String(formData.get('invoiceTaxCondition') ?? 'consumidor_final'),
          docNumber: String(formData.get('invoiceDocNumber') ?? ''),
          name: String(formData.get('invoiceName') ?? ''),
        });
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Revisá los datos del receptor de la factura.',
        };
      }
      const [fiscal] = await withTenant(tenantId, (tx) =>
        tx
          .select({ id: fiscalConfigs.id })
          .from(fiscalConfigs)
          .where(eq(fiscalConfigs.tenantId, tenantId))
          .limit(1),
      );
      if (!fiscal) {
        return {
          ok: false,
          error:
            'Configurá los datos fiscales en Facturación antes de facturar, o destildá "Facturar esta venta".',
        };
      }
    }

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

    // Datos reales persistidos (pagos por medio + config fiscal) en una sola transacción.
    const [persistedPayments, fiscalRows] = await withTenant(tenantId, async (tx) =>
      Promise.all([
        tx
          .select({ method: salePayments.method, amountCents: salePayments.amountCents })
          .from(salePayments)
          .where(and(eq(salePayments.tenantId, tenantId), eq(salePayments.saleId, sale.id))),
        tx
          .select({ autoIssueOnSale: fiscalConfigs.autoIssueOnSale })
          .from(fiscalConfigs)
          .where(eq(fiscalConfigs.tenantId, tenantId))
          .limit(1),
      ]),
    );

    // Emisión de comprobante: por casilla de esta venta o por emisión automática configurada.
    // Nunca bloquea el cobro ya registrado: si falla, la venta queda y el error se informa.
    let invoice: SaleInvoiceResult = { requested: false };
    const shouldIssueInvoice = invoiceRequested || Boolean(fiscalRows[0]?.autoIssueOnSale);
    if (shouldIssueInvoice) {
      try {
        const issued = await issueInvoiceForSale({
          tenantId,
          userId: ctx.user.id,
          saleId: sale.id,
          recipient:
            invoiceRequested && invoiceRecipient
              ? {
                  taxCondition: invoiceRecipient.taxCondition,
                  docNumber: invoiceRecipient.docNumber,
                  name: invoiceRecipient.name,
                }
              : undefined,
        });
        invoice = {
          requested: true,
          ok: issued.status === 'issued',
          status: issued.status,
          invoiceId: issued.id,
          invoiceType: issued.invoiceType,
          pointOfSale: issued.pointOfSale,
          number: issued.number,
          cae: issued.cae,
          error: issued.errorMessage,
        };
      } catch (error) {
        invoice = {
          requested: true,
          ok: false,
          status: 'failed',
          error: userFacingErrorMessage(error, 'No se pudo emitir el comprobante.'),
        };
      }
    }

    const cashDueCents = persistedPayments
      .filter((p) => p.method === 'cash')
      .reduce((sum, p) => sum + p.amountCents, 0);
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
      invoice,
    };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    const message = userFacingErrorMessage(error, 'No se pudo registrar la venta. Revisá el carrito.');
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
  return {
    number: result.saleNumber,
    totalCents: result.totalCents,
    saleId: result.saleId,
    changeCents: result.changeCents,
    invoice: result.invoice,
  };
}

export async function cancelSaleAction(formData: FormData): Promise<CancelSaleResult> {
  try {
    const ctx = await requireActionContext('sales:cancel');
    const saleId = String(formData.get('saleId') ?? '').trim();
    const reason = String(formData.get('reason') ?? '').trim();

    if (!saleId || !UUID_REGEX.test(saleId)) return { ok: false, error: 'Venta inválida.' };
    if (!reason) return { ok: false, error: 'Indicá el motivo de la anulación.' };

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
    revalidatePath(`/ventas/${saleId}/ticket`);
    return { ok: true, saleNumber: result.number };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {
      ok: false,
      error: userFacingErrorMessage(error, 'No se pudo anular la venta. Verificá que no esté anulada previamente.'),
    };
  }
}
