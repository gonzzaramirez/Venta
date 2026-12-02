'use client';

import { useRouter } from 'next/navigation';
import {
  Activity,
  BarChart3,
  FileCheck2,
  History,
  LayoutDashboard,
  Package,
  PackagePlus,
  Percent,
  Plug,
  ReceiptText,
  ShoppingCart,
  Truck,
  UserCog,
  Wallet,
} from 'lucide-react';
import { useSale } from '@/components/sales/sale-provider';
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from '@/components/ui/command';
import { canAccessRoute, type MemberRole } from '@/lib/permissions';

const navigation = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard, shortcut: 'D' },
  { href: '/ventas', label: 'Ventas', icon: ShoppingCart, shortcut: '' },
  { href: '/ventas/historial', label: 'Historial de ventas', icon: History, shortcut: 'H' },
  { href: '/caja', label: 'Caja', icon: Wallet, shortcut: 'A' },
  { href: '/productos', label: 'Productos', icon: Package, shortcut: 'P' },
  { href: '/precios', label: 'Centro de Precios', icon: Percent, shortcut: 'C' },
  { href: '/compras', label: 'Compras e ingresos', icon: PackagePlus, shortcut: '' },
  { href: '/proveedores', label: 'Proveedores', icon: Truck, shortcut: '' },
  { href: '/gastos', label: 'Gastos operativos', icon: ReceiptText, shortcut: '' },
  { href: '/facturacion', label: 'Facturación ARCA', icon: FileCheck2, shortcut: '' },
  { href: '/reportes', label: 'Reportes', icon: BarChart3, shortcut: 'R' },
  { href: '/actividad', label: 'Actividad', icon: Activity, shortcut: 'T' },
  { href: '/integraciones', label: 'Integraciones (ARCA / MP)', icon: Plug, shortcut: '' },
  { href: '/empleados', label: 'Equipo', icon: UserCog, shortcut: 'E' },
];

export function CommandPalette({
  open,
  onOpenChange,
  role,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role: MemberRole;
}) {
  const router = useRouter();
  const { openSale } = useSale();
  const visibleNavigation = navigation.filter((item) => canAccessRoute(role, item.href));

  const go = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };

  return (
    <CommandDialog
      description="Navegá o ejecutá una acción sin soltar el teclado."
      onOpenChange={onOpenChange}
      open={open}
      title="Comandos"
    >
      <Command>
        <CommandInput placeholder="Buscar pantalla o acción..." />
        <CommandList>
          <CommandEmpty>Sin resultados.</CommandEmpty>
          <CommandGroup heading="Ir a">
            {visibleNavigation.map((item) => {
              const Icon = item.icon;
              return (
                <CommandItem key={item.href} onSelect={() => go(item.href)} value={item.label}>
                  <Icon />
                  <span>{item.label}</span>
                  {item.shortcut ? <CommandShortcut>{item.shortcut}</CommandShortcut> : null}
                </CommandItem>
              );
            })}
          </CommandGroup>
          <CommandGroup heading="Acciones">
            <CommandItem
              onSelect={() => {
                onOpenChange(false);
                openSale();
              }}
              value="Nueva venta"
            >
              <ShoppingCart />
              <span>Nueva venta</span>
              <CommandShortcut>V</CommandShortcut>
            </CommandItem>
            <CommandItem onSelect={() => go('/caja')} value="Abrir caja">
              <Wallet />
              <span>Abrir caja</span>
              <CommandShortcut>A</CommandShortcut>
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
