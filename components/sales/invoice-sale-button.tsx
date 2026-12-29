'use client';

import { useState, type ComponentProps } from 'react';
import { FileCheck2 } from 'lucide-react';
import { issueInvoiceAction } from '@/app/actions/fiscal';
import { ActionForm } from '@/components/ui/action-form';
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
import { formatARS } from '@/lib/format';
import {
  EMPTY_INVOICE_RECIPIENT,
  type InvoiceRecipientDraft,
} from '@/lib/invoice-recipient';
import { InvoiceRecipientFields } from './invoice-recipient-fields';

/**
 * Botón + diálogo para facturar manualmente una venta ya cobrada (Ticket, Historial y Facturación).
 * Permite elegir la condición y los datos del receptor antes de emitir.
 */
export function InvoiceSaleButton({
  saleId,
  saleNumber,
  emitterTaxCondition,
  totalCents,
  label,
  size = 'sm',
  variant = 'outline',
}: {
  saleId: string;
  saleNumber: number;
  emitterTaxCondition: TaxCondition;
  totalCents?: number;
  label?: string;
  size?: ComponentProps<typeof Button>['size'];
  variant?: ComponentProps<typeof Button>['variant'];
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<InvoiceRecipientDraft>(EMPTY_INVOICE_RECIPIENT);

  const openDialog = () => {
    setDraft(EMPTY_INVOICE_RECIPIENT);
    setOpen(true);
  };

  return (
    <>
      <Button onClick={openDialog} size={size} type="button" variant={variant}>
        <FileCheck2 className="size-3.5" />
        {label ?? `Facturar #${saleNumber}`}
      </Button>

      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent className="max-w-lg p-5 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-xl font-black tracking-[-0.03em]">
              Facturar venta #{saleNumber}
            </DialogTitle>
            <DialogDescription>
              {totalCents !== undefined
                ? `Total ${formatARS(totalCents)}. `
                : ''}
              Elegí la condición y los datos del receptor para emitir el comprobante electrónico.
            </DialogDescription>
          </DialogHeader>

          {open ? (
            <ActionForm
              action={issueInvoiceAction}
              className="space-y-4"
              onSuccess={() => setOpen(false)}
            >
              <input name="saleId" type="hidden" value={saleId} />
              <InvoiceRecipientFields
                emitterTaxCondition={emitterTaxCondition}
                fieldNames={{
                  taxCondition: 'recipientTaxCondition',
                  docNumber: 'recipientDocNumber',
                  name: 'recipientName',
                }}
                idPrefix={`invoice-sale-${saleId}`}
                onChange={setDraft}
                value={draft}
              />
              <DialogFooter>
                <Button onClick={() => setOpen(false)} type="button" variant="outline">
                  Cancelar
                </Button>
                <Button type="submit">Emitir comprobante</Button>
              </DialogFooter>
            </ActionForm>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
