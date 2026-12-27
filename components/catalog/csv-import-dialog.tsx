'use client';

import { useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { importCatalogCsv, importStockCsv } from '@/app/actions/catalog-import';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { gooeyToast } from '@/components/ui/goey-toaster';
import { Textarea } from '@/components/ui/textarea';
import {
  CATALOG_CSV_TEMPLATE,
  STOCK_CSV_TEMPLATE,
  parseCatalogCsv,
  parseStockCsv,
} from '@/lib/csv';

type ImportMode = 'catalog' | 'stock';

export function CsvImportDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<ImportMode>('catalog');
  const [csvText, setCsvText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const inFlightRef = useRef(false);

  const parsedCatalog = useMemo(() => {
    if (mode !== 'catalog' || !csvText.trim()) return null;
    return parseCatalogCsv(csvText);
  }, [csvText, mode]);

  const parsedStock = useMemo(() => {
    if (mode !== 'stock' || !csvText.trim()) return null;
    return parseStockCsv(csvText);
  }, [csvText, mode]);

  const validCount =
    mode === 'catalog' ? (parsedCatalog?.rows.length ?? 0) : (parsedStock?.rows.length ?? 0);
  const parseErrors =
    mode === 'catalog' ? (parsedCatalog?.errors ?? []) : (parsedStock?.errors ?? []);

  const downloadTemplate = () => {
    const content = mode === 'catalog' ? CATALOG_CSV_TEMPLATE : STOCK_CSV_TEMPLATE;
    const filename =
      mode === 'catalog' ? 'plantilla-productos-venta.csv' : 'plantilla-stock-venta.csv';
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(null);
    const text = await file.text();
    setCsvText(text);
  };

  const handleImport = () => {
    if (validCount === 0 || inFlightRef.current) return;
    inFlightRef.current = true;
    setError(null);
    const fd = new FormData();
    fd.set('csv', csvText);

    startTransition(async () => {
      try {
        if (mode === 'stock') {
          const res = await importStockCsv(fd);
          if (!res.ok) {
            setError(res.error);
            return;
          }
          setOpen(false);
          setCsvText('');
          gooeyToast.success(`Stock actualizado en ${res.updated} productos`, {
            description:
              res.notFound > 0
                ? `${res.notFound} códigos no estaban en tu catálogo.`
                : 'Todos los movimientos quedaron registrados.',
            duration: 4500,
            showProgress: false,
            showTimestamp: false,
            preset: 'snappy',
            sound: false,
          });
          router.refresh();
          return;
        }

        const res = await importCatalogCsv(fd);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setOpen(false);
        setCsvText('');
        gooeyToast.success(
          `Catálogo importado: ${res.created} nuevos, ${res.updated} actualizados`,
          {
            description:
              res.skippedErrors > 0
                ? `${res.skippedErrors} filas con error fueron omitidas.`
                : 'Todos los productos ya están disponibles para vender.',
            duration: 4500,
            showProgress: false,
            showTimestamp: false,
            preset: 'snappy',
            sound: false,
          },
        );
        router.refresh();
      } catch {
        setError('No se pudo completar la importación. Revisá la conexión e intentá de nuevo.');
      } finally {
        inFlightRef.current = false;
      }
    });
  };

  return (
    <>
      <Button onClick={() => setOpen(true)} type="button" variant="outline">
        <FileSpreadsheet />
        Importar CSV
      </Button>

      <Dialog
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setError(null);
        }}
        open={open}
      >
        <DialogContent className="max-w-2xl p-5 sm:max-w-2xl sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-2xl font-black tracking-[-0.03em]">
              Importar desde CSV / Excel
            </DialogTitle>
            <DialogDescription>
              Podés cargar productos completos o subir una planilla rápida solo con códigos de
              barras y stock.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={() => {
                setMode('catalog');
                setError(null);
              }}
              size="sm"
              type="button"
              variant={mode === 'catalog' ? 'default' : 'outline'}
            >
              Catálogo completo
            </Button>
            <Button
              onClick={() => {
                setMode('stock');
                setError(null);
              }}
              size="sm"
              type="button"
              variant={mode === 'stock' ? 'default' : 'outline'}
            >
              Solo actualizar stock
            </Button>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={downloadTemplate} size="sm" type="button" variant="outline">
              <Download className="size-4" />
              {mode === 'catalog' ? 'Descargar plantilla catálogo' : 'Descargar plantilla stock'}
            </Button>
            <a
              className={buttonVariants({ size: 'sm', variant: 'outline' })}
              download
              href={
                mode === 'catalog'
                  ? '/api/catalog/export?preset=completo'
                  : '/api/catalog/export?preset=stock'
              }
            >
              <Download className="size-4" />
              {mode === 'catalog' ? 'Exportar catálogo actual' : 'Exportar planilla de stock'}
            </a>
          </div>

          <div className="space-y-2">
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-dashed border-border bg-fog/60 px-4 py-6 text-sm font-medium text-forest-ink hover:bg-linen-mist/60">
              <Upload className="size-4" />
              <span>Elegir archivo .CSV desde tu computadora</span>
              <input accept=".csv,text/csv" className="hidden" onChange={handleFile} type="file" />
            </label>
            <Textarea
              onChange={(e) => {
                setError(null);
                setCsvText(e.target.value);
              }}
              placeholder={
                mode === 'catalog'
                  ? 'O pegá aquí el CSV (nombre,codigo_barras,categoria,precio_compra,precio_venta,stock,stock_minimo,unidad,venta_rapida)'
                  : 'O pegá aquí el CSV de stock (codigo_barras,stock  o  codigo_barras,ajuste para sumar/restar)'
              }
              rows={5}
              value={csvText}
            />
          </div>

          {csvText.trim() ? (
            <div className="space-y-2 rounded-[10px] border border-border bg-paper p-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">
                  {validCount} {mode === 'catalog' ? 'productos válidos' : 'ajustes válidos'}
                </Badge>
                {parseErrors.length > 0 ? (
                  <Badge variant="destructive">{parseErrors.length} errores</Badge>
                ) : null}
              </div>
              {parseErrors.length > 0 ? (
                <ul className="max-h-24 list-disc space-y-0.5 overflow-y-auto pl-4 text-destructive">
                  {parseErrors.slice(0, 8).map((err, idx) => (
                    <li key={`${err.line}-${idx}`}>
                      Línea {err.line}: {err.message}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {error ? (
            <div className="flex items-start gap-2 rounded-[10px] border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button onClick={() => setOpen(false)} type="button" variant="outline">
              Cerrar
            </Button>
            <Button
              disabled={validCount === 0 || isPending}
              onClick={handleImport}
              type="button"
            >
              {isPending
                ? 'Importando...'
                : mode === 'catalog'
                  ? `Importar ${validCount} productos`
                  : `Actualizar stock de ${validCount} filas`}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
