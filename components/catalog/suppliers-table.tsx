'use client';

import { useState } from 'react';
import { createColumnHelper } from '@tanstack/react-table';
import { Archive, MoreHorizontal, Pencil } from 'lucide-react';
import { deactivateSupplier, updateSupplier } from '@/app/actions/suppliers';
import { appTableFeatures, DataTable } from '@/components/data-table/data-table';
import { TextField } from '@/components/forms/text-field';
import { ActionForm } from '@/components/ui/action-form';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { formatDate } from '@/lib/format';

export type SupplierRow = {
  id: string;
  name: string;
  cuit: string | null;
  email: string | null;
  phone: string | null;
  notes: string | null;
  createdAt: Date | string;
};

function SupplierRowActions({ supplier }: { supplier: SupplierRow }) {
  const [editOpen, setEditOpen] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              aria-label={`Acciones para ${supplier.name}`}
              size="icon-sm"
              variant="ghost"
            />
          }
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          <DropdownMenuItem onClick={() => setEditOpen(true)}>
            <Pencil />
            Editar
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <ActionForm action={deactivateSupplier} className="contents" silent>
            <input name="id" type="hidden" value={supplier.id} />
            <DropdownMenuItem
              nativeButton
              render={
                <button className="w-full text-left" type="submit">
                  <Archive className="size-4" />
                  <span>Dar de baja</span>
                </button>
              }
              variant="destructive"
            />
          </ActionForm>
        </DropdownMenuContent>
      </DropdownMenu>

      {editOpen ? (
        <Dialog onOpenChange={setEditOpen} open>
          <DialogContent className="max-w-lg p-5 sm:max-w-lg sm:p-6">
            <DialogHeader>
              <DialogTitle className="text-2xl font-black tracking-[-0.03em]">
                Editar proveedor
              </DialogTitle>
              <DialogDescription>Actualizá los datos de contacto y CUIT.</DialogDescription>
            </DialogHeader>
            <ActionForm
              action={updateSupplier}
              className="grid gap-4"
              onSuccess={() => setEditOpen(false)}
              success={{ title: 'Proveedor actualizado' }}
            >
              <input name="id" type="hidden" value={supplier.id} />
              <TextField defaultValue={supplier.name} label="Nombre" name="name" required />
              <TextField defaultValue={supplier.cuit ?? ''} label="CUIT" name="cuit" />
              <TextField
                defaultValue={supplier.email ?? ''}
                label="Email"
                name="email"
                type="email"
              />
              <TextField defaultValue={supplier.phone ?? ''} label="Teléfono" name="phone" />
              <TextField defaultValue={supplier.notes ?? ''} label="Notas" name="notes" />
              <Button size="lg" type="submit">
                Guardar cambios
              </Button>
            </ActionForm>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}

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
  helper.display({
    id: 'actions',
    header: '',
    cell: (info) => (
      <div className="flex justify-end">
        <SupplierRowActions supplier={info.row.original} />
      </div>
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
