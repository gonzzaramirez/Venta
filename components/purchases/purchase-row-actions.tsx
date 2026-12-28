'use client';

import { useState } from 'react';
import { PackageCheck, XCircle } from 'lucide-react';
import { cancelPurchaseAction, receivePurchaseAction } from '@/app/actions/purchases';
import { ActionForm } from '@/components/ui/action-form';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { formatARS, formatNumber } from '@/lib/format';

export type PendingPurchaseItem = {
  id: string;
  productId: string;
  name: string;
  orderedQty: number;
  receivedQty: number;
  pendingQty: number;
  unitCostCents: number;
  batchCode: string | null;
};

export function PurchaseRowActions({
  purchaseId,
  purchaseNumber,
  cancelled,
  pendingItems,
  hasOpenCash,
}: {
  purchaseId: string;
  purchaseNumber: number;
  cancelled: boolean;
  pendingItems: PendingPurchaseItem[];
  hasOpenCash: boolean;
}) {
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [payInCash, setPayInCash] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState('');

  const openReceiveDialog = () => {
    const initial: Record<string, string> = {};
    for (const item of pendingItems) {
      initial[item.id] = String(item.pendingQty);
    }
    setQuantities(initial);
    setPayInCash(false);
    setIdempotencyKey(crypto.randomUUID());
    setReceiveOpen(true);
  };

  if (cancelled) {
    return <span className="text-xs text-muted-foreground">—</span>;
  }

  const itemsPayload = pendingItems.map((item) => {
    const raw = Number((quantities[item.id] ?? '0').replace(',', '.'));
    const qty = Number.isFinite(raw) && raw > 0 ? Math.round(raw * 1000) / 1000 : 0;
    return { purchaseItemId: item.id, quantity: qty };
  });
  const payNowCents = pendingItems.reduce((sum, item, idx) => {
    return sum + Math.round(item.unitCostCents * itemsPayload[idx].quantity);
  }, 0);

  return (
    <>
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        {pendingItems.length > 0 ? (
          <Button
            onClick={openReceiveDialog}
            size="xs"
            type="button"
            variant="outline"
          >
            <PackageCheck className="size-3.5" />
            Recibir
          </Button>
        ) : null}
        <Button
          onClick={() => setCancelOpen(true)}
          size="xs"
          type="button"
          variant="ghost"
        >
          <XCircle className="size-3.5" />
          Anular
        </Button>
      </div>

      <Dialog onOpenChange={setReceiveOpen} open={receiveOpen}>
        <DialogContent className="max-h-[90svh] max-w-2xl overflow-y-auto p-5 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-xl font-black tracking-[-0.03em]">
              Recibir mercadería · Compra #{purchaseNumber}
            </DialogTitle>
            <DialogDescription>
              Sumá al stock sólo lo que llegó físicamente. El pendiente queda para una próxima
              recepción.
            </DialogDescription>
          </DialogHeader>

          <ActionForm
            action={receivePurchaseAction}
            className="space-y-4"
            onSuccess={() => setReceiveOpen(false)}
          >
            <input name="purchaseId" type="hidden" value={purchaseId} />
            <input name="idempotencyKey" type="hidden" value={idempotencyKey} />
            <input name="items" type="hidden" value={JSON.stringify(itemsPayload)} />

            <div className="space-y-2">
              {pendingItems.map((item) => (
                <div
                  className="grid items-center gap-3 rounded-[10px] border border-border bg-paper p-3 sm:grid-cols-[minmax(0,1fr)_120px_130px]"
                  key={item.id}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{item.name}</p>
                    <p className="text-xs text-muted-foreground">
                      Pedido {formatNumber(item.orderedQty)} · Recibido {formatNumber(item.receivedQty)}{' '}
                      · Pendiente {formatNumber(item.pendingQty)}
                      {item.batchCode ? ` · Lote ${item.batchCode}` : ''}
                    </p>
                    <p className="font-mono text-xs text-muted-foreground">
                      Costo unit.: {formatARS(item.unitCostCents)}
                    </p>
                  </div>
                  <div>
                    <label className="text-[11px] text-muted-foreground">Recibir ahora</label>
                    <Input
                      className="h-9 text-right font-mono tabular-nums"
                      inputMode="decimal"
                      onChange={(e) =>
                        setQuantities((current) => ({
                          ...current,
                          [item.id]: e.target.value,
                        }))
                      }
                      value={quantities[item.id] ?? ''}
                    />
                  </div>
                  <Button
                    className="self-end"
                    onClick={() =>
                      setQuantities((current) => ({
                        ...current,
                        [item.id]: String(item.pendingQty),
                      }))
                    }
                    size="xs"
                    type="button"
                    variant="ghost"
                  >
                    Completar pendiente
                  </Button>
                </div>
              ))}
            </div>

            <div className="rounded-[10px] border border-border bg-fog/40 p-3">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                <input
                  checked={payInCash}
                  className="size-4 accent-lime-voltage"
                  disabled={!hasOpenCash}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setPayInCash(next);
                  }}
                  type="checkbox"
                />
                Pagar esta recepción en efectivo desde la caja abierta
              </label>
              <p className="mt-1 text-xs text-muted-foreground">
                {hasOpenCash
                  ? `Se descontarán ${formatARS(payNowCents)} del efectivo esperado del turno.`
                  : 'No hay una caja abierta en este momento.'}
              </p>
              <input name="payInCash" type="hidden" value={payInCash ? 'true' : 'false'} />
            </div>

            <DialogFooter className="items-center justify-between sm:justify-between">
              <p className="text-sm font-semibold">
                Total a recibir ahora:{' '}
                <span className="font-mono tabular-nums">{formatARS(payNowCents)}</span>
              </p>
              <div className="flex gap-2">
                <Button
                  onClick={() => setReceiveOpen(false)}
                  type="button"
                  variant="outline"
                >
                  Cancelar
                </Button>
                <Button type="submit">Confirmar recepción</Button>
              </div>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>

      <Dialog onOpenChange={setCancelOpen} open={cancelOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Anular compra #{purchaseNumber}</DialogTitle>
            <DialogDescription>
              Se descuenta del stock la mercadería recibida de esta compra, se ajustan sus lotes y se
              revierten sus pagos en efectivo. Los costos que nadie volvió a modificar vuelven al
              valor anterior. La compra queda en el historial marcada como Anulada.
            </DialogDescription>
          </DialogHeader>
          <ActionForm
            action={cancelPurchaseAction}
            className="space-y-4"
            onSuccess={() => setCancelOpen(false)}
          >
            <input name="purchaseId" type="hidden" value={purchaseId} />
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground" htmlFor={`cancel-reason-${purchaseId}`}>
                Motivo (queda en auditoría)
              </label>
              <Input
                id={`cancel-reason-${purchaseId}`}
                name="reason"
                placeholder="Ej. Mercadería devuelta al proveedor / error de carga"
              />
            </div>
            <DialogFooter>
              <Button onClick={() => setCancelOpen(false)} type="button" variant="outline">
                Volver
              </Button>
              <Button type="submit" variant="destructive">
                Confirmar anulación
              </Button>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}
