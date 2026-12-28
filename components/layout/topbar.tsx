'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Keyboard, Plus, Search } from 'lucide-react';
import { CommandPalette } from '@/components/keyboard/command-palette';
import { ShortcutsDialog } from '@/components/keyboard/shortcuts-dialog';
import { useSale } from '@/components/sales/sale-provider';
import { Button } from '@/components/ui/button';
import { Kbd, KbdGroup } from '@/components/ui/kbd';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { cn } from '@/lib/utils';
import { formatARS } from '@/lib/format';
import type { MemberRole } from '@/lib/permissions';

const sectionLabels: Record<string, string> = {
  '/': 'Hoy',
  '/ventas': 'Vender',
  '/ventas/historial': 'Ventas',
  '/productos': 'Productos',
  '/proveedores': 'Proveedores',
  '/caja': 'Caja',
  '/reportes': 'Reportes',
  '/actividad': 'Actividad',
  '/empleados': 'Equipo',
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

export function Topbar({
  cashOpen,
  cashExpectedCents,
  role = 'employee',
}: {
  cashOpen: boolean;
  cashExpectedCents: number | null;
  role?: MemberRole;
}) {
  const pathname = usePathname();
  const { openSale } = useSale();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const section = sectionLabels[pathname] ?? 'Venta';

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
      if (event.key === '/') {
        event.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openSale]);

  return (
    <>
      <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b border-line bg-background/85 px-3 backdrop-blur-md md:px-5">
        <SidebarTrigger className="-ml-1.5 size-8 text-muted-foreground" />
        <span className="hidden text-[12.5px] font-medium text-muted-foreground sm:block">
          {section}
        </span>

        <button
          className="ml-1 hidden h-8 w-64 items-center gap-2 rounded-[10px] border border-line bg-card px-2.5 text-left text-[12.5px] text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground md:flex"
          onClick={() => setPaletteOpen(true)}
          type="button"
        >
          <Search className="size-3.5" />
          <span className="flex-1">Buscar o ejecutar…</span>
          <KbdGroup>
            <Kbd>Ctrl</Kbd>
            <Kbd>K</Kbd>
          </KbdGroup>
        </button>

        <div className="ml-auto flex items-center gap-1.5">
          <span
            className={cn(
              'hidden items-center gap-1.5 rounded-full px-2 py-1 text-[11.5px] font-medium lg:inline-flex',
              cashOpen ? 'bg-ok-soft text-forest-ink' : 'bg-muted text-muted-foreground',
            )}
          >
            <span
              className={cn(
                'size-1.5 rounded-full',
                cashOpen ? 'bg-[#5fbf35]' : 'bg-muted-foreground/50',
              )}
            />
            {cashOpen
              ? cashExpectedCents !== null
                ? `Caja · ${formatARS(cashExpectedCents)}`
                : 'Caja abierta'
              : 'Caja cerrada'}
          </span>

          <Button
            aria-label="Buscar"
            className="md:hidden"
            onClick={() => setPaletteOpen(true)}
            size="icon-sm"
            variant="ghost"
          >
            <Search />
          </Button>
          <Button
            aria-label="Atajos de teclado"
            className="hidden sm:inline-flex"
            onClick={() => setHelpOpen(true)}
            size="icon-sm"
            variant="ghost"
          >
            <Keyboard />
          </Button>
          <Button className="gap-1.5" onClick={openSale} size="sm">
            <Plus className="size-3.5" strokeWidth={2.4} />
            Vender
            <Kbd className="ml-1 hidden border-black/10 bg-black/8 text-forest-ink sm:inline-flex">
              V
            </Kbd>
          </Button>
        </div>
      </header>
      <CommandPalette onOpenChange={setPaletteOpen} open={paletteOpen} role={role} />
      <ShortcutsDialog onOpenChange={setHelpOpen} open={helpOpen} />
    </>
  );
}

