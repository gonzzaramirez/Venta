'use client';

import { useRouter } from 'next/navigation';
import {
  Activity,
  BarChart3,
  Package,
  ShoppingCart,
  UserCog,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useSale } from '@/components/sales/sale-provider';
import { Button } from '@/components/ui/button';
import { canAccessRoute, type MemberRole } from '@/lib/permissions';
import { cn } from '@/lib/utils';

const routes: Array<{ href: string; label: string; key: string; icon: LucideIcon }> = [
  { href: '/ventas', label: 'Nueva venta', key: 'V', icon: ShoppingCart },
  { href: '/caja', label: 'Caja', key: 'A', icon: Wallet },
  { href: '/productos', label: 'Mercadería', key: 'P', icon: Package },
  { href: '/actividad', label: 'Actividad', key: 'T', icon: Activity },
  { href: '/reportes', label: 'Reportes', key: 'R', icon: BarChart3 },
  { href: '/empleados', label: 'Equipo', key: 'E', icon: UserCog },
];

export function DashboardShortcuts({ role }: { role: MemberRole }) {
  const router = useRouter();
  const { openSale } = useSale();
  const visibleRoutes = routes.filter((route) => canAccessRoute(role, route.href));

  return (
    <div className="flex flex-col gap-2">
      {visibleRoutes.map((route) => {
        const Icon = route.icon;
        return (
          <Button
            className="h-auto w-full justify-start gap-2 px-3 py-2"
            key={route.href}
            onClick={() => (route.href === '/ventas' ? openSale() : router.push(route.href))}
            type="button"
            variant={route.href === '/ventas' ? 'default' : 'outline'}
          >
            <Icon
              className={cn(
                'size-4',
                route.href === '/ventas' ? 'opacity-90' : 'text-muted-foreground',
              )}
            />
            <span className="flex-1 text-left">{route.label}</span>
            <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] leading-none text-muted-foreground">
              {route.key}
            </kbd>
          </Button>
        );
      })}
    </div>
  );
}
