'use client';

import { useMemo, useState } from 'react';
import {
  type ColumnDef,
  createPaginatedRowModel,
  createSortedRowModel,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
} from '@tanstack/react-table';
import { ArrowUpDown, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export const appTableFeatures = tableFeatures({
  rowSortingFeature,
  rowPaginationFeature,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
});

export type AppColumnDef<TData extends Record<string, unknown>> = ColumnDef<
  typeof appTableFeatures,
  TData
>;

export function DataTable<TData extends Record<string, unknown>>({
  data,
  columns,
  searchPlaceholder = 'Buscar...',
  searchValue,
  emptyMessage = 'No hay resultados.',
  pageSize = 10,
}: {
  data: TData[];
  columns: AppColumnDef<TData>[];
  searchPlaceholder?: string;
  searchValue: (row: TData) => string;
  emptyMessage?: string;
  pageSize?: number;
}) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return data;
    return data.filter((row) => searchValue(row).toLowerCase().includes(needle));
  }, [data, query, searchValue]);

  const table = useTable({
    features: appTableFeatures,
    columns,
    data: filtered,
    initialState: { pagination: { pageIndex: 0, pageSize } },
  });

  const rows = table.getPaginatedRowModel().rows;
  const pageIndex = table.state.pagination.pageIndex;
  const pageCount = Math.max(1, table.getPageCount());

  return (
    <div className="space-y-4">
      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          aria-label="Buscar en la tabla"
          className="pl-9"
          onChange={(event) => setQuery(event.target.value)}
          placeholder={searchPlaceholder}
          value={query}
        />
      </div>

      <div className="overflow-hidden rounded-[10px] border border-border bg-paper">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id}>
                {group.headers.map((header) => (
                  <TableHead key={header.id} colSpan={header.colSpan}>
                    {header.isPlaceholder ? null : (
                      <button
                        className="group/th inline-flex items-center gap-1.5 text-left font-medium"
                        onClick={header.column.getToggleSortingHandler()}
                        type="button"
                      >
                        <table.FlexRender header={header} />
                        {header.column.getCanSort() ? (
                          <ArrowUpDown className="size-3 text-muted-foreground opacity-0 transition-opacity group-hover/th:opacity-100" />
                        ) : null}
                      </button>
                    )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell
                  className="h-28 text-center text-muted-foreground"
                  colSpan={table.getAllLeafColumns().length}
                >
                  {emptyMessage}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getAllCells().map((cell) => (
                    <TableCell key={cell.id}>
                      <table.FlexRender cell={cell} />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <span>
          {filtered.length} {filtered.length === 1 ? 'registro' : 'registros'} · página {pageIndex + 1} de{' '}
          {pageCount}
        </span>
        <div className="flex items-center gap-1">
          <Button
            aria-label="Página anterior"
            disabled={!table.getCanPreviousPage()}
            onClick={() => table.previousPage()}
            size="icon-sm"
            variant="outline"
          >
            <ChevronLeft />
          </Button>
          <Button
            aria-label="Página siguiente"
            disabled={!table.getCanNextPage()}
            onClick={() => table.nextPage()}
            size="icon-sm"
            variant="outline"
          >
            <ChevronRight />
          </Button>
        </div>
      </div>
    </div>
  );
}

