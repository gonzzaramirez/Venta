'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createColumnHelper } from '@tanstack/react-table';
import { Minus, Plus } from 'lucide-react';
import { quickAdjustStockAction } from '@/app/actions/stock';
import {
  ProductRowActions,
  type CatalogCategory,
  type ProductDialogRow,
} from '@/components/catalog/product-dialogs';
import { ProductThumbnail } from '@/components/catalog/product-thumbnail';
import { appTableFeatures, DataTable } from '@/components/data-table/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { gooeyToast } from '@/components/ui/goey-toaster';
import { Input } from '@/components/ui/input';
import { formatARS, formatNumber } from '@/lib/format';

export type ProductRow = Omit<ProductDialogRow, 'purchasePriceCents'> & {
  purchasePriceCents?: number;
  categoryName: string | null;
};

type StockFilter = 'all' | 'low' | 'out';

const unitLabel: Record<string, string> = {
  unit: 'Unidad',
  kg: 'Kilo',
  gram: 'Gramo',
  liter: 'Litro',
};

const helper = createColumnHelper<typeof appTableFeatures, ProductRow>();

function QuickStockCell({
  productId,
  productName,
  stockQuantity,
  minStockQuantity,
  canManage,
}: {
  productId: string;
  productName: string;
  stockQuantity: string;
  minStockQuantity: string;
  canManage: boolean;
}) {
  const router = useRouter();
  const serverStock = Number(stockQuantity);
  const minStock = Number(minStockQuantity);
  const [optimistic, setOptimistic] = useState<{ base: number; value: number } | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(serverStock));
  const [isPending, startTransition] = useTransition();

  const displayStock =
    optimistic && optimistic.base === serverStock ? optimistic.value : serverStock;

  const isLow = displayStock <= minStock;

  if (!canManage) {
    return <Badge variant={isLow ? 'destructive' : 'secondary'}>{formatNumber(displayStock)}</Badge>;
  }

  const commit = (mode: 'delta' | 'absolute', quantity: number) => {
    const expected = mode === 'absolute' ? quantity : displayStock + quantity;
    if (expected < 0) return;
    const prev = optimistic;
    const rounded = Math.round(expected * 1000) / 1000;
    setOptimistic({ base: serverStock, value: rounded });
    setEditing(false);

    startTransition(async () => {
      const res = await quickAdjustStockAction({
        productId,
        mode,
        quantity,
        reason: mode === 'delta' ? 'Ajuste rápido' : 'Conteo rápido en tabla',
      });
      if (!res.ok) {
        setOptimistic(prev);
        gooeyToast.error(res.error, {
          duration: 3500,
          showProgress: false,
          showTimestamp: false,
          preset: 'snappy',
          sound: false,
        });
        return;
      }
      setOptimistic({ base: serverStock, value: res.balance });
      router.refresh();
    });
  };

  const commitDraft = () => {
    const parsed = Number(draft.replace(',', '.').trim());
    if (!Number.isFinite(parsed) || parsed < 0 || parsed === displayStock) {
      setDraft(String(displayStock));
      setEditing(false);
      return;
    }
    commit('absolute', parsed);
  };

  return (
    <div className="inline-flex items-center gap-1">
      <Button
        aria-label={`Restar 1 al stock de ${productName}`}
        disabled={isPending || displayStock <= 0}
        onClick={() => commit('delta', -1)}
        size="icon-xs"
        type="button"
        variant="outline"
      >
        <Minus className="size-3" />
      </Button>
      {editing ? (
        <Input
          aria-label={`Stock de ${productName}`}
          autoFocus
          className="h-6 w-16 px-1.5 text-center font-mono text-xs tabular-nums"
          inputMode="decimal"
          onBlur={commitDraft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitDraft();
            } else if (e.key === 'Escape') {
              setDraft(String(displayStock));
              setEditing(false);
            }
          }}
          value={draft}
        />
      ) : (
        <button
          className="min-w-[2.5rem] rounded-full transition-opacity hover:opacity-80"
          onClick={() => {
            setDraft(String(displayStock));
            setEditing(true);
          }}
          title="Clic para escribir el stock exacto"
          type="button"
        >
          <Badge variant={isLow ? 'destructive' : 'secondary'}>
            {formatNumber(displayStock)}
          </Badge>
        </button>
      )}
      <Button
        aria-label={`Sumar 1 al stock de ${productName}`}
        disabled={isPending}
        onClick={() => commit('delta', 1)}
        size="icon-xs"
        type="button"
        variant="outline"
      >
        <Plus className="size-3" />
      </Button>
    </div>
  );
}

function buildColumns(
  categories: CatalogCategory[],
  options: { canViewCosts: boolean; canManage: boolean },
) {
  return helper.columns([
    helper.accessor('name', {
      header: 'Producto',
      cell: (info) => (
        <div className="flex items-center gap-2.5">
          <ProductThumbnail alt={info.getValue()} size="sm" src={info.row.original.imageUrl} />
          <div className="min-w-0">
            <p className="font-medium text-foreground">{info.getValue()}</p>
            <p className="text-xs text-muted-foreground">
              {unitLabel[info.row.original.unit] ?? 'Unidad'}
            </p>
          </div>
        </div>
      ),
    }),
    helper.accessor('categoryName', {
      header: 'Categoría',
      cell: (info) =>
        info.getValue() ? (
          <Badge variant="secondary">{info.getValue()}</Badge>
        ) : (
          <span className="text-xs text-muted-foreground">Sin categoría</span>
        ),
    }),
    helper.accessor('barcode', {
      header: 'Código',
      cell: (info) => (
        <span className="font-mono text-xs text-muted-foreground tabular-nums">
          {info.getValue() ?? '—'}
        </span>
      ),
    }),
    helper.accessor('stockQuantity', {
      header: 'Stock',
      cell: (info) => (
        <QuickStockCell
          canManage={options.canManage}
          minStockQuantity={info.row.original.minStockQuantity}
          productId={info.row.original.id}
          productName={info.row.original.name}
          stockQuantity={info.getValue()}
        />
      ),
    }),
    ...(options.canViewCosts
      ? [
          helper.accessor('purchasePriceCents', {
            header: 'Compra',
            cell: (info) => {
              const value = info.getValue();
              return (
                <span className="font-mono text-sm tabular-nums">
                  {typeof value === 'number' ? formatARS(value) : '—'}
                </span>
              );
            },
          }),
        ]
      : []),
    helper.accessor('salePriceCents', {
      header: 'Venta',
      cell: (info) => (
        <span className="font-mono text-sm font-medium tabular-nums">
          {formatARS(info.getValue())}
        </span>
      ),
    }),
    helper.accessor('quickSale', {
      header: 'Rápida',
      cell: (info) =>
        info.getValue() ? (
          <Badge variant="secondary">Sí</Badge>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    }),
    ...(options.canManage
      ? [
          helper.display({
            id: 'actions',
            header: '',
            cell: (info) => (
              <div className="flex justify-end">
                <ProductRowActions
                  categories={categories}
                  product={{
                    ...info.row.original,
                    purchasePriceCents: info.row.original.purchasePriceCents ?? 0,
                  }}
                />
              </div>
            ),
          }),
        ]
      : []),
  ]);
}

function searchValue(row: ProductRow) {
  return `${row.name} ${row.barcode ?? ''} ${row.categoryName ?? ''}`;
}

export function ProductsTable({
  data,
  categories,
  canViewCosts = true,
  canManage = true,
}: {
  data: ProductRow[];
  categories: CatalogCategory[];
  canViewCosts?: boolean;
  canManage?: boolean;
}) {
  const [category, setCategory] = useState<string>('all');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');

  const columns = useMemo(
    () => buildColumns(categories, { canViewCosts, canManage }),
    [categories, canManage, canViewCosts],
  );

  const { counts, lowCount, outCount } = useMemo(() => {
    const map = new Map<string, number>();
    let low = 0;
    let out = 0;
    for (const row of data) {
      const stock = Number(row.stockQuantity);
      const min = Number(row.minStockQuantity);
      if (stock <= min) low++;
      if (stock <= 0) out++;
      if (!row.categoryId) continue;
      map.set(row.categoryId, (map.get(row.categoryId) ?? 0) + 1);
    }
    return { counts: map, lowCount: low, outCount: out };
  }, [data]);

  const uncategorized = data.filter((row) => !row.categoryId).length;
  const filterCategories = categories.filter(
    (item) => item.active || (counts.get(item.id) ?? 0) > 0,
  );

  const filteredData = useMemo(() => {
    return data.filter((row) => {
      if (category === 'none' && row.categoryId) return false;
      if (category !== 'all' && category !== 'none' && row.categoryId !== category) return false;

      const stock = Number(row.stockQuantity);
      const min = Number(row.minStockQuantity);
      if (stockFilter === 'low' && stock > min) return false;
      if (stockFilter === 'out' && stock > 0) return false;
      return true;
    });
  }, [category, stockFilter, data]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-slate">Stock</span>
        <Button
          onClick={() => setStockFilter('all')}
          size="xs"
          type="button"
          variant={stockFilter === 'all' ? 'default' : 'outline'}
        >
          Todos
          <span className="font-mono tabular-nums">{data.length}</span>
        </Button>
        <Button
          onClick={() => setStockFilter('low')}
          size="xs"
          type="button"
          variant={stockFilter === 'low' ? 'default' : 'outline'}
        >
          Bajo stock
          <span className="font-mono tabular-nums">{lowCount}</span>
        </Button>
        <Button
          onClick={() => setStockFilter('out')}
          size="xs"
          type="button"
          variant={stockFilter === 'out' ? 'default' : 'outline'}
        >
          Sin stock
          <span className="font-mono tabular-nums">{outCount}</span>
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-slate">Categoría</span>
        <Button
          onClick={() => setCategory('all')}
          size="xs"
          type="button"
          variant={category === 'all' ? 'default' : 'outline'}
        >
          Todas
          <span className="font-mono tabular-nums">{data.length}</span>
        </Button>
        {filterCategories.map((item) => (
          <Button
            key={item.id}
            onClick={() => setCategory(item.id)}
            size="xs"
            type="button"
            variant={category === item.id ? 'default' : 'outline'}
          >
            {item.name}
            <span className="font-mono tabular-nums">{counts.get(item.id) ?? 0}</span>
          </Button>
        ))}
        {uncategorized > 0 ? (
          <Button
            onClick={() => setCategory('none')}
            size="xs"
            type="button"
            variant={category === 'none' ? 'default' : 'outline'}
          >
            Sin categoría
            <span className="font-mono tabular-nums">{uncategorized}</span>
          </Button>
        ) : null}
      </div>

      <DataTable
        columns={columns}
        data={filteredData}
        emptyMessage={
          stockFilter !== 'all'
            ? 'No hay productos que coincidan con este filtro de stock.'
            : category === 'all'
              ? 'Todavía no cargaste productos. Probá sumar desde "Buscar online".'
              : 'No hay productos en esta categoría.'
        }
        searchPlaceholder="Buscar por nombre, código o categoría..."
        searchValue={searchValue}
      />
    </div>
  );
}
