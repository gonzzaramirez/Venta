'use server';

import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { withTenant } from '@/db';
import { auditLog, fiscalConfigs } from '@/db/schema';
import {
  issueCreditNoteForInvoice,
  issueInvoiceForSale,
  retryPendingInvoice,
} from '@/lib/arca';
import {
  formatInvoiceNumber,
  INVOICE_TYPE_LABELS,
  normalizeCuit,
  type InvoiceType,
  type TaxCondition,
} from '@/lib/arca-rules';
import { requireActionContext } from '@/lib/auth-context';
import { encryptSecret } from '@/lib/crypto';
import { userFacingErrorMessage } from '@/lib/error-message';
import { parseInvoiceRecipient } from '@/lib/invoice-recipient';
import { isRedirectError } from '@/lib/router-errors';
import type { ActionResult } from '@/lib/action-result';

export async function saveFiscalConfig(formData: FormData) {
  const ctx = await requireActionContext('fiscal:manage');
  const cuit = normalizeCuit(String(formData.get('cuit') ?? ''));
  if (cuit.length !== 11) {
    throw new Error('El CUIT debe tener 11 dígitos');
  }

  const businessName = String(formData.get('businessName') ?? '').trim().slice(0, 140);
  if (!businessName) throw new Error('Indicá la razón social o nombre fiscal');

  const rawTax = String(formData.get('taxCondition') ?? 'monotributo');
  const taxCondition: TaxCondition =
    rawTax === 'responsable_inscripto' ? 'responsable_inscripto' : 'monotributo';

  const pointOfSale = Math.max(1, Math.min(9999, Number(formData.get('pointOfSale') ?? 1) || 1));
  const rawEnv = String(formData.get('environment') ?? 'simulation');
  const environment =
    rawEnv === 'produccion' || rawEnv === 'homologacion' ? rawEnv : 'simulation';
  const autoIssueOnSale = formData.get('autoIssueOnSale') === 'on';

  const certPem = String(formData.get('certPem') ?? '').trim();
  const privateKey = String(formData.get('privateKey') ?? '').trim();

  await withTenant(ctx.tenantId, async (tx) => {
    const [existing] = await tx
      .select()
      .from(fiscalConfigs)
      .where(eq(fiscalConfigs.tenantId, ctx.tenantId))
      .limit(1);

    const certPemEncrypted = certPem
      ? encryptSecret(certPem)
      : (existing?.certPemEncrypted ?? null);
    const privateKeyEncrypted = privateKey
      ? encryptSecret(privateKey)
      : (existing?.privateKeyEncrypted ?? null);

    const now = new Date();
    await tx
      .insert(fiscalConfigs)
      .values({
        tenantId: ctx.tenantId,
        cuit,
        businessName,
        taxCondition,
        pointOfSale,
        environment,
        autoIssueOnSale,
        certPemEncrypted,
        privateKeyEncrypted,
      })
      .onConflictDoUpdate({
        target: fiscalConfigs.tenantId,
        set: {
          cuit,
          businessName,
          taxCondition,
          pointOfSale,
          environment,
          autoIssueOnSale,
          certPemEncrypted,
          privateKeyEncrypted,
          updatedAt: now,
        },
      });

    await tx.insert(auditLog).values({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      action: 'fiscal.config_updated',
      entity: 'fiscal_config',
      entityId: ctx.tenantId,
      metadata: { cuit, taxCondition, pointOfSale, environment, autoIssueOnSale },
    });
  });

  revalidatePath('/facturacion');
  revalidatePath('/integraciones');
}

export async function issueInvoiceAction(formData: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireActionContext('sales:create');
    const saleId = String(formData.get('saleId') ?? '').trim();
    if (!saleId) throw new Error('Venta inválida');

    const recipient = parseInvoiceRecipient({
      taxCondition: String(formData.get('recipientTaxCondition') ?? 'consumidor_final'),
      docNumber: String(formData.get('recipientDocNumber') ?? ''),
      name: String(formData.get('recipientName') ?? ''),
    });

    const invoice = await issueInvoiceForSale({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      saleId,
      recipient: {
        taxCondition: recipient.taxCondition,
        docNumber: recipient.docNumber,
        name: recipient.name,
      },
    });

    revalidatePath('/facturacion');
    revalidatePath('/ventas/historial');
    revalidatePath(`/ventas/${saleId}/ticket`);
    revalidatePath('/ventas');
    revalidatePath('/');

    const voucherLabel = `${INVOICE_TYPE_LABELS[invoice.invoiceType as InvoiceType] ?? 'Comprobante'} ${formatInvoiceNumber(invoice.pointOfSale, invoice.number)}`;

    if (invoice.status !== 'issued') {
      return {
        ok: false,
        title: 'Comprobante pendiente de emisión',
        description:
          invoice.errorMessage ??
          `${voucherLabel} quedó en cola para reintentar desde Facturación.`,
      };
    }

    return {
      ok: true,
      title: `${voucherLabel} emitida`,
      description: invoice.cae ? `CAE ${invoice.cae}` : undefined,
    };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {
      ok: false,
      title: 'No se pudo emitir el comprobante',
      description: userFacingErrorMessage(
        error,
        'Revisá los datos del receptor y la configuración fiscal.',
      ),
    };
  }
}

export async function issueCreditNoteAction(formData: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireActionContext('sales:cancel');
    const invoiceId = String(formData.get('invoiceId') ?? '').trim();
    const reason = String(formData.get('reason') ?? '').trim() || 'Anulación de comprobante';
    if (!invoiceId) throw new Error('Comprobante inválido');

    const creditNote = await issueCreditNoteForInvoice({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      invoiceId,
      reason,
    });

    revalidatePath('/facturacion');
    revalidatePath('/ventas/historial');
    revalidatePath(`/ventas/${creditNote.saleId}/ticket`);

    const voucherLabel = `${INVOICE_TYPE_LABELS[creditNote.invoiceType as InvoiceType] ?? 'Nota de crédito'} ${formatInvoiceNumber(creditNote.pointOfSale, creditNote.number)}`;
    if (creditNote.status !== 'issued') {
      return {
        ok: false,
        title: 'Nota de crédito pendiente de emisión',
        description:
          creditNote.errorMessage ??
          `${voucherLabel} quedó en cola para reintentar desde Facturación.`,
      };
    }
    return {
      ok: true,
      title: `${voucherLabel} emitida`,
      description: creditNote.cae ? `CAE ${creditNote.cae}` : undefined,
    };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {
      ok: false,
      title: 'No se pudo emitir la nota de crédito',
      description: userFacingErrorMessage(
        error,
        'No se pudo emitir la nota de crédito contra ARCA.',
      ),
    };
  }
}

export async function retryInvoiceAction(formData: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireActionContext('reports:view');
    const invoiceId = String(formData.get('invoiceId') ?? '').trim();
    if (!invoiceId) throw new Error('Comprobante inválido');

    const invoice = await retryPendingInvoice({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      invoiceId,
    });

    revalidatePath('/facturacion');
    revalidatePath('/ventas/historial');
    revalidatePath(`/ventas/${invoice.saleId}/ticket`);
    revalidatePath('/ventas');
    revalidatePath('/');

    const voucherLabel = `${INVOICE_TYPE_LABELS[invoice.invoiceType as InvoiceType] ?? 'Comprobante'} ${formatInvoiceNumber(invoice.pointOfSale, invoice.number)}`;
    if (invoice.status !== 'issued') {
      return {
        ok: false,
        title: 'El comprobante sigue pendiente de emisión',
        description:
          invoice.errorMessage ?? 'ARCA no autorizó el comprobante. Revisá el detalle en la tabla.',
      };
    }
    return {
      ok: true,
      title: `${voucherLabel} emitida`,
      description: invoice.cae ? `CAE ${invoice.cae}` : undefined,
    };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return {
      ok: false,
      title: 'No se pudo reintentar la emisión',
      description: userFacingErrorMessage(
        error,
        'No se pudo reintentar el comprobante contra ARCA.',
      ),
    };
  }
}
