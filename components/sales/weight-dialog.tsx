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
import {
  parseDecimalQuantity,
  quantityFromWeightInput,
  type WeightInputUnit,
} from '@/lib/quantity-validation';
import type { PosProduct } from '@/lib/pos';
import { cn } from '@/lib/utils';

function defaultInputUnit(product: PosProduct | null): WeightInputUnit {
  if (!product) return 'kg';
  if (product.unit === 'gram') return 'g';
  if (product.unit === 'liter') return 'L';
  return 'kg';
}

function chipsFor(productUnit: PosProduct['unit'], inputUnit: WeightInputUnit) {
  if (productUnit === 'kg') {
    return inputUnit === 'g'
      ? [
          { label: '100 g', value: '100' },
          { label: '250 g', value: '250' },
          { label: '500 g', value: '500' },
          { label: '1 kg', value: '1000' },
        ]
      : [
          { label: '100 g', value: '0,1' },
          { label: '250 g', value: '0,25' },
          { label: '500 g', value: '0,5' },
          { label: '1 kg', value: '1' },
        ];
  }
  if (productUnit === 'gram') {
    return inputUnit === 'kg'
      ? [
          { label: '100 g', value: '0,1' },
          { label: '250 g', value: '0,25' },
          { label: '500 g', value: '0,5' },
          { label: '1 kg', value: '1' },
        ]
      : [
          { label: '50 g', value: '50' },
          { label: '100 g', value: '100' },
          { label: '250 g', value: '250' },
          { label: '500 g', value: '500' },
        ];
  }
  return [
    { label: '0,1 L', value: '0,1' },
    { label: '0,25 L', value: '0,25' },
    { label: '0,5 L', value: '0,5' },
    { label: '1 L', value: '1' },
  ];
}

/**
 * Pesaje para productos por kilo, gramo o litro.
 * Permite cargar en kg (ej. "0,350" o "0.350") o en gramos (ej. "350") con equivalencia clara
 * y sin truncar precisión. La cantidad devuelta está expresada en `product.unit`.
 */
export function WeightDialog({
  product,
  open,
  onOpenChange,
  onConfirm,
  maxQuantity,
}: {
  product: PosProduct | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (quantity: number) => void;
  /** Stock máximo admitido para esta carga (en la unidad del producto). */
  maxQuantity?: number;
}) {
  const [value, setValue] = useState('');
  const [inputUnit, setInputUnit] = useState<WeightInputUnit>('kg');
  const [prevOpen, setPrevOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Ajuste de estado durante render cuando se abre el diálogo (evita set-state-in-effect).
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setValue('');
      setInputUnit(defaultInputUnit(product));
    }
  }

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 60);
    return () => clearTimeout(timer);
  }, [open]);

  if (!product) return null;

  const unit = product.unit;
  const byWeight = unit === 'kg' || unit === 'gram';
  const showUnitToggle = byWeight;
  const isEmpty = value.trim().length === 0;

  let quantity = 0;
  let inputError: string | null = null;
  if (!isEmpty) {
    try {
      quantity =
        unit === 'unit'
          ? parseDecimalQuantity(value, { label: 'La cantidad', requirePositive: true })
          : quantityFromWeightInput(value, inputUnit, unit);
    } catch (cause) {
      inputError = cause instanceof Error ? cause.message : 'Cantidad inválida.';
    }
  }

  const overStock =
    product.trackStock && typeof maxQuantity === 'number' && quantity > maxQuantity + 1e-9;
  const totalCents = Math.round(product.salePriceCents * quantity);
  const canConfirm = !isEmpty && !inputError && quantity > 0 && !overStock;
  let numericInput = -1;
  if (!isEmpty) {
    try {
      numericInput = parseDecimalQuantity(value);
    } catch {
      numericInput = -1;
    }
  }

  const chips = chipsFor(product.unit, inputUnit);
  const labelText =
    unit === 'unit'
      ? 'Cantidad'
      : unit === 'liter'
        ? 'Cantidad en litros'
        : inputUnit === 'kg'
          ? 'Peso en kilogramos (ej. 0,350)'
          : 'Peso en gramos (ej. 350)';

  const close = () => {
    setValue('');
    onOpenChange(false);
  };

  const confirm = () => {
    if (!canConfirm) return;
    onConfirm(quantity);
    setValue('');
    onOpenChange(false);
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
          {showUnitToggle ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-muted-foreground">{labelText}</span>
              <div className="flex rounded-full bg-muted p-0.5">
                {product.unit === 'kg' ? (
                  <>
                    <UnitPill active={inputUnit === 'kg'} onClick={() => setInputUnit('kg')}>
                      kg
                    </UnitPill>
                    <UnitPill active={inputUnit === 'g'} onClick={() => setInputUnit('g')}>
                      gramos
                    </UnitPill>
                  </>
                ) : (
                  <>
                    <UnitPill active={inputUnit === 'g'} onClick={() => setInputUnit('g')}>
                      gramos
                    </UnitPill>
                    <UnitPill active={inputUnit === 'kg'} onClick={() => setInputUnit('kg')}>
                      kg
                    </UnitPill>
                  </>
                )}
              </div>
            </div>
          ) : (
            <span className="block text-[12px] font-medium text-muted-foreground">{labelText}</span>
          )}

          <Input
            aria-label={labelText}
            className="nums h-12 rounded-xl border-line-strong bg-surface text-[18px]"
            inputMode="decimal"
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                confirm();
              }
            }}
            placeholder={
              byWeight
                ? inputUnit === 'kg'
                  ? '0,350'
                  : '350'
                : '0,5'
            }
            ref={inputRef}
            value={value}
          />

          {byWeight && quantity > 0 && !inputError ? (
            <p className="text-[11.5px] text-muted-foreground">
              {inputUnit === 'g' && product.unit === 'kg'
                ? `Equivale a ${formatQuantity(quantity, 'kg')} en la balanza.`
                : inputUnit === 'kg' && product.unit === 'gram'
                  ? `Equivale a ${formatQuantity(quantity, 'gram')}.`
                  : null}
            </p>
          ) : null}

          <div className="grid grid-cols-4 gap-1.5">
            {chips.map((chip) => (
              <button
                className={cn(
                  'rounded-lg border border-line bg-surface py-1.5 text-[11.5px] font-medium text-foreground transition-colors hover:border-forest-ink hover:bg-surface-soft/60',
                  numericInput >= 0 &&
                    Math.abs(numericInput - Number(chip.value.replace(',', '.'))) < 1e-9 &&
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

          {inputError ? (
            <p className="rounded-lg bg-danger-soft px-2.5 py-1.5 text-[11.5px] text-danger">
              {inputError}
            </p>
          ) : null}
          {overStock && typeof maxQuantity === 'number' ? (
            <p className="rounded-lg bg-warn-soft px-2.5 py-1.5 text-[11.5px] text-warn" role="alert">
              Supera el stock disponible: quedan {formatQuantity(maxQuantity, product.unit)}.
            </p>
          ) : null}

          <div className="flex items-center justify-between rounded-xl bg-muted/60 px-3 py-2.5">
            <div>
              <p className="text-[12px] text-muted-foreground">Importe</p>
              {quantity > 0 && !inputError ? (
                <p className="nums text-[11px] text-muted-foreground">
                  {formatQuantity(quantity, product.unit)} ×{' '}
                  {formatUnitPrice(product.salePriceCents, product.unit)}
                </p>
              ) : null}
            </div>
            <span className="nums display text-[22px] font-semibold text-ink">
              {formatARS(quantity > 0 && !inputError ? totalCents : 0)}
            </span>
          </div>

          <div className="flex gap-2">
            <Button className="flex-1" onClick={close} type="button" variant="outline">
              Cancelar
            </Button>
            <Button className="flex-1" disabled={!canConfirm} onClick={confirm} type="button">
              Agregar
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function UnitPill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      className={cn(
        'rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors',
        active ? 'bg-forest-ink text-paper' : 'text-muted-foreground hover:text-ink',
      )}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}
