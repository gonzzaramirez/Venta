'use client';

import Image from 'next/image';
import { useRef, useState } from 'react';
import { Archive, MoreHorizontal, PackagePlus, Pencil } from 'lucide-react';
import { adjustStock, deactivateProduct, updateProduct } from '@/app/actions/catalog-admin';
import { ActionForm } from '@/components/ui/action-form';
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
  imageUrl: string | null;
  unit: string;
  categoryId: string | null;
  stockQuantity: string;
  minStockQuantity: string;
  purchasePriceCents: number | null;
  salePriceCents: number;
  quickSale: boolean;
};

const unitOptions = [
  { value: 'unit', label: 'Unidad' },
  { value: 'kg', label: 'Kilo (precio por kg)' },
  { value: 'liter', label: 'Litro (precio por litro)' },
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
      <DialogContent className="max-w-2xl p-5 sm:max-w-2xl sm:p-6">
        <DialogHeader>
          <DialogTitle className="text-2xl font-black tracking-[-0.03em]">
            Editar producto
          </DialogTitle>
          <DialogDescription>
            Los cambios se guardan en el catálogo y quedan registrados en la auditoría.
          </DialogDescription>
        </DialogHeader>

        {product.imageUrl ? (
          <div className="overflow-hidden rounded-[10px] border border-border">
            <Image
              alt={product.name}
              className="h-40 w-full object-cover"
              height={160}
              src={product.imageUrl}
              unoptimized
              width={320}
            />
          </div>
        ) : null}

        <ActionForm
          action={updateProduct}
          className="grid gap-4"
          onSuccess={() => onOpenChange(false)}
        >
          <input name="id" type="hidden" value={product.id} />
          <TextField defaultValue={product.name} label="Nombre" name="name" required />
          <TextField
            defaultValue={product.barcode ?? ''}
            label="Código de barras"
            name="barcode"
            placeholder="7791234567890"
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              defaultValue={toPriceInput(product.purchasePriceCents ?? 0)}
              label="Precio de compra"
              money
              name="purchasePrice"
              placeholder="0,00"
            />
            <TextField
              defaultValue={toPriceInput(product.salePriceCents)}
              label="Precio de venta"
              money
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
        </ActionForm>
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
  const keyInputRef = useRef<HTMLInputElement | null>(null);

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

        <ActionForm
          action={adjustStock}
          className="grid gap-4"
          onSuccess={() => {
            if (keyInputRef.current) keyInputRef.current.value = crypto.randomUUID();
            onOpenChange(false);
          }}
        >
          <input name="id" type="hidden" value={product.id} />
          <input
            name="idempotencyKey"
            ref={(el) => {
              keyInputRef.current = el;
              if (el && !el.value) el.value = crypto.randomUUID();
            }}
            type="hidden"
          />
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
        </ActionForm>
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

        <ActionForm
          action={deactivateProduct}
          className="flex flex-col gap-3"
          onSuccess={() => onOpenChange(false)}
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
        </ActionForm>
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
  const [deactivateOpen, setDeactivateOpen] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button aria-label={`Acciones para ${product.name}`} size="icon-sm" variant="ghost" />}
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem onClick={() => setEditOpen(true)}>
            <Pencil />
            Editar
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setStockOpen(true)}>
            <PackagePlus />
            Ajustar stock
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


