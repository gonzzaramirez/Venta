'use client';

import { createColumnHelper } from '@tanstack/react-table';
import { appTableFeatures, DataTable } from '@/components/data-table/data-table';
import { formatDate } from '@/lib/format';

export type CustomerRow = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  document: string | null;
  createdAt: Date | string;
};

const helper = createColumnHelper<typeof appTableFeatures, CustomerRow>();

const columns = helper.columns([
  helper.accessor('name', { header: 'Cliente' }),
  helper.accessor('phone', {
    header: 'Teléfono',
    cell: (info) => (
      <span className="font-mono text-sm tabular-nums">{info.getValue() ?? '—'}</span>
    ),
  }),
  helper.accessor('email', {
    header: 'Email',
    cell: (info) => info.getValue() ?? <span className="text-muted-foreground">—</span>,
  }),
  helper.accessor('document', {
    header: 'Documento',
    cell: (info) => (
      <span className="font-mono text-sm tabular-nums">
        {info.getValue() ?? <span className="text-muted-foreground">—</span>}
      </span>
    ),
  }),
  helper.accessor('createdAt', {
    header: 'Alta',
    cell: (info) => (
      <span className="text-muted-foreground">{formatDate(info.getValue())}</span>
    ),
  }),
]);

function searchValue(row: CustomerRow) {
  return `${row.name} ${row.phone ?? ''} ${row.email ?? ''} ${row.document ?? ''}`;
}

export function CustomersTable({ data }: { data: CustomerRow[] }) {
  return (
    <DataTable
      columns={columns}
      data={data}
      emptyMessage="Todavía no cargaste clientes."
      searchPlaceholder="Buscar por nombre, teléfono o documento..."
      searchValue={searchValue}
    />
  );
}
