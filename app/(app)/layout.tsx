import { and, desc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { AppSidebar } from '@/components/layout/app-sidebar';
import { Topbar } from '@/components/layout/topbar';
import { SaleProvider } from '@/components/sales/sale-provider';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { withTenant } from '@/db';
import { categories, products, tenants } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';
import { getShellStatus } from '@/lib/insights';
import { hasPermission } from '@/lib/permissions';
import { getPosFiscalInfo } from '@/lib/pos-fiscal';

export const instant = false;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;
  const canViewExpected = hasPermission(ctx.role, 'cash:view_expected');

  const [tenant] = await withTenant(tenantId, (tx) =>
    tx.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, tenantId)).limit(1),
  );

  const [status, fiscalInfo] = await Promise.all([
    getShellStatus(tenantId),
    getPosFiscalInfo(tenantId),
  ]);
  const fiscal = {
    ...fiscalInfo,
    canViewInvoices: hasPermission(ctx.role, 'reports:view'),
  };

  const quickProducts = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: products.id,
        name: products.name,
        barcode: products.barcode,
        salePriceCents: products.salePriceCents,
        imageUrl: products.imageUrl,
        stockQuantity: products.stockQuantity,
        minStockQuantity: products.minStockQuantity,
        trackStock: products.trackStock,
        quickSale: products.quickSale,
        unit: products.unit,
        categoryName: categories.name,
      })
      .from(products)
      .leftJoin(categories, eq(products.categoryId, categories.id))
      .where(and(eq(products.tenantId, tenantId), eq(products.active, true)))
      .orderBy(desc(products.quickSale), products.name),
  );

  return (
    <SaleProvider cashOpen={status.cash.open} fiscal={fiscal} products={quickProducts}>
      <SidebarProvider>
        <AppSidebar
          cash={{
            open: status.cash.open,
            expectedCents: canViewExpected ? status.cash.expectedCents : null,
          }}
          lowStockCount={status.lowStockCount}
          role={ctx.role}
          tenantName={tenant?.name ?? 'Mi comercio'}
          userName={ctx.user.name ?? ctx.user.email}
        />
        <SidebarInset className="bg-background">
          <Topbar
            cashExpectedCents={canViewExpected ? status.cash.expectedCents : null}
            cashOpen={status.cash.open}
            role={ctx.role}
          />
          <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 md:px-7 md:py-8">
            {children}
          </main>
        </SidebarInset>
      </SidebarProvider>
    </SaleProvider>
  );
}
