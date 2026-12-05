'use client';

import { useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { ProductThumbnail } from '@/components/catalog/product-thumbnail';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const MAX_DIMENSION = 360;

async function compressImageFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Elegí un archivo de imagen (JPG, PNG o WebP).');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('La foto supera el límite de 10 MB.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo procesar la imagen.');
    ctx.drawImage(img, 0, 0, width, height);

    const webp = canvas.toDataURL('image/webp', 0.8);
    if (webp.startsWith('data:image/webp') && webp.length <= 210_000) {
      return webp;
    }
    const jpeg = canvas.toDataURL('image/jpeg', 0.78);
    if (jpeg.length <= 210_000) {
      return jpeg;
    }
    return canvas.toDataURL('image/jpeg', 0.55);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function ProductImageField({
  value,
  defaultValue = '',
  onChange,
  name = 'imageUrl',
  id = 'product-image-url',
  alt = 'Vista previa',
}: {
  value?: string;
  defaultValue?: string;
  onChange?: (next: string) => void;
  name?: string;
  id?: string;
  alt?: string;
}) {
  const [internalValue, setInternalValue] = useState(defaultValue);
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const isControlled = value !== undefined;
  const currentValue = isControlled ? value : internalValue;
  const isDataUri = currentValue.startsWith('data:image/');

  const setValue = (next: string) => {
    setError(null);
    if (!isControlled) setInternalValue(next);
    onChange?.(next);
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setProcessing(true);
    setError(null);
    try {
      const compressed = await compressImageFile(file);
      setValue(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la foto.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <label className="text-sm font-medium text-foreground" htmlFor={id}>
        Foto del producto (opcional)
      </label>
      <input name={name} type="hidden" value={currentValue} />

      <div className="flex flex-wrap items-center gap-2.5">
        <ProductThumbnail alt={alt} size="lg" src={currentValue || null} />

        <div className="min-w-[180px] flex-1 space-y-1.5">
          {isDataUri ? (
            <div className="flex h-10 items-center justify-between rounded-[10px] border border-border bg-fog/60 px-3 text-xs text-forest-ink">
              <span>Foto subida lista para guardar</span>
            </div>
          ) : (
            <Input
              className="bg-paper text-sm"
              id={id}
              onChange={(e) => setValue(e.target.value)}
              placeholder="Pegá una URL https://... o subí una foto"
              type="url"
              value={currentValue}
            />
          )}
        </div>

        <input
          ref={fileRef}
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={(e) => void handleFileChange(e)}
          type="file"
        />

        <Button
          disabled={processing}
          onClick={() => fileRef.current?.click()}
          size="sm"
          type="button"
          variant="outline"
        >
          <ImagePlus className="size-4" />
          {processing ? 'Procesando...' : 'Subir foto'}
        </Button>

        {currentValue ? (
          <Button
            aria-label="Quitar foto"
            onClick={() => setValue('')}
            size="icon-sm"
            type="button"
            variant="ghost"
          >
            <Trash2 className="size-4 text-muted-foreground" />
          </Button>
        ) : null}
      </div>

      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
