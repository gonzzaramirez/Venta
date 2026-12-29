'use client';

import { QuickSale } from '@/components/sales/quick-sale';
import { useSale } from '@/components/sales/sale-provider';

/** POS a pantalla completa: mismo componente que el modal, sin el cierre. */
export function SaleSurface() {
  const { cashOpen, fiscal, products } = useSale();
  return (
    <div className="overflow-hidden rounded-2xl bg-card ring-1 ring-line">
      <QuickSale cashOpen={cashOpen} fiscal={fiscal} products={products} variant="page" />
    </div>
  );
}
