import Link from 'next/link';
import { connection } from 'next/server';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { QuickSale } from '@/components/sales/quick-sale';
import { buttonVariants } from '@/components/ui/button';
import { requirePageContext } from '@/lib/auth-context';
import { loadPosCatalog } from '@/lib/pos-catalog';

export const instant = false;

export default async function KioskSalePage() {
  await connection();
  const ctx = await requirePageContext('sales:create');
  const catalog = await loadPosCatalog(ctx.tenantId);

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Modo Kiosco"
        description="Botones grandes para hora pico, escáner, pagos mixtos y vuelto."
        actions={
          <Link className={buttonVariants({ size: 'sm', variant: 'outline' })} href="/ventas">
            <ArrowLeft />
            Volver a Ventas
          </Link>
        }
      />
      <QuickSale products={catalog} variant="page" />
    </div>
  );
}
