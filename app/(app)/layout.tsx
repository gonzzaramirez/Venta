import { connection } from 'next/server';
import { AppSidebar } from '@/components/layout/app-sidebar';
import { Topbar } from '@/components/layout/topbar';
import { SaleProvider } from '@/components/sales/sale-provider';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { requirePageContext } from '@/lib/auth-context';
import { loadPosCatalog } from '@/lib/pos-catalog';

export const instant = false;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const ctx = await requirePageContext();
  const quickProducts = await loadPosCatalog(ctx.tenantId);

  return (
    <SaleProvider products={quickProducts} tenantId={ctx.tenantId}>
      <SidebarProvider>
        <AppSidebar
          activeTenantId={ctx.tenantId}
          role={ctx.role}
          tenantName={ctx.tenant.name}
          tenants={ctx.tenants.map((t) => ({ id: t.id, name: t.name, role: t.role }))}
          userName={ctx.user.name ?? ctx.user.email}
        />
        <SidebarInset>
          <Topbar role={ctx.role} />
          <main className="flex-1 px-4 py-6 md:px-6 lg:px-8">{children}</main>
        </SidebarInset>
      </SidebarProvider>
    </SaleProvider>
  );
}
