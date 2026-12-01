'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Keyboard, Plus, Search, Wallet } from 'lucide-react';
import { CommandPalette } from '@/components/keyboard/command-palette';
import { ShortcutsDialog } from '@/components/keyboard/shortcuts-dialog';
import { useSale } from '@/components/sales/sale-provider';
import { Button, buttonVariants } from '@/components/ui/button';
import { Kbd, KbdGroup } from '@/components/ui/kbd';
import { Separator } from '@/components/ui/separator';
import { SidebarTrigger } from '@/components/ui/sidebar';

const titles: Record<string, string> = {
  '/': 'Dashboard',
  '/ventas': 'Ventas',
  '/ventas/historial': 'Historial de ventas',
  '/productos': 'Productos',
  '/clientes': 'Clientes',
  '/proveedores': 'Proveedores',
  '/caja': 'Caja',
  '/reportes': 'Reportes',
  '/empleados': 'Equipo',
};

const navShortcuts: Record<string, string> = {
  d: '/',
  h: '/ventas/historial',
  a: '/caja',
  p: '/productos',
  c: '/clientes',
  r: '/reportes',
  e: '/empleados',
};

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target.isContentEditable
  );
}

export function Topbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { openSale } = useSale();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const title = titles[pathname] ?? 'Venta';

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      if (isTypingTarget(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key.toLowerCase() === 'v') {
        event.preventDefault();
        openSale();
        return;
      }
      if (event.key === '?') {
        event.preventDefault();
        setHelpOpen(true);
        return;
      }
      const href = navShortcuts[event.key.toLowerCase()];
      if (href) {
        event.preventDefault();
        router.push(href);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openSale, router]);

  return (
    <>
      <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur md:px-4">
        <SidebarTrigger />
        <Separator orientation="vertical" className="mr-1 h-5" />
        <span className="text-sm font-medium text-foreground">{title}</span>
        <div className="ml-auto flex items-center gap-2">
          <Button
            className="hidden gap-2 md:inline-flex"
            onClick={() => setPaletteOpen(true)}
            size="sm"
            variant="outline"
          >
            <Search />
            <span className="text-muted-foreground">Buscar</span>
            <KbdGroup>
              <Kbd>Ctrl</Kbd>
              <Kbd>K</Kbd>
            </KbdGroup>
          </Button>
          <Button
            aria-label="Atajos de teclado"
            className="md:hidden"
            onClick={() => setHelpOpen(true)}
            size="icon-sm"
            variant="ghost"
          >
            <Keyboard />
          </Button>
          <Button
            aria-label="Atajos de teclado"
            className="hidden md:inline-flex"
            onClick={() => setHelpOpen(true)}
            size="icon-sm"
            variant="ghost"
          >
            <Keyboard />
          </Button>
          <Link href="/caja" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            <Wallet />
            Caja
          </Link>
          <Button onClick={openSale} size="sm">
            <Plus />
            Nueva venta
          </Button>
        </div>
      </header>
      <CommandPalette onOpenChange={setPaletteOpen} open={paletteOpen} />
      <ShortcutsDialog onOpenChange={setHelpOpen} open={helpOpen} />
    </>
  );
}
