'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Check,
  Globe,
  Loader2,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  addFromGlobalCatalogAction,
  type AddFromGlobalCatalogItem,
} from '@/app/actions/stock';
import { ProductThumbnail } from '@/components/catalog/product-thumbnail';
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
import type { OnlineSearchScope } from '@/lib/global-catalog';

type OnlineCatalogItem = {
  barcode: string;
  name: string;
  brand: string | null;
  categoryHint: string | null;
  imageUrl: string | null;
  source: string;
  inCatalog: boolean;
};

type DraftValues = {
  purchasePrice: string;
  salePrice: string;
  stock: string;
};

const SCOPES: Array<{ value: OnlineSearchScope; label: string }> = [
  { value: 'all', label: 'Todos (AR)' },
  { value: 'food', label: 'Alimentos y Bebidas' },
  { value: 'beauty', label: 'Perfumería' },
  { value: 'general', label: 'Limpieza / Otros' },
  { value: 'local', label: 'Base guardada' },
];

const QUICK_SEARCHES = [
  'Coca-Cola',
  'Yerba',
  'Alfajor',
  'Galletitas',
  'Leche',
  'Cerveza',
  'Detergente',
  'Shampoo',
];

const sourceLabel: Record<string, string> = {
  openfoodfacts: 'Open Food Facts',
  openbeautyfacts: 'Open Beauty Facts',
  openproductsfacts: 'Open Products Facts',
  gs1_ar: 'GS1 Argentina',
  sepa: 'SEPA Argentina',
  ar_starter: 'Base local',
  csv: 'Base CSV',
};

function parseDecimalInput(raw: string): number {
  const cleaned = raw.replace(/\$/g, '').replace(/\s+/g, '').replace(',', '.');
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export function GlobalCatalogDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [inputQuery, setInputQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [scope, setScope] = useState<OnlineSearchScope>('all');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [items, setItems] = useState<OnlineCatalogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, DraftValues>>({});
  const [addingBarcode, setAddingBarcode] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const requestIdRef = useRef(0);

  const runSearch = useCallback(
    async (q: string, nextScope: OnlineSearchScope, nextPage: number, append: boolean) => {
      const reqId = ++requestIdRef.current;
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set('q', q.trim());
        params.set('scope', nextScope);
        params.set('page', String(nextPage));

        const res = await fetch(`/api/global-catalog?${params.toString()}`);
        if (reqId !== requestIdRef.current) return;

        if (!res.ok) {
          setError('No se pudo consultar el buscador online.');
          return;
        }

        const data = (await res.json()) as {
          items: OnlineCatalogItem[];
          page: number;
          hasMore: boolean;
          offlineFallback?: boolean;
        };

        const incoming = data.items ?? [];
        setItems((prev) => {
          if (!append) return incoming;
          const seen = new Set(prev.map((item) => item.barcode));
          const fresh = incoming.filter((item) => !seen.has(item.barcode));
          return [...prev, ...fresh];
        });
        setPage(data.page ?? nextPage);
        setHasMore(Boolean(data.hasMore));
        setOfflineFallback(Boolean(data.offlineFallback));
      } catch {
        if (reqId === requestIdRef.current) {
          setError('Sin conexión para buscar productos online.');
        }
      } finally {
        if (reqId === requestIdRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (!open) return;
    void runSearch(activeQuery, scope, 1, false);
  }, [open, activeQuery, scope, runSearch]);

  const submitSearch = (overrideQuery?: string) => {
    const nextQ = (overrideQuery ?? inputQuery).trim();
    setInputQuery(nextQ);
    if (nextQ === activeQuery) {
      void runSearch(nextQ, scope, 1, false);
    } else {
      setActiveQuery(nextQ);
    }
  };

  const updateDraft = (barcode: string, patch: Partial<DraftValues>) => {
    setDrafts((prev) => {
      const current = prev[barcode] ?? { purchasePrice: '', salePrice: '', stock: '' };
      return {
        ...prev,
        [barcode]: { ...current, ...patch },
      };
    });
  };

  const readyBatchItems = useMemo(() => {
    return items.filter((item) => {
      if (item.inCatalog) return false;
      const d = drafts[item.barcode];
      if (!d) return false;
      return d.salePrice.trim() !== '' || d.purchasePrice.trim() !== '' || d.stock.trim() !== '';
    });
  }, [drafts, items]);

  const toPayloadItem = (item: OnlineCatalogItem): AddFromGlobalCatalogItem => {
    const d = drafts[item.barcode] ?? { purchasePrice: '', salePrice: '', stock: '' };
    return {
      barcode: item.barcode,
      name: item.name,
      categoryHint: item.categoryHint,
      imageUrl: item.imageUrl,
      purchasePriceCents: Math.round(parseDecimalInput(d.purchasePrice) * 100),
      salePriceCents: Math.round(parseDecimalInput(d.salePrice) * 100),
      stockQuantity: parseDecimalInput(d.stock),
      minStockQuantity: 0,
      unit: 'unit',
      quickSale: false,
    };
  };

  const markAddedLocally = (barcodes: string[]) => {
    const set = new Set(barcodes);
    setItems((prev) =>
      prev.map((item) => (set.has(item.barcode) ? { ...item, inCatalog: true } : item)),
    );
    setDrafts((prev) => {
      const next = { ...prev };
      for (const b of barcodes) delete next[b];
      return next;
    });
  };

  const handleAddSingle = (item: OnlineCatalogItem) => {
    if (isPending || item.inCatalog) return;
    setError(null);
    setAddingBarcode(item.barcode);
    const payload = [toPayloadItem(item)];
    startTransition(async () => {
      const res = await addFromGlobalCatalogAction(payload);
      setAddingBarcode(null);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      markAddedLocally([item.barcode]);
      gooeyToast.success(`"${item.name}" agregado a tu catálogo`, {
        description:
          payload[0].stockQuantity && payload[0].stockQuantity > 0
            ? `Stock inicial: ${payload[0].stockQuantity} · con foto y código de barras.`
            : 'Ya quedó guardado con su código de barras y foto.',
        duration: 3500,
        showProgress: false,
        showTimestamp: false,
        preset: 'snappy',
        sound: false,
      });
      router.refresh();
    });
  };

  const handleAddBatch = () => {
    if (isPending || readyBatchItems.length === 0) return;
    setError(null);
    setAddingBarcode('__batch__');
    const payload = readyBatchItems.map(toPayloadItem);
    const barcodes = readyBatchItems.map((i) => i.barcode);

    startTransition(async () => {
      const res = await addFromGlobalCatalogAction(payload);
      setAddingBarcode(null);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      markAddedLocally(barcodes);
      const count = res.added + res.reactivated;
      gooeyToast.success(
        count === 1
          ? '1 producto agregado a tu catálogo'
          : `${count} productos agregados a tu catálogo`,
        {
          description:
            res.skippedExisting > 0
              ? `${res.skippedExisting} ya existían en tu catálogo.`
              : 'Fotos, categorías y stock inicial ya quedaron guardados.',
          duration: 4000,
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
      <Button onClick={() => setOpen(true)} type="button" variant="outline">
        <Globe />
        Buscar online
      </Button>

      <Dialog
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setError(null);
        }}
        open={open}
      >
        <DialogContent className="flex max-h-[92svh] w-[96vw] max-w-5xl flex-col overflow-hidden p-5 sm:max-w-5xl sm:p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-2xl font-black tracking-[-0.03em]">
              <Sparkles className="size-5 text-forest-ink" />
              Buscador de productos online
            </DialogTitle>
            <DialogDescription>
              Buscá en vivo en Open Food Facts Argentina, Open Beauty Facts, Open Products Facts y
              GS1 por nombre, marca o código de barras. Completá precio y stock para sumarlos a tu
              comercio.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2.5">
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                submitSearch();
              }}
            >
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  autoFocus
                  className="bg-paper pl-9"
                  onChange={(e) => setInputQuery(e.target.value)}
                  placeholder="Buscá por producto, marca o escaneá EAN-13 (ej. Coca-Cola, Playadito, 779...)"
                  value={inputQuery}
                />
              </div>
              <Button disabled={loading} type="submit">
                {loading ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
                Buscar
              </Button>
              <CameraScanner
                onDetected={(code) => {
                  setScope('all');
                  submitSearch(code);
                }}
              />
            </form>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">Fuentes:</span>
              {SCOPES.map((item) => (
                <Button
                  key={item.value}
                  onClick={() => setScope(item.value)}
                  size="xs"
                  type="button"
                  variant={scope === item.value ? 'default' : 'outline'}
                >
                  {item.label}
                </Button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">Búsquedas rápidas:</span>
              {QUICK_SEARCHES.map((term) => (
                <Button
                  key={term}
                  onClick={() => submitSearch(term)}
                  size="xs"
                  type="button"
                  variant={activeQuery.toLowerCase() === term.toLowerCase() ? 'secondary' : 'ghost'}
                >
                  {term}
                </Button>
              ))}
            </div>
          </div>

          {offlineFallback ? (
            <div className="rounded-[10px] border border-border bg-fog px-3 py-2 text-xs text-slate">
              No se pudo conectar con las bases públicas; mostrando resultados guardados en la base
              local.
            </div>
          ) : null}

          {error ? (
            <div className="flex items-start gap-2 rounded-[10px] border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="min-h-[280px] flex-1 overflow-y-auto rounded-[10px] border border-border bg-fog/30 p-3">
            {loading ? (
              <div className="flex h-56 flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-5 animate-spin text-forest-ink" />
                <span>
                  {activeQuery
                    ? `Buscando "${activeQuery}" en las bases online...`
                    : 'Cargando productos populares de Argentina con fotos...'}
                </span>
              </div>
            ) : items.length === 0 ? (
              <div className="flex h-56 flex-col items-center justify-center gap-1 px-4 text-center text-sm text-muted-foreground">
                <p className="font-medium text-foreground">No encontramos resultados online.</p>
                <p className="text-xs">
                  Probá con una palabra más corta (ej. marca o tipo de producto), cambiá la fuente
                  arriba o escaneá el código de barras completo.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid gap-2.5 md:grid-cols-2">
                  {items.map((item) => {
                    const draft = drafts[item.barcode] ?? {
                      purchasePrice: '',
                      salePrice: '',
                      stock: '',
                    };
                    const busy =
                      isPending &&
                      (addingBarcode === item.barcode || addingBarcode === '__batch__');

                    return (
                      <div
                        key={item.barcode}
                        className="flex flex-col justify-between gap-3 rounded-[10px] border border-border bg-paper p-3"
                      >
                        <div className="flex items-start gap-3">
                          <ProductThumbnail alt={item.name} size="lg" src={item.imageUrl} />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-start justify-between gap-1.5">
                              <p className="line-clamp-2 text-sm font-semibold leading-snug text-foreground">
                                {item.name}
                              </p>
                              {item.inCatalog ? (
                                <Badge className="shrink-0 bg-linen-mist text-forest-ink" variant="outline">
                                  <Check className="mr-1 size-3" />
                                  En tu catálogo
                                </Badge>
                              ) : null}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                              <span className="font-mono tabular-nums">{item.barcode}</span>
                              {item.brand ? <span>· {item.brand}</span> : null}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {item.categoryHint ? (
                                <Badge variant="secondary">{item.categoryHint}</Badge>
                              ) : null}
                              <Badge variant="outline">
                                {sourceLabel[item.source] ?? item.source}
                              </Badge>
                            </div>
                          </div>
                        </div>

                        {item.inCatalog ? (
                          <div className="flex justify-end text-xs font-medium text-muted-foreground">
                            Ya está cargado en tu negocio
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-2.5">
                            <Input
                              aria-label={`Precio compra de ${item.name}`}
                              className="h-8 min-w-[76px] flex-1 bg-fog/40 font-mono text-xs tabular-nums"
                              inputMode="decimal"
                              onChange={(e) =>
                                updateDraft(item.barcode, { purchasePrice: e.target.value })
                              }
                              placeholder="Compra $"
                              value={draft.purchasePrice}
                            />
                            <Input
                              aria-label={`Precio venta de ${item.name}`}
                              className="h-8 min-w-[76px] flex-1 bg-paper font-mono text-xs tabular-nums"
                              inputMode="decimal"
                              onChange={(e) =>
                                updateDraft(item.barcode, { salePrice: e.target.value })
                              }
                              placeholder="Venta $"
                              value={draft.salePrice}
                            />
                            <Input
                              aria-label={`Stock inicial de ${item.name}`}
                              className="h-8 w-20 bg-paper font-mono text-xs tabular-nums"
                              inputMode="decimal"
                              onChange={(e) => updateDraft(item.barcode, { stock: e.target.value })}
                              placeholder="Stock"
                              value={draft.stock}
                            />
                            <Button
                              disabled={busy}
                              onClick={() => handleAddSingle(item)}
                              size="sm"
                              type="button"
                            >
                              {busy ? (
                                <Loader2 className="size-3.5 animate-spin" />
                              ) : (
                                <Plus className="size-3.5" />
                              )}
                              Agregar
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {hasMore ? (
                  <div className="flex justify-center pt-1">
                    <Button
                      disabled={loadingMore}
                      onClick={() => void runSearch(activeQuery, scope, page + 1, true)}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      {loadingMore ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : null}
                      {loadingMore ? 'Cargando más...' : 'Cargar más resultados'}
                    </Button>
                  </div>
                ) : null}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <Badge className="font-mono tabular-nums" variant="secondary">
              {items.length} {items.length === 1 ? 'resultado' : 'resultados'}
            </Badge>
            <div className="flex items-center gap-2">
              {readyBatchItems.length > 0 ? (
                <Button disabled={isPending} onClick={handleAddBatch} type="button">
                  {addingBarcode === '__batch__' ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Plus className="size-4" />
                  )}
                  Agregar {readyBatchItems.length}{' '}
                  {readyBatchItems.length === 1 ? 'completado' : 'completados'}
                </Button>
              ) : null}
              <Button onClick={() => setOpen(false)} type="button" variant="outline">
                Cerrar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
