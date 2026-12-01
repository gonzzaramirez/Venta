'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { HaloButton } from '@/components/ui/halo-button';

const routes = [
  { href: '/ventas', label: 'Vender', key: 'V' },
  { href: '/productos', label: 'Mercadería', key: 'P' },
  { href: '/clientes', label: 'Clientes', key: 'C' },
  { href: '/caja', label: 'Caja', key: 'A' },
  { href: '/reportes', label: 'Reportes', key: 'R' },
  { href: '/empleados', label: 'Equipo', key: 'E' },
];

export function DashboardShortcuts() {
  const router = useRouter();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
      const match = routes.find((route) => route.key === event.key.toUpperCase());
      if (match) router.push(match.href);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [router]);

  return (
    <div className="flex flex-wrap gap-3">
      {routes.map((route) => (
        <HaloButton key={route.href} type="button" onClick={() => router.push(route.href)}>
          {route.label} · {route.key}
        </HaloButton>
      ))}
    </div>
  );
}
