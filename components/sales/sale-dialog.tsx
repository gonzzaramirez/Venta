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
      <DialogContent className="max-h-[92svh] w-[96vw] max-w-[1180px] overflow-y-auto rounded-[28px] p-4 sm:max-w-[1180px] md:p-6">
        <DialogHeader>
          <div className="flex flex-wrap items-start justify-between gap-3 pr-8">
            <div className="space-y-1">
              <DialogTitle className="text-3xl font-black tracking-[-0.04em] text-obsidian">
                Vender
              </DialogTitle>
              <DialogDescription>
                Todo en grande: productos, carrito y cobro. Las teclas 1–9 cargan productos.
              </DialogDescription>
            </div>
            <Link
              className="inline-flex items-center gap-1 text-sm font-medium text-forest-ink underline underline-offset-4"
              href="/ventas"
              onClick={() => onOpenChange(false)}
            >
              Abrir página completa
              <ArrowUpRight className="size-4" />
            </Link>
          </div>
        </DialogHeader>
        <QuickSale onClose={() => onOpenChange(false)} products={products} />
      </DialogContent>
    </Dialog>
  );
}
