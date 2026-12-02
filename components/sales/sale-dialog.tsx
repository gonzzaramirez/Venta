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
      <DialogContent className="max-h-[92svh] w-[96vw] max-w-[1220px] overflow-y-auto rounded-[28px] p-4 sm:max-w-[1220px] md:p-6">
        <DialogHeader>
          <div className="flex flex-wrap items-start justify-between gap-3 pr-8">
            <div className="space-y-1">
              <DialogTitle className="text-3xl font-black tracking-[-0.04em] text-obsidian">
                Vender
              </DialogTitle>
              <DialogDescription>
                Escaneá o buscá, dividí pagos con F8, agregá artículos libres con F7 y cobrá con F9.
              </DialogDescription>
            </div>
            <Link
              className="inline-flex items-center gap-1 text-sm font-medium text-forest-ink underline underline-offset-4"
              href="/ventas/kiosco"
              onClick={() => onOpenChange(false)}
            >
              Modo kiosco táctil
              <ArrowUpRight className="size-4" />
            </Link>
          </div>
        </DialogHeader>
        <QuickSale onClose={() => onOpenChange(false)} products={products} />
      </DialogContent>
    </Dialog>
  );
}
