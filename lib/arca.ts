import { createHash } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { db, withTenant } from '@/db';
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
import {
  authorizeVoucherWithAfip,
  getLastVoucherFromAfip,
  requestWsaaTicket,
  type ArcaApiEnvironment,
  type WsaaTicket,
} from '@/lib/arca-ws';
import { decryptSecret } from '@/lib/crypto';
import { argentinaDateKey, argentinaEndOfDay, shiftDateKey } from '@/lib/format';
import { condicionIvaReceptorIdFor, parseInvoiceRecipient } from '@/lib/invoice-recipient';

export type RecipientFiscalData = {
  taxCondition?: TaxCondition;
  docNumber?: string | null;
  name?: string | null;
};

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type FiscalConfigRow = typeof fiscalConfigs.$inferSelect;
type InvoiceRow = typeof invoices.$inferSelect;

const WSAA_EXPIRY_MARGIN_MS = 2 * 60 * 1000;

function generateSimulatedCae(seed: string): { cae: string; caeExpiresAt: Date } {
  const hash = createHash('sha256').update(seed).digest('hex');
  const digits = BigInt(`0x${hash.slice(0, 14)}`).toString().padStart(14, '0').slice(0, 14);
  // Vencimiento al fin del día local argentino (23:59:59 ART), no a una hora arbitraria en UTC.
  const expires = argentinaEndOfDay(shiftDateKey(argentinaDateKey(new Date()), 10));
  return { cae: digits, caeExpiresAt: expires };
}

function apiEnvironment(environment: FiscalConfigRow['environment']): ArcaApiEnvironment {
  return environment === 'produccion' ? 'produccion' : 'homologacion';
}

async function lockArcaInTx(tx: Tx, tenantId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${tenantId}:arca`}))`);
}

/** Reserva el próximo número en la secuencia local (usado en simulación o como provisional). */
async function reserveLocalNumberInTx(
  tx: Tx,
  tenantId: string,
  pointOfSale: number,
  cbteTipo: number,
): Promise<number> {
  const [seq] = await tx
    .select()
    .from(invoiceSequences)
    .where(
      and(
        eq(invoiceSequences.tenantId, tenantId),
        eq(invoiceSequences.pointOfSale, pointOfSale),
        eq(invoiceSequences.cbteTipo, cbteTipo),
      ),
    )
    .for('update')
    .limit(1);

  if (seq) {
    await tx
      .update(invoiceSequences)
      .set({ nextNumber: seq.nextNumber + 1, updatedAt: new Date() })
      .where(
        and(
          eq(invoiceSequences.tenantId, tenantId),
          eq(invoiceSequences.pointOfSale, pointOfSale),
          eq(invoiceSequences.cbteTipo, cbteTipo),
        ),
      );
    return seq.nextNumber;
  }

  await tx.insert(invoiceSequences).values({
    tenantId,
    pointOfSale,
    cbteTipo,
    nextNumber: 2,
  });
  return 1;
}

/** Deja la secuencia local alineada con el próximo número que se va a usar contra AFIP. */
async function syncInvoiceSequenceInTx(
  tx: Tx,
  tenantId: string,
  pointOfSale: number,
  cbteTipo: number,
  nextNumber: number,
) {
  await tx
    .insert(invoiceSequences)
    .values({ tenantId, pointOfSale, cbteTipo, nextNumber })
    .onConflictDoUpdate({
      target: [invoiceSequences.tenantId, invoiceSequences.pointOfSale, invoiceSequences.cbteTipo],
      set: { nextNumber, updatedAt: new Date() },
    });
}

/**
 * Obtiene un Ticket de Acceso (TA) válido para `wsfe`: reutiliza el cacheado en `fiscal_configs`
 * y, si venció o no existe, lo pide al WSAA firmando el TRA con el certificado y clave del comercio.
 */
async function getWsaaTicketInTx(tx: Tx, config: FiscalConfigRow): Promise<WsaaTicket> {
  const now = Date.now();
  if (
    config.wsaaToken &&
    config.wsaaSign &&
    config.wsaaExpiresAt &&
    new Date(config.wsaaExpiresAt).getTime() > now + WSAA_EXPIRY_MARGIN_MS
  ) {
    return {
      token: config.wsaaToken,
      sign: config.wsaaSign,
      expiresAt: new Date(config.wsaaExpiresAt),
    };
  }

  if (!config.certPemEncrypted || !config.privateKeyEncrypted) {
    throw new Error(
      'Falta cargar el certificado X.509 y la clave privada de ARCA en /facturacion.',
    );
  }

  const certPem = decryptSecret(config.certPemEncrypted);
  const privateKeyPem = decryptSecret(config.privateKeyEncrypted);
  if (!certPem.includes('BEGIN CERTIFICATE') || !privateKeyPem.includes('PRIVATE KEY')) {
    throw new Error('El certificado PEM o la clave privada cargados tienen un formato inválido.');
  }

  const ticket = await requestWsaaTicket({
    environment: apiEnvironment(config.environment),
    certPem,
    privateKeyPem,
  });

  await tx
    .update(fiscalConfigs)
    .set({
      wsaaToken: ticket.token,
      wsaaSign: ticket.sign,
      wsaaExpiresAt: ticket.expiresAt,
      updatedAt: new Date(),
    })
    .where(
      and(eq(fiscalConfigs.tenantId, config.tenantId), eq(fiscalConfigs.id, config.id)),
    );

  return ticket;
}

function buildQrPendant(
  input: {
    issuedAt: Date;
    cuit: string;
    pointOfSale: number;
    cbteTipo: number;
    number: number;
    totalCents: number;
    customerDocType: number;
    customerDocNumber: string | null;
  },
  cae: string,
): string {
  return buildAfipQrUrl({
    issuedAt: input.issuedAt,
    emitterCuit: input.cuit,
    pointOfSale: input.pointOfSale,
    cbteTipo: input.cbteTipo,
    number: input.number,
    totalCents: input.totalCents,
    customerDocType: input.customerDocType,
    customerDocNumber: input.customerDocNumber,
    cae,
  });
}

type AuthorizationOutcome =
  | { ok: true; cae: string; caeExpiresAt: Date }
  | { ok: false; error: string };

/**
 * Reintenta emitir un comprobante que quedó pendiente (nunca obtuvo CAE).
 * En entornos reales re-sincroniza PV y número con `FECompUltimoAutorizado` antes de pedir el CAE.
 */
async function emitPendingInvoiceInTx(
  tx: Tx,
  tenantId: string,
  userId: string,
  config: FiscalConfigRow,
  inv: InvoiceRow,
): Promise<InvoiceRow> {
  if (inv.status === 'issued') return inv;
  const now = new Date();
  let authResult: AuthorizationOutcome;
  let pointOfSale = inv.pointOfSale;
  let number = inv.number;
  let condicionIvaReceptorId = inv.condicionIvaReceptorId;
  let associatedInvoice: { cbteTipo: number; pointOfSale: number; number: number } | null = null;

  if (config.environment === 'simulation') {
    authResult = {
      ok: true,
      ...generateSimulatedCae(
        `${config.cuit}:${pointOfSale}:${inv.cbteTipo}:${number}:${inv.totalCents}`,
      ),
    };
  } else {
    try {
      const ticket = await getWsaaTicketInTx(tx, config);
      const env = apiEnvironment(config.environment);

      if (inv.creditNoteOfInvoiceId) {
        const [original] = await tx
          .select()
          .from(invoices)
          .where(
            and(eq(invoices.id, inv.creditNoteOfInvoiceId), eq(invoices.tenantId, tenantId)),
          )
          .limit(1);
        if (!original) {
          throw new Error('No se encontró el comprobante original de la nota de crédito.');
        }
        associatedInvoice = {
          cbteTipo: original.cbteTipo,
          pointOfSale: original.pointOfSale,
          number: original.number,
        };
        pointOfSale = original.pointOfSale;
        condicionIvaReceptorId = original.condicionIvaReceptorId;
      } else {
        pointOfSale = config.pointOfSale;
      }

      const last = await getLastVoucherFromAfip({
        environment: env,
        ticket,
        cuit: config.cuit,
        pointOfSale,
        cbteTipo: inv.cbteTipo,
      });
      number = last + 1;
      await syncInvoiceSequenceInTx(tx, tenantId, pointOfSale, inv.cbteTipo, number + 1);

      authResult = await authorizeVoucherWithAfip({
        environment: env,
        ticket,
        cuit: config.cuit,
        pointOfSale,
        cbteTipo: inv.cbteTipo,
        invoiceType: inv.invoiceType as InvoiceType,
        number,
        date: now,
        totalCents: inv.totalCents,
        netCents: inv.netCents,
        vatCents: inv.vatCents,
        customerDocType: inv.customerDocType,
        customerDocNumber: inv.customerDocNumber,
        condicionIvaReceptorId,
        associatedInvoice,
      });
    } catch (error) {
      authResult = {
        ok: false,
        error: error instanceof Error ? error.message : 'No se pudo emitir con ARCA.',
      };
    }
  }

  const qrPayload = authResult.ok
    ? buildQrPendant(
        {
          issuedAt: now,
          cuit: config.cuit,
          pointOfSale,
          cbteTipo: inv.cbteTipo,
          number,
          totalCents: inv.totalCents,
          customerDocType: inv.customerDocType,
          customerDocNumber: inv.customerDocNumber,
        },
        authResult.cae,
      )
    : null;

  const [updated] = await tx
    .update(invoices)
    .set({
      pointOfSale,
      number,
      cae: authResult.ok ? authResult.cae : null,
      caeExpiresAt: authResult.ok ? authResult.caeExpiresAt : null,
      status: authResult.ok ? 'issued' : 'pending_retry',
      qrPayload,
      condicionIvaReceptorId,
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
    metadata: {
      attempts: updated.attempts,
      status: updated.status,
      voucher: `${inv.invoiceType} ${formatInvoiceNumber(pointOfSale, number)}`,
      cae: updated.cae,
      error: authResult.ok ? undefined : authResult.error,
      pointOfSaleChanged: pointOfSale !== inv.pointOfSale,
      renumbered: number !== inv.number,
    },
  });

  return updated;
}

export async function issueInvoiceForSale(input: {
  tenantId: string;
  userId: string;
  saleId: string;
  recipient?: RecipientFiscalData;
}) {
  const { tenantId, userId, saleId, recipient } = input;

  return withTenant(tenantId, async (tx) => {
    await lockArcaInTx(tx, tenantId);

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

    // Si ya existe comprobante para la venta: si está emitido se devuelve; si quedó pendiente se reintenta.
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
      .for('update')
      .limit(1);
    if (existing) {
      if (existing.status === 'issued') return existing;
      return emitPendingInvoiceInTx(tx, tenantId, userId, config, existing);
    }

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
    const condicionIvaReceptorId = condicionIvaReceptorIdFor(parsedRecipient.taxCondition);

    const now = new Date();
    let nextNumber: number;
    let authResult: AuthorizationOutcome;

    if (config.environment === 'simulation') {
      nextNumber = await reserveLocalNumberInTx(tx, tenantId, config.pointOfSale, cbteTipo);
      authResult = {
        ok: true,
        ...generateSimulatedCae(
          `${config.cuit}:${config.pointOfSale}:${cbteTipo}:${nextNumber}:${sale.totalCents}`,
        ),
      };
    } else {
      try {
        const ticket = await getWsaaTicketInTx(tx, config);
        const env = apiEnvironment(config.environment);
        const last = await getLastVoucherFromAfip({
          environment: env,
          ticket,
          cuit: config.cuit,
          pointOfSale: config.pointOfSale,
          cbteTipo,
        });
        nextNumber = last + 1;
        await syncInvoiceSequenceInTx(tx, tenantId, config.pointOfSale, cbteTipo, nextNumber + 1);

        authResult = await authorizeVoucherWithAfip({
          environment: env,
          ticket,
          cuit: config.cuit,
          pointOfSale: config.pointOfSale,
          cbteTipo,
          invoiceType,
          number: nextNumber,
          date: now,
          totalCents: sale.totalCents,
          netCents,
          vatCents,
          customerDocType: parsedRecipient.docType,
          customerDocNumber: parsedRecipient.docNumber,
          condicionIvaReceptorId,
          associatedInvoice: null,
        });
      } catch (error) {
        // No se pudo obtener TA o el último número: se guarda como pendiente con número provisional.
        nextNumber = await reserveLocalNumberInTx(tx, tenantId, config.pointOfSale, cbteTipo);
        authResult = {
          ok: false,
          error:
            error instanceof Error ? error.message : 'No se pudo conectar con ARCA.',
        };
      }
    }

    const qrPayload = authResult.ok
      ? buildQrPendant(
          {
            issuedAt: now,
            cuit: config.cuit,
            pointOfSale: config.pointOfSale,
            cbteTipo,
            number: nextNumber,
            totalCents: sale.totalCents,
            customerDocType: parsedRecipient.docType,
            customerDocNumber: parsedRecipient.docNumber,
          },
          authResult.cae,
        )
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
        customerDocType: parsedRecipient.docType,
        customerDocNumber: parsedRecipient.docNumber,
        customerName:
          parsedRecipient.name ??
          (parsedRecipient.taxCondition === 'consumidor_final' ? 'Consumidor Final' : null),
        condicionIvaReceptorId,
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
        error: authResult.ok ? undefined : authResult.error,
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
    await lockArcaInTx(tx, tenantId);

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
    if (existingNc) {
      if (existingNc.status === 'issued') return existingNc;
      return emitPendingInvoiceInTx(tx, tenantId, userId, config, existingNc);
    }

    const { invoiceType, cbteTipo } = resolveCreditNoteType(original.invoiceType as InvoiceType);
    const now = new Date();
    let nextNumber: number;
    let authResult: AuthorizationOutcome;

    if (config.environment === 'simulation') {
      nextNumber = await reserveLocalNumberInTx(
        tx,
        tenantId,
        original.pointOfSale,
        cbteTipo,
      );
      authResult = {
        ok: true,
        ...generateSimulatedCae(
          `${config.cuit}:${original.pointOfSale}:${cbteTipo}:${nextNumber}:${original.totalCents}`,
        ),
      };
    } else {
      try {
        const ticket = await getWsaaTicketInTx(tx, config);
        const env = apiEnvironment(config.environment);
        const last = await getLastVoucherFromAfip({
          environment: env,
          ticket,
          cuit: config.cuit,
          pointOfSale: original.pointOfSale,
          cbteTipo,
        });
        nextNumber = last + 1;
        await syncInvoiceSequenceInTx(
          tx,
          tenantId,
          original.pointOfSale,
          cbteTipo,
          nextNumber + 1,
        );
        authResult = await authorizeVoucherWithAfip({
          environment: env,
          ticket,
          cuit: config.cuit,
          pointOfSale: original.pointOfSale,
          cbteTipo,
          invoiceType,
          number: nextNumber,
          date: now,
          totalCents: original.totalCents,
          netCents: original.netCents,
          vatCents: original.vatCents,
          customerDocType: original.customerDocType,
          customerDocNumber: original.customerDocNumber,
          condicionIvaReceptorId: original.condicionIvaReceptorId,
          associatedInvoice: {
            cbteTipo: original.cbteTipo,
            pointOfSale: original.pointOfSale,
            number: original.number,
          },
        });
      } catch (error) {
        nextNumber = await reserveLocalNumberInTx(tx, tenantId, original.pointOfSale, cbteTipo);
        authResult = {
          ok: false,
          error: error instanceof Error ? error.message : 'No se pudo conectar con ARCA.',
        };
      }
    }

    const qrPayload = authResult.ok
      ? buildQrPendant(
          {
            issuedAt: now,
            cuit: config.cuit,
            pointOfSale: original.pointOfSale,
            cbteTipo,
            number: nextNumber,
            totalCents: original.totalCents,
            customerDocType: original.customerDocType,
            customerDocNumber: original.customerDocNumber,
          },
          authResult.cae,
        )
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
        condicionIvaReceptorId: original.condicionIvaReceptorId,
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
      action: authResult.ok ? 'invoice.credit_note_issued' : 'invoice.credit_note_queued',
      entity: 'invoice',
      entityId: creditNote.id,
      metadata: {
        originalInvoiceId: original.id,
        voucher: `${invoiceType} ${formatInvoiceNumber(original.pointOfSale, nextNumber)}`,
        reason,
        cae: creditNote.cae,
        status: creditNote.status,
        error: authResult.ok ? undefined : authResult.error,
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
    await lockArcaInTx(tx, tenantId);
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

    return emitPendingInvoiceInTx(tx, tenantId, userId, config, inv);
  });
}
