'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, CloudOff, Minus, Plus, Receipt, ScanLine, Tag, Trash2 } from 'lucide-react';
import { createSale } from '@/app/actions/sales';
import { ProductThumbnail } from '@/components/catalog/product-thumbnail';
import { CameraScanner } from '@/components/sales/camera-scanner';
import { enqueueOfflineSale } from '@/components/sales/offline-queue';
import {
  OFFLINE_ALLOWED_METHODS,
  POS_PAYMENT_METHODS,
  PaymentPanel,
  parsePesosToCents,
  type SplitPaymentLine,
} from '@/components/sales/payment-panel';
import { useSale } from '@/components/sales/sale-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { gooeyToast } from '@/components/ui/goey-toaster';
import { Input } from '@/components/ui/input';
import { Kbd, KbdGroup } from '@/components/ui/kbd';
import { RollingNumber } from '@/components/ui/rolling-number';
import { Separator } from '@/components/ui/separator';
import { formatARS, formatNumber } from '@/lib/format';
import {
  isFractionalUnit,
  UNIT_SHORT_LABELS,
  type PosProduct,
  type ProductUnit,
} from '@/lib/pos';
import {
  roundQuantity,
  type CartItem,
  type PaymentMethod,
  type SalePaymentInput,
} from '@/lib/sales-validation';

type CartLine =
  | {
      kind: 'catalog';
      key: string;
      product: PosProduct;
      quantity: number;
    }
  | {
      kind: 'free';
      key: string;
      name: string;
      unitPriceCents: number;
      quantity: number;
    };

function available(product: PosProduct) {
  return !product.trackStock || Number(product.stockQuantity) > 0;
}

function lineUnit(line: CartLine): ProductUnit {
  return line.kind === 'catalog' ? line.product.unit : 'unit';
}

function linePriceCents(line: CartLine): number {
  return line.kind === 'catalog' ? line.product.salePriceCents : line.unitPriceCents;
}

function lineSubtotalCents(line: CartLine): number {
  return Math.round(linePriceCents(line) * line.quantity);
}

function lineName(line: CartLine): string {
  return line.kind === 'catalog' ? line.product.name : line.name;
}

export function QuickSale({
  products,
  onClose,
  kioskMode = false,
}: {
  products: PosProduct[];
  onClose?: () => void;
  kioskMode?: boolean;
}) {
  const router = useRouter();
  const { tenantId, isOffline, refreshOfflineQueue } = useSale();
  const [search, setSearch] = useState('');
  const [highlight, setHighlight] = useState(0);
  const [category, setCategory] = useState('all');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [splitLines, setSplitLines] = useState<SplitPaymentLine[]>([]);
  const [cashReceived, setCashReceived] = useState('');
  const [discount, setDiscount] = useState('0');
  const [freeOpen, setFreeOpen] = useState(false);
  const [freeName, setFreeName] = useState('');
  const [freePrice, setFreePrice] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lastTicket, setLastTicket] = useState<{
    saleId: string;
    saleNumber: number;
    changeCents: number;
  } | null>(null);
  const [isPending, startTransition] = useTransition();
  const searchRef = useRef<HTMLInputElement>(null);
  const freeNameRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  const effectiveSplitEnabled = !isOffline && splitEnabled;
  const effectiveMethod: PaymentMethod =
    isOffline && !OFFLINE_ALLOWED_METHODS.has(method) ? 'cash' : method;

  const categoryNames = useMemo(
    () =>
      Array.from(
        new Set(
          products
            .map((product) => product.categoryName)
            .filter((name): name is string => Boolean(name)),
        ),
      ),
    [products],
  );

  const maxResults = kioskMode ? 24 : 8;

  const results = useMemo(() => {
    const pool =
      category === 'all' ? products : products.filter((product) => product.categoryName === category);
    const query = search.trim().toLowerCase();
    if (!query) {
      const quick = pool.filter((product) => product.quickSale);
      return (quick.length > 0 ? quick : pool).slice(0, maxResults);
    }
    const exact = pool.find((product) => product.barcode?.toLowerCase() === query);
    const matches = pool.filter(
      (product) =>
        product.name.toLowerCase().includes(query) ||
        (product.barcode ?? '').toLowerCase().includes(query),
    );
    if (exact) {
      return [exact, ...matches.filter((product) => product.id !== exact.id)].slice(0, maxResults);
    }
    return matches.slice(0, maxResults);
  }, [category, maxResults, products, search]);

  const activeIndex = Math.min(highlight, Math.max(0, results.length - 1));

  const addProduct = useCallback((product: PosProduct) => {
    if (!available(product)) return;
    setError(null);
    setLastTicket(null);
    setCart((current) => {
      const existing = current.find(
        (line) => line.kind === 'catalog' && line.product.id === product.id,
      );
      if (existing && existing.kind === 'catalog') {
        const max = product.trackStock ? Number(product.stockQuantity) : Number.POSITIVE_INFINITY;
        const step = isFractionalUnit(product.unit) ? 0.5 : 1;
        const nextQty = roundQuantity(Math.min(existing.quantity + step, max));
        if (nextQty <= existing.quantity) return current;
        return current.map((line) =>
          line.key === existing.key ? { ...line, quantity: nextQty } : line,
        );
      }
      const initialQty = isFractionalUnit(product.unit)
        ? Math.min(1, product.trackStock ? Number(product.stockQuantity) : 1)
        : 1;
      return [
        ...current,
        { kind: 'catalog', key: `p:${product.id}`, product, quantity: roundQuantity(initialQty) },
      ];
    });
    setSearch('');
    setHighlight(0);
    searchRef.current?.focus();
  }, []);

  const handleBarcodeDetected = useCallback(
    (code: string) => {
      const normalized = code.trim().toLowerCase();
      const match = products.find((p) => p.barcode?.toLowerCase() === normalized);
      if (match) {
        addProduct(match);
        return;
      }
      setSearch(code);
      searchRef.current?.focus();
    },
    [addProduct, products],
  );

  const addFreeItem = () => {
    const trimmed = freeName.trim();
    const priceCents = parsePesosToCents(freePrice);
    if (!trimmed) {
      setError('Ingresá una descripción para el artículo libre.');
      return;
    }
    if (priceCents <= 0) {
      setError('Ingresá un precio mayor a cero para el artículo libre.');
      return;
    }
    setError(null);
    setLastTicket(null);
    setCart((current) => [
      ...current,
      {
        kind: 'free',
        key: `f:${Date.now()}-${current.length}`,
        name: trimmed,
        unitPriceCents: priceCents,
        quantity: 1,
      },
    ]);
    setFreeName('');
    setFreePrice('');
    setFreeOpen(false);
    searchRef.current?.focus();
  };

  const removeLine = (key: string) => {
    setError(null);
    setCart((current) => current.filter((line) => line.key !== key));
  };

  const setExactQuantity = (key: string, nextRaw: number) => {
    setError(null);
    if (!Number.isFinite(nextRaw) || nextRaw <= 0) return;
    setCart((current) =>
      current.map((line) => {
        if (line.key !== key) return line;
        const max =
          line.kind === 'catalog' && line.product.trackStock
            ? Number(line.product.stockQuantity)
            : Number.POSITIVE_INFINITY;
        return { ...line, quantity: roundQuantity(Math.min(nextRaw, max)) };
      }),
    );
  };

  const changeQuantity = (key: string, delta: number) => {
    setError(null);
    setCart((current) =>
      current
        .map((line) => {
          if (line.key !== key) return line;
          const max =
            line.kind === 'catalog' && line.product.trackStock
              ? Number(line.product.stockQuantity)
              : Number.POSITIVE_INFINITY;
          const next = roundQuantity(Math.min(line.quantity + delta, max));
          return { ...line, quantity: next };
        })
        .filter((line) => line.quantity > 0),
    );
  };

  const subtotalCents = cart.reduce((sum, line) => sum + lineSubtotalCents(line), 0);
  const discountCents = parsePesosToCents(discount);
  const totalCents = Math.max(0, subtotalCents - discountCents);

  const toggleSplit = useCallback(() => {
    if (isOffline) return;
    setError(null);
    setSplitEnabled((prev) => {
      if (!prev) {
        const half = Math.floor(totalCents / 2);
        const rest = totalCents - half;
        setSplitLines([
          {
            id: 'split-1',
            method: 'cash',
            amount: half > 0 ? (half / 100).toFixed(2).replace('.', ',') : '',
          },
          {
            id: 'split-2',
            method: 'mercadopago',
            amount: rest > 0 ? (rest / 100).toFixed(2).replace('.', ',') : '',
          },
        ]);
      }
      return !prev;
    });
  }, [isOffline, totalCents]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key.startsWith('F') && event.key.length <= 3) {
        const num = Number(event.key.slice(1));
        if (num >= 1 && num <= 6 && !effectiveSplitEnabled) {
          const selected = POS_PAYMENT_METHODS[num - 1];
          if (selected && (!isOffline || OFFLINE_ALLOWED_METHODS.has(selected.value))) {
            event.preventDefault();
            setMethod(selected.value);
            return;
          }
        }
        if (event.key === 'F7') {
          event.preventDefault();
          setFreeOpen((open) => {
            const next = !open;
            if (next) setTimeout(() => freeNameRef.current?.focus(), 0);
            return next;
          });
          return;
        }
        if (event.key === 'F8') {
          event.preventDefault();
          toggleSplit();
          return;
        }
        if (event.key === 'F9') {
          event.preventDefault();
          if (cart.length > 0 && !isPending) formRef.current?.requestSubmit();
          return;
        }
      }
      if (event.key === '/') {
        event.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (event.key === 'Escape') {
        if (freeOpen) {
          event.preventDefault();
          setFreeOpen(false);
          searchRef.current?.focus();
          return;
        }
        if (search) {
          event.preventDefault();
          setSearch('');
          searchRef.current?.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cart.length, effectiveSplitEnabled, freeOpen, isOffline, isPending, search, toggleSplit]);

  const unitCount = roundQuantity(cart.reduce((sum, line) => sum + line.quantity, 0));
  const methodLabel = effectiveSplitEnabled
    ? 'Pago mixto'
    : (POS_PAYMENT_METHODS.find((item) => item.value === effectiveMethod)?.label ?? 'Efectivo');

  const serializedItems: CartItem[] = cart.map((line) =>
    line.kind === 'catalog'
      ? {
          productId: line.product.baseProductId ?? line.product.id,
          ...(line.product.presentationId ? { presentationId: line.product.presentationId } : {}),
          quantity: line.quantity,
        }
      : { name: line.name, unitPriceCents: line.unitPriceCents, quantity: line.quantity },
  );

  const splitPaymentsPayload: SalePaymentInput[] | null = effectiveSplitEnabled
    ? splitLines
        .map((line) => ({
          method: line.method,
          amountCents: parsePesosToCents(line.amount),
        }))
        .filter((p) => p.amountCents > 0)
    : null;

  const splitMismatch =
    effectiveSplitEnabled &&
    (splitPaymentsPayload === null ||
      splitPaymentsPayload.reduce((sum, p) => sum + p.amountCents, 0) !== totalCents);

  const resetCart = () => {
    setCart([]);
    setDiscount('0');
    setCashReceived('');
    setSplitEnabled(false);
    setSplitLines([]);
    setSearch('');
    setFreeOpen(false);
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (cart.length === 0 || isPending) return;
    if (splitMismatch) {
      setError('La suma de los medios de pago debe coincidir exactamente con el total.');
      return;
    }

    setError(null);
    const cashReceivedCents = cashReceived.trim() ? parsePesosToCents(cashReceived) : null;

    if (isOffline) {
      startTransition(async () => {
        try {
          const clientSaleId = crypto.randomUUID();
          await enqueueOfflineSale({
            clientSaleId,
            tenantId,
            createdAt: new Date().toISOString(),
            items: serializedItems,
            method: effectiveMethod,
            discountCents,
            totalCents,
            cashReceivedCents,
          });
          await refreshOfflineQueue();
          resetCart();
          gooeyToast.success('Venta guardada sin conexión', {
            description: `${formatARS(totalCents)} · Se sincronizará al volver internet.`,
            duration: 4500,
            showProgress: false,
            showTimestamp: false,
            preset: 'snappy',
            sound: false,
          });
          if (!kioskMode) onClose?.();
        } catch (err) {
          setError(
            err instanceof Error ? err.message : 'No se pudo guardar la venta en modo offline.',
          );
        }
      });
      return;
    }

    const formData = new FormData(event.currentTarget);

    startTransition(async () => {
      const result = await createSale(formData);
      if (!result.ok) {
        setError(result.error);
        return;
      }

      resetCart();
      setLastTicket({
        saleId: result.saleId,
        saleNumber: result.saleNumber,
        changeCents: result.changeCents,
      });

      const changeHint =
        result.changeCents > 0 ? ` · Vuelto: ${formatARS(result.changeCents)}` : '';
      gooeyToast.success(`Venta #${result.saleNumber} registrada`, {
        description: `${formatARS(result.totalCents)}${changeHint}`,
        duration: 4500,
        showProgress: false,
        showTimestamp: false,
        preset: 'snappy',
        sound: false,
      });

      router.refresh();
      if (!kioskMode) {
        onClose?.();
      } else {
        searchRef.current?.focus();
      }
    });
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
      <div className="min-w-0 space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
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
                  if (product) addProduct(product);
                }
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setHighlight((current) =>
                    Math.min(current + 1, Math.max(0, results.length - 1)),
                  );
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
          <CameraScanner onDetected={handleBarcodeDetected} />
          <Button
            className="h-14 shrink-0 px-4"
            onClick={() => {
              setFreeOpen((prev) => {
                const next = !prev;
                if (next) setTimeout(() => freeNameRef.current?.focus(), 0);
                return next;
              });
            }}
            type="button"
            variant={freeOpen ? 'default' : 'outline'}
          >
            <Tag className="size-4" />
            <span className="hidden sm:inline">Libre</span>
            <Kbd className="hidden sm:inline-flex">F7</Kbd>
          </Button>
        </div>

        {freeOpen ? (
          <div className="rounded-[10px] border border-forest-ink/25 bg-linen-mist/70 p-3">
            <div className="mb-2 flex items-center justify-between text-xs font-medium text-forest-ink">
              <span>Agregar artículo libre (sin cargar al catálogo)</span>
              <Kbd>Esc</Kbd>
            </div>
            <div className="flex flex-wrap gap-2">
              <Input
                className="min-w-[180px] flex-1 bg-paper"
                onChange={(event) => setFreeName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    addFreeItem();
                  }
                }}
                placeholder="Ej. Carga SUBE, hielo, promo..."
                ref={freeNameRef}
                value={freeName}
              />
              <Input
                className="w-32 bg-paper text-right font-mono tabular-nums"
                inputMode="decimal"
                onChange={(event) => setFreePrice(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    addFreeItem();
                  }
                }}
                placeholder="Precio $"
                value={freePrice}
              />
              <Button onClick={addFreeItem} type="button">
                Agregar
              </Button>
            </div>
          </div>
        ) : null}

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
            <Kbd>F7</Kbd> artículo libre
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Kbd>F8</Kbd> pago mixto
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Kbd>F9</Kbd> cobrar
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
              ? 'Todavía no cargaste mercadería. Podés cobrar un artículo libre con F7.'
              : 'Ningún producto coincide. Probá con otro código o nombre.'}
          </div>
        ) : (
          <div
            className={
              kioskMode ? 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3' : 'grid gap-2 sm:grid-cols-2'
            }
          >
            {results.map((product, index) => {
              const canSell = available(product);
              const selected = index === activeIndex;
              return (
                <button
                  className={`flex flex-col justify-between gap-2 rounded-[10px] border text-left transition-colors ${
                    kioskMode ? 'min-h-28 p-5' : 'p-4'
                  } ${
                    selected
                      ? 'border-forest-ink bg-linen-mist'
                      : 'border-border bg-paper hover:bg-linen-mist/60'
                  } ${canSell ? '' : 'cursor-not-allowed opacity-50'}`}
                  disabled={!canSell}
                  key={product.id}
                  onClick={() => addProduct(product)}
                  type="button"
                >
                  <span className="flex items-start gap-3">
                    {product.imageUrl ? (
                      <ProductThumbnail
                        alt={product.name}
                        size={kioskMode ? 'md' : 'sm'}
                        src={product.imageUrl}
                      />
                    ) : null}
                    <span className="flex min-w-0 flex-1 items-start justify-between gap-2">
                      <span
                        className={`font-semibold text-foreground ${kioskMode ? 'text-base' : ''}`}
                      >
                        {product.name}
                      </span>
                      <span className="shrink-0 font-mono text-sm font-semibold tabular-nums">
                        {formatARS(product.salePriceCents)}
                        {isFractionalUnit(product.unit) ? (
                          <span className="text-xs font-normal text-muted-foreground">
                            /{UNIT_SHORT_LABELS[product.unit]}
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </span>
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    {canSell
                      ? `${formatNumber(Number(product.stockQuantity))} ${UNIT_SHORT_LABELS[product.unit]} en stock`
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
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-black tracking-[-0.03em] text-obsidian">Carrito</h2>
            {isOffline ? (
              <Badge className="gap-1" variant="outline">
                <CloudOff className="size-3" />
                Offline
              </Badge>
            ) : null}
          </div>
          <span className="font-mono text-sm text-muted-foreground tabular-nums">
            {cart.length > 0 ? `${formatNumber(unitCount)} ítems` : 'Vacío'}
          </span>
        </div>

        {lastTicket && kioskMode ? (
          <div className="flex items-center justify-between gap-2 rounded-[10px] border border-lime-voltage/70 bg-linen-mist px-3 py-2 text-xs text-forest-ink">
            <span>
              Última: <strong>#{lastTicket.saleNumber}</strong>
              {lastTicket.changeCents > 0
                ? ` · Vuelto ${formatARS(lastTicket.changeCents)}`
                : ''}
            </span>
            <Button
              onClick={() => router.push(`/ventas/${lastTicket.saleId}/ticket`)}
              size="xs"
              type="button"
              variant="outline"
            >
              <Receipt className="size-3.5" />
              Ticket
            </Button>
          </div>
        ) : null}

        <div className="max-h-[30vh] min-h-24 divide-y divide-border overflow-y-auto">
          {cart.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">
              Escaneá o buscá un producto. Enter lo agrega al carrito.
            </p>
          ) : (
            cart.map((line) => {
              const unit = lineUnit(line);
              const fractional = isFractionalUnit(unit);
              const step = fractional ? 0.25 : 1;

              return (
                <div className="py-3" key={line.key}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{lineName(line)}</p>
                      {line.kind === 'free' ? (
                        <p className="text-[11px] text-muted-foreground">Artículo libre</p>
                      ) : null}
                    </div>
                    <span className="shrink-0 font-mono text-sm font-medium tabular-nums">
                      {formatARS(lineSubtotalCents(line))}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <Button
                        aria-label={`Restar ${lineName(line)}`}
                        onClick={() => changeQuantity(line.key, -step)}
                        size="icon-sm"
                        type="button"
                        variant="outline"
                      >
                        <Minus />
                      </Button>
                      {fractional ? (
                        <div className="flex items-center gap-1">
                          <Input
                            aria-label={`Cantidad en ${UNIT_SHORT_LABELS[unit]}`}
                            className="h-8 w-20 bg-paper text-center font-mono text-xs tabular-nums"
                            inputMode="decimal"
                            onChange={(event) => {
                              const val = Number(event.target.value.replace(',', '.'));
                              if (Number.isFinite(val) && val > 0) {
                                setExactQuantity(line.key, val);
                              }
                            }}
                            value={String(line.quantity)}
                          />
                          <span className="text-xs text-muted-foreground">
                            {UNIT_SHORT_LABELS[unit]}
                          </span>
                        </div>
                      ) : (
                        <span className="w-8 text-center font-mono text-sm tabular-nums">
                          {line.quantity}
                        </span>
                      )}
                      <Button
                        aria-label={`Sumar ${lineName(line)}`}
                        onClick={() => changeQuantity(line.key, step)}
                        size="icon-sm"
                        type="button"
                        variant="outline"
                      >
                        <Plus />
                      </Button>
                    </div>
                    {fractional && linePriceCents(line) > 0 ? (
                      <Input
                        aria-label="Calcular cantidad por importe en pesos"
                        className="h-8 w-24 bg-paper text-right font-mono text-xs tabular-nums"
                        inputMode="decimal"
                        onBlur={(event) => {
                          const targetCents = parsePesosToCents(event.target.value);
                          if (targetCents > 0) {
                            setExactQuantity(line.key, targetCents / linePriceCents(line));
                            event.target.value = '';
                          }
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            const targetCents = parsePesosToCents(event.currentTarget.value);
                            if (targetCents > 0) {
                              setExactQuantity(line.key, targetCents / linePriceCents(line));
                              event.currentTarget.value = '';
                            }
                          }
                        }}
                        placeholder="$ importe"
                      />
                    ) : null}
                    <Button
                      aria-label={`Quitar ${lineName(line)} del carrito`}
                      onClick={() => removeLine(line.key)}
                      size="icon-sm"
                      type="button"
                      variant="ghost"
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <Separator />

        <PaymentPanel
          cashReceived={cashReceived}
          isOffline={isOffline}
          method={effectiveMethod}
          onCashReceivedChange={(value) => {
            setError(null);
            setCashReceived(value);
          }}
          onMethodChange={(next) => {
            setError(null);
            setMethod(next);
          }}
          onSplitLinesChange={(lines) => {
            setError(null);
            setSplitLines(lines);
          }}
          onToggleSplit={toggleSplit}
          splitEnabled={effectiveSplitEnabled}
          splitLines={splitLines}
          totalCents={totalCents}
        />

        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-muted-foreground">Descuento ($)</span>
          <Input
            className="h-9 w-28 bg-paper text-right font-mono tabular-nums"
            inputMode="decimal"
            onChange={(event) => {
              setError(null);
              setDiscount(event.target.value);
            }}
            value={discount}
          />
        </div>

        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-muted-foreground">Total</p>
            <p className="text-xs text-muted-foreground">
              {methodLabel}
              {cart.length > 0 ? ` · ${formatNumber(unitCount)} u.` : ''}
            </p>
          </div>
          <p className="font-mono text-4xl font-semibold tracking-tight text-obsidian tabular-nums sm:text-5xl">
            <RollingNumber
              format={(value) => formatARS(Math.round(value * 100))}
              precision={2}
              value={totalCents / 100}
            />
          </p>
        </div>

        {error ? (
          <div
            className="flex items-start gap-2 rounded-[10px] border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
            role="alert"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} ref={formRef}>
          <input name="items" type="hidden" value={JSON.stringify(serializedItems)} />
          <input name="discount" type="hidden" value={discount} />
          <input name="method" type="hidden" value={effectiveMethod} />
          {splitPaymentsPayload ? (
            <input name="payments" type="hidden" value={JSON.stringify(splitPaymentsPayload)} />
          ) : null}
          {cashReceived.trim() ? (
            <input name="cashReceived" type="hidden" value={cashReceived} />
          ) : null}
          <Button
            className="h-14 w-full text-lg"
            disabled={cart.length === 0 || isPending || splitMismatch}
            size="lg"
            type="submit"
          >
            {isPending
              ? 'Cobrando...'
              : isOffline
                ? 'Cobrar offline'
                : 'Cobrar'}
            {!isPending ? <Kbd className="ml-2 bg-forest-ink/10 text-forest-ink">F9</Kbd> : null}
          </Button>
        </form>
      </div>
    </div>
  );
}
