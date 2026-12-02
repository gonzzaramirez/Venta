'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Image from 'next/image';
import { Minus, Plus, ScanLine, Trash2 } from 'lucide-react';
import { createSaleInline } from '@/app/actions/sales';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Kbd, KbdGroup } from '@/components/ui/kbd';
import { Separator } from '@/components/ui/separator';
import {
  formatARS,
  formatNumber,
  formatQuantity,
  formatUnitPrice,
  centsFromInput,
  isWeightUnit,
} from '@/lib/format';
import { WeightDialog } from '@/components/sales/weight-dialog';
import { notify, notifyError } from '@/lib/toast';
import type { PosProduct } from '@/lib/pos';
import { cn } from '@/lib/utils';

type CartLine = PosProduct & { quantity: number };

const paymentMethods = [
  { value: 'cash', label: 'Efectivo', key: 'F1', color: '#5fbf35' },
  { value: 'debit', label: 'Débito', key: 'F2', color: '#2f7fd0' },
  { value: 'credit', label: 'Crédito', key: 'F3', color: '#6f5bd6' },
  { value: 'transfer', label: 'Transfer.', key: 'F4', color: '#12a08d' },
  { value: 'mercadopago', label: 'M. Pago', key: 'F5', color: '#33b3e8' },
  { value: 'other', label: 'Otro', key: 'F6', color: '#8a9583' },
];

function available(product: PosProduct) {
  return !product.trackStock || Number(product.stockQuantity) > 0;
}

export function QuickSale({
  products,
  onClose,
  variant = 'dialog',
}: {
  products: PosProduct[];
  onClose?: () => void;
  variant?: 'dialog' | 'page';
}) {
  const [search, setSearch] = useState('');
  const [highlight, setHighlight] = useState(0);
  const [category, setCategory] = useState('all');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [method, setMethod] = useState('cash');
  const [discount, setDiscount] = useState('0');
  const [received, setReceived] = useState('');
  const [weighing, setWeighing] = useState<{ product: PosProduct; replace: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const searchRef = useRef<HTMLInputElement>(null);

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

  const favorites = useMemo(() => products.filter((product) => product.quickSale).slice(0, 9), [products]);

  const results = useMemo(() => {
    const pool =
      category === 'all' ? products : products.filter((product) => product.categoryName === category);
    const query = search.trim().toLowerCase();
    if (!query) return favorites.filter((p) => category === 'all' || p.categoryName === category);
    const exact = pool.find((product) => product.barcode?.toLowerCase() === query);
    const matches = pool.filter(
      (product) =>
        product.name.toLowerCase().includes(query) ||
        (product.barcode ?? '').toLowerCase().includes(query),
    );
    if (exact) return [exact, ...matches.filter((product) => product.id !== exact.id)].slice(0, 8);
    return matches.slice(0, 8);
  }, [category, favorites, products, search]);

  const activeIndex = Math.min(highlight, Math.max(0, results.length - 1));
  const searching = search.trim().length > 0;

  const add = (product: PosProduct) => {
    if (!available(product)) return;
    setError(null);
    if (isWeightUnit(product.unit)) {
      setWeighing({ product, replace: false });
      return;
    }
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

  /** Carga un peso (o litros) y arma la línea del ticket. */
  const confirmWeight = (quantity: number) => {
    if (!weighing) return;
    const product = weighing.product;
    const max = product.trackStock ? Number(product.stockQuantity) : Number.POSITIVE_INFINITY;
    const next = Math.min(quantity, max);
    if (next <= 0) return;
    setCart((current) => {
      const line = current.find((item) => item.id === product.id);
      if (!line) return [...current, { ...product, quantity: next }];
      return current.map((item) =>
        item.id === product.id
          ? { ...item, quantity: weighing.replace ? next : Math.min(item.quantity + next, max) }
          : item,
      );
    });
    setWeighing(null);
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

  const subtotalCents = cart.reduce((sum, line) => sum + line.salePriceCents * line.quantity, 0);
  const discountCents = Math.max(0, centsFromInput(discount));
  const totalCents = Math.max(0, subtotalCents - discountCents);
  const unitCount = cart.length;
  const receivedCents = centsFromInput(received);
  const changeCents = method === 'cash' && receivedCents > totalCents ? receivedCents - totalCents : 0;
  const methodLabel = paymentMethods.find((item) => item.value === method)?.label ?? 'Efectivo';

  const submit = () => {
    if (!cart.length || pending) return;
    setError(null);
    const formData = new FormData();
    formData.set('items', JSON.stringify(cart.map(({ id, quantity }) => ({ productId: id, quantity }))));
    formData.set('discount', String(discountCents / 100));
    formData.set('method', method);
    const change = changeCents;

    startTransition(async () => {
      try {
        const sale = await createSaleInline(formData);
        notify(
          `Venta #${sale.number} cobrada`,
          `${formatARS(sale.totalCents)}${change > 0 ? ` · Vuelto ${formatARS(change)}` : ''}`,
        );
        setCart([]);
        setDiscount('0');
        setReceived('');
        setSearch('');
        setHighlight(0);
        searchRef.current?.focus();
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : 'No se pudo registrar la venta';
        setError(message);
        notifyError(cause, message);
      }
    });
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (/^F[1-6]$/.test(event.key)) {
        const selected = paymentMethods[Number(event.key.slice(1)) - 1];
        if (selected) {
          event.preventDefault();
          setMethod(selected.value);
        }
        return;
      }
      if (event.key === 'F9') {
        event.preventDefault();
        submit();
        return;
      }
      if (/^[1-9]$/.test(event.key) && document.activeElement === searchRef.current && !searching) {
        const product = favorites[Number(event.key) - 1];
        if (product) {
          event.preventDefault();
          add(product);
        }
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
  });

  return (
    <div
      className={cn(
        'grid gap-0 lg:grid-cols-[minmax(0,1fr)_372px]',
        variant === 'dialog' && 'min-h-[min(64svh,650px)]',
      )}
    >
      <div className="flex min-w-0 flex-col gap-3.5 p-4 md:p-5">
        <div className="relative">
          <ScanLine className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Escanear o buscar producto"
            className="h-12 rounded-xl border-line-strong bg-surface pl-10 text-[15px] shadow-[inset_0_1px_2px_rgba(15,29,7,0.04)]"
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
            placeholder="Escaneá el código o buscá por nombre"
            ref={searchRef}
            value={search}
          />
          <Kbd className="absolute top-1/2 right-3 -translate-y-1/2">/</Kbd>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Kbd>1-9</Kbd> favoritos
          </span>
          <span className="inline-flex items-center gap-1">
            <Kbd>Enter</Kbd> agregar
          </span>
          <span className="inline-flex items-center gap-1">
            <KbdGroup>
              <Kbd>F1</Kbd>
              <Kbd>F6</Kbd>
            </KbdGroup>
            medio
          </span>
          <span className="inline-flex items-center gap-1">
            <Kbd>F9</Kbd> cobrar
          </span>
        </div>

        {categoryNames.length > 1 ? (
          <div className="-mx-1 flex flex-wrap gap-1.5 px-1">
            <CategoryChip active={category === 'all'} onClick={() => setCategory('all')}>
              Todas
            </CategoryChip>
            {categoryNames.map((name) => (
              <CategoryChip active={category === name} key={name} onClick={() => setCategory(name)}>
                {name}
              </CategoryChip>
            ))}
          </div>
        ) : null}

        <div className="flex items-center justify-between">
          <p className="text-[11.5px] font-medium tracking-[0.03em] text-muted-foreground">
            {searching ? `Resultados para “${search.trim()}”` : 'Venta rápida'}
          </p>
          <span className="text-[11.5px] text-muted-foreground">
            {searching ? `${results.length} coincidencias` : `${favorites.length} favoritos`}
          </span>
        </div>

        {results.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-line bg-muted/30 p-8 text-center">
            <p className="text-[13.5px] font-medium text-foreground">
              {products.length === 0 ? 'Todavía no hay mercadería' : 'Ningún producto coincide'}
            </p>
            <p className="max-w-xs text-[12.5px] text-muted-foreground">
              {products.length === 0
                ? 'Cargá productos desde Catálogo y volvé al mostrador.'
                : 'Probá con otro nombre o escaneá el código de barras.'}
            </p>
          </div>
        ) : (
          <div className="grid flex-1 auto-rows-min gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {results.map((product, index) => {
              const canSell = available(product);
              const selected = index === activeIndex;
              const stock = Number(product.stockQuantity);
              const low = product.trackStock && stock <= Number(product.minStockQuantity);
              return (
                <button
                  className={cn(
                    'group relative flex min-h-[72px] flex-col justify-between gap-2 rounded-xl border bg-surface p-3 text-left transition-all',
                    selected && !searching
                      ? 'border-forest-ink ring-1 ring-forest-ink'
                      : 'border-line hover:border-line-strong hover:bg-muted/40',
                    canSell ? '' : 'cursor-not-allowed opacity-45',
                  )}
                  disabled={!canSell}
                  key={product.id}
                  onClick={() => add(product)}
                  type="button"
                >
                  {product.imageUrl ? (
                    <Image
                      alt={product.name}
                      className="h-20 w-full rounded-lg object-cover"
                      height={80}
                      src={product.imageUrl}
                      unoptimized
                      width={160}
                    />
                  ) : (
                    <span className="flex h-20 w-full items-center justify-center rounded-lg bg-muted text-2xl font-semibold text-muted-foreground">
                      {product.name.charAt(0).toUpperCase()}
                    </span>
                  )}
                  <span className="flex items-start justify-between gap-2">
                    <span className="line-clamp-2 text-[13px] leading-snug font-medium text-ink">
                      {product.name}
                    </span>
                    {!searching && index < 9 ? (
                      <span className="nums flex size-5 shrink-0 items-center justify-center rounded-md bg-muted text-[10.5px] font-semibold text-muted-foreground">
                        {index + 1}
                      </span>
                    ) : null}
                  </span>
                  <span className="flex items-end justify-between gap-2">
                    <span className="nums text-[14px] font-semibold text-ink">
                      {formatUnitPrice(product.salePriceCents, product.unit)}
                    </span>
                    <span
                      className={cn(
                        'text-[10.5px]',
                        low ? 'text-warn' : 'text-muted-foreground',
                      )}
                    >
                      {!product.trackStock
                        ? 'Sin control'
                        : canSell
                          ? isWeightUnit(product.unit)
                            ? `${formatQuantity(stock, product.unit)}`
                            : `${formatNumber(stock)} en stock`
                          : 'Sin stock'}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <aside className="flex flex-col border-t border-line bg-muted/35 p-4 md:p-5 lg:border-t-0 lg:border-l">

        <div className="flex items-center justify-between">
          <h2 className="display text-[17px] font-semibold text-ink">Ticket</h2>
          <div className="flex items-center gap-2">
            <span className="nums text-[11.5px] text-muted-foreground">
              {unitCount > 0 ? `${unitCount} ${unitCount === 1 ? 'ítem' : 'ítems'}` : 'Vacío'}
            </span>
            {cart.length > 0 ? (
              <Button
                className="h-6 px-1.5 text-[11px] text-muted-foreground"
                onClick={() => setCart([])}
                size="xs"
                type="button"
                variant="ghost"
              >
                Limpiar
              </Button>
            ) : null}
          </div>
        </div>

        <div
          className={cn(
            'mt-2 overflow-y-auto',
            variant === 'dialog' ? 'max-h-[30svh] min-h-16 flex-1' : 'max-h-[44svh]',
          )}
        >
          {cart.length === 0 ? (
            <p className="py-6 text-[12.5px] leading-relaxed text-muted-foreground">
              Escaneá un producto o tocá un favorito. Cada línea se ajusta acá antes de cobrar.
            </p>
          ) : (
            <ul className="divide-y divide-line/70">
              {cart.map((line) => (
                <li className="py-2.5" key={line.id}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 text-[12.5px] leading-snug font-medium text-ink">{line.name}</p>
                    <span className="nums shrink-0 text-[12.5px] font-medium text-ink">
                      {formatARS(line.salePriceCents * line.quantity)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between">
                    {isWeightUnit(line.unit) ? (
                      <button
                        className="nums inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-1 text-[11.5px] font-medium text-forest-ink hover:border-forest-ink"
                        onClick={() => setWeighing({ product: line, replace: true })}
                        type="button"
                      >
                        {formatQuantity(line.quantity, line.unit)}
                        <span className="text-muted-foreground">
                          × {formatUnitPrice(line.salePriceCents, line.unit)}
                        </span>
                      </button>
                    ) : (
                      <div className="flex items-center rounded-lg border border-line bg-surface">
                        <button
                          aria-label={`Quitar una unidad de ${line.name}`}
                          className="flex size-7 items-center justify-center text-muted-foreground hover:text-ink"
                          onClick={() => changeQuantity(line.id, -1)}
                          type="button"
                        >
                          <Minus className="size-3" />
                        </button>
                        <span className="nums w-7 text-center text-[12px] font-medium">{line.quantity}</span>
                        <button
                          aria-label={`Agregar una unidad de ${line.name}`}
                          className="flex size-7 items-center justify-center text-muted-foreground hover:text-ink disabled:opacity-40"
                          disabled={line.trackStock && line.quantity >= Number(line.stockQuantity)}
                          onClick={() => changeQuantity(line.id, 1)}
                          type="button"
                        >
                          <Plus className="size-3" />
                        </button>
                      </div>
                    )}
                    <button
                      aria-label={`Quitar ${line.name} del ticket`}
                      className="text-muted-foreground transition-colors hover:text-danger"
                      onClick={() => remove(line.id)}
                      type="button"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <Separator className="my-3 bg-line" />

        <div className="space-y-2 text-[12.5px]">
          <div className="flex items-center justify-between text-muted-foreground">
            <span>Subtotal</span>
            <span className="nums">{formatARS(subtotalCents)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Descuento</span>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[12px] text-muted-foreground">
                $
              </span>
              <Input
                className="nums h-8 w-24 rounded-lg border-line bg-surface pl-6 text-right text-[12.5px]"
                inputMode="decimal"
                onChange={(event) => setDiscount(event.target.value)}
                value={discount}
              />
            </div>
          </div>
          <div className="flex items-end justify-between pt-1">
            <span className="text-[12.5px] font-medium text-muted-foreground">
              Total · {methodLabel}
            </span>
            <span className="nums display text-[30px] leading-none font-bold text-ink">
              {formatARS(totalCents)}
            </span>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-1.5">
          {paymentMethods.map((option) => (
            <button
              className={cn(
                'flex flex-col items-start gap-1 rounded-lg border px-2 py-1.5 text-left transition-all',
                method === option.value
                  ? 'border-forest-ink bg-forest-ink text-paper'
                  : 'border-line bg-surface text-foreground hover:border-line-strong',
              )}
              key={option.value}
              onClick={() => setMethod(option.value)}
              type="button"
            >
              <span className="flex w-full items-center justify-between">
                <span
                  className="size-1.5 rounded-full"
                  style={{ backgroundColor: method === option.value ? '#9fe870' : option.color }}
                />
                <span
                  className={cn(
                    'text-[9.5px] font-medium',
                    method === option.value ? 'text-paper/50' : 'text-muted-foreground/70',
                  )}
                >
                  {option.key}
                </span>
              </span>
              <span className="text-[11.5px] font-medium">{option.label}</span>
            </button>
          ))}
        </div>

        {method === 'cash' ? (
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-[11px] text-muted-foreground">Recibido</span>
              <Input
                className="nums h-9 rounded-lg border-line bg-surface text-right text-[13px]"
                inputMode="decimal"
                onChange={(event) => setReceived(event.target.value)}
                placeholder="0"
                value={received}
              />
            </label>
            <div>
              <span className="mb-1 block text-[11px] text-muted-foreground">Vuelto</span>
              <div
                className={cn(
                  'nums flex h-9 items-center justify-end rounded-lg px-2.5 text-[13px] font-medium',
                  changeCents > 0 ? 'bg-ok-soft text-forest-ink' : 'bg-muted text-muted-foreground',
                )}
              >
                {changeCents > 0 ? formatARS(changeCents) : '—'}
              </div>
            </div>
          </div>
        ) : null}

        {error ? (
          <p className="mt-2 rounded-lg bg-danger-soft px-2.5 py-1.5 text-[11.5px] text-danger">{error}</p>
        ) : null}

        <Button
          className="mt-3 h-12 w-full rounded-xl text-[15px] font-semibold"
          disabled={cart.length === 0 || pending}
          onClick={submit}
          type="button"
        >
          {pending ? 'Cobrando…' : 'Cobrar'}
          <Kbd className="ml-1 border-black/10 bg-black/8 text-forest-ink">F9</Kbd>
        </Button>

        <WeightDialog
          onConfirm={confirmWeight}
          onOpenChange={(open) => {
            if (!open) setWeighing(null);
          }}
          open={Boolean(weighing)}
          product={weighing?.product ?? null}
        />

        <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
          <span>Enter agrega · Esc limpia</span>
          {onClose ? (
            <button className="hover:text-ink" onClick={onClose} type="button">
              Cerrar
            </button>
          ) : null}
        </div>
      </aside>
    </div>
  );
}

function CategoryChip({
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
        'rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors',
        active
          ? 'border-forest-ink bg-forest-ink text-paper'
          : 'border-line bg-surface text-muted-foreground hover:border-line-strong hover:text-foreground',
      )}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}









