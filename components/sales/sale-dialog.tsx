'use client';

import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { QuickSale } from '@/components/sales/quick-sale';
import type { PosFiscalInfo } from '@/lib/invoice-recipient';
import type { PosProduct } from '@/lib/pos';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export function SaleDialog({
  products,
  cashOpen,
  fiscal,
  open,
  onOpenChange,
}: {
  products: PosProduct[];
  cashOpen: boolean;
  fiscal: PosFiscalInfo;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent
        className="max-h-[92svh] w-[96vw] max-w-[1320px] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[1320px] md:w-[95vw] lg:h-[min(90svh,820px)]"
        showCloseButton
      >
        <DialogHeader className="flex-row items-center justify-between gap-4 border-b border-line px-4 py-2.5 pr-14 md:px-5">
          <div className="flex items-baseline gap-3">
            <DialogTitle className="display text-[18px] font-semibold text-ink">
              Mostrador
            </DialogTitle>
            <DialogDescription className="hidden text-[12px] sm:block">
              Escaneá, cargá al ticket de la derecha y cobrá con F9.
            </DialogDescription>
          </div>
          <Link
            className="inline-flex items-center gap-1 text-[12px] font-medium text-muted-foreground hover:text-ink"
            href="/ventas"
            onClick={() => onOpenChange(false)}
          >
            Pantalla completa
            <ArrowUpRight className="size-3.5" />
          </Link>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto">
          <QuickSale
            cashOpen={cashOpen}
            fiscal={fiscal}
            onClose={() => onOpenChange(false)}
            products={products}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
