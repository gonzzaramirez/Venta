'use client';

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { SaleDialog } from '@/components/sales/sale-dialog';
import type { PosFiscalInfo } from '@/lib/invoice-recipient';
import type { PosProduct } from '@/lib/pos';

const SaleContext = createContext<{
  cashOpen: boolean;
  fiscal: PosFiscalInfo;
  openSale: () => void;
  products: PosProduct[];
} | null>(null);

export function useSale() {
  const context = useContext(SaleContext);
  if (!context) throw new Error('useSale must be used inside SaleProvider');
  return context;
}

export function SaleProvider({
  products,
  cashOpen,
  fiscal,
  children,
}: {
  products: PosProduct[];
  cashOpen: boolean;
  fiscal: PosFiscalInfo;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const value = useMemo(
    () => ({ cashOpen, fiscal, openSale: () => setOpen(true), products }),
    [cashOpen, fiscal, products],
  );

  return (
    <SaleContext.Provider value={value}>
      {children}
      <SaleDialog
        cashOpen={cashOpen}
        fiscal={fiscal}
        onOpenChange={setOpen}
        open={open}
        products={products}
      />
    </SaleContext.Provider>
  );
}
