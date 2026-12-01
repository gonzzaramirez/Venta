'use client';

import { Plus } from 'lucide-react';
import { useSale } from '@/components/sales/sale-provider';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';

export function NewSaleButton({ large = false }: { large?: boolean }) {
  const { openSale } = useSale();

  return (
    <Button className={large ? 'h-14 px-6 text-lg' : undefined} onClick={openSale} size="lg">
      <Plus />
      Nueva venta
      <Kbd className="ml-2 bg-forest-ink/10 text-forest-ink">V</Kbd>
    </Button>
  );
}
