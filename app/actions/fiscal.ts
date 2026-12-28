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
import { normalizeCuit, type TaxCondition } from '@/lib/arca-rules';
import { requireActionContext } from '@/lib/auth-context';
import { encryptSecret } from '@/lib/crypto';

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

export async function issueInvoiceAction(formData: FormData) {
  const ctx = await requireActionContext('reports:view');
  const saleId = String(formData.get('saleId') ?? '').trim();
  if (!saleId) throw new Error('Venta inválida');

  const rawCond = String(formData.get('recipientTaxCondition') ?? 'consumidor_final');
  const taxCondition: TaxCondition =
    rawCond === 'responsable_inscripto' || rawCond === 'monotributo' || rawCond === 'exento'
      ? rawCond
      : 'consumidor_final';
  const docNumber = String(formData.get('recipientDocNumber') ?? '').trim() || null;
  const name = String(formData.get('recipientName') ?? '').trim() || null;

  await issueInvoiceForSale({
    tenantId: ctx.tenantId,
    userId: ctx.user.id,
    saleId,
    recipient: { taxCondition, docNumber, name },
  });

  revalidatePath('/facturacion');
  revalidatePath('/ventas/historial');
}

export async function issueCreditNoteAction(formData: FormData) {
  const ctx = await requireActionContext('sales:cancel');
  const invoiceId = String(formData.get('invoiceId') ?? '').trim();
  const reason = String(formData.get('reason') ?? '').trim() || 'Anulación de comprobante';
  if (!invoiceId) throw new Error('Comprobante inválido');

  await issueCreditNoteForInvoice({
    tenantId: ctx.tenantId,
    userId: ctx.user.id,
    invoiceId,
    reason,
  });

  revalidatePath('/facturacion');
}

export async function retryInvoiceAction(formData: FormData) {
  const ctx = await requireActionContext('reports:view');
  const invoiceId = String(formData.get('invoiceId') ?? '').trim();
  if (!invoiceId) throw new Error('Comprobante inválido');

  await retryPendingInvoice({
    tenantId: ctx.tenantId,
    userId: ctx.user.id,
    invoiceId,
  });

  revalidatePath('/facturacion');
}
