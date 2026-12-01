'use client';

import { useEffect, useState } from 'react';
import { createSale } from '@/app/actions/sales';
import { HaloBadge } from '@/components/ui/halo-badge';
import { HaloButton } from '@/components/ui/halo-button';
import { HaloCard, HaloCardButton } from '@/components/ui/halo-card';
import { HaloField, HaloFieldContent, HaloFieldLabel } from '@/components/ui/halo-field';
import { HaloInput } from '@/components/ui/halo-input';
import {
  HaloSelect,
  HaloSelectContent,
  HaloSelectItem,
  HaloSelectTrailingIndicator,
  HaloSelectTrigger,
  HaloSelectValue,
} from '@/components/ui/halo-select';
import { RollingNumber } from '@/components/ui/rolling-number';
import { Separator } from '@/components/ui/separator';

type PosProduct = {
  id: string;
  name: string;
  salePriceCents: number;
  stockQuantity: string;
};

const arsFormatter = new Intl.NumberFormat('es-AR', {
  currency: 'ARS',
  maximumFractionDigits: 2,
  style: 'currency',
});

/** Shared ARS formatter, defined on the client so server pages can render it without passing a function. */
export function formatARS(value: number) {
  return arsFormatter.format(value);
}

export function CurrencyAmount({ cents, rolling = true }: { cents: number; rolling?: boolean }) {
  if (!rolling) {
    return <span className="tabular-nums">{formatARS(cents / 100)}</span>;
  }
  return <RollingNumber format={formatARS} precision={2} value={cents / 100} />;
}

const paymentMethods = [
  { value: 'cash', label: 'Efectivo' },
  { value: 'debit', label: 'Débito' },
  { value: 'credit', label: 'Crédito' },
  { value: 'transfer', label: 'Transferencia' },
  { value: 'mercadopago', label: 'Mercado Pago' },
  { value: 'other', label: 'Otro' },
];

export function PosClient({ products }: { products: PosProduct[] }) {
  const [cart, setCart] = useState<Array<PosProduct & { quantity: number }>>([]);
  const [discount, setDiscount] = useState('0');
  const [method, setMethod] = useState('cash');
  const [message, setMessage] = useState('');

  const add = (product: PosProduct) => {
    setMessage('');
    setCart((current) => {
      const existing = current.find((line) => line.id === product.id);
      if (existing) {
        return current.map((line) =>
          line.id === product.id ? { ...line, quantity: line.quantity + 1 } : line,
        );
      }
      return [...current, { ...product, quantity: 1 }];
    });
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
      const index = Number(event.key) - 1;
      if (index >= 0 && index < 9 && products[index]) add(products[index]);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [products]);

  const subtotal = cart.reduce((sum, line) => sum + line.salePriceCents * line.quantity, 0);
  const total = Math.max(0, subtotal - Math.max(0, Math.round(Number(discount.replace(',', '.')) * 100)));

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <HaloCard aria-label="Venta rápida" interactive={false} translucent={false}>
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">Venta rápida</h2>
              <p className="mt-1 text-sm text-muted-foreground">Tocá un producto o usá las teclas 1 a 9.</p>
            </div>
            <HaloBadge interactive={false} translucent={false} variant="secondary">
              1–9
            </HaloBadge>
          </div>

          {products.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Marcá «Mostrar en venta rápida» al cargar un producto.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {products.slice(0, 9).map((product, index) => (
                <HaloCard
                  aria-label={`Agregar ${product.name}`}
                  className="cursor-pointer select-none"
                  key={product.id}
                  onClick={() => add(product)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      add(product);
                    }
                  }}
                  padding="sm"
                  role="button"
                  tabIndex={0}
                  translucent={false}
                >
                  <div className="flex min-h-24 flex-col justify-between gap-2">
                    <HaloBadge interactive={false} translucent={false} variant="secondary">
                      {index + 1}
                    </HaloBadge>
                    <span className="text-sm font-medium leading-tight text-foreground">{product.name}</span>
                    <span className="text-sm text-muted-foreground">
                      <CurrencyAmount cents={product.salePriceCents} rolling={false} />
                    </span>
                  </div>
                </HaloCard>
              ))}
            </div>
          )}
        </div>
      </HaloCard>

      <HaloCard aria-label="Carrito" className="self-start" interactive={false} translucent={false}>
        <div className="flex flex-col gap-4">
          <h2 className="text-base font-semibold text-foreground">Carrito</h2>

          <div className="flex min-h-32 flex-col divide-y divide-border">
            {cart.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin productos.</p>
            ) : (
              cart.map((line) => (
                <div key={line.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">{line.name}</p>
                    <p className="text-muted-foreground">{line.quantity} u.</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <HaloCardButton
                      aria-label={`Quitar una unidad de ${line.name}`}
                      onClick={() =>
                        setCart((current) =>
                          current
                            .map((item) =>
                              item.id === line.id ? { ...item, quantity: item.quantity - 1 } : item,
                            )
                            .filter((item) => item.quantity > 0),
                        )
                      }
                      size="icon"
                      type="button"
                      variant="secondary"
                    >
                      −
                    </HaloCardButton>
                    <span className="w-24 text-right font-medium text-foreground tabular-nums">
                      <CurrencyAmount cents={line.salePriceCents * line.quantity} rolling={false} />
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>

          <form action={createSale} className="flex flex-col gap-4" onSubmit={() => setMessage('')}>
            <input
              name="items"
              type="hidden"
              value={JSON.stringify(cart.map(({ id, quantity }) => ({ productId: id, quantity })))}
            />
            <HaloField>
              <HaloFieldLabel htmlFor="discount">Descuento</HaloFieldLabel>
              <HaloFieldContent>
                <HaloInput
                  id="discount"
                  inputMode="decimal"
                  name="discount"
                  onChange={(event) => setDiscount(event.target.value)}
                  translucent={false}
                  value={discount}
                />
              </HaloFieldContent>
            </HaloField>
            <input name="method" type="hidden" value={method} />
            <HaloField>
              <HaloFieldLabel htmlFor="method">Método de pago</HaloFieldLabel>
              <HaloFieldContent>
                <HaloSelect
                  onValueChange={(value) => setMethod(String(value))}
                  placeholder="Elegí un método"
                  translucent={false}
                  value={method}
                >
                  <HaloSelectTrigger id="method">
                    <HaloSelectValue />
                    <HaloSelectTrailingIndicator />
                  </HaloSelectTrigger>
                  <HaloSelectContent>
                    {paymentMethods.map((option, index) => (
                      <HaloSelectItem index={index} key={option.value} value={option.value}>
                        {option.label}
                      </HaloSelectItem>
                    ))}
                  </HaloSelectContent>
                </HaloSelect>
              </HaloFieldContent>
            </HaloField>
            <Separator />
            <div className="flex items-center justify-between gap-3 text-lg font-semibold text-foreground">
              <span>Total</span>
              <span className="tabular-nums">
                <CurrencyAmount cents={total} />
              </span>
            </div>
            <HaloButton disabled={cart.length === 0} translucent={false} type="submit">
              Cobrar
            </HaloButton>
            {message && <p className="text-sm text-destructive">{message}</p>}
          </form>
        </div>
      </HaloCard>
    </div>
  );
}
