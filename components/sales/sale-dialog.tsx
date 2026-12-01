'use client';

import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { QuickSale } from '@/components/sales/quick-sale';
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
  open,
  onOpenChange,
}: {
  products: PosProduct[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="max-h-[94svh] w-[96vw] max-w-[1240px] gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[1240px] lg:h-[min(80svh,720px)]">
        <DialogHeader className="flex-row items-center justify-between gap-4 border-b border-line px-4 py-3 pr-14 md:px-5">
          <div className="flex items-baseline gap-2">
            <DialogTitle className="display text-[19px] font-semibold text-ink">
              Mostrador
            </DialogTitle>
            <DialogDescription className="hidden text-[12px] sm:block">
              Escaneá, tocá un favorito y cobrá con F9.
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
          <QuickSale onClose={() => onOpenChange(false)} products={products} />
        </div>
      </DialogContent>
    </Dialog>
  );
}


