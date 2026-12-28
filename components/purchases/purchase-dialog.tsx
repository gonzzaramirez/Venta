'use client';

import { useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, Plus, ScanLine, Trash2 } from 'lucide-react';
import { createPurchase } from '@/app/actions/purchases';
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
import { MoneyInput } from '@/components/ui/money-input';
import { formatARS } from '@/lib/format';

export type PurchaseProductOption = {
  id: string;
  name: string;
  barcode: string | null;
  purchasePriceCents: number;
};

export type PurchaseSupplierOption = {
  id: string;
  name: string;
};

type PurchaseLine = {
  productId: string;
  name: string;
  quantity: string;
  receivedNow: string;
  unitCost: string;
  batchCode: string;
  expiresAt: string;
};

function parseQty(raw: string): number {
  const value = Number(raw.replace(',', '.').trim());
  return Number.isFinite(value) ? value : 0;
}

function toCents(raw: string): number {
  const num = Number(raw.replace(',', '.').trim());
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

export function PurchaseDialog({
  products,
  suppliers,
  hasOpenCash = false,
}: {
  products: PurchaseProductOption[];
  suppliers: PurchaseSupplierOption[];
  hasOpenCash?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [supplierId, setSupplierId] = useState('none');
  const [notes, setNotes] = useState('');
  const [updateCosts, setUpdateCosts] = useState(true);
  const [receiveMode, setReceiveMode] = useState<'full' | 'partial'>('full');
  const [payInCash, setPayInCash] = useState(false);
  const [search, setSearch] = useState('');
  const [lines, setLines] = useState<PurchaseLine[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const inFlightRef = useRef(false);
  const clientPurchaseIdRef = useRef<string | null>(null);

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products.slice(0, 6);
    return products
      .filter(
        (p) => p.name.toLowerCase().includes(q) || (p.barcode ?? '').toLowerCase().includes(q),
      )
      .slice(0, 6);
  }, [products, search]);

  const addProduct = (product: PurchaseProductOption) => {
    setError(null);
    setLines((current) => {
      if (current.some((l) => l.productId === product.id)) {
        return current.map((l) =>
          l.productId === product.id
            ? {
                ...l,
                quantity: String((parseQty(l.quantity) || 0) + 1),
                receivedNow: String((parseQty(l.receivedNow) || 0) + 1),
              }
            : l,
        );
      }
      return [
        ...current,
        {
          productId: product.id,
          name: product.name,
          quantity: '1',
          receivedNow: '1',
          unitCost: (product.purchasePriceCents / 100).toFixed(2).replace('.', ','),
          batchCode: '',
          expiresAt: '',
        },
      ];
    });
    setSearch('');
  };

  const updateLine = (productId: string, patch: Partial<PurchaseLine>) => {
    setLines((current) =>
      current.map((line) => (line.productId === productId ? { ...line, ...patch } : line)),
    );
  };

  const removeLine = (productId: string) => {
    setLines((current) => current.filter((l) => l.productId !== productId));
  };

  const totalCents = lines.reduce((sum, line) => {
    return sum + Math.round(toCents(line.unitCost) * (parseQty(line.quantity) || 0));
  }, 0);

  const receivedNowCents = lines.reduce((sum, line) => {
    const qty =
      receiveMode === 'full'
        ? parseQty(line.quantity) || 0
        : Math.max(0, parseQty(line.receivedNow));
    return sum + Math.round(toCents(line.unitCost) * qty);
  }, 0);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (lines.length === 0 || inFlightRef.current) return;

    if (payInCash && !hasOpenCash) {
      setError(
        'No hay una caja abierta para pagar en efectivo. Abrí la caja en la sección Caja o desmarcá el pago desde caja.',
      );
      return;
    }

    const payload: Array<{
      productId: string;
      quantity: number;
      receivedQuantity: number;
      unitCostCents: number;
      batchCode: string | null;
      expiresAt: string | null;
    }> = [];
    for (const line of lines) {
      const quantity = parseQty(line.quantity) || 0;
      const receivedQuantity =
        receiveMode === 'full' ? quantity : parseQty(line.receivedNow);
      if (quantity <= 0 || receivedQuantity < 0 || receivedQuantity - quantity > 0.0005) {
        setError(
          `Revisá las cantidades de "${line.name}": deben ser positivas y lo recibido hoy no puede superar el remito.`,
        );
        return;
      }
      payload.push({
        productId: line.productId,
        quantity,
        receivedQuantity,
        unitCostCents: toCents(line.unitCost),
        batchCode: line.batchCode.trim() || null,
        expiresAt: line.expiresAt.trim() || null,
      });
    }

    setError(null);
    inFlightRef.current = true;
    if (!clientPurchaseIdRef.current) clientPurchaseIdRef.current = crypto.randomUUID();

    const fd = new FormData();
    fd.set('supplierId', supplierId);
    fd.set('notes', notes);
    fd.set('updateCosts', String(updateCosts));
    fd.set('payInCash', String(payInCash));
    fd.set('clientPurchaseId', clientPurchaseIdRef.current);
    fd.set('items', JSON.stringify(payload));

    startTransition(async () => {
      try {
        const res = await createPurchase(fd);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        clientPurchaseIdRef.current = null;
        setOpen(false);
        setLines([]);
        setNotes('');
        setSupplierId('none');
        setReceiveMode('full');
        setPayInCash(false);
        gooeyToast.success(
          res.duplicated
            ? `La compra #${res.purchaseNumber} ya estaba registrada`
            : `Compra #${res.purchaseNumber} registrada`,
          {
            description: res.paidCashCents
              ? `${formatARS(res.receivedTotalCents)} recibidos · Pagados ${formatARS(res.paidCashCents)} desde caja.`
              : `${formatARS(res.receivedTotalCents)} recibidos en stock${
                  res.receivedTotalCents !== res.totalCents
                    ? ` (remito por ${formatARS(res.totalCents)})`
                    : ''
                }.`,
            duration: 4500,
            showProgress: false,
            showTimestamp: false,
            preset: 'snappy',
            sound: false,
          },
        );
        router.refresh();
      } catch (cause) {
        setError(
          cause instanceof Error && cause.message
            ? cause.message
            : 'No se pudo registrar la compra. Revisá la conexión e intentá de nuevo.',
        );
      } finally {
        inFlightRef.current = false;
      }
    });
  };

  return (
    <>
      <Button onClick={() => setOpen(true)} size="lg" type="button">
        <Plus />
        Ingresar mercadería
      </Button>

      <Dialog
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setError(null);
        }}
        open={open}
      >
        <DialogContent className="max-h-[92svh] max-w-4xl overflow-y-auto p-5 sm:max-w-4xl sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-2xl font-black tracking-[-0.03em]">
              Registrar compra / ingreso de mercadería
            </DialogTitle>
            <DialogDescription>
              Cargá un remito completo o parcial, sumá lotes con vencimiento y pagá desde caja si
              corresponde.
            </DialogDescription>
          </DialogHeader>

          <form className="space-y-4" onSubmit={handleSubmit}>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Proveedor</label>
                <select
                  className="h-10 w-full rounded-[10px] border border-input bg-paper px-3 text-sm"
                  onChange={(e) => setSupplierId(e.target.value)}
                  value={supplierId}
                >
                  <option value="none">Sin proveedor específico</option>
                  {suppliers.map((sup) => (
                    <option key={sup.id} value={sup.id}>
                      {sup.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">
                  Remito / Factura / Notas
                </label>
                <Input
                  className="bg-paper"
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ej. Remito #0004-00012345"
                  value={notes}
                />
              </div>
            </div>

            <div className="grid gap-3 rounded-[10px] border border-border bg-fog/40 p-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Recepción</label>
                <select
                  className="h-10 w-full rounded-[10px] border border-input bg-paper px-3 text-sm"
                  onChange={(e) => {
                    const next = e.target.value as 'full' | 'partial';
                    setReceiveMode(next);
                    if (next === 'partial') {
                      setLines((current) =>
                        current.map((l) => ({
                          ...l,
                          receivedNow: l.receivedNow || l.quantity,
                        })),
                      );
                    }
                  }}
                  value={receiveMode}
                >
                  <option value="full">Recibido completo ahora</option>
                  <option value="partial">Recepción parcial o remito pendiente</option>
                </select>
              </div>
              <div className="flex flex-col justify-center space-y-1">
                <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                  <input
                    checked={payInCash}
                    className="size-4 accent-lime-voltage"
                    disabled={!hasOpenCash}
                    onChange={(e) => setPayInCash(e.target.checked)}
                    type="checkbox"
                  />
                  Pagar en efectivo desde la caja abierta
                </label>
                <p className="text-[11px] text-muted-foreground">
                  {hasOpenCash
                    ? `Descuenta ${formatARS(receivedNowCents)} del efectivo del turno por lo recibido ahora.`
                    : 'No hay caja abierta: abrí caja para habilitar el pago en efectivo.'}
                </p>
              </div>
            </div>

            <div className="space-y-2 rounded-[10px] border border-border bg-fog/50 p-3">
              <div className="relative">
                <ScanLine className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="bg-paper pl-9"
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && matches[0]) {
                      e.preventDefault();
                      addProduct(matches[0]);
                    }
                  }}
                  placeholder="Escaneá o buscá producto para agregar a la compra..."
                  value={search}
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {matches.map((product) => (
                  <Button
                    key={product.id}
                    onClick={() => addProduct(product)}
                    size="xs"
                    type="button"
                    variant="outline"
                  >
                    <Plus className="size-3" />
                    {product.name}
                  </Button>
                ))}
              </div>
            </div>

            {lines.length > 0 ? (
              <div className="space-y-2">
                {receiveMode === 'partial' ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      Indicá cuánto entra hoy de cada ítem. Lo que quede pendiente podés recibirlo
                      después desde la tabla de compras.
                    </span>
                    <Button
                      onClick={() =>
                        setLines((current) =>
                          current.map((l) => ({ ...l, receivedNow: '0' })),
                        )
                      }
                      size="xs"
                      type="button"
                      variant="outline"
                    >
                      Cargar todo como pendiente (recibir después)
                    </Button>
                  </div>
                ) : null}
                {lines.map((line) => (
                  <div
                    className={
                      receiveMode === 'partial'
                        ? 'grid items-end gap-2 rounded-[10px] border border-border bg-paper p-3 sm:grid-cols-[minmax(0,1.3fr)_75px_95px_105px_95px_120px_auto]'
                        : 'grid items-end gap-2 rounded-[10px] border border-border bg-paper p-3 sm:grid-cols-[minmax(0,1.4fr)_90px_110px_110px_135px_auto]'
                    }
                    key={line.productId}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{line.name}</p>
                      <p className="font-mono text-xs text-muted-foreground">
                        Subtotal remito:{' '}
                        {formatARS(
                          Math.round(toCents(line.unitCost) * (parseQty(line.quantity) || 0)),
                        )}
                      </p>
                    </div>
                    <div>
                      <label className="text-[11px] text-muted-foreground">Cant.</label>
                      <Input
                        className="h-9 text-right font-mono tabular-nums"
                        inputMode="decimal"
                        onChange={(e) => {
                          const quantity = e.target.value;
                          updateLine(line.productId, {
                            quantity,
                            ...(receiveMode === 'full' ? { receivedNow: quantity } : {}),
                          });
                        }}
                        value={line.quantity}
                      />
                    </div>
                    {receiveMode === 'partial' ? (
                      <div>
                        <label className="text-[11px] font-medium text-forest-ink">
                          Recibido hoy
                        </label>
                        <Input
                          className="h-9 text-right font-mono tabular-nums"
                          inputMode="decimal"
                          onChange={(e) =>
                            updateLine(line.productId, { receivedNow: e.target.value })
                          }
                          value={line.receivedNow}
                        />
                      </div>
                    ) : null}
                    <div>
                      <label className="text-[11px] text-muted-foreground">Costo unit. $</label>
                      <MoneyInput
                        className="h-9 text-right font-mono tabular-nums"
                        onValueChange={(next) => updateLine(line.productId, { unitCost: next })}
                        value={line.unitCost}
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-muted-foreground">Lote (opc.)</label>
                      <Input
                        className="h-9 font-mono text-xs"
                        onChange={(e) => updateLine(line.productId, { batchCode: e.target.value })}
                        placeholder="L-01"
                        value={line.batchCode}
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-muted-foreground">Vto. (opc.)</label>
                      <Input
                        className="h-9 text-xs"
                        onChange={(e) => updateLine(line.productId, { expiresAt: e.target.value })}
                        type="date"
                        value={line.expiresAt}
                      />
                    </div>
                    <Button
                      aria-label={`Quitar ${line.name}`}
                      onClick={() => removeLine(line.productId)}
                      size="icon-sm"
                      type="button"
                      variant="ghost"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-[10px] border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
                Buscá o escaneá productos arriba para armar el ingreso de mercadería.
              </p>
            )}

            <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <input
                checked={updateCosts}
                className="size-4 accent-lime-voltage"
                onChange={(e) => setUpdateCosts(e.target.checked)}
                type="checkbox"
              />
              Actualizar el costo de compra del producto con el costo unitario recibido
            </label>

            {error ? (
              <div className="flex items-start gap-2 rounded-[10px] border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>{error}</span>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <div className="flex flex-wrap gap-6">
                <div>
                  <p className="text-xs text-muted-foreground">Total remito</p>
                  <p className="font-mono text-xl font-bold text-obsidian tabular-nums">
                    {formatARS(totalCents)}
                  </p>
                </div>
                {receiveMode === 'partial' ? (
                  <div>
                    <p className="text-xs text-muted-foreground">Recibido ahora</p>
                    <p className="font-mono text-xl font-bold text-forest-ink tabular-nums">
                      {formatARS(receivedNowCents)}
                    </p>
                  </div>
                ) : null}
              </div>
              <div className="flex gap-2">
                <Button onClick={() => setOpen(false)} type="button" variant="outline">
                  Cancelar
                </Button>
                <Button disabled={lines.length === 0 || isPending} size="lg" type="submit">
                  {isPending ? 'Guardando...' : 'Confirmar ingreso'}
                </Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
