'use client';

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { SaleDialog } from '@/components/sales/sale-dialog';
import type { PosProduct } from '@/lib/pos';

const SaleContext = createContext<{ openSale: () => void; products: PosProduct[] } | null>(null);

export function useSale() {
  const context = useContext(SaleContext);
  if (!context) throw new Error('useSale must be used inside SaleProvider');
  return context;
}

export function SaleProvider({
  products,
  children,
}: {
  products: PosProduct[];
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const value = useMemo(() => ({ openSale: () => setOpen(true), products }), [products]);

  return (
    <SaleContext.Provider value={value}>
      {children}
      <SaleDialog onOpenChange={setOpen} open={open} products={products} />
    </SaleContext.Provider>
  );
}
