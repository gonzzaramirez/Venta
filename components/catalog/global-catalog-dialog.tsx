'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Check,
  Database,
  Globe,
  Info,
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
import { MoneyInput } from '@/components/ui/money-input';
import {
  CATALOG_SOURCES,
  type CatalogSourceId,
  type CatalogSourceSelection,
} from '@/lib/global-catalog';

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
  openfoodfacts_ar: 'Open Food Facts AR',
  openfoodfacts_world: 'Open Food Facts Global',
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
  const [selectedSource, setSelectedSource] = useState<CatalogSourceSelection>('all');
  const [multiMode, setMultiMode] = useState(false);
  const [selectedMulti, setSelectedMulti] = useState<CatalogSourceId[]>([
    'openfoodfacts_ar',
    'openbeautyfacts',
    'openproductsfacts',
  ]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [gs1Configured, setGs1Configured] = useState<boolean | null>(null);
  const [sourceCounts, setSourceCounts] = useState<Record<string, number>>({});
  const [items, setItems] = useState<OnlineCatalogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, DraftValues>>({});
  const [addingBarcode, setAddingBarcode] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const requestIdRef = useRef(0);
  const addInFlightRef = useRef(false);

  const sourcesQueryParam = useMemo(() => {
    if (multiMode) {
      return selectedMulti.length > 0 ? selectedMulti.join(',') : 'all';
    }
    return selectedSource;
  }, [multiMode, selectedMulti, selectedSource]);

  const activeSourceMeta = useMemo(() => {
    if (multiMode || selectedSource === 'all') return null;
    return CATALOG_SOURCES.find((s) => s.id === selectedSource) ?? null;
  }, [multiMode, selectedSource]);

  const isGs1Only = !multiMode && selectedSource === 'gs1_ar';

  const runSearch = useCallback(
    async (q: string, sourcesParam: string, nextPage: number, append: boolean) => {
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
        params.set('sources', sourcesParam);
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
          gs1Configured?: boolean;
          sourceCounts?: Record<string, number>;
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
        if (typeof data.gs1Configured === 'boolean') {
          setGs1Configured(data.gs1Configured);
        }
        if (!append) {
          setSourceCounts(data.sourceCounts ?? {});
        }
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
    // The search sets loading state synchronously by design; it is the initial fetch for this query.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void runSearch(activeQuery, sourcesQueryParam, 1, false);
  }, [open, activeQuery, sourcesQueryParam, runSearch]);

  const submitSearch = (overrideQuery?: string) => {
    const nextQ = (overrideQuery ?? inputQuery).trim();
    setInputQuery(nextQ);
    if (nextQ === activeQuery) {
      void runSearch(nextQ, sourcesQueryParam, 1, false);
    } else {
      setActiveQuery(nextQ);
    }
  };

  const toggleMultiSource = (id: CatalogSourceId) => {
    setSelectedMulti((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== id);
      }
      return [...prev, id];
    });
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
    if (addInFlightRef.current || item.inCatalog) return;
    addInFlightRef.current = true;
    setError(null);
    setAddingBarcode(item.barcode);
    const payload = [toPayloadItem(item)];
    startTransition(async () => {
      try {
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
      } finally {
        addInFlightRef.current = false;
        setAddingBarcode(null);
      }
    });
  };

  const handleAddBatch = () => {
    if (addInFlightRef.current || readyBatchItems.length === 0) return;
    addInFlightRef.current = true;
    setError(null);
    setAddingBarcode('__batch__');
    const payload = readyBatchItems.map(toPayloadItem);
    const barcodes = readyBatchItems.map((i) => i.barcode);

    startTransition(async () => {
      try {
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
      } finally {
        addInFlightRef.current = false;
        setAddingBarcode(null);
      }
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
              Elegí en qué página o base querés buscar (por nombre, marca o código EAN-13) y sumá
              los productos directo a tu catálogo con precio y stock.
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
                  placeholder={
                    isGs1Only
                      ? 'Escaneá o ingresá un código EAN-13 / GTIN para consultar en GS1...'
                      : 'Buscá por producto, marca o código EAN-13 (ej. Coca-Cola, Playadito, 779...)'
                  }
                  value={inputQuery}
                />
              </div>
              <Button disabled={loading} type="submit">
                {loading ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Search className="size-4" />
                )}
                Buscar
              </Button>
              <CameraScanner
                onDetected={(code) => {
                  submitSearch(code);
                }}
              />
            </form>

            <div className="space-y-1.5 rounded-[10px] border border-border bg-fog/50 p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-forest-ink">
                  <Database className="size-3.5" />
                  Fuente de búsqueda
                </span>
                <Button
                  onClick={() => setMultiMode((prev) => !prev)}
                  size="xs"
                  type="button"
                  variant={multiMode ? 'secondary' : 'ghost'}
                >
                  {multiMode ? 'Combinando varias fuentes' : 'Combinar varias'}
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {!multiMode ? (
                  <Button
                    onClick={() => setSelectedSource('all')}
                    size="xs"
                    type="button"
                    variant={selectedSource === 'all' ? 'default' : 'outline'}
                  >
                    Todas (AR)
                  </Button>
                ) : null}

                {CATALOG_SOURCES.map((src) => {
                  const active = multiMode
                    ? selectedMulti.includes(src.id)
                    : selectedSource === src.id;
                  return (
                    <Button
                      key={src.id}
                      onClick={() => {
                        if (multiMode) {
                          toggleMultiSource(src.id);
                        } else {
                          setSelectedSource(src.id);
                        }
                      }}
                      size="xs"
                      title={`${src.host} — ${src.description}`}
                      type="button"
                      variant={active ? 'default' : 'outline'}
                    >
                      {multiMode && active ? <Check className="size-3" /> : null}
                      {src.label}
                    </Button>
                  );
                })}
              </div>

              <p className="text-[11px] text-muted-foreground">
                {multiMode ? (
                  <>
                    Buscando en:{' '}
                    <span className="font-medium text-foreground">
                      {selectedMulti
                        .map((id) => CATALOG_SOURCES.find((s) => s.id === id)?.label ?? id)
                        .join(' + ')}
                    </span>
                  </>
                ) : activeSourceMeta ? (
                  <>
                    <span className="font-mono text-forest-ink">{activeSourceMeta.host}</span> ·{' '}
                    {activeSourceMeta.description}
                  </>
                ) : (
                  <>
                    Consultando en simultáneo{' '}
                    <span className="font-medium text-foreground">
                      Open Food Facts AR + Open Beauty Facts + Open Products Facts
                    </span>
                    {gs1Configured ? ' + GS1 Argentina' : ''}.
                  </>
                )}
              </p>
            </div>

            {!isGs1Only ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">
                  Búsquedas rápidas:
                </span>
                {QUICK_SEARCHES.map((term) => (
                  <Button
                    key={term}
                    onClick={() => submitSearch(term)}
                    size="xs"
                    type="button"
                    variant={
                      activeQuery.toLowerCase() === term.toLowerCase() ? 'secondary' : 'ghost'
                    }
                  >
                    {term}
                  </Button>
                ))}
              </div>
            ) : null}
          </div>

          {isGs1Only && gs1Configured === false ? (
            <div className="flex items-start gap-2 rounded-[10px] border border-border bg-linen-mist/70 p-3 text-xs text-forest-ink">
              <Info className="mt-0.5 size-4 shrink-0" />
              <span>
                <strong>GS1 Argentina</strong> todavía no tiene credenciales cargadas. Para
                activarlo configurá <code className="font-mono">GS1_API_URL</code> y{' '}
                <code className="font-mono">GS1_API_KEY</code> en tu archivo{' '}
                <code className="font-mono">.env</code>. Mientras tanto podés usar Open Food Facts
                AR, Open Beauty Facts u Open Products Facts.
              </span>
            </div>
          ) : null}

          {offlineFallback ? (
            <div className="rounded-[10px] border border-border bg-fog px-3 py-2 text-xs text-slate">
              No se pudo conectar con la fuente elegida; mostrando resultados guardados en la base
              local.
            </div>
          ) : null}

          {error ? (
            <div className="flex items-start gap-2 rounded-[10px] border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="min-h-[260px] flex-1 overflow-y-auto rounded-[10px] border border-border bg-fog/30 p-3">
            {loading ? (
              <div className="flex h-52 flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-5 animate-spin text-forest-ink" />
                <span>
                  {activeQuery
                    ? `Buscando "${activeQuery}" en ${activeSourceMeta?.label ?? 'las fuentes elegidas'}...`
                    : `Cargando productos desde ${activeSourceMeta?.label ?? 'Open Food Facts AR'}...`}
                </span>
              </div>
            ) : items.length === 0 ? (
              <div className="flex h-52 flex-col items-center justify-center gap-1 px-4 text-center text-sm text-muted-foreground">
                <p className="font-medium text-foreground">No encontramos resultados.</p>
                <p className="text-xs">
                  {isGs1Only
                    ? 'GS1 Argentina solo responde búsquedas por código de barras EAN-13 / GTIN exacto.'
                    : 'Probá cambiando la fuente arriba (por ejemplo Open Food Facts Global u Open Beauty Facts) o buscando una palabra más corta.'}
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
                                <Badge
                                  className="shrink-0 bg-linen-mist text-forest-ink"
                                  variant="outline"
                                >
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
                            <MoneyInput
                              aria-label={`Precio compra de ${item.name}`}
                              className="h-8 min-w-[76px] flex-1 bg-fog/40 font-mono text-xs"
                              onValueChange={(next) =>
                                updateDraft(item.barcode, { purchasePrice: next })
                              }
                              placeholder="Compra $"
                              value={draft.purchasePrice}
                            />
                            <MoneyInput
                              aria-label={`Precio venta de ${item.name}`}
                              className="h-8 min-w-[76px] flex-1 bg-paper font-mono text-xs"
                              onValueChange={(next) =>
                                updateDraft(item.barcode, { salePrice: next })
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
                      onClick={() => void runSearch(activeQuery, sourcesQueryParam, page + 1, true)}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      {loadingMore ? <Loader2 className="size-4 animate-spin" /> : null}
                      {loadingMore ? 'Cargando más...' : 'Cargar más resultados'}
                    </Button>
                  </div>
                ) : null}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge className="font-mono tabular-nums" variant="secondary">
                {items.length} {items.length === 1 ? 'resultado' : 'resultados'}
              </Badge>
              {Object.entries(sourceCounts).map(([src, count]) => (
                <Badge key={src} className="font-mono text-[11px] tabular-nums" variant="outline">
                  {sourceLabel[src] ?? src}: {count}
                </Badge>
              ))}
            </div>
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
