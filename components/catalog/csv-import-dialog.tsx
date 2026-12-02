'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { importCatalogCsv } from '@/app/actions/catalog-import';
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
import { CATALOG_CSV_TEMPLATE, parseCatalogCsv } from '@/lib/csv';

export function CsvImportDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const parsed = useMemo(() => {
    if (!csvText.trim()) return null;
    return parseCatalogCsv(csvText);
  }, [csvText]);

  const downloadTemplate = () => {
    const blob = new Blob([CATALOG_CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'plantilla-productos-venta.csv';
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
    if (!parsed || parsed.rows.length === 0 || isPending) return;
    setError(null);
    const fd = new FormData();
    fd.set('csv', csvText);

    startTransition(async () => {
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
    });
  };

  return (
    <>
      <Button onClick={() => setOpen(true)} variant="outline">
        <FileSpreadsheet />
        Importar / Exportar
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
              Importar o exportar catálogo (CSV / Excel)
            </DialogTitle>
            <DialogDescription>
              Subí una planilla guardada como CSV (coma o punto y coma). Los productos con el mismo
              código de barras se actualizan automáticamente.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap gap-2">
            <Button onClick={downloadTemplate} size="sm" type="button" variant="outline">
              <Download className="size-4" />
              Descargar plantilla
            </Button>
            <a
              className={buttonVariants({ size: 'sm', variant: 'outline' })}
              href="/api/catalog/export"
            >
              <Download className="size-4" />
              Exportar catálogo actual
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
              placeholder="O pegá aquí el contenido CSV (encabezado: nombre,codigo_barras,categoria,precio_compra,precio_venta,stock,stock_minimo,unidad,venta_rapida)"
              rows={5}
              value={csvText}
            />
          </div>

          {parsed ? (
            <div className="space-y-2 rounded-[10px] border border-border bg-paper p-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{parsed.rows.length} productos válidos</Badge>
                {parsed.errors.length > 0 ? (
                  <Badge variant="destructive">{parsed.errors.length} errores</Badge>
                ) : null}
              </div>
              {parsed.errors.length > 0 ? (
                <ul className="max-h-24 list-disc space-y-0.5 overflow-y-auto pl-4 text-destructive">
                  {parsed.errors.slice(0, 8).map((err, idx) => (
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
              disabled={!parsed || parsed.rows.length === 0 || isPending}
              onClick={handleImport}
              type="button"
            >
              {isPending
                ? 'Importando...'
                : `Importar ${parsed?.rows.length ?? 0} productos`}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
