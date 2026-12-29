'use client';

import { Input } from '@/components/ui/input';
import type { TaxCondition } from '@/lib/arca-rules';
import {
  INVOICE_RECIPIENT_CONDITIONS,
  previewInvoiceForRecipient,
  type InvoiceRecipientDraft,
} from '@/lib/invoice-recipient';

/**
 * Campos del receptor de una factura compartidos entre el POS (diálogo "Receptor")
 * y el botón "Facturar" de Ticket / Facturación / Historial.
 */
export function InvoiceRecipientFields({
  value,
  onChange,
  emitterTaxCondition,
  idPrefix = 'invoice-recipient',
  fieldNames,
}: {
  value: InvoiceRecipientDraft;
  onChange: (next: InvoiceRecipientDraft) => void;
  emitterTaxCondition: TaxCondition;
  idPrefix?: string;
  fieldNames?: {
    taxCondition?: string;
    docNumber?: string;
    name?: string;
  };
}) {
  const preview = previewInvoiceForRecipient(emitterTaxCondition, value.taxCondition);
  const isConsumer = value.taxCondition === 'consumidor_final';
  const needsCuitOnly =
    value.taxCondition === 'responsable_inscripto' || value.taxCondition === 'monotributo';

  return (
    <div className="space-y-3">
      <div className="rounded-[10px] border border-border bg-fog/50 px-3 py-2 text-xs">
        <p className="text-muted-foreground">Comprobante a emitir</p>
        <p className="mt-0.5 text-sm font-semibold text-ink">{preview.label}</p>
      </div>

      <div className="space-y-1.5">
        <label
          className="text-xs font-medium text-muted-foreground"
          htmlFor={`${idPrefix}-condition`}
        >
          Condición frente al IVA del receptor
        </label>
        <select
          className="h-10 w-full rounded-[10px] border border-input bg-paper px-3 text-sm"
          id={`${idPrefix}-condition`}
          name={fieldNames?.taxCondition}
          onChange={(event) =>
            onChange({
              ...value,
              taxCondition: event.target.value as TaxCondition,
            })
          }
          value={value.taxCondition}
        >
          {INVOICE_RECIPIENT_CONDITIONS.map((condition) => (
            <option key={condition.value} value={condition.value}>
              {condition.label}
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label
            className="text-xs font-medium text-muted-foreground"
            htmlFor={`${idPrefix}-doc`}
          >
            Documento ({needsCuitOnly ? 'CUIT' : value.taxCondition === 'exento' ? 'DNI o CUIT' : 'CUIT / DNI'})
          </label>
          <Input
            autoComplete="off"
            className="bg-paper font-mono"
            id={`${idPrefix}-doc`}
            inputMode="numeric"
            maxLength={20}
            name={fieldNames?.docNumber}
            onChange={(event) => onChange({ ...value, docNumber: event.target.value })}
            placeholder={needsCuitOnly ? '30-12345678-9' : 'Opcional'}
            required={!isConsumer}
            value={value.docNumber}
          />
        </div>
        <div className="space-y-1.5">
          <label
            className="text-xs font-medium text-muted-foreground"
            htmlFor={`${idPrefix}-name`}
          >
            Nombre / Razón social
          </label>
          <Input
            autoComplete="off"
            className="bg-paper"
            id={`${idPrefix}-name`}
            maxLength={140}
            name={fieldNames?.name}
            onChange={(event) => onChange({ ...value, name: event.target.value })}
            placeholder={isConsumer ? 'Opcional' : 'Ej. Kiosco Mayorista SRL'}
            required={!isConsumer}
            value={value.name}
          />
        </div>
      </div>

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        {isConsumer
          ? 'Consumidor Final no necesita datos: el documento y el nombre son opcionales.'
          : needsCuitOnly
            ? 'Responsable Inscripto y Monotributista requieren CUIT de 11 dígitos y nombre o razón social.'
            : 'Exento requiere DNI (8 dígitos) o CUIT (11 dígitos) y nombre o razón social.'}
      </p>
    </div>
  );
}
