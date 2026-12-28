'use client';

import { useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  History,
  Percent,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  applyBulkPriceChange,
  applyPricingRuleAction,
  deletePricingRule,
  undoPriceBatch,
  updateProductPriceInline,
  upsertPricingRule,
} from '@/app/actions/pricing';
import { ActionForm } from '@/components/ui/action-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { gooeyToast } from '@/components/ui/goey-toaster';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatARS } from '@/lib/format';
import {
  computeMarginPercent,
  computeSaleFromMargin,
  previewBulkPriceChange,
  ROUNDING_MODE_LABELS,
  type PricingScopeType,
  type RoundingMode,
} from '@/lib/pricing';

export type PricingProductRow = {
  id: string;
  name: string;
  barcode: string | null;
  categoryId: string | null;
  categoryName: string | null;
  supplierIds: string[];
  purchasePriceCents: number;
  salePriceCents: number;
};

export type PricingOption = {
  id: string;
  name: string;
};

export type PricingRuleRow = {
  id: string;
  scopeType: PricingScopeType;
  scopeId: string | null;
  scopeLabel: string;
  markupPercent: number;
  roundingMode: RoundingMode;
};

export type PriceBatchRow = {
  id: string;
  source: string;
  description: string;
  itemCount: number;
  packItemCount?: number;
  createdAt: string;
  revertedAt: string | null;
  actorName: string | null;
  actorEmail: string | null;
};

const SOURCE_LABELS: Record<string, string> = {
  manual: 'Tabla',
  bulk: 'Ajuste masivo',
  supplier: 'Proveedor',
  rule: 'Regla',
  import: 'Importación CSV',
};

const QUICK_PERCENTS = [5, 8, 10, 15, 20];

function toInputPesos(cents: number) {
  return (cents / 100).toFixed(2).replace('.', ',');
}

function parseInputCents(raw: string): number {
  const num = Number(raw.replace(',', '.').trim());
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

function InlinePriceRow({ product }: { product: PricingProductRow }) {
  const router = useRouter();
  const [cost, setCost] = useState(() => toInputPesos(product.purchasePriceCents));
  const [sale, setSale] = useState(() => toInputPesos(product.salePriceCents));
  const [isPending, startTransition] = useTransition();
  const inFlightRef = useRef(false);

  const costCents = parseInputCents(cost);
  const saleCents = parseInputCents(sale);
  const margin = computeMarginPercent(costCents, saleCents);
  const dirty = costCents !== product.purchasePriceCents || saleCents !== product.salePriceCents;

  const save = () => {
    if (!dirty || inFlightRef.current) return;
    inFlightRef.current = true;
    const fd = new FormData();
    fd.set('productId', product.id);
    fd.set('purchasePrice', cost);
    fd.set('salePrice', sale);

    startTransition(async () => {
      try {
        const res = await updateProductPriceInline(fd);
        if (!res.ok) {
          gooeyToast.error(res.error ?? 'No se pudo guardar el precio');
          return;
        }
        gooeyToast.success(`Precio actualizado: ${product.name}`, {
          duration: 3000,
          showProgress: false,
          showTimestamp: false,
          preset: 'snappy',
          sound: false,
        });
        router.refresh();
      } finally {
        inFlightRef.current = false;
      }
    });
  };

  return (
    <TableRow>
      <TableCell>
        <p className="font-medium text-foreground">{product.name}</p>
        <p className="text-xs text-muted-foreground">
          {product.categoryName ?? 'Sin categoría'}
          {product.barcode ? ` · ${product.barcode}` : ''}
        </p>
      </TableCell>
      <TableCell className="w-36">
        <MoneyInput
          aria-label={`Costo de ${product.name}`}
          className="h-9 bg-paper text-right font-mono text-sm"
          onValueChange={setCost}
          value={cost}
        />
      </TableCell>
      <TableCell className="w-28 text-right font-mono text-sm tabular-nums">
        {margin === null ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <Badge variant={margin < 15 ? 'destructive' : 'secondary'}>{margin.toFixed(1)}%</Badge>
        )}
      </TableCell>
      <TableCell className="w-36">
        <MoneyInput
          aria-label={`Precio de venta de ${product.name}`}
          className="h-9 bg-paper text-right font-mono text-sm font-semibold"
          onValueChange={setSale}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && dirty && !isPending) {
              e.preventDefault();
              save();
            }
          }}
          value={sale}
        />
      </TableCell>
      <TableCell className="w-28 text-right">
        <Button
          disabled={!dirty || isPending}
          onClick={save}
          size="xs"
          type="button"
          variant={dirty ? 'default' : 'ghost'}
        >
          {isPending ? (
            '...'
          ) : dirty ? (
            <>
              <Save className="size-3.5" />
              Guardar
            </>
          ) : (
            <Check className="size-3.5 text-muted-foreground" />
          )}
        </Button>
      </TableCell>
    </TableRow>
  );
}

export function PricingCenter({
  products,
  categories,
  suppliers,
  rules,
  batches,
}: {
  products: PricingProductRow[];
  categories: PricingOption[];
  suppliers: PricingOption[];
  rules: PricingRuleRow[];
  batches: PriceBatchRow[];
}) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  // Bulk adjustment state
  const [scopeType, setScopeType] = useState<PricingScopeType>('all');
  const [scopeId, setScopeId] = useState('');
  const [target, setTarget] = useState<'cost' | 'sale'>('cost');
  const [direction, setDirection] = useState<'up' | 'down'>('up');
  const [percentInput, setPercentInput] = useState('10');
  const [keepMargin, setKeepMargin] = useState(true);
  const [roundingMode, setRoundingMode] = useState<RoundingMode>('nearest_50');
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [isBulkPending, startBulkTransition] = useTransition();
  const bulkInFlightRef = useRef(false);
  const undoInFlightRef = useRef(false);
  const ruleInFlightRef = useRef(false);
  // Claves de idempotencia de servidor: se reutilizan en reintentos del mismo envío y
  // se renuevan sólo cuando la operación terminó con éxito.
  const bulkIdempotencyKeyRef = useRef<string | null>(null);
  const ruleIdempotencyKeysRef = useRef(new Map<string, string>());

  // Rule form state
  const [ruleScopeType, setRuleScopeType] = useState<PricingScopeType>('category');
  const [ruleScopeId, setRuleScopeId] = useState(categories[0]?.id ?? '');
  const [ruleMarkup, setRuleMarkup] = useState('45');
  const [ruleRounding, setRuleRounding] = useState<RoundingMode>('nearest_50');
  const [isRulePending, startRuleTransition] = useTransition();
  const [isUndoPending, startUndoTransition] = useTransition();

  const filteredTableProducts = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'all' && p.categoryId !== categoryFilter) return false;
      if (!needle) return true;
      return (
        p.name.toLowerCase().includes(needle) ||
        (p.barcode ?? '').toLowerCase().includes(needle) ||
        (p.categoryName ?? '').toLowerCase().includes(needle)
      );
    });
  }, [categoryFilter, products, search]);

  const bulkPool = useMemo(() => {
    if (scopeType === 'all') return products;
    if (scopeType === 'category') {
      return scopeId ? products.filter((p) => p.categoryId === scopeId) : [];
    }
    return scopeId ? products.filter((p) => p.supplierIds.includes(scopeId)) : [];
  }, [products, scopeId, scopeType]);

  const parsedPercent = Number(percentInput.replace(',', '.').trim());
  const validPercent = Number.isFinite(parsedPercent) && parsedPercent > 0 && parsedPercent <= 500;

  const bulkPreview = useMemo(() => {
    if (!validPercent || bulkPool.length === 0) {
      return { rows: [], changedCount: 0, upCount: 0, downCount: 0 };
    }
    return previewBulkPriceChange(bulkPool, {
      target,
      percent: (direction === 'down' ? -1 : 1) * parsedPercent,
      keepMargin,
      roundingMode,
    });
  }, [bulkPool, direction, keepMargin, parsedPercent, roundingMode, target, validPercent]);

  const currentScopeLabel = useMemo(() => {
    if (scopeType === 'all') return 'Todo el catálogo';
    if (scopeType === 'category') {
      return categories.find((c) => c.id === scopeId)?.name ?? 'Categoría';
    }
    return suppliers.find((s) => s.id === scopeId)?.name ?? 'Proveedor';
  }, [categories, scopeId, scopeType, suppliers]);

  const handleApplyBulk = () => {
    if (bulkInFlightRef.current) return;
    bulkInFlightRef.current = true;
    setBulkError(null);
    const fd = new FormData();
    fd.set('scopeType', scopeType);
    if (scopeId) fd.set('scopeId', scopeId);
    fd.set('scopeLabel', currentScopeLabel);
    fd.set('target', target);
    fd.set('direction', direction);
    fd.set('percent', percentInput);
    fd.set('keepMargin', String(keepMargin));
    fd.set('roundingMode', roundingMode);
    if (!bulkIdempotencyKeyRef.current) bulkIdempotencyKeyRef.current = crypto.randomUUID();
    fd.set('idempotencyKey', bulkIdempotencyKeyRef.current);

    startBulkTransition(async () => {
      try {
        const res = await applyBulkPriceChange(fd);
        if (!res.ok) {
          setBulkError(res.error ?? 'No se pudo aplicar el cambio.');
          return;
        }
        bulkIdempotencyKeyRef.current = null;
        const packNote = res.packCount
          ? ` y ${res.packCount} ${res.packCount === 1 ? 'pack' : 'packs'}`
          : '';
        gooeyToast.success(`Precios actualizados (${res.changedCount} productos${packNote})`, {
          description: 'Podés deshacer esta tanda desde la pestaña Historial.',
          duration: 4500,
          showProgress: false,
          showTimestamp: false,
          preset: 'snappy',
          sound: false,
        });
        router.refresh();
      } finally {
        bulkInFlightRef.current = false;
      }
    });
  };

  const handleUndo = (batchId: string) => {
    if (undoInFlightRef.current) return;
    undoInFlightRef.current = true;
    const fd = new FormData();
    fd.set('batchId', batchId);
    startUndoTransition(async () => {
      try {
        const res = await undoPriceBatch(fd);
        if (!res.ok) {
          gooeyToast.error(res.error ?? 'No se pudo deshacer la tanda');
          return;
        }
        const restoredParts = [`${res.revertedCount ?? 0} productos`];
        if (res.packRevertedCount) restoredParts.push(`${res.packRevertedCount} packs`);
        gooeyToast.success(`Tanda deshecha (${restoredParts.join(' y ')} restaurados)`, {
          description:
            res.skippedCount && res.skippedCount > 0
              ? `${res.skippedCount} se omitieron para no pisar cambios posteriores.`
              : undefined,
          duration: 4000,
          showProgress: false,
          showTimestamp: false,
          preset: 'snappy',
          sound: false,
        });
        router.refresh();
      } finally {
        undoInFlightRef.current = false;
      }
    });
  };

  const handleApplyRule = (rule: PricingRuleRow) => {
    if (ruleInFlightRef.current) return;
    ruleInFlightRef.current = true;
    const fd = new FormData();
    fd.set('ruleId', rule.id);
    fd.set('label', rule.scopeLabel);
    let key = ruleIdempotencyKeysRef.current.get(rule.id);
    if (!key) {
      key = crypto.randomUUID();
      ruleIdempotencyKeysRef.current.set(rule.id, key);
    }
    fd.set('idempotencyKey', key);
    startRuleTransition(async () => {
      try {
        const res = await applyPricingRuleAction(fd);
        if (!res.ok) {
          gooeyToast.error(res.error ?? 'No se pudo aplicar la regla');
          return;
        }
        ruleIdempotencyKeysRef.current.delete(rule.id);
        const packNote = res.packCount ? ` y ${res.packCount} packs` : '';
        gooeyToast.success(
          `Regla aplicada (${res.changedCount} productos${packNote} actualizados)`,
          {
          duration: 4000,
          showProgress: false,
          showTimestamp: false,
          preset: 'snappy',
          sound: false,
        });
        router.refresh();
      } finally {
        ruleInFlightRef.current = false;
      }
    });
  };

  return (
    <Tabs className="space-y-6" defaultValue="bulk">
      <TabsList className="flex flex-wrap">
        <TabsTrigger value="bulk">
          <Percent className="size-4" />
          Ajuste masivo
        </TabsTrigger>
        <TabsTrigger value="table">
          <SlidersHorizontal className="size-4" />
          Tabla inline ({products.length})
        </TabsTrigger>
        <TabsTrigger value="rules">Reglas de ganancia ({rules.length})</TabsTrigger>
        <TabsTrigger value="history">
          <History className="size-4" />
          Historial y Deshacer ({batches.length})
        </TabsTrigger>
      </TabsList>

      {/* TAB 1: AJUSTE MASIVO CON VISTA PREVIA */}
      <TabsContent className="space-y-6" value="bulk">
        <div className="grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
          <Card className="h-fit">
            <CardHeader>
              <CardTitle>Configurar ajuste</CardTitle>
              <CardDescription>
                Elegí qué cambió y revisá el antes y después antes de guardar.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Aplica a</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'Todo' },
                      { id: 'category', label: 'Categoría' },
                      { id: 'supplier', label: 'Proveedor' },
                    ] as const
                  ).map((opt) => (
                    <Button
                      key={opt.id}
                      onClick={() => {
                        setScopeType(opt.id);
                        if (opt.id === 'category') setScopeId(categories[0]?.id ?? '');
                        else if (opt.id === 'supplier') setScopeId(suppliers[0]?.id ?? '');
                        else setScopeId('');
                      }}
                      size="xs"
                      type="button"
                      variant={scopeType === opt.id ? 'default' : 'outline'}
                    >
                      {opt.label}
                    </Button>
                  ))}
                </div>
              </div>

              {scopeType === 'category' ? (
                <select
                  aria-label="Seleccionar categoría"
                  className="h-10 w-full rounded-[10px] border border-input bg-paper px-3 text-sm"
                  onChange={(e) => setScopeId(e.target.value)}
                  value={scopeId}
                >
                  {categories.length === 0 ? (
                    <option value="">Sin categorías</option>
                  ) : (
                    categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))
                  )}
                </select>
              ) : null}

              {scopeType === 'supplier' ? (
                <select
                  aria-label="Seleccionar proveedor"
                  className="h-10 w-full rounded-[10px] border border-input bg-paper px-3 text-sm"
                  onChange={(e) => setScopeId(e.target.value)}
                  value={scopeId}
                >
                  {suppliers.length === 0 ? (
                    <option value="">Sin proveedores</option>
                  ) : (
                    suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))
                  )}
                </select>
              ) : null}

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Qué cambió</label>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    onClick={() => setTarget('cost')}
                    size="sm"
                    type="button"
                    variant={target === 'cost' ? 'default' : 'outline'}
                  >
                    Subió el costo
                  </Button>
                  <Button
                    onClick={() => setTarget('sale')}
                    size="sm"
                    type="button"
                    variant={target === 'sale' ? 'default' : 'outline'}
                  >
                    Cambiar precio
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  onClick={() => setDirection('up')}
                  size="sm"
                  type="button"
                  variant={direction === 'up' ? 'default' : 'outline'}
                >
                  <ArrowUp className="size-4" />
                  Aumentó
                </Button>
                <Button
                  onClick={() => setDirection('down')}
                  size="sm"
                  type="button"
                  variant={direction === 'down' ? 'default' : 'outline'}
                >
                  <ArrowDown className="size-4" />
                  Bajó
                </Button>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium text-muted-foreground">Porcentaje (%)</label>
                <Input
                  className="bg-paper text-right font-mono text-lg font-semibold tabular-nums"
                  inputMode="decimal"
                  onChange={(e) => setPercentInput(e.target.value)}
                  value={percentInput}
                />
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_PERCENTS.map((pct) => (
                    <Button
                      key={pct}
                      onClick={() => setPercentInput(String(pct))}
                      size="xs"
                      type="button"
                      variant={percentInput === String(pct) ? 'default' : 'outline'}
                    >
                      {pct}%
                    </Button>
                  ))}
                </div>
              </div>

              {target === 'cost' ? (
                <div className="space-y-1.5 rounded-[10px] border border-border bg-paper p-3 text-sm">
                  <label className="flex cursor-pointer items-start gap-2.5">
                    <input
                      checked={keepMargin}
                      className="mt-1 size-4 accent-lime-voltage"
                      onChange={(e) => setKeepMargin(e.target.checked)}
                      type="checkbox"
                    />
                    <span>
                      <strong className="block font-medium">Subir precio de venta también</strong>
                      <span className="text-xs text-muted-foreground">
                        Mantenés el mismo margen. Desmarcá para absorber el costo y ver cuánto menos
                        ganás.
                      </span>
                    </span>
                  </label>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Redondeo</label>
                <select
                  aria-label="Regla de redondeo"
                  className="h-10 w-full rounded-[10px] border border-input bg-paper px-3 text-sm"
                  onChange={(e) => setRoundingMode(e.target.value as RoundingMode)}
                  value={roundingMode}
                >
                  {(Object.keys(ROUNDING_MODE_LABELS) as RoundingMode[]).map((mode) => (
                    <option key={mode} value={mode}>
                      {ROUNDING_MODE_LABELS[mode]}
                    </option>
                  ))}
                </select>
              </div>

              {bulkError ? (
                <div className="flex items-start gap-2 rounded-[10px] border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  <span>{bulkError}</span>
                </div>
              ) : null}

              <Button
                className="w-full"
                disabled={bulkPreview.changedCount === 0 || isBulkPending}
                onClick={handleApplyBulk}
                size="lg"
                type="button"
              >
                {isBulkPending
                  ? 'Aplicando...'
                  : `Aplicar a ${bulkPreview.changedCount} productos`}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between gap-3">
              <div className="space-y-1">
                <CardTitle>Vista previa · {currentScopeLabel}</CardTitle>
                <CardDescription>
                  Hasta que confirmes, no cambia ningún precio en el mostrador.
                </CardDescription>
              </div>
              <Badge variant="secondary">{bulkPreview.changedCount} cambian</Badge>
            </CardHeader>
            <CardContent>
              <div className="max-h-[520px] overflow-auto rounded-[10px] border border-border bg-paper">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Producto</TableHead>
                      <TableHead className="text-right">Costo</TableHead>
                      <TableHead className="text-right">Ganancia</TableHead>
                      <TableHead className="text-right">Precio venta</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {bulkPreview.rows.length === 0 ? (
                      <TableRow>
                        <TableCell className="h-24 text-center text-muted-foreground" colSpan={4}>
                          Seleccioná un alcance con productos y un porcentaje válido para ver la
                          simulación.
                        </TableCell>
                      </TableRow>
                    ) : (
                      bulkPreview.rows.slice(0, 80).map((row) => (
                        <TableRow key={row.id}>
                          <TableCell className="font-medium">{row.name}</TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums">
                            {row.oldPurchaseCents !== row.newPurchaseCents ? (
                              <span className="inline-flex items-center gap-1">
                                <span className="text-muted-foreground line-through">
                                  {formatARS(row.oldPurchaseCents)}
                                </span>
                                <ArrowRight className="size-3" />
                                <strong>{formatARS(row.newPurchaseCents)}</strong>
                              </span>
                            ) : (
                              formatARS(row.oldPurchaseCents)
                            )}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums">
                            {row.newMarginPercent !== null ? `${row.newMarginPercent}%` : '—'}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums">
                            {row.oldSaleCents !== row.newSaleCents ? (
                              <span className="inline-flex items-center gap-1 text-forest-ink">
                                <span className="text-muted-foreground line-through">
                                  {formatARS(row.oldSaleCents)}
                                </span>
                                <ArrowRight className="size-3" />
                                <strong className="text-sm">{formatARS(row.newSaleCents)}</strong>
                              </span>
                            ) : (
                              formatARS(row.oldSaleCents)
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
              {bulkPreview.rows.length > 80 ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  Mostrando los primeros 80 de {bulkPreview.rows.length} productos afectados.
                </p>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </TabsContent>

      {/* TAB 2: EDICION INLINE */}
      <TabsContent value="table">
        <Card>
          <CardHeader className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Tabla de costos, márgenes y precios</CardTitle>
                <CardDescription>
                  Editá en la misma fila y apretá Enter o Guardar. Cada cambio queda en el historial.
                </CardDescription>
              </div>
              <Badge variant="secondary">{filteredTableProducts.length} productos</Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              <Input
                className="max-w-xs bg-paper"
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar producto o código..."
                value={search}
              />
              <select
                aria-label="Filtrar por categoría"
                className="h-10 rounded-[10px] border border-input bg-paper px-3 text-sm"
                onChange={(e) => setCategoryFilter(e.target.value)}
                value={categoryFilter}
              >
                <option value="all">Todas las categorías</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>
          </CardHeader>
          <CardContent>
            <div className="overflow-auto rounded-[10px] border border-border bg-paper">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Producto</TableHead>
                    <TableHead className="text-right">Costo ($)</TableHead>
                    <TableHead className="text-right">Ganancia</TableHead>
                    <TableHead className="text-right">Venta ($)</TableHead>
                    <TableHead className="text-right">Acción</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredTableProducts.length === 0 ? (
                    <TableRow>
                      <TableCell className="h-24 text-center text-muted-foreground" colSpan={5}>
                        No hay productos que coincidan con el filtro.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredTableProducts.map((product) => (
                      <InlinePriceRow
                        key={`${product.id}-${product.purchasePriceCents}-${product.salePriceCents}`}
                        product={product}
                      />
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </TabsContent>

      {/* TAB 3: REGLAS DE GANANCIA */}
      <TabsContent value="rules">
        <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
          <Card className="h-fit">
            <CardHeader>
              <CardTitle>Nueva regla de ganancia</CardTitle>
              <CardDescription>
                Definí el porcentaje sobre el costo y aplicá precios sugeridos con redondeo.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ActionForm
                action={upsertPricingRule}
                className="space-y-4"
                success={{ title: 'Regla de ganancia guardada' }}
              >
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Nivel</label>
                  <select
                    className="h-10 w-full rounded-[10px] border border-input bg-paper px-3 text-sm"
                    name="scopeType"
                    onChange={(e) => {
                      const next = e.target.value as PricingScopeType;
                      setRuleScopeType(next);
                      if (next === 'category') setRuleScopeId(categories[0]?.id ?? '');
                      else if (next === 'supplier') setRuleScopeId(suppliers[0]?.id ?? '');
                      else setRuleScopeId('');
                    }}
                    value={ruleScopeType}
                  >
                    <option value="category">Por categoría</option>
                    <option value="supplier">Por proveedor</option>
                    <option value="all">Todo el catálogo</option>
                  </select>
                </div>

                {ruleScopeType === 'category' ? (
                  <select
                    className="h-10 w-full rounded-[10px] border border-input bg-paper px-3 text-sm"
                    name="scopeId"
                    onChange={(e) => setRuleScopeId(e.target.value)}
                    value={ruleScopeId}
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                ) : null}

                {ruleScopeType === 'supplier' ? (
                  <select
                    className="h-10 w-full rounded-[10px] border border-input bg-paper px-3 text-sm"
                    name="scopeId"
                    onChange={(e) => setRuleScopeId(e.target.value)}
                    value={ruleScopeId}
                  >
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                ) : null}

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    Ganancia sobre costo (%)
                  </label>
                  <Input
                    className="bg-paper text-right font-mono tabular-nums"
                    inputMode="decimal"
                    name="markupPercent"
                    onChange={(e) => setRuleMarkup(e.target.value)}
                    required
                    value={ruleMarkup}
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Ejemplo sobre costo $1.000:{' '}
                    <strong className="font-mono">
                      {formatARS(
                        computeSaleFromMargin(
                          100_000,
                          Number(ruleMarkup.replace(',', '.')) || 0,
                          ruleRounding,
                        ),
                      )}
                    </strong>
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Redondeo</label>
                  <select
                    className="h-10 w-full rounded-[10px] border border-input bg-paper px-3 text-sm"
                    name="roundingMode"
                    onChange={(e) => setRuleRounding(e.target.value as RoundingMode)}
                    value={ruleRounding}
                  >
                    {(Object.keys(ROUNDING_MODE_LABELS) as RoundingMode[]).map((mode) => (
                      <option key={mode} value={mode}>
                        {ROUNDING_MODE_LABELS[mode]}
                      </option>
                    ))}
                  </select>
                </div>

                <Button className="w-full" type="submit">
                  Guardar regla
                </Button>
              </ActionForm>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Reglas activas</CardTitle>
              <CardDescription>
                Al aplicar una regla, los precios se recalculan desde el costo y se crea una tanda
                reversible.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Aplica a</TableHead>
                    <TableHead>Nivel</TableHead>
                    <TableHead className="text-right">Ganancia</TableHead>
                    <TableHead>Redondeo</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rules.length === 0 ? (
                    <TableRow>
                      <TableCell className="h-24 text-center text-muted-foreground" colSpan={5}>
                        Todavía no creaste reglas de ganancia.
                      </TableCell>
                    </TableRow>
                  ) : (
                    rules.map((rule) => (
                      <TableRow key={rule.id}>
                        <TableCell className="font-medium">{rule.scopeLabel}</TableCell>
                        <TableCell>
                          <Badge variant="outline">
                            {rule.scopeType === 'all'
                              ? 'General'
                              : rule.scopeType === 'category'
                                ? 'Categoría'
                                : 'Proveedor'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right font-mono font-medium tabular-nums">
                          {rule.markupPercent}%
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {ROUNDING_MODE_LABELS[rule.roundingMode]}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              disabled={isRulePending}
                              onClick={() => handleApplyRule(rule)}
                              size="xs"
                              type="button"
                              variant="outline"
                            >
                              Aplicar
                            </Button>
                            <ActionForm action={deletePricingRule} silent>
                              <input name="id" type="hidden" value={rule.id} />
                              <Button
                                aria-label="Eliminar regla"
                                size="icon-xs"
                                type="submit"
                                variant="ghost"
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </ActionForm>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      </TabsContent>

      {/* TAB 4: HISTORIAL CON DESHACER */}
      <TabsContent value="history">
        <Card>
          <CardHeader>
            <CardTitle>Historial de cambios de precios</CardTitle>
            <CardDescription>
              Si te equivocás en un aumento masivo o una importación, tocás Deshacer y volvés atrás.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha y hora</TableHead>
                  <TableHead>Origen</TableHead>
                  <TableHead>Detalle</TableHead>
                  <TableHead>Usuario</TableHead>
                  <TableHead className="text-right">Productos</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Acción</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {batches.length === 0 ? (
                  <TableRow>
                    <TableCell className="h-24 text-center text-muted-foreground" colSpan={7}>
                      Todavía no hay cambios de precios registrados.
                    </TableCell>
                  </TableRow>
                ) : (
                  batches.map((batch) => (
                    <TableRow key={batch.id}>
                      <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                        {new Date(batch.createdAt).toLocaleString('es-AR')}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {SOURCE_LABELS[batch.source] ?? batch.source}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-medium">{batch.description}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {batch.actorName ?? batch.actorEmail ?? 'Sistema'}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {batch.itemCount}
                        {batch.packItemCount ? (
                          <span className="block text-[11px] text-muted-foreground">
                            + {batch.packItemCount} packs
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <Badge variant={batch.revertedAt ? 'outline' : 'secondary'}>
                          {batch.revertedAt ? 'Deshecha' : 'Aplicada'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {!batch.revertedAt ? (
                          <Button
                            disabled={isUndoPending}
                            onClick={() => handleUndo(batch.id)}
                            size="xs"
                            type="button"
                            variant="outline"
                          >
                            <RotateCcw className="size-3.5" />
                            Deshacer
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  );
}
