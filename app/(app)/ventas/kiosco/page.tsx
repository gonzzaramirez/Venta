import Link from 'next/link';
import { connection } from 'next/server';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { QuickSale } from '@/components/sales/quick-sale';
import { buttonVariants } from '@/components/ui/button';
import { requirePageContext } from '@/lib/auth-context';
import { hasOpenCashSession } from '@/lib/cash';
import { hasPermission } from '@/lib/permissions';
import { loadPosCatalog } from '@/lib/pos-catalog';
import { getPosFiscalInfo } from '@/lib/pos-fiscal';

export const instant = false;

export default async function KioskSalePage() {
  await connection();
  const ctx = await requirePageContext('sales:create');
  const [catalog, cashOpen, fiscalInfo] = await Promise.all([
    loadPosCatalog(ctx.tenantId),
    hasOpenCashSession(ctx.tenantId),
    getPosFiscalInfo(ctx.tenantId),
  ]);
  const fiscal = {
    ...fiscalInfo,
    canViewInvoices: hasPermission(ctx.role, 'reports:view'),
  };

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
      <QuickSale cashOpen={cashOpen} fiscal={fiscal} products={catalog} variant="page" />
    </div>
  );
}
