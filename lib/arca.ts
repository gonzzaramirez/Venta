import { createHash } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { withTenant } from '@/db';
import { auditLog, fiscalConfigs, invoiceSequences, invoices, sales } from '@/db/schema';
import {
  buildAfipQrUrl,
  formatInvoiceNumber,
  resolveCreditNoteType,
  resolveInvoiceType,
  splitVatFromTotal,
  type InvoiceType,
  type TaxCondition,
} from '@/lib/arca-rules';
import { decryptSecret } from '@/lib/crypto';
import { argentinaDateKey, argentinaEndOfDay, shiftDateKey } from '@/lib/format';
import { parseInvoiceRecipient } from '@/lib/invoice-recipient';

export type RecipientFiscalData = {
  taxCondition?: TaxCondition;
  docNumber?: string | null;
  name?: string | null;
};

function generateSimulatedCae(seed: string): { cae: string; caeExpiresAt: Date } {
  const hash = createHash('sha256').update(seed).digest('hex');
  const digits = BigInt(`0x${hash.slice(0, 14)}`).toString().padStart(14, '0').slice(0, 14);
  // Vencimiento al fin del día local argentino (23:59:59 ART), no a una hora arbitraria en UTC.
  const expires = argentinaEndOfDay(shiftDateKey(argentinaDateKey(new Date()), 10));
  return { cae: digits, caeExpiresAt: expires };
}

/**
 * Authorizes a voucher against ARCA/AFIP.
 * - simulation: generates a deterministic 14-digit CAE + valid AFIP QR locally.
 * - homologacion / produccion: validates encrypted certificate & key; queues as pending_retry
 *   if credentials are missing or ARCA WSFEv1 is unreachable so checkout is never blocked.
 */
async function authorizeWithArca(params: {
  environment: 'simulation' | 'homologacion' | 'produccion';
  cuit: string;
  pointOfSale: number;
  cbteTipo: number;
  number: number;
  totalCents: number;
  certPemEncrypted: string | null;
  privateKeyEncrypted: string | null;
}): Promise<
  | { ok: true; cae: string; caeExpiresAt: Date }
  | { ok: false; error: string }
> {
  if (params.environment === 'simulation') {
    const sim = generateSimulatedCae(
      `${params.cuit}:${params.pointOfSale}:${params.cbteTipo}:${params.number}:${params.totalCents}`,
    );
    return { ok: true, ...sim };
  }

  if (!params.certPemEncrypted || !params.privateKeyEncrypted) {
    return {
      ok: false,
      error: `Falta cargar el certificado X.509 y la clave privada de ARCA (${params.environment}).`,
    };
  }

  try {
    const cert = decryptSecret(params.certPemEncrypted);
    const key = decryptSecret(params.privateKeyEncrypted);
    if (!cert.includes('BEGIN CERTIFICATE') || !key.includes('PRIVATE KEY')) {
      return { ok: false, error: 'El certificado PEM o la clave privada tienen formato inválido.' };
    }

    // Real WSAA + WSFEv1 SOAP endpoint URLs (ready for live PKCS#7 CMS signing).
    const wsaaUrl =
      params.environment === 'produccion'
        ? 'https://wsaa.afip.gov.ar/ws/services/LoginCms'
        : 'https://wsaahomo.afip.gov.ar/ws/services/LoginCms';

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const probe = await fetch(wsaaUrl, { method: 'HEAD', signal: controller.signal }).catch(
      () => null,
    );
    clearTimeout(timeout);

    if (!probe) {
      return {
        ok: false,
        error: `No se pudo contactar ARCA (${params.environment}). Quedó en cola para reintentar.`,
      };
    }

    return {
      ok: false,
      error: `ARCA ${params.environment} accesible (${wsaaUrl}): configurá el firmador CMS/WSFEv1 para emitir CAE real o usá modo Simulación para pruebas.`,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Error al conectar con ARCA.',
    };
  }
}

export async function issueInvoiceForSale(input: {
  tenantId: string;
  userId: string;
  saleId: string;
  recipient?: RecipientFiscalData;
}) {
  const { tenantId, userId, saleId, recipient } = input;

  return withTenant(tenantId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${tenantId}:arca`}))`);

    const [config] = await tx
      .select()
      .from(fiscalConfigs)
      .where(eq(fiscalConfigs.tenantId, tenantId))
      .limit(1);
    if (!config) {
      throw new Error('Configurá los datos fiscales del comercio en /facturacion antes de facturar.');
    }

    const [sale] = await tx
      .select()
      .from(sales)
      .where(and(eq(sales.id, saleId), eq(sales.tenantId, tenantId)))
      .limit(1);
    if (!sale) throw new Error('Venta no encontrada');
    if (sale.status === 'cancelled') throw new Error('No se puede facturar una venta anulada');

    // Return existing invoice if already issued for this sale.
    const [existing] = await tx
      .select()
      .from(invoices)
      .where(
        and(
          eq(invoices.tenantId, tenantId),
          eq(invoices.saleId, sale.id),
          sql`${invoices.creditNoteOfInvoiceId} is null`,
        ),
      )
      .limit(1);
    if (existing) return existing;

    const parsedRecipient = parseInvoiceRecipient({
      taxCondition: recipient?.taxCondition ?? 'consumidor_final',
      docNumber: recipient?.docNumber ?? null,
      name: recipient?.name ?? null,
    });
    const { invoiceType, cbteTipo } = resolveInvoiceType(
      config.taxCondition as TaxCondition,
      parsedRecipient.taxCondition,
    );
    const { netCents, vatCents } = splitVatFromTotal(sale.totalCents, invoiceType);

    // Reserve next sequential voucher number for (tenant, pointOfSale, cbteTipo).
    const [seq] = await tx
      .select()
      .from(invoiceSequences)
      .where(
        and(
          eq(invoiceSequences.tenantId, tenantId),
          eq(invoiceSequences.pointOfSale, config.pointOfSale),
          eq(invoiceSequences.cbteTipo, cbteTipo),
        ),
      )
      .for('update')
      .limit(1);

    let nextNumber = 1;
    if (seq) {
      nextNumber = seq.nextNumber;
      await tx
        .update(invoiceSequences)
        .set({ nextNumber: nextNumber + 1, updatedAt: new Date() })
        .where(
          and(
            eq(invoiceSequences.tenantId, tenantId),
            eq(invoiceSequences.pointOfSale, config.pointOfSale),
            eq(invoiceSequences.cbteTipo, cbteTipo),
          ),
        );
    } else {
      await tx.insert(invoiceSequences).values({
        tenantId,
        pointOfSale: config.pointOfSale,
        cbteTipo,
        nextNumber: 2,
      });
    }

    const authResult = await authorizeWithArca({
      environment: config.environment,
      cuit: config.cuit,
      pointOfSale: config.pointOfSale,
      cbteTipo,
      number: nextNumber,
      totalCents: sale.totalCents,
      certPemEncrypted: config.certPemEncrypted,
      privateKeyEncrypted: config.privateKeyEncrypted,
    });

    const now = new Date();
    const customerDocNumber = parsedRecipient.docNumber;
    const customerDocType = parsedRecipient.docType;

    const qrPayload = authResult.ok
      ? buildAfipQrUrl({
          issuedAt: now,
          emitterCuit: config.cuit,
          pointOfSale: config.pointOfSale,
          cbteTipo,
          number: nextNumber,
          totalCents: sale.totalCents,
          customerDocType,
          customerDocNumber,
          cae: authResult.cae,
        })
      : null;

    const [created] = await tx
      .insert(invoices)
      .values({
        tenantId,
        saleId: sale.id,
        pointOfSale: config.pointOfSale,
        invoiceType,
        cbteTipo,
        number: nextNumber,
        cae: authResult.ok ? authResult.cae : null,
        caeExpiresAt: authResult.ok ? authResult.caeExpiresAt : null,
        status: authResult.ok ? 'issued' : 'pending_retry',
        totalCents: sale.totalCents,
        netCents,
        vatCents,
        customerDocType,
        customerDocNumber,
        customerName:
          parsedRecipient.name ??
          (parsedRecipient.taxCondition === 'consumidor_final' ? 'Consumidor Final' : null),
        qrPayload,
        errorMessage: authResult.ok ? null : authResult.error,
        attempts: 1,
        issuedAt: authResult.ok ? now : null,
      })
      .returning();

    await tx.insert(auditLog).values({
      tenantId,
      userId,
      action: authResult.ok ? 'invoice.issued' : 'invoice.queued',
      entity: 'invoice',
      entityId: created.id,
      metadata: {
        saleNumber: sale.number,
        voucher: `${invoiceType} ${formatInvoiceNumber(config.pointOfSale, nextNumber)}`,
        cae: created.cae,
        status: created.status,
      },
    });

    return created;
  });
}

export async function issueCreditNoteForInvoice(input: {
  tenantId: string;
  userId: string;
  invoiceId: string;
  reason: string;
}) {
  const { tenantId, userId, invoiceId } = input;
  const reason = input.reason.trim().slice(0, 240);
  if (!reason) throw new Error('Indicá el motivo de la nota de crédito');

  return withTenant(tenantId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${tenantId}:arca`}))`);

    const [config] = await tx
      .select()
      .from(fiscalConfigs)
      .where(eq(fiscalConfigs.tenantId, tenantId))
      .limit(1);
    if (!config) throw new Error('Falta configurar ARCA en /facturacion');

    const [original] = await tx
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, invoiceId), eq(invoices.tenantId, tenantId)))
      .limit(1);
    if (!original) throw new Error('Comprobante original no encontrado');
    if (original.creditNoteOfInvoiceId) {
      throw new Error('No se puede emitir nota de crédito sobre otra nota de crédito');
    }
    if (original.status !== 'issued') {
      throw new Error('Solo se puede emitir nota de crédito sobre comprobantes emitidos');
    }

    const [existingNc] = await tx
      .select()
      .from(invoices)
      .where(
        and(eq(invoices.tenantId, tenantId), eq(invoices.creditNoteOfInvoiceId, original.id)),
      )
      .limit(1);
    if (existingNc) return existingNc;

    const { invoiceType, cbteTipo } = resolveCreditNoteType(original.invoiceType as InvoiceType);

    const [seq] = await tx
      .select()
      .from(invoiceSequences)
      .where(
        and(
          eq(invoiceSequences.tenantId, tenantId),
          eq(invoiceSequences.pointOfSale, original.pointOfSale),
          eq(invoiceSequences.cbteTipo, cbteTipo),
        ),
      )
      .for('update')
      .limit(1);

    let nextNumber = 1;
    if (seq) {
      nextNumber = seq.nextNumber;
      await tx
        .update(invoiceSequences)
        .set({ nextNumber: nextNumber + 1, updatedAt: new Date() })
        .where(
          and(
            eq(invoiceSequences.tenantId, tenantId),
            eq(invoiceSequences.pointOfSale, original.pointOfSale),
            eq(invoiceSequences.cbteTipo, cbteTipo),
          ),
        );
    } else {
      await tx.insert(invoiceSequences).values({
        tenantId,
        pointOfSale: original.pointOfSale,
        cbteTipo,
        nextNumber: 2,
      });
    }

    const authResult = await authorizeWithArca({
      environment: config.environment,
      cuit: config.cuit,
      pointOfSale: original.pointOfSale,
      cbteTipo,
      number: nextNumber,
      totalCents: original.totalCents,
      certPemEncrypted: config.certPemEncrypted,
      privateKeyEncrypted: config.privateKeyEncrypted,
    });

    const now = new Date();
    const qrPayload = authResult.ok
      ? buildAfipQrUrl({
          issuedAt: now,
          emitterCuit: config.cuit,
          pointOfSale: original.pointOfSale,
          cbteTipo,
          number: nextNumber,
          totalCents: original.totalCents,
          customerDocType: original.customerDocType,
          customerDocNumber: original.customerDocNumber,
          cae: authResult.cae,
        })
      : null;

    const [creditNote] = await tx
      .insert(invoices)
      .values({
        tenantId,
        saleId: original.saleId,
        pointOfSale: original.pointOfSale,
        invoiceType,
        cbteTipo,
        number: nextNumber,
        cae: authResult.ok ? authResult.cae : null,
        caeExpiresAt: authResult.ok ? authResult.caeExpiresAt : null,
        status: authResult.ok ? 'issued' : 'pending_retry',
        totalCents: original.totalCents,
        netCents: original.netCents,
        vatCents: original.vatCents,
        customerDocType: original.customerDocType,
        customerDocNumber: original.customerDocNumber,
        customerName: original.customerName,
        qrPayload,
        creditNoteOfInvoiceId: original.id,
        errorMessage: authResult.ok ? null : authResult.error,
        attempts: 1,
        issuedAt: authResult.ok ? now : null,
      })
      .returning();

    await tx.insert(auditLog).values({
      tenantId,
      userId,
      action: 'invoice.credit_note_issued',
      entity: 'invoice',
      entityId: creditNote.id,
      metadata: {
        originalInvoiceId: original.id,
        voucher: `${invoiceType} ${formatInvoiceNumber(original.pointOfSale, nextNumber)}`,
        reason,
      },
    });

    return creditNote;
  });
}

export async function retryPendingInvoice(input: {
  tenantId: string;
  userId: string;
  invoiceId: string;
}) {
  const { tenantId, userId, invoiceId } = input;
  return withTenant(tenantId, async (tx) => {
    const [config] = await tx
      .select()
      .from(fiscalConfigs)
      .where(eq(fiscalConfigs.tenantId, tenantId))
      .limit(1);
    if (!config) throw new Error('Falta configurar ARCA');

    const [inv] = await tx
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, invoiceId), eq(invoices.tenantId, tenantId)))
      .for('update')
      .limit(1);
    if (!inv) throw new Error('Comprobante no encontrado');
    if (inv.status === 'issued') return inv;

    const authResult = await authorizeWithArca({
      environment: config.environment,
      cuit: config.cuit,
      pointOfSale: inv.pointOfSale,
      cbteTipo: inv.cbteTipo,
      number: inv.number,
      totalCents: inv.totalCents,
      certPemEncrypted: config.certPemEncrypted,
      privateKeyEncrypted: config.privateKeyEncrypted,
    });

    const now = new Date();
    const qrPayload = authResult.ok
      ? buildAfipQrUrl({
          issuedAt: now,
          emitterCuit: config.cuit,
          pointOfSale: inv.pointOfSale,
          cbteTipo: inv.cbteTipo,
          number: inv.number,
          totalCents: inv.totalCents,
          customerDocType: inv.customerDocType,
          customerDocNumber: inv.customerDocNumber,
          cae: authResult.cae,
        })
      : null;

    const [updated] = await tx
      .update(invoices)
      .set({
        cae: authResult.ok ? authResult.cae : null,
        caeExpiresAt: authResult.ok ? authResult.caeExpiresAt : null,
        status: authResult.ok ? 'issued' : 'pending_retry',
        qrPayload,
        errorMessage: authResult.ok ? null : authResult.error,
        attempts: inv.attempts + 1,
        issuedAt: authResult.ok ? now : null,
      })
      .where(and(eq(invoices.id, inv.id), eq(invoices.tenantId, tenantId)))
      .returning();

    await tx.insert(auditLog).values({
      tenantId,
      userId,
      action: authResult.ok ? 'invoice.retried_ok' : 'invoice.retried_failed',
      entity: 'invoice',
      entityId: inv.id,
      metadata: { attempts: updated.attempts, status: updated.status },
    });

    return updated;
  });
}
