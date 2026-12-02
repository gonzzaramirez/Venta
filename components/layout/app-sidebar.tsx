'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  BarChart3,
  Check,
  ChevronsUpDown,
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
} from 'lucide-react';
import { signOutAction, switchTenantAction } from '@/app/actions/session';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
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
  SidebarSeparator,
} from '@/components/ui/sidebar';
import { canAccessRoute, type MemberRole } from '@/lib/permissions';

const groups = [
  {
    label: 'Operación',
    items: [
      { href: '/', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/ventas', label: 'Ventas', icon: ShoppingCart },
      { href: '/ventas/historial', label: 'Historial', icon: History },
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

const roleLabel: Record<MemberRole, string> = {
  owner: 'Dueño',
  admin: 'Administrador',
  employee: 'Empleado',
};

type SidebarTenant = {
  id: string;
  name: string;
  role: MemberRole;
};

export function AppSidebar({
  activeTenantId,
  tenantName,
  tenants,
  userName,
  role,
}: {
  activeTenantId: string;
  tenantName: string;
  tenants: SidebarTenant[];
  userName: string;
  role: MemberRole;
}) {
  const pathname = usePathname();
  const initials = userName
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const visibleGroups = groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => canAccessRoute(role, item.href)),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            {tenants.length > 1 ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <SidebarMenuButton size="lg" tooltip={tenantName}>
                      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                        <Store className="size-4" />
                      </div>
                      <div className="grid flex-1 text-left leading-tight">
                        <span className="truncate font-semibold">{tenantName}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          {roleLabel[role]}
                        </span>
                      </div>
                      <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />
                    </SidebarMenuButton>
                  }
                />
                <DropdownMenuContent align="start" className="w-60">
                  <DropdownMenuLabel>Cambiar de comercio</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {tenants.map((tenant) => (
                    <form action={switchTenantAction} key={tenant.id}>
                      <input name="tenantId" type="hidden" value={tenant.id} />
                      <DropdownMenuItem
                        render={
                          <button className="w-full text-left" type="submit">
                            <span className="flex-1 truncate font-medium">{tenant.name}</span>
                            <span className="text-xs text-muted-foreground">
                              {roleLabel[tenant.role]}
                            </span>
                            {tenant.id === activeTenantId ? <Check className="size-4" /> : null}
                          </button>
                        }
                      />
                    </form>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <SidebarMenuButton size="lg" render={<Link href="/" />}>
                <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <Store className="size-4" />
                </div>
                <div className="grid flex-1 text-left leading-tight">
                  <span className="truncate font-semibold">{tenantName}</span>
                  <span className="truncate text-xs text-muted-foreground">{roleLabel[role]}</span>
                </div>
              </SidebarMenuButton>
            )}
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarSeparator />
      <SidebarContent>
        {visibleGroups.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const active =
                    item.href === '/'
                      ? pathname === '/'
                      : item.href === '/ventas'
                        ? pathname === '/ventas'
                        : pathname.startsWith(item.href);
                  const Icon = item.icon;
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton isActive={active} render={<Link href={item.href} />}>
                        <Icon />
                        <span>{item.label}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <SidebarMenuButton size="lg" tooltip={userName}>
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-medium">
                      {initials || 'V'}
                    </div>
                    <div className="grid flex-1 text-left leading-tight">
                      <span className="truncate text-sm font-medium">{userName}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {roleLabel[role]}
                      </span>
                    </div>
                    <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />
                  </SidebarMenuButton>
                }
              />
              <DropdownMenuContent align="start" className="w-56" side="top">
                <DropdownMenuLabel className="truncate">{userName}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <form action={signOutAction}>
                  <DropdownMenuItem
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
