'use client';

import { useRouter } from 'next/navigation';
import {
  BarChart3,
  History,
  LayoutDashboard,
  Package,
  ShoppingCart,
  Truck,
  UserCog,
  Users,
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

const navigation = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard, shortcut: 'D' },
  { href: '/ventas', label: 'Ventas', icon: ShoppingCart, shortcut: '' },
  { href: '/ventas/historial', label: 'Historial de ventas', icon: History, shortcut: 'H' },
  { href: '/caja', label: 'Caja', icon: Wallet, shortcut: 'A' },
  { href: '/productos', label: 'Productos', icon: Package, shortcut: 'P' },
  { href: '/clientes', label: 'Clientes', icon: Users, shortcut: 'C' },
  { href: '/proveedores', label: 'Proveedores', icon: Truck, shortcut: '' },
  { href: '/reportes', label: 'Reportes', icon: BarChart3, shortcut: 'R' },
  { href: '/empleados', label: 'Equipo', icon: UserCog, shortcut: 'E' },
];

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const { openSale } = useSale();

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
          {navigation.map((item) => {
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
          <CommandItem onSelect={() => go('/clientes')} value="Agregar cliente">
            <Users />
            <span>Agregar cliente</span>
            <CommandShortcut>C</CommandShortcut>
          </CommandItem>
        </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
