'use client';

import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function PrintButton({ label = 'Imprimir / Guardar PDF' }: { label?: string }) {
  return (
    <Button onClick={() => window.print()} type="button">
      <Printer className="size-4" />
      {label}
    </Button>
  );
}
