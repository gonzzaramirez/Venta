'use client';

import { useState } from 'react';
import { Archive, CalendarClock, MoreHorizontal, PackagePlus, Pencil } from 'lucide-react';
import { adjustStock, deactivateProduct, updateProduct } from '@/app/actions/catalog-admin';
import {
  ProductInventoryExtrasDialog,
  type ProductBatchSummary,
  type ProductPresentationSummary,
} from '@/components/catalog/inventory-extras-dialog';
import { ProductImageField } from '@/components/catalog/product-image-field';
import { SelectField } from '@/components/forms/select-field';
import { TextField } from '@/components/forms/text-field';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Field, FieldLabel } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { formatNumber } from '@/lib/format';

export type CatalogCategory = {
  id: string;
  name: string;
  active: boolean;
};

export type ProductDialogRow = {
  id: string;
  name: string;
  barcode: string | null;
  unit: string;
  categoryId: string | null;
  stockQuantity: string;
  minStockQuantity: string;
  purchasePriceCents: number;
  salePriceCents: number;
  quickSale: boolean;
  imageUrl?: string | null;
  batchStrategy?: 'fifo' | 'fefo';
  batches?: ProductBatchSummary[];
  presentations?: ProductPresentationSummary[];
};

const unitOptions = [
  { value: 'unit', label: 'Unidad' },
  { value: 'kg', label: 'Kilo' },
  { value: 'gram', label: 'Gramo' },
  { value: 'liter', label: 'Litro' },
];

function toPriceInput(cents: number) {
  return (cents / 100).toFixed(2).replace('.', ',');
}

function categoryOptions(categories: CatalogCategory[]) {
  return [
    { value: 'none', label: 'Sin categoría' },
    ...categories.map((category) => ({
      value: category.id,
      label: category.active ? category.name : `${category.name} (inactiva)`,
    })),
  ];
}

export function EditProductDialog({
  open,
  onOpenChange,
  product,
  categories,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: ProductDialogRow;
  categories: CatalogCategory[];
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="max-h-[90svh] max-w-2xl overflow-y-auto p-5 sm:max-w-2xl sm:p-6">
        <DialogHeader>
          <DialogTitle className="text-2xl font-black tracking-[-0.03em]">
            Editar producto
          </DialogTitle>
          <DialogDescription>
            Los cambios se guardan en el catálogo y quedan registrados en la auditoría.
          </DialogDescription>
        </DialogHeader>

        <form
          action={async (formData) => {
            await updateProduct(formData);
            onOpenChange(false);
          }}
          className="grid gap-4"
        >
          <input name="id" type="hidden" value={product.id} />
          <TextField defaultValue={product.name} label="Nombre" name="name" required />
          <TextField
            defaultValue={product.barcode ?? ''}
            label="Código de barras"
            name="barcode"
            placeholder="7791234567890"
          />
          <ProductImageField
            alt={product.name}
            defaultValue={product.imageUrl ?? ''}
            id={`edit-product-image-${product.id}`}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              defaultValue={toPriceInput(product.purchasePriceCents)}
              label="Precio de compra"
              name="purchasePrice"
              placeholder="0,00"
            />
            <TextField
              defaultValue={toPriceInput(product.salePriceCents)}
              label="Precio de venta"
              name="salePrice"
              placeholder="0,00"
              required
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              defaultValue={product.categoryId ?? 'none'}
              label="Categoría"
              name="categoryId"
              options={categoryOptions(categories)}
            />
            <SelectField
              defaultValue={product.unit}
              label="Unidad"
              name="unit"
              options={unitOptions}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
            <TextField
              defaultValue={String(Number(product.minStockQuantity))}
              label="Stock mínimo"
              name="minStock"
              placeholder="0"
            />
            <Field
              className="rounded-[10px] border border-border bg-paper px-3 py-2.5"
              orientation="horizontal"
            >
              <FieldLabel htmlFor={`quick-sale-${product.id}`}>Mostrar en venta rápida</FieldLabel>
              <input
                className="size-4 accent-lime-voltage"
                defaultChecked={product.quickSale}
                id={`quick-sale-${product.id}`}
                name="quickSale"
                type="checkbox"
              />
            </Field>
          </div>
          <Button className="mt-2 w-full" size="lg" type="submit">
            Guardar cambios
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function StockDialog({
  open,
  onOpenChange,
  product,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: ProductDialogRow;
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="max-w-xl p-5 sm:max-w-xl sm:p-6">
        <DialogHeader>
          <DialogTitle className="text-2xl font-black tracking-[-0.03em]">
            Ajustar stock
          </DialogTitle>
          <DialogDescription>
            {product.name} · stock actual {formatNumber(Number(product.stockQuantity))}
          </DialogDescription>
        </DialogHeader>

        <form
          action={async (formData) => {
            await adjustStock(formData);
            onOpenChange(false);
          }}
          className="grid gap-4"
        >
          <input name="id" type="hidden" value={product.id} />
          <SelectField
            defaultValue="delta"
            label="Operación"
            name="mode"
            options={[
              { value: 'delta', label: 'Sumar o restar al stock actual' },
              { value: 'absolute', label: 'Fijar el stock final' },
            ]}
          />
          <TextField label="Cantidad" name="quantity" placeholder="Ej. 12 o -3" required />
          <Field>
            <FieldLabel htmlFor={`stock-reason-${product.id}`}>Motivo</FieldLabel>
            <Textarea
              id={`stock-reason-${product.id}`}
              name="reason"
              placeholder="Compra a proveedor, rotura, recuento..."
              required
              rows={3}
            />
          </Field>
          <Button className="mt-2 w-full" size="lg" type="submit">
            Registrar ajuste
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeactivateProductDialog({
  open,
  onOpenChange,
  product,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: ProductDialogRow;
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="max-w-md sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-2xl font-black tracking-[-0.03em]">
            Dar de baja producto
          </DialogTitle>
          <DialogDescription>
            {product.name} dejará de aparecer en el catálogo y en la venta rápida. El historial de
            ventas y stock se conserva.
          </DialogDescription>
        </DialogHeader>

        <form
          action={async (formData) => {
            await deactivateProduct(formData);
            onOpenChange(false);
          }}
          className="flex flex-col gap-3"
        >
          <input name="id" type="hidden" value={product.id} />
          <div className="flex justify-end gap-2">
            <Button onClick={() => onOpenChange(false)} type="button" variant="outline">
              Cancelar
            </Button>
            <Button type="submit" variant="destructive">
              Dar de baja
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ProductRowActions({
  product,
  categories,
}: {
  product: ProductDialogRow;
  categories: CatalogCategory[];
}) {
  const [editOpen, setEditOpen] = useState(false);
  const [stockOpen, setStockOpen] = useState(false);
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [deactivateOpen, setDeactivateOpen] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button aria-label={`Acciones para ${product.name}`} size="icon-sm" variant="ghost" />}
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem onClick={() => setEditOpen(true)}>
            <Pencil />
            Editar
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setStockOpen(true)}>
            <PackagePlus />
            Ajustar stock
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setExtrasOpen(true)}>
            <CalendarClock />
            Lotes y packs
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setDeactivateOpen(true)} variant="destructive">
            <Archive />
            Dar de baja
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {editOpen ? (
        <EditProductDialog
          categories={categories}
          onOpenChange={setEditOpen}
          open
          product={product}
        />
      ) : null}
      {stockOpen ? (
        <StockDialog onOpenChange={setStockOpen} open product={product} />
      ) : null}
      {extrasOpen ? (
        <ProductInventoryExtrasDialog
          onOpenChange={setExtrasOpen}
          open
          product={{
            id: product.id,
            name: product.name,
            batchStrategy: product.batchStrategy ?? 'fefo',
            batches: product.batches ?? [],
            presentations: product.presentations ?? [],
          }}
        />
      ) : null}
      {deactivateOpen ? (
        <DeactivateProductDialog
          onOpenChange={setDeactivateOpen}
          open
          product={product}
        />
      ) : null}
    </>
  );
}
