import {
  INVOICE_TYPE_LABELS,
  resolveInvoiceType,
  type InvoiceType,
  type TaxCondition,
} from './arca-rules';

/** Datos del receptor de una factura tal como llegan desde un formulario o Server Action. */
export type InvoiceRecipientInput = {
  taxCondition?: string | null;
  docNumber?: string | null;
  name?: string | null;
};

/** Receptor ya normalizado y validado, listo para persistir en `invoices`. */
export type ParsedInvoiceRecipient = {
  taxCondition: TaxCondition;
  docNumber: string | null;
  docType: number;
  name: string | null;
};

/** Borrador controlado por la UI (POS / diálogo de facturación). */
export type InvoiceRecipientDraft = {
  taxCondition: TaxCondition;
  docNumber: string;
  name: string;
};

export const EMPTY_INVOICE_RECIPIENT: InvoiceRecipientDraft = {
  taxCondition: 'consumidor_final',
  docNumber: '',
  name: '',
};

export const INVOICE_RECIPIENT_CONDITIONS: Array<{ value: TaxCondition; label: string }> = [
  { value: 'consumidor_final', label: 'Consumidor Final' },
  { value: 'responsable_inscripto', label: 'Responsable Inscripto' },
  { value: 'monotributo', label: 'Monotributista' },
  { value: 'exento', label: 'Exento' },
];

export const INVOICE_TAX_CONDITION_LABELS: Record<TaxCondition, string> = {
  consumidor_final: 'Consumidor Final',
  responsable_inscripto: 'Responsable Inscripto',
  monotributo: 'Monotributista',
  exento: 'Exento',
};

export const DOC_TYPE_CUIT = 80;
export const DOC_TYPE_DNI = 96;
export const DOC_TYPE_UNIDENTIFIED = 99;

/**
 * Código `CondicionIVAReceptorId` de WSFEv1 (RG 5616), obligatorio desde el 01/12/2026.
 * - 1: IVA Responsable Inscripto
 * - 4: IVA Sujeto Exento
 * - 5: Consumidor Final
 * - 6: Responsable Monotributo
 */
export function condicionIvaReceptorIdFor(taxCondition: TaxCondition): number {
  switch (taxCondition) {
    case 'responsable_inscripto':
      return 1;
    case 'exento':
      return 4;
    case 'monotributo':
      return 6;
    case 'consumidor_final':
    default:
      return 5;
  }
}

/** Deriva el código de tipo de documento AFIP a partir de la cantidad de dígitos. */
export function deriveInvoiceDocType(docNumber: string | null | undefined): number {
  const digits = String(docNumber ?? '').replace(/\D/g, '');
  if (digits.length === 11) return DOC_TYPE_CUIT;
  if (digits.length === 8) return DOC_TYPE_DNI;
  return DOC_TYPE_UNIDENTIFIED;
}

/**
 * Normaliza y valida los datos del receptor de una factura:
 * - Consumidor Final: documento y nombre opcionales (si hay documento debe ser DNI 8 o CUIT 11).
 * - Responsable Inscripto / Monotributista: exige CUIT de 11 dígitos y nombre/razón social.
 * - Exento: exige DNI (8) o CUIT (11) y nombre/razón social.
 */
export function parseInvoiceRecipient(input: InvoiceRecipientInput = {}): ParsedInvoiceRecipient {
  const rawCondition = String(input.taxCondition ?? 'consumidor_final');
  const taxCondition: TaxCondition =
    rawCondition === 'responsable_inscripto' ||
    rawCondition === 'monotributo' ||
    rawCondition === 'exento'
      ? rawCondition
      : 'consumidor_final';

  const digits = String(input.docNumber ?? '').replace(/\D/g, '');
  const name = String(input.name ?? '').trim().slice(0, 140) || null;

  if (digits && digits.length !== 8 && digits.length !== 11) {
    throw new Error('El documento del receptor debe tener 8 dígitos (DNI) u 11 dígitos (CUIT).');
  }

  if (taxCondition === 'consumidor_final') {
    return {
      taxCondition,
      docNumber: digits || null,
      docType: digits ? deriveInvoiceDocType(digits) : DOC_TYPE_UNIDENTIFIED,
      name,
    };
  }

  if (!digits) {
    throw new Error(
      `Indicá el documento del receptor (${taxCondition === 'exento' ? 'DNI o CUIT' : 'CUIT'}).`,
    );
  }
  if (
    (taxCondition === 'responsable_inscripto' || taxCondition === 'monotributo') &&
    digits.length !== 11
  ) {
    throw new Error(
      'Para Responsable Inscripto o Monotributista, el documento del receptor debe ser un CUIT de 11 dígitos.',
    );
  }
  if (!name) {
    throw new Error('Indicá el nombre o razón social del receptor.');
  }

  return {
    taxCondition,
    docNumber: digits,
    docType: deriveInvoiceDocType(digits),
    name,
  };
}

/** Devuelve el comprobante que corresponde emitir según la condición del emisor y del receptor. */
export function previewInvoiceForRecipient(
  emitter: TaxCondition,
  recipient: TaxCondition,
): { invoiceType: 'A' | 'B' | 'C'; label: string } {
  const { invoiceType } = resolveInvoiceType(emitter, recipient);
  return { invoiceType, label: INVOICE_TYPE_LABELS[invoiceType as InvoiceType] };
}

/** Etiqueta corta del receptor para mostrar en el POS. */
export function formatRecipientSummary(draft: {
  taxCondition: TaxCondition;
  docNumber: string;
  name: string;
}): string {
  const condition = INVOICE_TAX_CONDITION_LABELS[draft.taxCondition];
  const extra = [draft.docNumber.replace(/\D/g, ''), draft.name.trim()].filter(Boolean);
  return extra.length > 0 ? `${condition} · ${extra.join(' · ')}` : condition;
}

export type PosFiscalInfo = {
  configured: boolean;
  emitterTaxCondition: TaxCondition | null;
  autoIssueOnSale: boolean;
  canViewInvoices: boolean;
};
