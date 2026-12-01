'use client';

import { createColumnHelper } from '@tanstack/react-table';
import { appTableFeatures, DataTable } from '@/components/data-table/data-table';
import { formatDate } from '@/lib/format';

export type SupplierRow = {
  id: string;
  name: string;
  cuit: string | null;
  email: string | null;
  phone: string | null;
  createdAt: Date | string;
};

const helper = createColumnHelper<typeof appTableFeatures, SupplierRow>();

const columns = helper.columns([
  helper.accessor('name', { header: 'Proveedor' }),
  helper.accessor('cuit', {
    header: 'CUIT',
    cell: (info) => (
      <span className="font-mono text-sm tabular-nums">{info.getValue() ?? '—'}</span>
    ),
  }),
  helper.accessor('email', {
    header: 'Email',
    cell: (info) => info.getValue() ?? <span className="text-muted-foreground">—</span>,
  }),
  helper.accessor('phone', {
    header: 'Teléfono',
    cell: (info) => (
      <span className="font-mono text-sm tabular-nums">{info.getValue() ?? '—'}</span>
    ),
  }),
  helper.accessor('createdAt', {
    header: 'Alta',
    cell: (info) => (
      <span className="text-muted-foreground">{formatDate(info.getValue())}</span>
    ),
  }),
]);

function searchValue(row: SupplierRow) {
  return `${row.name} ${row.cuit ?? ''} ${row.email ?? ''} ${row.phone ?? ''}`;
}

export function SuppliersTable({ data }: { data: SupplierRow[] }) {
  return (
    <DataTable
      columns={columns}
      data={data}
      emptyMessage="Todavía no cargaste proveedores."
      searchPlaceholder="Buscar por nombre, CUIT o email..."
      searchValue={searchValue}
    />
  );
}
