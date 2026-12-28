'use client';

import { useMemo, useState } from 'react';
import { createColumnHelper } from '@tanstack/react-table';
import { Star } from 'lucide-react';
import {
  ProductRowActions,
  type CatalogCategory,
  type ProductDialogRow,
} from '@/components/catalog/product-dialogs';
import { appTableFeatures, DataTable } from '@/components/data-table/data-table';
import Image from 'next/image';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StockCell } from '@/components/ui/data';
import { formatUnitPrice } from '@/lib/format';
import { formatARS } from '@/lib/format';

export type ProductRow = ProductDialogRow & {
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
  permissions: { canViewCosts: boolean; canManage: boolean },
) {
  const { canViewCosts, canManage } = permissions;
  return helper.columns([
    helper.accessor('name', {
      header: 'Producto',
      cell: (info) => (
        <div className="flex min-w-0 items-center gap-3">
          {info.row.original.imageUrl ? (
            <Image
              alt={info.getValue()}
              className="size-9 shrink-0 rounded-md object-cover"
              height={36}
              src={info.row.original.imageUrl}
              unoptimized
              width={36}
            />
          ) : (
            <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-semibold text-muted-foreground">
              {info.getValue().charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="truncate font-medium text-ink">{info.getValue()}</p>
              {info.row.original.quickSale ? (
                <Star className="size-3 shrink-0 fill-amber-400 text-amber-500" />
              ) : null}
            </div>
            <p className="font-mono text-[11px] text-muted-foreground">
              {info.row.original.barcode ?? 'Sin código'} · {unitLabel[info.row.original.unit] ?? 'Unidad'}
            </p>
          </div>
        </div>
      ),
    }),
    helper.accessor('categoryName', {
      header: 'Categoría',
      cell: (info) =>
        info.getValue() ? (
          <Badge variant="neutral">{info.getValue()}</Badge>
        ) : (
          <span className="text-[11.5px] text-muted-foreground">Sin categoría</span>
        ),
    }),
    helper.accessor('stockQuantity', {
      header: 'Stock',
      cell: (info) => (
        <StockCell
          min={Number(info.row.original.minStockQuantity)}
          stock={Number(info.getValue())}
          unit={info.row.original.unit}
        />
      ),
    }),
    ...(canViewCosts
      ? [
          helper.accessor('purchasePriceCents', {
            header: 'Compra',
            cell: (info) => (
              <span className="nums text-[12.5px] text-muted-foreground">
                {info.getValue() === null ? '—' : formatARS(info.getValue() as number)}
              </span>
            ),
          }),
        ]
      : []),
    helper.accessor('salePriceCents', {
      header: 'Venta',
      cell: (info) => (
        <span className="nums text-[13px] font-medium text-ink">
          {formatUnitPrice(info.getValue(), info.row.original.unit)}
        </span>
      ),
    }),
    ...(canManage
      ? [
          helper.display({
            id: 'actions',
            header: '',
            cell: (info) => (
              <div className="flex justify-end">
                <ProductRowActions categories={categories} product={info.row.original} />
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
  canViewCosts = false,
  canManage = false,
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
      <div className="flex flex-wrap items-center gap-1.5">
        <FilterChip active={category === 'all'} count={data.length} onClick={() => setCategory('all')}>
          Todas
        </FilterChip>
        {filterCategories.map((item) => (
          <FilterChip
            active={category === item.id}
            count={counts.get(item.id) ?? 0}
            key={item.id}
            onClick={() => setCategory(item.id)}
          >
            {item.name}
          </FilterChip>
        ))}
        {uncategorized > 0 ? (
          <FilterChip active={category === 'none'} count={uncategorized} onClick={() => setCategory('none')}>
            Sin categoría
          </FilterChip>
        ) : null}
      </div>

      <DataTable
        columns={columns}
        data={filteredData}
        emptyMessage={
          category === 'all'
            ? 'Todavía no cargaste productos. El primero se carga en un minuto.'
            : 'No hay productos en esta categoría.'
        }
        pageSize={25}
        searchPlaceholder="Buscar por nombre, código o categoría"
        searchValue={searchValue}
      />
    </div>
  );
}

function FilterChip({
  active,
  count,
  onClick,
  children,
}: {
  active: boolean;
  count: number;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      onClick={onClick}
      size="xs"
      type="button"
      variant={active ? 'dark' : 'outline'}
    >
      {children}
      <span className={active ? 'nums text-paper/55' : 'nums text-muted-foreground'}>{count}</span>
    </Button>
  );
}

