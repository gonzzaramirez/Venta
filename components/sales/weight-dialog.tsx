'use client';

import { useEffect, useRef, useState } from 'react';
import { Scale } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { formatARS, formatQuantity, formatUnitPrice } from '@/lib/format';
import type { PosProduct } from '@/lib/pos';
import { cn } from '@/lib/utils';

/**
 * Pesaje para productos por kilo o litro. Se carga el peso como lo muestra la
 * balanza (gramos) y el importe se calcula con el precio por kilo.
 */
export function WeightDialog({
  product,
  open,
  onOpenChange,
  onConfirm,
}: {
  product: PosProduct | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (quantity: number) => void;
}) {
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 60);
    return () => clearTimeout(timer);
  }, [open]);

  if (!product) return null;

  const byWeight = product.unit === 'kg' || product.unit === 'gram';
  const parsed = Number(value.replace(',', '.')) || 0;
  // Para kg el precio es por kilo y se carga en gramos; para gramo, precio por gramo.
  const quantity = product.unit === 'kg' ? Math.round(parsed) / 1000 : parsed;
  const totalCents = Math.round(product.salePriceCents * quantity);

  const chips = byWeight
    ? [
        { label: '100 g', value: '100' },
        { label: '250 g', value: '250' },
        { label: '500 g', value: '500' },
        { label: '1 kg', value: '1000' },
      ]
    : [
        { label: '0,1 L', value: '0,1' },
        { label: '0,25 L', value: '0,25' },
        { label: '0,5 L', value: '0,5' },
        { label: '1 L', value: '1' },
      ];

  const close = () => {
    setValue('');
    onOpenChange(false);
  };

  const confirm = () => {
    if (quantity <= 0) return;
    onConfirm(quantity);
    close();
  };

  return (
    <Dialog onOpenChange={(next) => (next ? onOpenChange(true) : close())} open={open}>
      <DialogContent className="max-w-sm p-5">
        <DialogHeader>
          <DialogTitle className="display flex items-center gap-2 text-[18px] font-semibold text-ink">
            <Scale className="size-4 text-forest-ink" />
            Pesar producto
          </DialogTitle>
          <DialogDescription>
            {product.name} · {formatUnitPrice(product.salePriceCents, product.unit)}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-muted-foreground">
              {byWeight ? 'Peso en gramos' : 'Cantidad en litros'}
            </span>
            <Input
              className="nums h-12 rounded-xl border-line-strong bg-surface text-[18px]"
              inputMode="decimal"
              onChange={(event) => setValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  confirm();
                }
              }}
              placeholder={byWeight ? '500' : '0,5'}
              ref={inputRef}
              value={value}
            />
          </label>

          <div className="grid grid-cols-4 gap-1.5">
            {chips.map((chip) => (
              <button
                className={cn(
                  'rounded-lg border border-line bg-surface py-1.5 text-[11.5px] font-medium text-foreground transition-colors hover:border-forest-ink hover:bg-surface-soft/60',
                  value.replace(',', '.') === chip.value.replace(',', '.') &&
                    'border-forest-ink bg-surface-soft text-forest-ink',
                )}
                key={chip.value}
                onClick={() => setValue(chip.value)}
                type="button"
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between rounded-xl bg-muted/60 px-3 py-2.5">
            <div>
              <p className="text-[12px] text-muted-foreground">Importe</p>
              {quantity > 0 ? (
                <p className="nums text-[11px] text-muted-foreground">
                  {formatQuantity(quantity, product.unit)} ×{' '}
                  {formatUnitPrice(product.salePriceCents, product.unit)}
                </p>
              ) : null}
            </div>
            <span className="nums display text-[22px] font-semibold text-ink">
              {formatARS(totalCents)}
            </span>
          </div>

          <div className="flex gap-2">
            <Button
              className="flex-1"
              onClick={close}
              type="button"
              variant="outline"
            >
              Cancelar
            </Button>
            <Button className="flex-1" disabled={quantity <= 0} onClick={confirm} type="button">
              Agregar
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

