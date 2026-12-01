import Link from 'next/link';

const links = [
  { href: '/ventas', label: 'Vender' },
  { href: '/productos', label: 'Mercadería' },
  { href: '/proveedores', label: 'Proveedores' },
  { href: '/reportes', label: 'Reportes' },
];

export function Nav() {
  return (
    <nav className="mb-8 flex flex-wrap items-center gap-1 border-b border-neutral-200 pb-4">
      <span className="mr-6 text-base font-semibold tracking-tight text-neutral-900">Venta</span>
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className="rounded-lg px-3 py-2 text-sm font-medium text-neutral-600 transition-colors hover:bg-white hover:text-neutral-900"
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
