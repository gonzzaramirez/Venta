'use client';

import { createColumnHelper } from '@tanstack/react-table';
import { appTableFeatures, DataTable } from '@/components/data-table/data-table';
import { Badge } from '@/components/ui/badge';
import { formatARS, formatNumber } from '@/lib/format';

export type ProductRow = {
  id: string;
  name: string;
  barcode: string | null;
  unit: string;
  stockQuantity: string;
  minStockQuantity: string;
  purchasePriceCents: number;
  salePriceCents: number;
  quickSale: boolean;
};

const unitLabel: Record<string, string> = {
  unit: 'Unidad',
  kg: 'Kilo',
  gram: 'Gramo',
  liter: 'Litro',
};

const helper = createColumnHelper<typeof appTableFeatures, ProductRow>();

const columns = helper.columns([
  helper.accessor('name', {
    header: 'Producto',
    cell: (info) => (
      <div>
        <p className="font-medium text-foreground">{info.getValue()}</p>
        <p className="text-xs text-muted-foreground">{unitLabel[info.row.original.unit] ?? 'Unidad'}</p>
      </div>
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
        <Badge variant={stock <= min ? 'destructive' : 'secondary'}>
          {formatNumber(stock)}
        </Badge>
      );
    },
  }),
  helper.accessor('purchasePriceCents', {
    header: 'Compra',
    cell: (info) => (
      <span className="font-mono text-sm tabular-nums">{formatARS(info.getValue())}</span>
    ),
  }),
  helper.accessor('salePriceCents', {
    header: 'Venta',
    cell: (info) => (
      <span className="font-mono text-sm font-medium tabular-nums">{formatARS(info.getValue())}</span>
    ),
  }),
  helper.accessor('quickSale', {
    header: 'Rápida',
    cell: (info) =>
      info.getValue() ? <Badge variant="secondary">Sí</Badge> : <span className="text-muted-foreground">—</span>,
  }),
]);

function searchValue(row: ProductRow) {
  return `${row.name} ${row.barcode ?? ''}`;
}

export function ProductsTable({ data }: { data: ProductRow[] }) {
  return (
    <DataTable
      columns={columns}
      data={data}
      emptyMessage="Todavía no cargaste productos."
      searchPlaceholder="Buscar por nombre o código..."
      searchValue={searchValue}
    />
  );
}
