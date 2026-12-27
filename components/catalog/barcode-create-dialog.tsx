'use client';

import { useState } from 'react';
import { Plus, Sparkles } from 'lucide-react';
import { createProduct } from '@/app/actions/catalog-admin';
import { ProductImageField } from '@/components/catalog/product-image-field';
import { SelectField } from '@/components/forms/select-field';
import { TextField } from '@/components/forms/text-field';
import { ActionForm } from '@/components/ui/action-form';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

export function CreateProductDialog({
  categoryOptions,
}: {
  categoryOptions: Array<{ value: string; label: string }>;
}) {
  const [open, setOpen] = useState(false);
  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [lookupHint, setLookupHint] = useState<string | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  const handleLookup = async () => {
    const code = barcode.trim();
    if (code.length < 6 || lookingUp) return;
    setLookingUp(true);
    setLookupHint(null);
    try {
      const res = await fetch(`/api/barcode/${encodeURIComponent(code)}`);
      if (!res.ok) {
        setLookupHint('No se pudo consultar el código.');
        return;
      }
      const data = (await res.json()) as {
        found?: boolean;
        name?: string;
        brand?: string | null;
        categoryHint?: string | null;
        imageUrl?: string | null;
      };
      if (data.found && data.name) {
        setName(data.name);
        if (data.imageUrl) setImageUrl(data.imageUrl);
        const extras = [data.brand, data.categoryHint].filter(Boolean).join(' · ');
        setLookupHint(
          extras ? `Ficha completada automáticamente (${extras}).` : 'Ficha completada.',
        );
      } else {
        setLookupHint('Código no encontrado en la base pública. Completá el nombre a mano.');
      }
    } catch {
      setLookupHint('Sin conexión para autocompletar. Completá el nombre a mano.');
    } finally {
      setLookingUp(false);
    }
  };

  return (
    <Dialog
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setBarcode('');
          setName('');
          setImageUrl('');
          setLookupHint(null);
        }
      }}
      open={open}
    >
      <Button onClick={() => setOpen(true)} size="lg" type="button">
        <Plus />
        Nuevo producto
      </Button>

      <DialogContent className="max-h-[90svh] max-w-xl overflow-y-auto p-5 sm:max-w-xl sm:p-6">
        <DialogHeader>
          <DialogTitle className="text-2xl font-black tracking-[-0.03em]">
            Nuevo producto
          </DialogTitle>
          <DialogDescription>
            Escaneá un código de barras para autocompletar el nombre, o cargalo manualmente.
          </DialogDescription>
        </DialogHeader>

        <ActionForm
          action={createProduct}
          className="grid gap-4"
          onSuccess={() => {
            setOpen(false);
            setBarcode('');
            setName('');
            setImageUrl('');
            setLookupHint(null);
          }}
        >
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground" htmlFor="new-product-barcode">
              Código de barras
            </label>
            <div className="flex gap-2">
              <Input
                className="flex-1 bg-paper font-mono tabular-nums"
                id="new-product-barcode"
                name="barcode"
                onChange={(e) => setBarcode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && barcode.trim().length >= 6) {
                    e.preventDefault();
                    void handleLookup();
                  }
                }}
                placeholder="7790895000997"
                value={barcode}
              />
              <Button
                disabled={barcode.trim().length < 6 || lookingUp}
                onClick={() => void handleLookup()}
                type="button"
                variant="outline"
              >
                <Sparkles className="size-4" />
                {lookingUp ? 'Buscando...' : 'Autocompletar'}
              </Button>
            </div>
            {lookupHint ? <p className="text-xs text-muted-foreground">{lookupHint}</p> : null}
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground" htmlFor="new-product-name">
              Nombre
            </label>
            <Input
              className="bg-paper"
              id="new-product-name"
              name="name"
              onChange={(e) => setName(e.target.value)}
              placeholder="Coca-Cola 500 ml"
              required
              value={name}
            />
          </div>

          <ProductImageField
            alt={name || 'Nuevo producto'}
            id="new-product-image"
            onChange={setImageUrl}
            value={imageUrl}
          />

          <div className="grid grid-cols-2 gap-3">
            <TextField label="Precio de compra" money name="purchasePrice" placeholder="0,00" />
            <TextField label="Precio de venta" money name="salePrice" placeholder="0,00" required />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <TextField label="Stock inicial" name="quantity" placeholder="0" />
            <SelectField
              defaultValue="unit"
              label="Unidad"
              name="unit"
              options={[
                { value: 'unit', label: 'Unidad' },
                { value: 'kg', label: 'Kilo' },
                { value: 'gram', label: 'Gramo' },
                { value: 'liter', label: 'Litro' },
              ]}
            />
          </div>

          <SelectField
            defaultValue="none"
            label="Categoría"
            name="categoryId"
            options={[{ value: 'none', label: 'Sin categoría' }, ...categoryOptions]}
          />

          <Field
            className="rounded-[10px] border border-border bg-paper px-3 py-2.5"
            orientation="horizontal"
          >
            <FieldLabel htmlFor="quickSale">Mostrar en venta rápida</FieldLabel>
            <input
              className="size-4 accent-lime-voltage"
              id="quickSale"
              name="quickSale"
              type="checkbox"
            />
          </Field>

          <Button className="mt-1 w-full" size="lg" type="submit">
            Agregar producto
          </Button>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
