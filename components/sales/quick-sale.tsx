'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Minus, Plus, Printer, ScanLine, Trash2, X } from 'lucide-react';
import { createSale, type SaleInvoiceResult } from '@/app/actions/sales';
import { CashMovementButton } from '@/components/cash/cash-movement-dialog';
import { InvoiceRecipientDialog } from '@/components/sales/invoice-recipient-dialog';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Kbd, KbdGroup } from '@/components/ui/kbd';
import {
  PaymentPanel,
  POS_PAYMENT_METHODS,
  type SplitPaymentLine,
} from '@/components/sales/payment-panel';
import { WeightDialog } from '@/components/sales/weight-dialog';
import {
  formatInvoiceNumber,
  INVOICE_TYPE_LABELS,
  type InvoiceType,
} from '@/lib/arca-rules';
import {
  centsFromInput,
  formatARS,
  formatQuantity,
  formatUnitPrice,
  isWeightUnit,
  methodLabel,
} from '@/lib/format';
import {
  EMPTY_INVOICE_RECIPIENT,
  formatRecipientSummary,
  previewInvoiceForRecipient,
  type InvoiceRecipientDraft,
  type PosFiscalInfo,
} from '@/lib/invoice-recipient';
import { computeChangeCents, type PaymentMethod } from '@/lib/sales-validation';
import { formatStockQty, getStockStatus } from '@/lib/stock-status';
import type { PosProduct } from '@/lib/pos';
import { notify, notifyError } from '@/lib/toast';
import { cn } from '@/lib/utils';

type CartLine = PosProduct & { quantity: number };

type LastSale = {
  saleId: string;
  number: number;
  totalCents: number;
  changeCents: number;
  invoice: SaleInvoiceResult;
};

function available(product: PosProduct) {
  return !product.trackStock || Number(product.stockQuantity) > 0;
}

function toMoneyInputString(cents: number) {
  return (cents / 100).toFixed(2);
}

export function QuickSale({
  products,
  cashOpen = true,
  onClose,
  variant = 'dialog',
  fiscal,
}: {
  products: PosProduct[];
  cashOpen?: boolean;
  onClose?: () => void;
  variant?: 'dialog' | 'page';
  fiscal?: PosFiscalInfo;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [pageHeight, setPageHeight] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [highlight, setHighlight] = useState(0);
  const [category, setCategory] = useState('all');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [splitLines, setSplitLines] = useState<SplitPaymentLine[]>([]);
  const [discount, setDiscount] = useState('0');
  const [received, setReceived] = useState('');
  const [weighing, setWeighing] = useState<{ product: PosProduct; replace: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastSale, setLastSale] = useState<LastSale | null>(null);
  const [invoiceRequested, setInvoiceRequested] = useState(false);
  const [invoiceRecipient, setInvoiceRecipient] = useState<InvoiceRecipientDraft>({
    ...EMPTY_INVOICE_RECIPIENT,
  });
  const [recipientDialogOpen, setRecipientDialogOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const searchRef = useRef<HTMLInputElement>(null);
  const asideRef = useRef<HTMLElement>(null);
  const inFlightRef = useRef(false);
  const clientSaleIdRef = useRef<string | null>(null);

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  /**
   * En la página /ventas ajustamos el alto del POS al espacio visible debajo del topbar
   * para que el ticket completo (totales, medios de pago y Cobrar) entre en una pantalla
   * en lugar de quedar parte abajo del fold.
   */
  useEffect(() => {
    if (variant !== 'page') return;
    const update = () => {
      const el = rootRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const next = Math.max(440, Math.floor(window.innerHeight - top - 16));
      setPageHeight((prev) => (prev === next ? prev : next));
    };
    update();
    document.fonts?.ready.then(update).catch(() => {});
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [variant]);

  const focusSearch = () => {
    searchRef.current?.focus();
  };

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

  const favorites = useMemo(
    () => products.filter((product) => product.quickSale).slice(0, 9),
    [products],
  );

  const results = useMemo(() => {
    const pool = category === 'all' ? products : products.filter((product) => product.categoryName === category);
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

  const warnStockLimit = (product: PosProduct) => {
    const availableStock = product.trackStock ? Number(product.stockQuantity) : 0;
    const msg = `${product.name}: llegaste al límite de stock (${formatStockQty(availableStock)} disponibles). No se agregó más.`;
    setError(msg);
    notify('Límite de stock alcanzado', msg, 'warning');
    setSearch('');
    setHighlight(0);
    focusSearch();
  };

  const add = (product: PosProduct) => {
    if (!available(product)) {
      warnStockLimit(product);
      return;
    }
    if (isWeightUnit(product.unit)) {
      setSearch('');
      setHighlight(0);
      setWeighing({ product, replace: false });
      return;
    }
    const existing = cart.find((item) => item.id === product.id);
    const max = product.trackStock ? Number(product.stockQuantity) : Number.POSITIVE_INFINITY;
    if (existing && existing.quantity + 1 > max) {
      warnStockLimit(product);
      return;
    }

    setCart((current) => {
      const line = current.find((item) => item.id === product.id);
      if (line) {
        return current.map((item) =>
          item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item,
        );
      }
      return [...current, { ...product, quantity: 1 }];
    });
    setError(null);
    setSearch('');
    setHighlight(0);
    focusSearch();
  };

  const confirmWeight = (quantity: number) => {
    if (!weighing || quantity <= 0) return;
    const product = weighing.product;
    const max = product.trackStock ? Number(product.stockQuantity) : Number.POSITIVE_INFINITY;
    const existing = cart.find((item) => item.id === product.id);
    const requestedTotal = weighing.replace || !existing ? quantity : existing.quantity + quantity;

    if (product.trackStock && requestedTotal > max + 1e-9) {
      const msg = `${product.name}: pediste más de lo disponible (${formatQuantity(max, product.unit)} en stock).`;
      setError(msg);
      notify('Stock insuficiente', msg, 'warning');
      return;
    }

    setCart((current) => {
      const line = current.find((item) => item.id === product.id);
      if (!line) return [...current, { ...product, quantity }];
      return current.map((item) =>
        item.id === product.id
          ? { ...item, quantity: weighing.replace ? quantity : item.quantity + quantity }
          : item,
      );
    });
    setError(null);
    setWeighing(null);
    setSearch('');
    setHighlight(0);
    focusSearch();
  };

  const remove = (id: string) => {
    const next = cart.filter((item) => item.id !== id);
    setCart(next);
    if (next.length === 0) clientSaleIdRef.current = null;
    focusSearch();
  };

  const changeQuantity = (id: string, delta: number) => {
    const target = cart.find((item) => item.id === id);
    if (target && delta > 0 && target.trackStock) {
      const max = Number(target.stockQuantity);
      if (target.quantity + delta > max) {
        warnStockLimit(target);
        return;
      }
    }
    setCart((current) =>
      current
        .map((item) => (item.id === id ? { ...item, quantity: item.quantity + delta } : item))
        .filter((item) => item.quantity > 0),
    );
    focusSearch();
  };

  const clearCart = () => {
    setCart([]);
    setDiscount('0');
    setReceived('');
    setSplitEnabled(false);
    setSplitLines([]);
    setInvoiceRequested(false);
    setInvoiceRecipient({ ...EMPTY_INVOICE_RECIPIENT });
    clientSaleIdRef.current = null;
    setError(null);
    focusSearch();
  };

  const subtotalCents = cart.reduce(
    (sum, line) => sum + Math.round(line.salePriceCents * line.quantity),
    0,
  );
  const discountCents = Math.max(0, centsFromInput(discount));
  const discountTooHigh = discountCents > subtotalCents;
  const totalCents = Math.max(0, subtotalCents - discountCents);
  const unitCount = cart.length;

  const handleToggleSplit = () => {
    if (!splitEnabled) {
      setSplitEnabled(true);
      if (splitLines.length < 2) {
        const cashSeed = Math.floor(totalCents / 200) * 100;
        setSplitLines([
          { id: 'split-cash', method: 'cash', amount: toMoneyInputString(cashSeed) },
          {
            id: 'split-rest',
            method: 'mercadopago',
            amount: toMoneyInputString(totalCents - cashSeed),
          },
        ]);
      }
    } else {
      setSplitEnabled(false);
    }
  };

  const normalizedSplitPayments = splitLines
    .map((line) => ({ method: line.method, amountCents: centsFromInput(line.amount) }))
    .filter((p) => p.amountCents > 0);
  const splitSumCents = normalizedSplitPayments.reduce((sum, p) => sum + p.amountCents, 0);
  const paymentsBalanced =
    !splitEnabled ||
    (splitSumCents === totalCents && (totalCents === 0 || normalizedSplitPayments.length > 0));

  const cashDueCents = splitEnabled
    ? normalizedSplitPayments
        .filter((p) => p.method === 'cash')
        .reduce((sum, p) => sum + p.amountCents, 0)
    : method === 'cash'
      ? totalCents
      : 0;

  const receivedCents = received.trim() ? centsFromInput(received) : null;
  const { missingCents } = computeChangeCents(cashDueCents, receivedCents ?? 0);
  const cashShortfallCents = receivedCents !== null && missingCents > 0 ? missingCents : 0;

  const paymentSummaryLabel = splitEnabled ? 'Pago mixto' : methodLabel(method);
  const emitterTaxCondition = fiscal?.emitterTaxCondition ?? 'monotributo';
  const defaultInvoicePreview = previewInvoiceForRecipient(
    emitterTaxCondition,
    'consumidor_final',
  );
  const selectedInvoicePreview = previewInvoiceForRecipient(
    emitterTaxCondition,
    invoiceRecipient.taxCondition,
  );

  const canSubmit =
    cart.length > 0 &&
    !pending &&
    !weighing &&
    !discountTooHigh &&
    paymentsBalanced &&
    cashShortfallCents === 0;

  const submit = () => {
    if (inFlightRef.current || pending) return;

    if (cart.length === 0) {
      setError('El ticket está vacío. Agregá productos antes de cobrar.');
      scrollToTicket();
      return;
    }
    if (discountTooHigh) {
      setError('El descuento no puede superar el subtotal del ticket.');
      return;
    }
    if (!paymentsBalanced) {
      const diff = totalCents - splitSumCents;
      setError(
        diff > 0
          ? `Faltan ${formatARS(diff)} en los medios de pago del pago mixto.`
          : `Sobran ${formatARS(Math.abs(diff))} en los medios de pago del pago mixto.`,
      );
      scrollToTicket();
      return;
    }
    if (cashShortfallCents > 0) {
      setError(`El efectivo recibido no alcanza: faltan ${formatARS(cashShortfallCents)}.`);
      return;
    }

    inFlightRef.current = true;
    setError(null);
    if (!clientSaleIdRef.current) {
      clientSaleIdRef.current = crypto.randomUUID();
    }

    const formData = new FormData();
    formData.set(
      'items',
      JSON.stringify(
        cart.map((line) => ({
          productId: line.presentationId ? (line.baseProductId ?? line.id) : line.id,
          ...(line.presentationId ? { presentationId: line.presentationId } : {}),
          quantity: line.quantity,
        })),
      ),
    );
    formData.set('discount', toMoneyInputString(discountCents));
    formData.set('method', method);
    formData.set('clientSaleId', clientSaleIdRef.current);
    if (splitEnabled && normalizedSplitPayments.length > 0) {
      formData.set('payments', JSON.stringify(normalizedSplitPayments));
    }
    if (receivedCents !== null) {
      formData.set('cashReceived', toMoneyInputString(receivedCents));
    }
    if (invoiceRequested && fiscal?.configured) {
      formData.set('invoice', 'true');
      formData.set('invoiceTaxCondition', invoiceRecipient.taxCondition);
      formData.set('invoiceDocNumber', invoiceRecipient.docNumber);
      formData.set('invoiceName', invoiceRecipient.name);
    }

    startTransition(async () => {
      try {
        const result = await createSale(formData);
        if (!result.ok) {
          setError(result.error);
          notify('No se pudo cobrar', result.error, 'error');
          scrollToTicket();
          return;
        }

        setLastSale({
          saleId: result.saleId,
          number: result.saleNumber,
          totalCents: result.totalCents,
          changeCents: result.changeCents,
          invoice: result.invoice,
        });
        const saleDescription = `${formatARS(result.totalCents)}${result.changeCents > 0 ? ` · Vuelto ${formatARS(result.changeCents)}` : ''}`;
        if (result.invoice.requested && result.invoice.ok) {
          const invoiceLabel = `${INVOICE_TYPE_LABELS[result.invoice.invoiceType as InvoiceType] ?? 'Factura'} ${formatInvoiceNumber(result.invoice.pointOfSale ?? 1, result.invoice.number ?? 0)}`;
          notify(`Venta #${result.saleNumber} cobrada · ${invoiceLabel}`, saleDescription);
        } else if (result.invoice.requested && !result.invoice.ok) {
          notify(
            `Venta #${result.saleNumber} cobrada`,
            `No se emitió la factura: ${result.invoice.error ?? 'quedó pendiente en Facturación.'}`,
            'warning',
          );
        } else {
          notify(`Venta #${result.saleNumber} cobrada`, saleDescription);
        }

        setCart([]);
        setDiscount('0');
        setReceived('');
        setSplitEnabled(false);
        setSplitLines([]);
        setInvoiceRequested(false);
        setInvoiceRecipient({ ...EMPTY_INVOICE_RECIPIENT });
        clientSaleIdRef.current = null;
        setSearch('');
        setHighlight(0);
        focusSearch();
      } catch (cause) {
        notifyError(cause, 'No pudimos confirmar el cobro. Reintentá con el mismo ticket para no duplicarlo.');
        setError('No pudimos confirmar el cobro por un problema de conexión. Reintentá Cobrar (usa la misma clave de venta).');
        scrollToTicket();
      } finally {
        inFlightRef.current = false;
      }
    });
  };

  const scrollToTicket = () => {
    if (!asideRef.current) return;
    // El padre directo es el grid del POS: si mide < 700px, el ticket está apilado abajo.
    const gridEl = asideRef.current.parentElement;
    const width = gridEl ? gridEl.clientWidth : window.innerWidth;
    if (width < 680) {
      asideRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const closeWeightDialog = (nextOpen: boolean) => {
    if (!nextOpen) {
      setWeighing(null);
      setSearch('');
      setHighlight(0);
      focusSearch();
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      // Ignorar atajos solo si hay otro modal abierto distinto del que contiene a este POS (p. ej. el modal V).
      const ownDialog = searchRef.current?.closest('[data-slot="dialog-content"]') ?? null;
      const openDialogsCount = document.querySelectorAll('[data-slot="dialog-content"]').length;
      const otherDialogOpen = ownDialog ? openDialogsCount > 1 : openDialogsCount > 0;

      if (event.key === 'F9') {
        event.preventDefault();
        if (event.repeat || otherDialogOpen) return;
        submit();
        return;
      }
      if (otherDialogOpen) return;

      if (/^F[1-6]$/.test(event.key)) {
        const selected = POS_PAYMENT_METHODS[Number(event.key.slice(1)) - 1];
        if (selected) {
          event.preventDefault();
          setSplitEnabled(false);
          setMethod(selected.value);
          focusSearch();
        }
        return;
      }
      if (event.key === 'F8') {
        event.preventDefault();
        handleToggleSplit();
        focusSearch();
        return;
      }
      // 1-9 sin modificador quedan reservados para el teclado del lector de código de barras.
      if (event.shiftKey && /^Digit[1-9]$/.test(event.code)) {
        const product = favorites[Number(event.code.slice(5)) - 1];
        if (product) {
          event.preventDefault();
          add(product);
        }
        return;
      }
      if (event.key === '/' && document.activeElement !== searchRef.current) {
        event.preventDefault();
        focusSearch();
        return;
      }
      if (event.key === 'Escape' && search) {
        event.preventDefault();
        setSearch('');
        focusSearch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const weighingMaxQuantity = weighing?.product.trackStock
    ? Math.max(
        0,
        Number(weighing.product.stockQuantity) -
          (weighing.replace
            ? 0
            : (cart.find((line) => line.id === weighing.product.id)?.quantity ?? 0)),
      )
    : undefined;

  return (
    <div
      className={cn('@container/pos', variant === 'dialog' && 'h-full min-h-0')}
      ref={rootRef}
      style={
        variant === 'page'
          ? ({
              '--pos-height': pageHeight ? `${pageHeight}px` : 'calc(100svh - 12rem)',
            } as React.CSSProperties)
          : undefined
      }
    >
      <div
        className={cn(
          'grid grid-cols-1 items-start @min-[680px]/pos:grid-cols-[minmax(0,1fr)_320px] @min-[1120px]/pos:grid-cols-[minmax(0,1fr)_380px]',
          variant === 'page'
            ? '@min-[680px]/pos:h-[var(--pos-height)] @min-[680px]/pos:min-h-[440px] @min-[680px]/pos:items-stretch'
            : '@min-[680px]/pos:h-full @min-[680px]/pos:min-h-0 @min-[680px]/pos:items-stretch',
        )}
      >
        {/* Columna de búsqueda y productos */}
        <div className="@container/products flex min-w-0 flex-col gap-3 p-4 md:p-5 @min-[680px]/pos:h-full @min-[680px]/pos:min-h-0 @min-[680px]/pos:overflow-y-auto @min-[680px]/pos:[scrollbar-color:var(--line-strong)_transparent] @min-[680px]/pos:[scrollbar-width:thin]">
          <div className="relative">
            <ScanLine className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Escanear o buscar producto"
              className="h-11 rounded-xl border-line-strong bg-surface pl-10 text-[15px] shadow-[inset_0_1px_2px_rgba(15,29,7,0.04)]"
              onChange={(event) => {
                setSearch(event.target.value);
                setHighlight(0);
              }}
              onFocus={(event) => event.currentTarget.select()}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  const query = search.trim().toLowerCase();
                  if (!query) return;
                  const exact = products.find(
                    (product) => product.barcode?.trim().toLowerCase() === query,
                  );
                  const product = exact ?? results[activeIndex];
                  if (product) {
                    add(product);
                    return;
                  }
                  // Un escaneo sin coincidencia no debe dejar residuos que se peguen al próximo código.
                  notify('Producto no encontrado', `No hay ningún producto con el código ${search.trim()}.`, 'warning');
                  setError(`No se encontró ningún producto con "${search.trim()}".`);
                  setSearch('');
                  setHighlight(0);
                  focusSearch();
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
              <Kbd>Shift</Kbd>+<Kbd>1-9</Kbd> favoritos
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
              <Kbd>F8</Kbd> mixto
            </span>
            <span className="inline-flex items-center gap-1">
              <Kbd>F9</Kbd> cobrar
            </span>
          </div>

          {categoryNames.length > 1 ? (
            <div className="-mx-1 flex flex-wrap gap-1.5 px-1">
              <CategoryChip
                active={category === 'all'}
                onClick={() => {
                  setCategory('all');
                  focusSearch();
                }}
              >
                Todas
              </CategoryChip>
              {categoryNames.map((name) => (
                <CategoryChip
                  active={category === name}
                  key={name}
                  onClick={() => {
                    setCategory(name);
                    focusSearch();
                  }}
                >
                  {name}
                </CategoryChip>
              ))}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <p className="text-[11.5px] font-medium tracking-[0.03em] text-muted-foreground">
              {searching ? `Resultados para “${search.trim()}”` : 'Venta rápida'}
            </p>
            <div className="flex items-center gap-2.5 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <span className="size-2 rounded-full bg-danger" /> Stock bajo/mínimo
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="size-2 rounded-full bg-warn" /> Por bajar
              </span>
            </div>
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
            <div className="grid auto-rows-min grid-cols-1 gap-2 @min-[380px]/products:grid-cols-2 @min-[700px]/products:grid-cols-3">
              {results.map((product, index) => {
                const canSell = available(product);
                const selected = index === activeIndex;
                const stockStatus = getStockStatus(product);
                const inCartQty = cart.find((item) => item.id === product.id)?.quantity ?? 0;
                return (
                  <button
                    className={cn(
                      'group relative flex min-h-[72px] flex-col justify-between gap-2 rounded-xl border bg-surface p-2.5 text-left transition-all',
                      selected && !searching
                        ? 'border-forest-ink ring-1 ring-forest-ink'
                        : 'border-line hover:border-line-strong hover:bg-muted/40',
                      canSell ? '' : 'cursor-not-allowed opacity-60',
                    )}
                    disabled={!canSell}
                    key={product.id}
                    onClick={() => add(product)}
                    title={stockStatus.detailText}
                    type="button"
                  >
                    <span className="flex items-center gap-3">
                      {product.imageUrl ? (
                        <Image
                          alt={product.name}
                          className="size-12 shrink-0 rounded-md object-cover"
                          height={48}
                          src={product.imageUrl}
                          unoptimized
                          width={48}
                        />
                      ) : (
                        <span className="flex size-12 shrink-0 items-center justify-center rounded-md bg-muted text-base font-semibold text-muted-foreground">
                          {product.name.charAt(0).toUpperCase()}
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 text-[13px] leading-snug font-medium text-ink">
                          {product.name}
                        </span>
                        <span className="mt-1 block font-mono text-[13.5px] font-semibold text-ink">
                          {formatUnitPrice(product.salePriceCents, product.unit)}
                        </span>
                      </span>
                      {!searching && index < 9 ? (
                        <span className="nums flex size-5 shrink-0 items-center justify-center rounded-md bg-muted text-[10.5px] font-semibold text-muted-foreground">
                          {index + 1}
                        </span>
                      ) : null}
                    </span>
                    <span className="flex items-center justify-between gap-1.5">
                      {stockStatus.isCritical ? (
                        <Badge variant="destructive">{stockStatus.badgeText}</Badge>
                      ) : stockStatus.isWarning ? (
                        <Badge variant="warn">{stockStatus.badgeText}</Badge>
                      ) : (
                        <span className="font-mono text-[10.5px] text-muted-foreground tabular-nums">
                          {stockStatus.level === 'untracked'
                            ? 'Stock libre'
                            : `${formatQuantity(Number(product.stockQuantity), product.unit)}`}
                        </span>
                      )}
                      {inCartQty > 0 ? (
                        <span className="nums rounded-full bg-forest-ink px-1.5 py-0.5 text-[10px] font-semibold text-paper">
                          Ticket: {formatStockQty(inCartQty)}
                        </span>
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Ticket a la derecha (cuando el contenedor tiene >= 680px de ancho) */}
        <aside
          className="flex w-full min-w-0 flex-col border-t border-line bg-muted/35 @min-[680px]/pos:h-full @min-[680px]/pos:min-h-0 @min-[680px]/pos:overflow-hidden @min-[680px]/pos:border-t-0 @min-[680px]/pos:border-l"
          ref={asideRef}
        >
          <div className="px-4 pt-4 @min-[680px]/pos:flex @min-[680px]/pos:min-h-0 @min-[680px]/pos:flex-1 @min-[680px]/pos:flex-col @min-[680px]/pos:overflow-y-auto @min-[680px]/pos:overscroll-contain @min-[680px]/pos:[scrollbar-color:var(--line-strong)_transparent] @min-[680px]/pos:[scrollbar-width:thin]">
          {lastSale ? (
            <div className="mb-3 shrink-0 rounded-xl border border-forest-ink/20 bg-ok-soft px-3 py-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[12.5px] font-semibold text-forest-ink">
                    Venta #{lastSale.number} · {formatARS(lastSale.totalCents)}
                  </p>
                  {lastSale.changeCents > 0 ? (
                    <p className="text-[11.5px] font-medium text-forest-ink">
                      Vuelto: {formatARS(lastSale.changeCents)}
                    </p>
                  ) : null}
                  {lastSale.invoice.requested ? (
                    lastSale.invoice.ok ? (
                      <p className="text-[11px] font-medium text-forest-ink">
                        {INVOICE_TYPE_LABELS[lastSale.invoice.invoiceType as InvoiceType] ??
                          'Factura'}{' '}
                        {formatInvoiceNumber(
                          lastSale.invoice.pointOfSale ?? 1,
                          lastSale.invoice.number ?? 0,
                        )}
                        {lastSale.invoice.cae ? ` · CAE ${lastSale.invoice.cae}` : ''}
                      </p>
                    ) : (
                      <p className="text-[11px] font-medium text-warn">
                        Factura pendiente:{' '}
                        {lastSale.invoice.error ?? 'reintentá desde Facturación.'}
                      </p>
                    )
                  ) : null}
                </div>
                <button
                  aria-label="Ocultar aviso de última venta"
                  className="text-muted-foreground hover:text-ink"
                  onClick={() => setLastSale(null)}
                  type="button"
                >
                  <X className="size-3.5" />
                </button>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <a
                  className={buttonVariants({ size: 'xs', variant: 'default' })}
                  href={`/ventas/${lastSale.saleId}/ticket?autoPrint=1`}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  <Printer className="size-3" />
                  Imprimir ticket
                </a>
                <Link
                  className={buttonVariants({ size: 'xs', variant: 'outline' })}
                  href={`/ventas/${lastSale.saleId}/ticket`}
                  target="_blank"
                >
                  Ver ticket
                </Link>
                {lastSale.invoice.requested &&
                lastSale.invoice.ok &&
                lastSale.invoice.invoiceId &&
                fiscal?.canViewInvoices ? (
                  <Link
                    className={buttonVariants({ size: 'xs', variant: 'outline' })}
                    href={`/facturacion/${lastSale.invoice.invoiceId}`}
                    target="_blank"
                  >
                    Ver factura
                  </Link>
                ) : null}
                {lastSale.invoice.requested &&
                !lastSale.invoice.ok &&
                fiscal?.canViewInvoices ? (
                  <Link
                    className={buttonVariants({ size: 'xs', variant: 'outline' })}
                    href="/facturacion"
                    target="_blank"
                  >
                    Ir a Facturación
                  </Link>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="flex shrink-0 items-center justify-between gap-2">
            <h2 className="display text-[17px] font-semibold text-ink">Ticket</h2>
            <div className="flex items-center gap-2">
              <span className="nums text-[11.5px] text-muted-foreground">
                {unitCount > 0 ? `${unitCount} ${unitCount === 1 ? 'línea' : 'líneas'}` : 'Vacío'}
              </span>
              {cart.length > 0 ? (
                <Button
                  className="h-6 px-1.5 text-[11px] text-muted-foreground"
                  onClick={clearCart}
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
              'mt-2 shrink-0 overflow-y-auto pr-0.5 @min-[680px]/pos:overflow-visible',
              variant === 'dialog' ? 'max-h-52 @min-[680px]/pos:max-h-none' : 'max-h-72 @min-[680px]/pos:max-h-none',
            )}
          >
            {cart.length === 0 ? (
              <p className="py-4 text-[12.5px] leading-relaxed text-muted-foreground">
                Escaneá un producto o tocá un favorito. Se arma acá a la derecha.
              </p>
            ) : (
              <ul className="divide-y divide-line/70">
                {cart.map((line) => {
                  const lineRemaining = Number(line.stockQuantity) - line.quantity;
                  const lineMin = Number(line.minStockQuantity);
                  const atStockLimit = line.trackStock && lineRemaining <= 0;
                  const lowAfterSale =
                    line.trackStock && !atStockLimit && lineMin > 0 && lineRemaining <= lineMin;
                  return (
                    <li className="py-2" key={line.id}>
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 text-[12.5px] leading-snug font-medium text-ink">
                          {line.name}
                        </p>
                        <span className="nums shrink-0 text-[12.5px] font-medium text-ink">
                          {formatARS(Math.round(line.salePriceCents * line.quantity))}
                        </span>
                      </div>
                      {atStockLimit ? (
                        <p className="mt-0.5 text-[10.5px] font-medium text-danger">
                          Límite de stock alcanzado (máximo {formatStockQty(Number(line.stockQuantity))})
                        </p>
                      ) : lowAfterSale ? (
                        <p className="mt-0.5 text-[10.5px] font-medium text-warn">
                          Después de esta venta quedan {formatStockQty(lineRemaining)} (mínimo{' '}
                          {formatStockQty(lineMin)})
                        </p>
                      ) : null}
                      <div className="mt-1 flex items-center justify-between">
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
                            <span className="nums w-7 text-center text-[12px] font-medium">
                              {line.quantity}
                            </span>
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
                  );
                })}
              </ul>
            )}
          </div>

          {/* Totales + pago + avisos (scrollean junto al ticket si la pantalla es baja) */}
          <div className="-mx-4 mt-3 shrink-0 border-t border-line bg-card px-4 py-2.5">
            <div className="space-y-1.5 text-[12px]">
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
                  <MoneyInput
                    className={cn(
                      'h-8 w-28 rounded-lg border-line bg-surface pl-6 text-right text-[12px]',
                      discountTooHigh && 'border-danger text-danger',
                    )}
                    onValueChange={setDiscount}
                    value={discount}
                  />
                </div>
              </div>
              <div className="flex items-end justify-between pt-0.5">
                <span className="text-[12px] font-medium text-muted-foreground">
                  Total · {paymentSummaryLabel}
                </span>
                <span className="nums display text-[26px] leading-none font-bold text-ink">
                  {formatARS(totalCents)}
                </span>
              </div>
            </div>

            <div className="mt-2.5">
              <PaymentPanel
                cashReceived={received}
                isOffline={false}
                method={method}
                onCashReceivedChange={setReceived}
                onMethodChange={(next) => {
                  setMethod(next);
                  focusSearch();
                }}
                onSplitLinesChange={setSplitLines}
                onToggleSplit={() => {
                  handleToggleSplit();
                  focusSearch();
                }}
                splitEnabled={splitEnabled}
                splitLines={splitLines}
                totalCents={totalCents}
              />
            </div>

            {fiscal?.configured && fiscal.emitterTaxCondition ? (
              fiscal.autoIssueOnSale ? (
                <p className="mt-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[10.5px] text-muted-foreground">
                  Facturación automática activa: cada venta emite comprobante.
                </p>
              ) : (
                <div className="mt-2 rounded-lg border border-line bg-surface px-2.5 py-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex cursor-pointer items-center gap-1.5 text-[12px] font-medium text-ink">
                      <input
                        checked={invoiceRequested}
                        className="size-4 accent-lime-voltage"
                        id="pos-invoice-requested"
                        onChange={(event) => setInvoiceRequested(event.target.checked)}
                        type="checkbox"
                      />
                      Facturar esta venta
                    </label>
                    {invoiceRequested ? (
                      <button
                        className="text-[10.5px] font-medium text-forest-ink underline"
                        onClick={() => setRecipientDialogOpen(true)}
                        type="button"
                      >
                        Cambiar receptor
                      </button>
                    ) : (
                      <span className="text-[10.5px] text-muted-foreground">
                        {defaultInvoicePreview.label}
                      </span>
                    )}
                  </div>
                  {invoiceRequested ? (
                    <p className="mt-1 pl-6 text-[10.5px] leading-snug text-muted-foreground">
                      <span className="font-medium text-ink">
                        {selectedInvoicePreview.label}
                      </span>{' '}
                      · {formatRecipientSummary(invoiceRecipient)}
                    </p>
                  ) : null}
                </div>
              )
            ) : (
              <p className="mt-2 text-[10.5px] text-muted-foreground">
                Facturación sin configurar
                {fiscal?.canViewInvoices ? (
                  <>
                    {' · '}
                    <Link className="underline" href="/facturacion" target="_blank">
                      Configurar
                    </Link>
                  </>
                ) : (
                  '.'
                )}
              </p>
            )}

            {discountTooHigh ? (
              <p className="mt-2 rounded-lg bg-danger-soft px-2.5 py-1.5 text-[11.5px] text-danger">
                El descuento no puede superar el subtotal ({formatARS(subtotalCents)}).
              </p>
            ) : null}
            {cashShortfallCents > 0 ? (
              <p className="mt-2 rounded-lg bg-danger-soft px-2.5 py-1.5 text-[11.5px] text-danger">
                Falta efectivo: faltan {formatARS(cashShortfallCents)}.
              </p>
            ) : null}

            {cashOpen === false ? (
              <p className="mt-2 rounded-lg bg-warn-soft px-2.5 py-1.5 text-[11.5px] text-warn" role="status">
                La caja está cerrada. Las ventas requieren una caja abierta.{' '}
                <Link className="font-semibold underline" href="/caja" rel="noreferrer" target="_blank">
                  Abrir caja
                </Link>
              </p>
            ) : null}

            {error ? (
              <p
                className="mt-2 rounded-lg bg-danger-soft px-2.5 py-1.5 text-[11.5px] text-danger"
                role="alert"
              >
                {error}
              </p>
            ) : null}
          </div>
          </div>

          {/* Pie fijo: Cobrar siempre visible aunque la pantalla sea baja */}
          <div className="shrink-0 border-t border-line bg-card px-4 py-2.5">
            <Button
              className="h-11 w-full rounded-xl text-[14.5px] font-semibold"
              disabled={!canSubmit}
              onClick={submit}
              type="button"
            >
              {pending ? 'Cobrando…' : 'Cobrar'}
              <Kbd className="ml-1 border-black/10 bg-black/8 text-forest-ink">F9</Kbd>
            </Button>

            <div className="mt-1.5 flex items-center justify-between gap-2 pt-1 text-[11px] text-muted-foreground">
              <CashMovementButton
                defaultType="out"
                label="Retiro / Ingreso de caja"
                size="xs"
                variant="ghost"
              />
              {onClose ? (
                <button className="hover:text-ink" onClick={onClose} type="button">
                  Cerrar
                </button>
              ) : (
                <span className="text-[10.5px]">Enter agrega</span>
              )}
            </div>
          </div>
        </aside>

        {/* Barra flotante de cobro solo cuando el ticket está apilado abajo (< 700px de contenedor) */}
        <div className="sticky bottom-0 z-20 col-span-full flex items-center justify-between gap-3 border-t border-line bg-card px-4 py-2.5 shadow-[0_-4px_16px_rgba(15,29,7,0.08)] @min-[680px]/pos:hidden">
          <button
            className="text-left"
            onClick={() => asideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            type="button"
          >
            <span className="block text-[11px] text-muted-foreground">Ver ticket ({unitCount})</span>
            <span className="nums display text-[20px] font-bold text-ink">{formatARS(totalCents)}</span>
          </button>
          <Button
            className="h-10 rounded-xl px-6 text-[14px] font-semibold"
            disabled={!canSubmit}
            onClick={submit}
            type="button"
          >
            {pending ? 'Cobrando…' : 'Cobrar'}
          </Button>
        </div>
      </div>

      <WeightDialog
        maxQuantity={weighingMaxQuantity}
        onConfirm={confirmWeight}
        onOpenChange={closeWeightDialog}
        open={Boolean(weighing)}
        product={weighing?.product ?? null}
      />
      {fiscal?.configured && fiscal.emitterTaxCondition ? (
        <InvoiceRecipientDialog
          emitterTaxCondition={fiscal.emitterTaxCondition}
          onConfirm={setInvoiceRecipient}
          onOpenChange={setRecipientDialogOpen}
          open={recipientDialogOpen}
          value={invoiceRecipient}
        />
      ) : null}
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

