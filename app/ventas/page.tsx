import { eq } from 'drizzle-orm';
import Link from 'next/link';
import { Nav } from '@/components/nav';
import { redirect } from 'next/navigation';
import { PosClient } from '@/components/pos/pos-client';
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
    <main className="min-h-screen bg-neutral-50 px-6 py-12">
      <div className="mx-auto max-w-6xl">
        <Nav />
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">Vender</h1>
            <p className="mt-1 text-sm text-neutral-600">Dos golpes de teclado y la venta queda registrada.</p>
          </div>
          <Link href="/productos" className="text-sm font-medium text-neutral-900 underline underline-offset-4">
            Mercadería
          </Link>
        </div>
        {sold === '1' && (
          <p className="mt-4 rounded-lg border border-neutral-200 bg-white px-4 py-3 text-sm text-neutral-700">
            Venta registrada.
          </p>
        )}
        <div className="mt-8">
          <PosClient products={quickProducts} />
        </div>
      </div>
    </main>
  );
}
