import Link from 'next/link';
import { HaloCard } from '@/components/ui/halo-card';

const links = [
  { href: '/ventas', label: 'Vender' },
  { href: '/', label: 'Dashboard' },
  { href: '/productos', label: 'Mercadería' },
  { href: '/proveedores', label: 'Proveedores' },
  { href: '/clientes', label: 'Clientes' },
  { href: '/empleados', label: 'Empleados' },
  { href: '/caja', label: 'Caja' },
  { href: '/reportes', label: 'Reportes' },
];

export function Nav() {
  return (
    <HaloCard
      aria-label="Navegación principal"
      interactive={false}
      padding="sm"
      translucent={false}
      className="mb-8"
    >
      <nav className="flex flex-wrap items-center gap-1">
        <span className="mr-4 px-3 text-base font-semibold tracking-tight text-foreground">
          Venta
        </span>
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="rounded-full px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            {link.label}
          </Link>
        ))}
      </nav>
    </HaloCard>
  );
}
