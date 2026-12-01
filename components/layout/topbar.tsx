'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Plus, Wallet } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { SidebarTrigger } from '@/components/ui/sidebar';

const titles: Record<string, string> = {
  '/': 'Dashboard',
  '/ventas': 'Vender',
  '/ventas/historial': 'Historial de ventas',
  '/productos': 'Productos',
  '/clientes': 'Clientes',
  '/proveedores': 'Proveedores',
  '/caja': 'Caja',
  '/reportes': 'Reportes',
  '/empleados': 'Equipo',
};

export function Topbar() {
  const pathname = usePathname();
  const title = titles[pathname] ?? 'Venta';

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur md:px-4">
      <SidebarTrigger />
      <Separator orientation="vertical" className="mr-1 h-5" />
      <span className="text-sm font-medium text-foreground">{title}</span>
      <div className="ml-auto flex items-center gap-2">
        <Link href="/caja" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          <Wallet />
          Caja
        </Link>
        <Link href="/ventas" className={buttonVariants({ size: 'sm' })}>
          <Plus />
          Nueva venta
        </Link>
      </div>
    </header>
  );
}
