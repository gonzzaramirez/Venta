'use client';

import { useMemo, useState } from 'react';
import { createColumnHelper } from '@tanstack/react-table';
import {
  ProductRowActions,
  type CatalogCategory,
  type ProductDialogRow,
} from '@/components/catalog/product-dialogs';
import { appTableFeatures, DataTable } from '@/components/data-table/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatARS, formatNumber } from '@/lib/format';

export type ProductRow = Omit<ProductDialogRow, 'purchasePriceCents'> & {
  purchasePriceCents?: number;
  categoryName: string | null;
};

const unitLabel: Record<string, string> = {
  unit: 'Unidad',
  kg: 'Kilo',
  gram: 'Gramo',
  liter: 'Litro',
};

const helper = createColumnHelper<typeof appTableFeatures, ProductRow>();

function buildColumns(
  categories: CatalogCategory[],
  options: { canViewCosts: boolean; canManage: boolean },
) {
  return helper.columns([
    helper.accessor('name', {
      header: 'Producto',
      cell: (info) => (
        <div>
          <p className="font-medium text-foreground">{info.getValue()}</p>
          <p className="text-xs text-muted-foreground">
            {unitLabel[info.row.original.unit] ?? 'Unidad'}
          </p>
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
      cell: (info) => {
        const stock = Number(info.getValue());
        const min = Number(info.row.original.minStockQuantity);
        return (
          <Badge variant={stock <= min ? 'destructive' : 'secondary'}>{formatNumber(stock)}</Badge>
        );
      },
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

  const columns = useMemo(
    () => buildColumns(categories, { canViewCosts, canManage }),
    [categories, canManage, canViewCosts],
  );

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of data) {
      if (!row.categoryId) continue;
      map.set(row.categoryId, (map.get(row.categoryId) ?? 0) + 1);
    }
    return map;
  }, [data]);

  const uncategorized = data.filter((row) => !row.categoryId).length;
  const filterCategories = categories.filter(
    (item) => item.active || (counts.get(item.id) ?? 0) > 0,
  );

  const filteredData = useMemo(() => {
    if (category === 'all') return data;
    if (category === 'none') return data.filter((row) => !row.categoryId);
    return data.filter((row) => row.categoryId === category);
  }, [category, data]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-slate">Categoría</span>
        <Button
          onClick={() => setCategory('all')}
          size="xs"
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
          category === 'all'
            ? 'Todavía no cargaste productos.'
            : 'No hay productos en esta categoría.'
        }
        searchPlaceholder="Buscar por nombre, código o categoría..."
        searchValue={searchValue}
      />
    </div>
  );
}
