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

export const instant = false;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.tenantId) redirect('/onboarding');

  const [tenant] = await withTenant(ctx.tenantId, (tx) =>
    tx.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, ctx.tenantId!)).limit(1),
  );

  const quickProducts = await withTenant(ctx.tenantId, (tx) =>
    tx
      .select({
        id: products.id,
        name: products.name,
        barcode: products.barcode,
        salePriceCents: products.salePriceCents,
        stockQuantity: products.stockQuantity,
        trackStock: products.trackStock,
        quickSale: products.quickSale,
        categoryName: categories.name,
      })
      .from(products)
      .leftJoin(categories, eq(products.categoryId, categories.id))
      .where(and(eq(products.tenantId, ctx.tenantId!), eq(products.active, true)))
      .orderBy(desc(products.quickSale), products.name),
  );

  return (
    <SaleProvider products={quickProducts}>
      <SidebarProvider>
        <AppSidebar
          role={ctx.role}
          tenantName={tenant?.name ?? 'Mi comercio'}
          userName={ctx.user.name ?? ctx.user.email}
        />
        <SidebarInset>
          <Topbar />
          <main className="flex-1 px-4 py-6 md:px-6 lg:px-8">{children}</main>
        </SidebarInset>
      </SidebarProvider>
    </SaleProvider>
  );
}
