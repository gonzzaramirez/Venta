'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Minus, Plus, Search, Trash2 } from 'lucide-react';
import { createSale } from '@/app/actions/sales';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Field, FieldLabel } from '@/components/ui/field';
import { HaloCard } from '@/components/ui/halo-card';
import { Input } from '@/components/ui/input';
import { RollingNumber } from '@/components/ui/rolling-number';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { formatARS, formatNumber } from '@/lib/format';

type PosProduct = {
  id: string;
  name: string;
  barcode: string | null;
  salePriceCents: number;
  stockQuantity: string;
  trackStock: boolean;
};

const paymentMethods = [
  { value: 'cash', label: 'Efectivo' },
  { value: 'debit', label: 'Débito' },
  { value: 'credit', label: 'Crédito' },
  { value: 'transfer', label: 'Transferencia' },
  { value: 'mercadopago', label: 'Mercado Pago' },
  { value: 'other', label: 'Otro' },
];

const methodLabels = new Map(paymentMethods.map((method) => [method.value, method.label]));

function isAvailable(product: PosProduct) {
  return !product.trackStock || Number(product.stockQuantity) > 0;
}

function maxQuantity(product: PosProduct) {
  return product.trackStock ? Number(product.stockQuantity) : Number.POSITIVE_INFINITY;
}

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement ||
    target.isContentEditable
  );
}

export function PosClient({ products }: { products: PosProduct[] }) {
  const [cart, setCart] = useState<Array<PosProduct & { quantity: number }>>([]);
  const [discount, setDiscount] = useState('0');
  const [method, setMethod] = useState('cash');
  const [search, setSearch] = useState('');

  const add = useCallback((product: PosProduct) => {
    if (!isAvailable(product)) return;
    setCart((current) => {
      const existing = current.find((line) => line.id === product.id);
      if (existing) {
        if (existing.quantity >= maxQuantity(product)) return current;
        return current.map((line) =>
          line.id === product.id ? { ...line, quantity: line.quantity + 1 } : line,
        );
      }
      return [...current, { ...product, quantity: 1 }];
    });
  }, []);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return products;
    return products.filter(
      (product) =>
        product.name.toLowerCase().includes(query) || (product.barcode ?? '').toLowerCase().includes(query),
    );
  }, [products, search]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      if (event.key === '/') {
        event.preventDefault();
        document.getElementById('pos-search')?.focus();
        return;
      }
      if (event.key === 'Escape') {
        setCart([]);
        setDiscount('0');
        return;
      }
      const index = Number(event.key) - 1;
      if (!Number.isInteger(index) || index < 0 || index >= 9) return;
      const product = filtered[index];
      if (product) {
        event.preventDefault();
        add(product);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [add, filtered]);

  const changeQuantity = (id: string, delta: number) => {
    setCart((current) =>
      current
        .map((line) => {
          if (line.id !== id) return line;
          const next = Math.min(line.quantity + delta, maxQuantity(line));
          return { ...line, quantity: next };
        })
        .filter((line) => line.quantity > 0),
    );
  };

  const removeLine = (id: string) => {
    setCart((current) => current.filter((line) => line.id !== id));
  };

  const subtotalCents = cart.reduce((sum, line) => sum + line.salePriceCents * line.quantity, 0);
  const discountCents = Math.max(0, Math.round((Number(discount.replace(',', '.')) || 0) * 100));
  const totalCents = Math.max(0, subtotalCents - discountCents);
  const unitCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  const items = JSON.stringify(cart.map(({ id, quantity }) => ({ productId: id, quantity })));

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const first = filtered.find(isAvailable);
    if (first) add(first);
    setSearch('');
  };

  return (
    <div className="grid gap-6 min-[900px]:grid-cols-[minmax(0,1fr)_360px]">
      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>Productos</CardTitle>
          <CardDescription>Buscá por nombre o código de barras. Enter suma el primero.</CardDescription>
          <CardAction>
            <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex">
              Atajos
              <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] leading-none">
                1–9
              </kbd>
            </span>
          </CardAction>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={onSubmit} role="search">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Buscar producto"
                autoFocus
                className="h-10 pl-8"
                id="pos-search"
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar o escanear código de barras"
                value={search}
              />
            </div>
          </form>

          {filtered.length === 0 ? (
            <div className="flex min-h-40 items-center justify-center rounded-lg border border-dashed border-border bg-muted/30 p-6 text-center text-sm text-muted-foreground">
              {products.length === 0
                ? 'Todavía no cargaste mercadería.'
                : 'Ningún producto coincide con la búsqueda.'}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 xl:grid-cols-3">
              {filtered.map((product, index) => {
                const available = isAvailable(product);
                return (
                  <Button
                    className="h-auto min-h-28 flex-col items-stretch justify-between gap-2 p-3 text-left whitespace-normal"
                    disabled={!available}
                    key={product.id}
                    onClick={() => add(product)}
                    type="button"
                    variant="outline"
                  >
                    <span className="flex items-center justify-between gap-2">
                      {index < 9 ? (
                        <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] leading-none text-muted-foreground">
                          {index + 1}
                        </kbd>
                      ) : (
                        <span className="text-[10px] text-muted-foreground">Producto</span>
                      )}
                      <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                        {available ? `${formatNumber(Number(product.stockQuantity))} en stock` : 'Sin stock'}
                      </span>
                    </span>
                    <span className="line-clamp-2 text-sm leading-tight font-medium text-foreground">
                      {product.name}
                    </span>
                    <span className="font-mono text-sm text-muted-foreground tabular-nums">
                      {formatARS(product.salePriceCents)}
                    </span>
                  </Button>
                );
              })}
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            <span className="font-mono">/</span> buscar · <span className="font-mono">Esc</span> vaciar carrito
          </p>
        </CardContent>
      </Card>

      <div className="min-[900px]:sticky min-[900px]:top-20 min-[900px]:self-start">
        <HaloCard aria-label="Carrito y cobro" interactive={false} translucent={false}>
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-foreground">Carrito</h2>
              <span className="font-mono text-sm text-muted-foreground tabular-nums">
                {unitCount > 0 ? `${unitCount} u.` : 'Vacío'}
              </span>
            </div>

            <div className="flex max-h-[36vh] min-h-24 flex-col divide-y divide-border overflow-y-auto">
              {cart.length === 0 ? (
                <p className="py-6 text-sm text-muted-foreground">
                  Sin productos. Elegí uno de la grilla o usá las teclas 1–9.
                </p>
              ) : (
                cart.map((line) => (
                  <div className="flex flex-col gap-2 py-3" key={line.id}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">{line.name}</p>
                        <p className="text-xs text-muted-foreground">{formatARS(line.salePriceCents)} c/u</p>
                      </div>
                      <span className="shrink-0 font-mono text-sm text-foreground tabular-nums">
                        {formatARS(line.salePriceCents * line.quantity)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <Button
                          aria-label={`Quitar una unidad de ${line.name}`}
                          onClick={() => changeQuantity(line.id, -1)}
                          size="icon-sm"
                          type="button"
                          variant="outline"
                        >
                          <Minus />
                        </Button>
                        <span className="w-8 text-center font-mono text-sm tabular-nums">{line.quantity}</span>
                        <Button
                          aria-label={`Agregar una unidad de ${line.name}`}
                          disabled={line.quantity >= maxQuantity(line)}
                          onClick={() => changeQuantity(line.id, 1)}
                          size="icon-sm"
                          type="button"
                          variant="outline"
                        >
                          <Plus />
                        </Button>
                      </div>
                      <Button
                        aria-label={`Quitar ${line.name} del carrito`}
                        onClick={() => removeLine(line.id)}
                        size="icon-sm"
                        type="button"
                        variant="ghost"
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <Separator />

            <form action={createSale} className="flex flex-col gap-4">
              <input name="items" type="hidden" value={items} />
              <input name="method" type="hidden" value={method} />

              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="font-mono text-foreground tabular-nums">{formatARS(subtotalCents)}</span>
              </div>
              {discountCents > 0 ? (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Descuento</span>
                  <span className="font-mono text-muted-foreground tabular-nums">
                    −{formatARS(discountCents)}
                  </span>
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-3">
                <Field>
                  <FieldLabel htmlFor="discount">Descuento</FieldLabel>
                  <Input
                    className="h-10 font-mono tabular-nums"
                    id="discount"
                    inputMode="decimal"
                    name="discount"
                    onChange={(event) => setDiscount(event.target.value)}
                    placeholder="0"
                    value={discount}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="method">Pago</FieldLabel>
                  <Select onValueChange={(value) => setMethod(String(value))} value={method}>
                    <SelectTrigger className="h-10 w-full" id="method">
                      <span>{methodLabels.get(method) ?? 'Efectivo'}</span>
                    </SelectTrigger>
                    <SelectContent>
                      {paymentMethods.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              <Separator />

              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Total</p>
                  <p className="text-xs text-muted-foreground">
                    {methodLabels.get(method) ?? 'Efectivo'}
                    {cart.length > 0 ? ` · ${unitCount} u.` : ''}
                  </p>
                </div>
                <p className="font-mono text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                  <RollingNumber
                    format={(value) => formatARS(Math.round(value * 100))}
                    precision={2}
                    value={totalCents / 100}
                  />
                </p>
              </div>

              <Button className="h-11 w-full text-base" disabled={cart.length === 0} size="lg" type="submit">
                Cobrar
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                Se registra la venta, descuenta stock y suma a la caja.
              </p>
            </form>
          </div>
        </HaloCard>
      </div>
    </div>
  );
}
