'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  BarChart3,
  ChevronRight,
  FileCheck2,
  History,
  LayoutDashboard,
  LogOut,
  Package,
  PackagePlus,
  Percent,
  Plug,
  ReceiptText,
  ShoppingCart,
  Store,
  Truck,
  UserCog,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { signOutAction } from '@/app/actions/session';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from '@/components/ui/sidebar';
import { cn } from '@/lib/utils';
import { formatARS } from '@/lib/format';
import { canAccessRoute } from '@/lib/permissions';

type NavItem = { href: string; label: string; icon: LucideIcon; exact?: boolean };

const groups: Array<{ label: string; items: NavItem[] }> = [
  {
    label: 'Operación',
    items: [
      { href: '/', label: 'Hoy', icon: LayoutDashboard, exact: true },
      { href: '/ventas', label: 'Vender', icon: ShoppingCart, exact: true },
      { href: '/ventas/historial', label: 'Ventas', icon: History },
      { href: '/caja', label: 'Caja', icon: Wallet },
    ],
  },
  {
    label: 'Catálogo',
    items: [
      { href: '/productos', label: 'Productos', icon: Package },
      { href: '/precios', label: 'Centro de Precios', icon: Percent },
      { href: '/compras', label: 'Compras', icon: PackagePlus },
      { href: '/proveedores', label: 'Proveedores', icon: Truck },
    ],
  },
  {
    label: 'Gestión',
    items: [
      { href: '/facturacion', label: 'Facturación', icon: FileCheck2 },
      { href: '/gastos', label: 'Gastos', icon: ReceiptText },
      { href: '/reportes', label: 'Reportes', icon: BarChart3 },
      { href: '/actividad', label: 'Actividad', icon: Activity },
      { href: '/integraciones', label: 'Integraciones', icon: Plug },
      { href: '/empleados', label: 'Equipo', icon: UserCog },
    ],
  },
];

const roleLabel = { owner: 'Dueño', admin: 'Administrador', employee: 'Empleado' } as const;

export function AppSidebar({
  tenantName,
  userName,
  role,
  cash,
  lowStockCount = 0,
}: {
  tenantName: string;
  userName: string;
  role: 'owner' | 'admin' | 'employee';
  cash: { open: boolean; expectedCents: number | null };
  lowStockCount?: number;
}) {
  const pathname = usePathname();
  const initials = userName
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="pb-1">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton className="h-12 gap-2.5" render={<Link href="/" />} size="lg">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-lime-voltage text-forest-ink">
                <Store className="size-4" strokeWidth={2.2} />
              </div>
              <div className="grid flex-1 text-left leading-tight">
                <span className="truncate text-[13.5px] font-semibold text-forest-ink">
                  {tenantName}
                </span>
                <span className="truncate text-[11px] text-muted-foreground">
                  {roleLabel[role]}
                </span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent className="gap-1 pt-2">
        {groups.map((group) => (
          <SidebarGroup className="py-1.5" key={group.label}>
            <SidebarGroupLabel className="h-6 px-2 text-[10.5px] font-medium tracking-[0.04em] text-muted-foreground/80">
              {group.label}
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu className="gap-0.5">
                {group.items.filter((item) => canAccessRoute(role, item.href)).map((item) => {
                  const active = item.exact
                    ? pathname === item.href
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);
                  const Icon = item.icon;
                  const badge =
                    item.href === '/productos' && lowStockCount > 0 ? lowStockCount : null;
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        className={cn(
                          'relative h-8.5 gap-2.5 rounded-[9px] text-[13px] font-medium text-foreground/75',
                          'hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                          'data-[active=true]:bg-primary data-[active=true]:font-semibold data-[active=true]:text-primary-foreground',
                          'data-[active=true]:hover:bg-primary data-[active=true]:hover:text-primary-foreground',
                        )}
                        isActive={active}
                        render={<Link href={item.href} />}
                      >
                        <Icon
                          className={cn(
                            'size-4 shrink-0',
                            active ? 'text-forest-ink' : 'text-muted-foreground',
                          )}
                          strokeWidth={1.9}
                        />
                        <span>{item.label}</span>
                        {badge ? (
                          <span className="ml-auto rounded-full bg-warn-soft px-1.5 py-px text-[10px] font-semibold text-warn">
                            {badge}
                          </span>
                        ) : null}
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="gap-2 pb-3">
        <div className="group-data-[collapsible=icon]:hidden">
          <Link
            className="block rounded-xl border border-border bg-card p-3 transition-colors hover:border-forest-ink/25"
            href="/caja"
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                <span
                  className={cn(
                    'size-1.5 rounded-full',
                    cash.open ? 'bg-[#4ea832]' : 'bg-muted-foreground/40',
                  )}
                />
                {cash.open ? 'Caja abierta' : 'Caja cerrada'}
              </span>
              <ChevronRight className="size-3.5 text-muted-foreground/60" />
            </div>
            <p className="nums mt-2 font-display text-[19px] leading-none font-semibold text-forest-ink">
              {cash.open
                ? cash.expectedCents !== null
                  ? formatARS(cash.expectedCents)
                  : 'Caja abierta'
                : '—'}
            </p>
            <p className="mt-1 text-[10.5px] text-muted-foreground">
              {cash.open
                ? cash.expectedCents !== null
                  ? 'Efectivo esperado'
                  : 'Cierre a ciegas'
                : 'Abrí la caja para empezar'}
            </p>
          </Link>
        </div>

        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<SidebarMenuButton className="h-10 data-[state=open]:bg-muted" size="lg" />}
              >
                <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-forest-ink">
                  {initials || 'V'}
                </div>
                <div className="grid min-w-0 flex-1 text-left leading-tight">
                  <span className="truncate text-[12.5px] font-medium text-foreground">{userName}</span>
                  <span className="truncate text-[10.5px] text-muted-foreground">
                    {roleLabel[role]}
                  </span>
                </div>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56" side="top">
                <div className="px-2 py-1.5">
                  <p className="truncate text-[12.5px] font-medium text-foreground">{userName}</p>
                  <p className="text-[11px] text-muted-foreground">{roleLabel[role]}</p>
                </div>
                <DropdownMenuSeparator />
                <form action={signOutAction}>
                  <DropdownMenuItem
                    nativeButton
                    render={
                      <button className="w-full text-left" type="submit">
                        <LogOut className="size-4" />
                        <span>Cerrar sesión</span>
                      </button>
                    }
                    variant="destructive"
                  />
                </form>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
