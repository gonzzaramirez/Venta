import { eq } from 'drizzle-orm';
import Link from 'next/link';
import { Nav } from '@/components/nav';
import { redirect } from 'next/navigation';
import { PosClient } from '@/components/pos/pos-client';
import { HaloPolishedNotification } from '@/components/ui/halo-notification';
import { withTenant } from '@/db';
import { products } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';

export const instant = false;

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<{ sold?: string }>;
}) {
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;
  const { sold } = await searchParams;

  const quickProducts = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: products.id,
        name: products.name,
        salePriceCents: products.salePriceCents,
        stockQuantity: products.stockQuantity,
      })
      .from(products)
      .where(eq(products.quickSale, true)),
  );

  return (
    <main className="min-h-screen bg-background px-6 py-12">
      <div className="mx-auto max-w-6xl">
        <Nav />
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">Vender</h1>
            <p className="mt-1 text-sm text-muted-foreground">Dos golpes de teclado y la venta queda registrada.</p>
          </div>
          <Link
            className="text-sm font-medium text-foreground underline decoration-border underline-offset-4 hover:text-primary"
            href="/productos"
          >
            Mercadería
          </Link>
        </div>
        {sold === '1' && (
          <HaloPolishedNotification
            className="mt-4"
            politeness="status"
            rimVariant="success"
            slideFrom="top"
            title="Venta registrada."
            translucent={false}
          />
        )}
        <div className="mt-8">
          <PosClient products={quickProducts} />
        </div>
      </div>
    </main>
  );
}
