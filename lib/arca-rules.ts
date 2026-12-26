import { argentinaDateKey } from '@/lib/format';

export type TaxCondition =
  | 'monotributo'
  | 'responsable_inscripto'
  | 'exento'
  | 'consumidor_final';

export type InvoiceType = 'A' | 'B' | 'C' | 'NC_A' | 'NC_B' | 'NC_C';

export const CBTE_TIPO_MAP: Record<InvoiceType, number> = {
  A: 1,
  B: 6,
  C: 11,
  NC_A: 3,
  NC_B: 8,
  NC_C: 13,
};

export const INVOICE_TYPE_LABELS: Record<InvoiceType, string> = {
  A: 'Factura A',
  B: 'Factura B',
  C: 'Factura C',
  NC_A: 'Nota de Crédito A',
  NC_B: 'Nota de Crédito B',
  NC_C: 'Nota de Crédito C',
};

export function normalizeCuit(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 11);
}

/**
 * Determines the ARCA voucher type (A, B or C) from emitter and recipient tax conditions.
 * - Monotributista always emits C.
 * - Responsable Inscripto emits A to RI/Monotributo (Ley 27.618), B to Consumidor Final / Exento.
 */
export function resolveInvoiceType(
  emitter: TaxCondition,
  recipient: TaxCondition = 'consumidor_final',
): { invoiceType: 'A' | 'B' | 'C'; cbteTipo: number } {
  if (emitter === 'responsable_inscripto') {
    if (recipient === 'responsable_inscripto' || recipient === 'monotributo') {
      return { invoiceType: 'A', cbteTipo: CBTE_TIPO_MAP.A };
    }
    return { invoiceType: 'B', cbteTipo: CBTE_TIPO_MAP.B };
  }
  return { invoiceType: 'C', cbteTipo: CBTE_TIPO_MAP.C };
}

export function resolveCreditNoteType(
  originalType: InvoiceType,
): { invoiceType: 'NC_A' | 'NC_B' | 'NC_C'; cbteTipo: number } {
  if (originalType === 'A') return { invoiceType: 'NC_A', cbteTipo: CBTE_TIPO_MAP.NC_A };
  if (originalType === 'B') return { invoiceType: 'NC_B', cbteTipo: CBTE_TIPO_MAP.NC_B };
  return { invoiceType: 'NC_C', cbteTipo: CBTE_TIPO_MAP.NC_C };
}

/**
 * Splits a tax-inclusive total into net and VAT amounts (21% default) for Factura A/B/NC_A/NC_B.
 * Factura C and NC_C (Monotributo) do not discriminate VAT.
 */
export function splitVatFromTotal(
  totalCents: number,
  invoiceType: InvoiceType,
  vatRatePercent = 21,
): { netCents: number; vatCents: number } {
  const safeTotal = Math.max(0, Math.round(totalCents));
  if (invoiceType === 'C' || invoiceType === 'NC_C' || vatRatePercent <= 0) {
    return { netCents: safeTotal, vatCents: 0 };
  }
  const divisor = 1 + vatRatePercent / 100;
  const netCents = Math.round(safeTotal / divisor);
  const vatCents = safeTotal - netCents;
  return { netCents, vatCents };
}

export function formatInvoiceNumber(pointOfSale: number, number: number): string {
  return `${String(pointOfSale).padStart(4, '0')}-${String(number).padStart(8, '0')}`;
}

/**
 * Builds the official ARCA/AFIP RG 4892/2020 QR verification URL.
 */
export function buildAfipQrUrl(input: {
  issuedAt: Date;
  emitterCuit: string;
  pointOfSale: number;
  cbteTipo: number;
  number: number;
  totalCents: number;
  customerDocType: number;
  customerDocNumber: string | null;
  cae: string;
}): string {
  const payload = {
    ver: 1,
    // Fecha local argentina (no UTC: después de las 21:00 ART ya es otro día en ISO UTC).
    fecha: argentinaDateKey(input.issuedAt),
    cuit: Number(normalizeCuit(input.emitterCuit) || '0'),
    ptoVta: input.pointOfSale,
    tipoCmp: input.cbteTipo,
    nroCmp: input.number,
    importe: Math.round(input.totalCents) / 100,
    moneda: 'PES',
    ctz: 1,
    tipoDocRec: input.customerDocType,
    nroDocRec: Number(normalizeCuit(input.customerDocNumber ?? '') || '0'),
    tipoCodAut: 'E',
    codAut: Number(input.cae.replace(/\D/g, '') || '0'),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
  // encodeURIComponent evita que un '+' del base64 se interprete como espacio en el query string.
  return `https://www.afip.gob.ar/fe/qr/?p=${encodeURIComponent(encoded)}`;
}
