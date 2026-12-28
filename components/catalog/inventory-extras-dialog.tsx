'use client';

import { useRef } from 'react';
import { Archive, CalendarClock, Layers } from 'lucide-react';
import {
  addProductBatch,
  createPresentation,
  deactivatePresentation,
  updateProductBatchStrategy,
} from '@/app/actions/inventory-extras';
import { TextField } from '@/components/forms/text-field';
import { ActionForm } from '@/components/ui/action-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { classifyBatchExpiry } from '@/lib/batches';
import { formatARS, formatDate, formatNumber } from '@/lib/format';

export type ProductBatchSummary = {
  id: string;
  batchCode: string;
  expiresAt: string | null;
  quantity: string;
  unitCostCents: number;
};

export type ProductPresentationSummary = {
  id: string;
  name: string;
  barcode: string | null;
  unitsPerPack: string;
  salePriceCents: number;
};

export function ProductInventoryExtrasDialog({
  open,
  onOpenChange,
  product,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: {
    id: string;
    name: string;
    batchStrategy: 'fifo' | 'fefo';
    batches: ProductBatchSummary[];
    presentations: ProductPresentationSummary[];
  };
}) {
  const batchKeyInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="max-h-[90svh] max-w-2xl overflow-y-auto p-5 sm:max-w-2xl sm:p-6">
        <DialogHeader>
          <DialogTitle className="text-2xl font-black tracking-[-0.03em]">
            Lotes y packs · {product.name}
          </DialogTitle>
          <DialogDescription>
            Controlá vencimientos (FEFO/FIFO) y definí packs o cajas con su propio código de barras.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="batches">
          <TabsList>
            <TabsTrigger value="batches">
              <CalendarClock className="size-4" />
              Lotes ({product.batches.length})
            </TabsTrigger>
            <TabsTrigger value="packs">
              <Layers className="size-4" />
              Packs ({product.presentations.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent className="mt-4 space-y-4" value="batches">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-border bg-fog/60 px-3 py-2 text-xs">
              <span className="text-muted-foreground">
                Orden de descuento al vender:{' '}
                <strong className="text-foreground">
                  {product.batchStrategy === 'fefo'
                    ? 'FEFO (primero lo que vence antes)'
                    : 'FIFO (primero lo más viejo)'}
                </strong>
              </span>
              <ActionForm action={updateProductBatchStrategy} silent>
                <input name="productId" type="hidden" value={product.id} />
                <input
                  name="strategy"
                  type="hidden"
                  value={product.batchStrategy === 'fefo' ? 'fifo' : 'fefo'}
                />
                <Button size="xs" type="submit" variant="outline">
                  Cambiar a {product.batchStrategy === 'fefo' ? 'FIFO' : 'FEFO'}
                </Button>
              </ActionForm>
            </div>

            <ActionForm
              action={addProductBatch}
              className="grid gap-3 rounded-[10px] border border-border bg-paper p-3"
              onSuccess={() => {
                if (batchKeyInputRef.current) {
                  batchKeyInputRef.current.value = crypto.randomUUID();
                }
              }}
              success={{ title: 'Lote cargado' }}
            >
              <input name="productId" type="hidden" value={product.id} />
              <input
                name="idempotencyKey"
                ref={(el) => {
                  batchKeyInputRef.current = el;
                  if (el && !el.value) el.value = crypto.randomUUID();
                }}
                type="hidden"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField label="Código de lote" name="batchCode" placeholder="L-2026-01" required />
                <TextField label="Vencimiento (opcional)" name="expiresAt" type="date" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField label="Cantidad a ingresar" name="quantity" placeholder="24" required />
                <TextField label="Costo unitario ($)" money name="unitCost" placeholder="0,00" />
              </div>
              <Button size="sm" type="submit">
                Cargar lote y sumar al stock
              </Button>
            </ActionForm>

            {product.batches.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">
                No hay lotes cargados para este producto.
              </p>
            ) : (
              <div className="divide-y divide-border rounded-[10px] border border-border bg-paper">
                {product.batches.map((batch) => {
                  const status = classifyBatchExpiry(
                    batch.expiresAt ? new Date(batch.expiresAt) : null,
                  );
                  return (
                    <div
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
                      key={batch.id}
                    >
                      <div>
                        <p className="font-mono text-xs font-semibold">{batch.batchCode}</p>
                        <p className="text-xs text-muted-foreground">
                          {batch.expiresAt
                            ? `Vence ${formatDate(batch.expiresAt)}`
                            : 'Sin vencimiento'}{' '}
                          · Costo {formatARS(batch.unitCostCents)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={
                            status === 'expired' || status === 'soon' ? 'destructive' : 'secondary'
                          }
                        >
                          {status === 'expired'
                            ? 'Vencido'
                            : status === 'soon'
                              ? 'Por vencer'
                              : `${formatNumber(Number(batch.quantity))} u.`}
                        </Badge>
                        {status === 'expired' || status === 'soon' ? (
                          <span className="font-mono text-xs tabular-nums">
                            {formatNumber(Number(batch.quantity))} u.
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </TabsContent>

          <TabsContent className="mt-4 space-y-4" value="packs">
            <ActionForm
              action={createPresentation}
              className="grid gap-3 rounded-[10px] border border-border bg-paper p-3"
              success={{ title: 'Pack creado' }}
            >
              <input name="productId" type="hidden" value={product.id} />
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField label="Nombre del pack" name="name" placeholder="Pack x6" required />
                <TextField
                  label="Código de barras del pack"
                  name="barcode"
                  placeholder="779..."
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField
                  label="Unidades que descuenta"
                  name="unitsPerPack"
                  placeholder="6"
                  required
                />
                <TextField
                  label="Precio de venta del pack ($)"
                  money
                  name="salePrice"
                  placeholder="0,00"
                  required
                />
              </div>
              <Button size="sm" type="submit">
                Crear pack / presentación
              </Button>
            </ActionForm>

            {product.presentations.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">
                Todavía no hay packs configurados. Al crear uno aparece automáticamente en el POS.
              </p>
            ) : (
              <div className="divide-y divide-border rounded-[10px] border border-border bg-paper">
                {product.presentations.map((pres) => (
                  <div
                    className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm"
                    key={pres.id}
                  >
                    <div>
                      <p className="font-medium">{pres.name}</p>
                      <p className="font-mono text-xs text-muted-foreground">
                        Descuenta {formatNumber(Number(pres.unitsPerPack))} u. ·{' '}
                        {formatARS(pres.salePriceCents)}
                        {pres.barcode ? ` · ${pres.barcode}` : ''}
                      </p>
                    </div>
                    <ActionForm action={deactivatePresentation} silent>
                      <input name="id" type="hidden" value={pres.id} />
                      <Button aria-label={`Desactivar ${pres.name}`} size="icon-xs" type="submit" variant="ghost">
                        <Archive className="size-3.5" />
                      </Button>
                    </ActionForm>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
