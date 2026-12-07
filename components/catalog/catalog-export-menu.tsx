'use client';

import {
  AlertTriangle,
  ClipboardList,
  Download,
  FileSpreadsheet,
  ShoppingBag,
  Tag,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export function CatalogExportMenu({ canViewCosts }: { canViewCosts: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button type="button" variant="outline">
            <Download />
            Descargar CSV
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel>Listas con código de barras</DropdownMenuLabel>
        <DropdownMenuSeparator />

        <DropdownMenuItem
          render={<a download href="/api/catalog/export?preset=venta" />}
        >
          <Tag className="size-4" />
          <div className="flex flex-col">
            <span className="font-medium">Lista para venta</span>
            <span className="text-xs text-muted-foreground">
              Código, nombre, categoría y precio de venta
            </span>
          </div>
        </DropdownMenuItem>

        {canViewCosts ? (
          <>
            <DropdownMenuItem
              render={<a download href="/api/catalog/export?preset=compra" />}
            >
              <ShoppingBag className="size-4" />
              <div className="flex flex-col">
                <span className="font-medium">Lista para compra</span>
                <span className="text-xs text-muted-foreground">
                  Código, costo, stock y sugerido a pedir
                </span>
              </div>
            </DropdownMenuItem>

            <DropdownMenuItem
              render={<a download href="/api/catalog/export?preset=compra&onlyLowStock=1" />}
            >
              <AlertTriangle className="size-4" />
              <div className="flex flex-col">
                <span className="font-medium">Faltantes / Bajo stock</span>
                <span className="text-xs text-muted-foreground">
                  Solo productos para reponer con proveedor
                </span>
              </div>
            </DropdownMenuItem>
          </>
        ) : null}

        <DropdownMenuSeparator />

        <DropdownMenuItem
          render={<a download href="/api/catalog/export?preset=stock" />}
        >
          <ClipboardList className="size-4" />
          <div className="flex flex-col">
            <span className="font-medium">Planilla de stock</span>
            <span className="text-xs text-muted-foreground">
              Código, nombre y stock (re-importable)
            </span>
          </div>
        </DropdownMenuItem>

        {canViewCosts ? (
          <DropdownMenuItem
            render={<a download href="/api/catalog/export?preset=completo" />}
          >
            <FileSpreadsheet className="size-4" />
            <div className="flex flex-col">
              <span className="font-medium">Catálogo completo</span>
              <span className="text-xs text-muted-foreground">
                Todos los campos (backup / Excel)
              </span>
            </div>
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
