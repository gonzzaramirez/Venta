'use client';

import { useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  Minus,
  PackageCheck,
  Plus,
  ScanBarcode,
  Trash2,
} from 'lucide-react';
import { batchAdjustStockAction } from '@/app/actions/stock';
import { CameraScanner } from '@/components/sales/camera-scanner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { gooeyToast } from '@/components/ui/goey-toaster';
import { Input } from '@/components/ui/input';
import { formatNumber } from '@/lib/format';

export type QuickStockProduct = {
  id: string;
  name: string;
  barcode: string | null;
  stockQuantity: string;
  minStockQuantity: string;
  unit: string;
};

type StockLine = {
  productId: string;
  name: string;
  barcode: string | null;
  currentStock: number;
  quantity: string;
};

const QUICK_REASONS = [
  'Ingreso de mercadería',
  'Recuento físico',
  'Reposición',
  'Merma / rotura',
];

function parseQty(raw: string): number {
  const value = Number(raw.replace(',', '.').trim());
  return Number.isFinite(value) ? value : 0;
}

export function QuickStockDialog({ products }: { products: QuickStockProduct[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'delta' | 'absolute'>('delta');
  const [reason, setReason] = useState('Ingreso de mercadería');
  const [search, setSearch] = useState('');
  const [lines, setLines] = useState<StockLine[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const inFlightRef = useRef(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  const byBarcode = useMemo(() => {
    const map = new Map<string, QuickStockProduct>();
    for (const p of products) {
      if (p.barcode) map.set(p.barcode.toLowerCase(), p);
    }
    return map;
  }, [products]);

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter(
        (p) => p.name.toLowerCase().includes(q) || (p.barcode ?? '').toLowerCase().includes(q),
      )
      .slice(0, 6);
  }, [products, search]);

  const addProductToList = (product: QuickStockProduct) => {
    setError(null);
    const currentStock = Number(product.stockQuantity);
    setLines((prev) => {
      const existing = prev.find((line) => line.productId === product.id);
      if (existing) {
        return prev.map((line) =>
          line.productId === product.id
            ? {
                ...line,
                quantity: String(Math.round((parseQty(line.quantity) + 1) * 1000) / 1000),
              }
            : line,
        );
      }
      return [
        {
          productId: product.id,
          name: product.name,
          barcode: product.barcode,
          currentStock,
          quantity: mode === 'delta' ? '1' : String(currentStock),
        },
        ...prev,
      ];
    });
    setSearch('');
    inputRef.current?.focus();
  };

  const handleScanOrEnter = (rawCode?: string) => {
    const term = (rawCode ?? search).trim();
    if (!term) return;
    const exact = byBarcode.get(term.toLowerCase());
    if (exact) {
      addProductToList(exact);
      return;
    }
    if (matches.length === 1) {
      addProductToList(matches[0]);
      return;
    }
    setError(`No encontramos "${term}" en tu catálogo. Podés agregarlo desde "Buscar online".`);
  };

  const stepLine = (productId: string, delta: number) => {
    setLines((prev) =>
      prev.map((line) => {
        if (line.productId !== productId) return line;
        const next = Math.round((parseQty(line.quantity) + delta) * 1000) / 1000;
        if (mode === 'absolute' && next < 0) return line;
        return { ...line, quantity: String(next) };
      }),
    );
  };

  const handleSubmit = () => {
    if (lines.length === 0 || inFlightRef.current) return;
    inFlightRef.current = true;
    setError(null);

    if (!idempotencyKeyRef.current) idempotencyKeyRef.current = crypto.randomUUID();
    const payload = {
      mode,
      reason: reason.trim() || (mode === 'delta' ? 'Ingreso rápido de stock' : 'Conteo rápido de stock'),
      idempotencyKey: idempotencyKeyRef.current,
      items: lines.map((line) => ({
        productId: line.productId,
        quantity: parseQty(line.quantity),
      })),
    };

    startTransition(async () => {
      try {
        const res = await batchAdjustStockAction(payload);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        idempotencyKeyRef.current = null;
        setOpen(false);
        setLines([]);
        setSearch('');
        gooeyToast.success(
          res.updated === 1
            ? 'Stock actualizado en 1 producto'
            : `Stock actualizado en ${res.updated} productos`,
          {
            description: `Motivo registrado: ${payload.reason}`,
            duration: 3500,
            showProgress: false,
            showTimestamp: false,
            preset: 'snappy',
            sound: false,
          },
        );
        router.refresh();
      } catch {
        setError('No se pudo actualizar el stock. Revisá la conexión e intentá de nuevo.');
      } finally {
        inFlightRef.current = false;
      }
    });
  };

  return (
    <>
      <Button onClick={() => setOpen(true)} type="button" variant="outline">
        <ScanBarcode />
        Stock rápido
      </Button>

      <Dialog
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setError(null);
        }}
        open={open}
      >
        <DialogContent className="flex max-h-[90svh] w-[96vw] max-w-3xl flex-col overflow-hidden p-5 sm:max-w-3xl sm:p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-2xl font-black tracking-[-0.03em]">
              <PackageCheck className="size-5 text-forest-ink" />
              Gestión rápida de stock
            </DialogTitle>
            <DialogDescription>
              Escaneá códigos de barras de corrido o buscá productos para sumar ingresos o registrar
              un conteo físico en un solo paso.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                onClick={() => {
                  setMode('delta');
                  setReason('Ingreso de mercadería');
                }}
                size="sm"
                type="button"
                variant={mode === 'delta' ? 'default' : 'outline'}
              >
                Ingreso / Egreso (+ / -)
              </Button>
              <Button
                onClick={() => {
                  setMode('absolute');
                  setReason('Recuento físico');
                }}
                size="sm"
                type="button"
                variant={mode === 'absolute' ? 'default' : 'outline'}
              >
                Conteo real (Fijar stock =)
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[220px]">
                <ScanBarcode className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  ref={inputRef}
                  autoFocus
                  className="bg-paper pl-9"
                  onChange={(e) => {
                    setError(null);
                    setSearch(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleScanOrEnter();
                    }
                  }}
                  placeholder="Escaneá código de barras + Enter o buscá por nombre..."
                  value={search}
                />
              </div>
              <CameraScanner onDetected={(code) => handleScanOrEnter(code)} />
            </div>

            {matches.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 rounded-[10px] border border-border bg-fog/50 p-2">
                {matches.map((item) => (
                  <Button
                    key={item.id}
                    onClick={() => addProductToList(item)}
                    size="xs"
                    type="button"
                    variant="outline"
                  >
                    <Plus className="size-3" />
                    <span>{item.name}</span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      ({formatNumber(Number(item.stockQuantity))})
                    </span>
                  </Button>
                ))}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">Motivo:</span>
              {QUICK_REASONS.map((preset) => (
                <Button
                  key={preset}
                  onClick={() => setReason(preset)}
                  size="xs"
                  type="button"
                  variant={reason === preset ? 'secondary' : 'outline'}
                >
                  {preset}
                </Button>
              ))}
            </div>
          </div>

          {error ? (
            <div className="flex items-start gap-2 rounded-[10px] border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="min-h-[200px] flex-1 overflow-y-auto rounded-[10px] border border-border bg-paper">
            {lines.length === 0 ? (
              <div className="flex h-48 flex-col items-center justify-center gap-1 px-4 text-center text-sm text-muted-foreground">
                <p className="font-medium text-foreground">Todavía no agregaste productos.</p>
                <p className="text-xs">
                  Cada escaneo del mismo código suma +1 automáticamente en modo Ingreso.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {lines.map((line) => {
                  const qty = parseQty(line.quantity);
                  const preview =
                    mode === 'delta'
                      ? Math.round((line.currentStock + qty) * 1000) / 1000
                      : Math.round(qty * 1000) / 1000;
                  const invalid = preview < 0;

                  return (
                    <div
                      key={line.productId}
                      className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">{line.name}</p>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          {line.barcode ? (
                            <span className="font-mono tabular-nums">{line.barcode}</span>
                          ) : null}
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            Actual: {formatNumber(line.currentStock)}
                            <ArrowRight className="size-3" />
                            <strong className={invalid ? 'text-destructive' : 'text-forest-ink'}>
                              {formatNumber(preview)}
                            </strong>
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <Button
                          aria-label={`Restar 1 a ${line.name}`}
                          onClick={() => stepLine(line.productId, -1)}
                          size="icon-xs"
                          type="button"
                          variant="outline"
                        >
                          <Minus className="size-3" />
                        </Button>
                        <Input
                          aria-label={`Cantidad para ${line.name}`}
                          className="h-7 w-20 text-center font-mono text-xs tabular-nums"
                          inputMode="decimal"
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((row) =>
                                row.productId === line.productId
                                  ? { ...row, quantity: e.target.value }
                                  : row,
                              ),
                            )
                          }
                          value={line.quantity}
                        />
                        <Button
                          aria-label={`Sumar 1 a ${line.name}`}
                          onClick={() => stepLine(line.productId, 1)}
                          size="icon-xs"
                          type="button"
                          variant="outline"
                        >
                          <Plus className="size-3" />
                        </Button>
                        <Button
                          aria-label={`Quitar ${line.name}`}
                          onClick={() =>
                            setLines((prev) => prev.filter((row) => row.productId !== line.productId))
                          }
                          size="icon-xs"
                          type="button"
                          variant="ghost"
                        >
                          <Trash2 className="size-3.5 text-muted-foreground" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Badge variant="secondary" className="font-mono tabular-nums">
              {lines.length} {lines.length === 1 ? 'producto' : 'productos'} en cola
            </Badge>
            <div className="flex items-center gap-2">
              <Button onClick={() => setOpen(false)} type="button" variant="outline">
                Cancelar
              </Button>
              <Button
                disabled={lines.length === 0 || isPending}
                onClick={handleSubmit}
                type="button"
              >
                {isPending
                  ? 'Guardando...'
                  : `Guardar ${lines.length} ${lines.length === 1 ? 'ajuste' : 'ajustes'}`}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
