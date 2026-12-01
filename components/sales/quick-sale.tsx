'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, ScanLine, Trash2 } from 'lucide-react';
import { createSale } from '@/app/actions/sales';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Kbd, KbdGroup } from '@/components/ui/kbd';
import { RollingNumber } from '@/components/ui/rolling-number';
import { Separator } from '@/components/ui/separator';
import { formatARS, formatNumber } from '@/lib/format';
import type { PosProduct } from '@/lib/pos';

type CartLine = PosProduct & { quantity: number };

const paymentMethods = [
  { value: 'cash', label: 'Efectivo', key: 'F1' },
  { value: 'debit', label: 'Débito', key: 'F2' },
  { value: 'credit', label: 'Crédito', key: 'F3' },
  { value: 'transfer', label: 'Transferencia', key: 'F4' },
  { value: 'mercadopago', label: 'Mercado Pago', key: 'F5' },
  { value: 'other', label: 'Otro', key: 'F6' },
];

function available(product: PosProduct) {
  return !product.trackStock || Number(product.stockQuantity) > 0;
}

export function QuickSale({
  products,
  onClose,
}: {
  products: PosProduct[];
  onClose?: () => void;
}) {
  const [search, setSearch] = useState('');
  const [highlight, setHighlight] = useState(0);
  const [category, setCategory] = useState('all');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [method, setMethod] = useState('cash');
  const [discount, setDiscount] = useState('0');
  const searchRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  const categoryNames = useMemo(
    () =>
      Array.from(
        new Set(products.map((product) => product.categoryName).filter((name): name is string => Boolean(name))),
      ),
    [products],
  );

  const results = useMemo(() => {
    const pool =
      category === 'all' ? products : products.filter((product) => product.categoryName === category);
    const query = search.trim().toLowerCase();
    if (!query) {
      return pool.filter((product) => product.quickSale).slice(0, 8);
    }
    const exact = pool.find((product) => product.barcode?.toLowerCase() === query);
    const matches = pool.filter(
      (product) =>
        product.name.toLowerCase().includes(query) ||
        (product.barcode ?? '').toLowerCase().includes(query),
    );
    if (exact) {
      return [exact, ...matches.filter((product) => product.id !== exact.id)].slice(0, 8);
    }
    return matches.slice(0, 8);
  }, [category, products, search]);

  const activeIndex = Math.min(highlight, Math.max(0, results.length - 1));

  const add = (product: PosProduct) => {
    if (!available(product)) return;
    setCart((current) => {
      const line = current.find((item) => item.id === product.id);
      if (line) {
        const max = product.trackStock ? Number(product.stockQuantity) : Number.POSITIVE_INFINITY;
        if (line.quantity >= max) return current;
        return current.map((item) =>
          item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item,
        );
      }
      return [...current, { ...product, quantity: 1 }];
    });
    setSearch('');
    setHighlight(0);
    searchRef.current?.focus();
  };

  const remove = (id: string) => setCart((current) => current.filter((item) => item.id !== id));

  const changeQuantity = (id: string, delta: number) => {
    setCart((current) =>
      current
        .map((item) => {
          if (item.id !== id) return item;
          const max = item.trackStock ? Number(item.stockQuantity) : Number.POSITIVE_INFINITY;
          return { ...item, quantity: Math.min(item.quantity + delta, max) };
        })
        .filter((item) => item.quantity > 0),
    );
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key.startsWith('F') && event.key.length <= 3) {
        const index = Number(event.key.slice(1)) - 1;
        const selected = paymentMethods[index];
        if (selected) {
          event.preventDefault();
          setMethod(selected.value);
          return;
        }
      }
      if (event.key === 'F9') {
        event.preventDefault();
        if (cart.length > 0) formRef.current?.requestSubmit();
        return;
      }
      if (event.key === '/') {
        event.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (event.key === 'Escape' && search) {
        event.preventDefault();
        setSearch('');
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cart.length, search]);

  const subtotalCents = cart.reduce((sum, line) => sum + line.salePriceCents * line.quantity, 0);
  const discountCents = Math.max(0, Math.round((Number(discount.replace(',', '.')) || 0) * 100));
  const totalCents = Math.max(0, subtotalCents - discountCents);
  const unitCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  const methodLabel = paymentMethods.find((item) => item.value === method)?.label ?? 'Efectivo';
  const items = JSON.stringify(cart.map(({ id, quantity }) => ({ productId: id, quantity })));

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
      <div className="min-w-0 space-y-3">
        <div className="relative">
          <ScanLine className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-forest-ink" />
          <Input
            aria-label="Escanear o buscar producto"
            className="h-14 pl-12 text-lg"
            onChange={(event) => {
              setSearch(event.target.value);
              setHighlight(0);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                const product = results[activeIndex];
                if (product) add(product);
              }
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setHighlight((current) => Math.min(current + 1, Math.max(0, results.length - 1)));
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault();
                setHighlight((current) => Math.max(0, current - 1));
              }
            }}
            placeholder="Escaneá un código o buscá por nombre..."
            ref={searchRef}
            value={search}
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Kbd>Enter</Kbd> agregar
          </span>
          <span className="inline-flex items-center gap-1.5">
            <KbdGroup>
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd>
            </KbdGroup>
            elegir
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Kbd>F9</Kbd> cobrar
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Kbd>Esc</Kbd> limpiar
          </span>
        </div>

        {categoryNames.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                setCategory('all');
                setHighlight(0);
              }}
              size="xs"
              type="button"
              variant={category === 'all' ? 'default' : 'outline'}
            >
              Todas
            </Button>
            {categoryNames.map((name) => (
              <Button
                key={name}
                onClick={() => {
                  setCategory(name);
                  setHighlight(0);
                }}
                size="xs"
                type="button"
                variant={category === name ? 'default' : 'outline'}
              >
                {name}
              </Button>
            ))}
          </div>
        ) : null}

        {results.length === 0 ? (
          <div className="rounded-[10px] border border-dashed border-border bg-fog/60 p-8 text-center text-sm text-muted-foreground">
            {products.length === 0
              ? 'Todavía no cargaste mercadería.'
              : 'Ningún producto coincide. Probá con otro código o nombre.'}
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {results.map((product, index) => {
              const canSell = available(product);
              const selected = index === activeIndex;
              return (
                <button
                  className={`flex flex-col gap-2 rounded-[10px] border p-4 text-left transition-colors ${
                    selected
                      ? 'border-forest-ink bg-linen-mist'
                      : 'border-border bg-paper hover:bg-linen-mist/60'
                  } ${canSell ? '' : 'cursor-not-allowed opacity-50'}`}
                  disabled={!canSell}
                  key={product.id}
                  onClick={() => add(product)}
                  type="button"
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-foreground">{product.name}</span>
                    <span className="shrink-0 font-mono text-sm font-medium tabular-nums">
                      {formatARS(product.salePriceCents)}
                    </span>
                  </span>
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    {canSell
                      ? `${formatNumber(Number(product.stockQuantity))} en stock`
                      : 'Sin stock'}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-4 rounded-[10px] bg-fog p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-black tracking-[-0.03em] text-obsidian">Carrito</h2>
          <span className="font-mono text-sm text-muted-foreground tabular-nums">
            {unitCount > 0 ? `${unitCount} u.` : 'Vacío'}
          </span>
        </div>

        <div className="max-h-[32vh] min-h-24 divide-y divide-border overflow-y-auto">
          {cart.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">
              Escaneá o buscá un producto. Enter lo agrega al carrito.
            </p>
          ) : (
            cart.map((line) => (
              <div className="py-3" key={line.id}>
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 truncate text-sm font-semibold">{line.name}</p>
                  <span className="shrink-0 font-mono text-sm tabular-nums">
                    {formatARS(line.salePriceCents * line.quantity)}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between">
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
                    <span className="w-8 text-center font-mono text-sm tabular-nums">
                      {line.quantity}
                    </span>
                    <Button
                      aria-label={`Agregar una unidad de ${line.name}`}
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
                    onClick={() => remove(line.id)}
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

        <div className="grid grid-cols-2 gap-2">
          {paymentMethods.map((option) => (
            <Button
              className="justify-between"
              key={option.value}
              onClick={() => setMethod(option.value)}
              type="button"
              variant={method === option.value ? 'default' : 'outline'}
            >
              <span>{option.label}</span>
              <Kbd>{option.key}</Kbd>
            </Button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-muted-foreground">Descuento</span>
          <Input
            className="h-9 w-28 text-right"
            inputMode="decimal"
            onChange={(event) => setDiscount(event.target.value)}
            value={discount}
          />
        </div>

        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-muted-foreground">Total</p>
            <p className="text-xs text-muted-foreground">
              {methodLabel}
              {cart.length > 0 ? ` · ${unitCount} u.` : ''}
            </p>
          </div>
          <p className="font-mono text-5xl font-semibold tracking-tight text-obsidian tabular-nums">
            <RollingNumber
              format={(value) => formatARS(Math.round(value * 100))}
              precision={2}
              value={totalCents / 100}
            />
          </p>
        </div>

        <form action={createSale} onSubmit={() => onClose?.()} ref={formRef}>
          <input name="items" type="hidden" value={items} />
          <input name="discount" type="hidden" value={discount} />
          <input name="method" type="hidden" value={method} />
          <Button
            className="h-14 w-full text-lg"
            disabled={cart.length === 0}
            size="lg"
            type="submit"
          >
            Cobrar
            <Kbd className="ml-2 bg-forest-ink/10 text-forest-ink">F9</Kbd>
          </Button>
        </form>
      </div>
    </div>
  );
}
