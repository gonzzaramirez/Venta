'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { TaxCondition } from '@/lib/arca-rules';
import {
  EMPTY_INVOICE_RECIPIENT,
  type InvoiceRecipientDraft,
} from '@/lib/invoice-recipient';
import { InvoiceRecipientFields } from './invoice-recipient-fields';

/**
 * Diálogo compacto para definir el receptor de la factura desde el POS.
 * Se usa cuando la casilla "Facturar esta venta" está marcada.
 */
export function InvoiceRecipientDialog({
  open,
  onOpenChange,
  value,
  emitterTaxCondition,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: InvoiceRecipientDraft;
  emitterTaxCondition: TaxCondition;
  onConfirm: (next: InvoiceRecipientDraft) => void;
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="max-w-lg p-5 sm:p-6">
        <DialogHeader>
          <DialogTitle className="text-xl font-black tracking-[-0.03em]">
            Datos del receptor
          </DialogTitle>
          <DialogDescription>
            Elegí la condición frente al IVA y, si corresponde, el documento y nombre del cliente.
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <RecipientEditor
            emitterTaxCondition={emitterTaxCondition}
            initial={value}
            onCancel={() => onOpenChange(false)}
            onConfirm={(next) => {
              onConfirm(next);
              onOpenChange(false);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function RecipientEditor({
  initial,
  emitterTaxCondition,
  onConfirm,
  onCancel,
}: {
  initial: InvoiceRecipientDraft;
  emitterTaxCondition: TaxCondition;
  onConfirm: (next: InvoiceRecipientDraft) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<InvoiceRecipientDraft>(
    initial ?? EMPTY_INVOICE_RECIPIENT,
  );

  return (
    <div className="space-y-4">
      <InvoiceRecipientFields
        emitterTaxCondition={emitterTaxCondition}
        idPrefix="pos-invoice-recipient"
        onChange={setDraft}
        value={draft}
      />
      <DialogFooter>
        <Button onClick={onCancel} type="button" variant="outline">
          Cancelar
        </Button>
        <Button onClick={() => onConfirm(draft)} type="button">
          Confirmar receptor
        </Button>
      </DialogFooter>
    </div>
  );
}
