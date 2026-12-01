import { asc, desc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { CheckCircle2, History, Package } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { PosClient } from '@/components/pos/pos-client';
import { buttonVariants } from '@/components/ui/button';
import { withTenant } from '@/db';
import { products } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';

export const instant = false;

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<{ sold?: string }>;
}) {
  await connection();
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
        barcode: products.barcode,
        salePriceCents: products.salePriceCents,
        stockQuantity: products.stockQuantity,
        trackStock: products.trackStock,
      })
      .from(products)
      .where(eq(products.active, true))
      .orderBy(desc(products.quickSale), asc(products.position), asc(products.name)),
  );

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Vender"
        description="Producto, carrito y cobro en una sola pantalla. Las teclas 1–9 cargan los primeros productos."
        actions={
          <>
            <Link className={buttonVariants({ size: 'sm', variant: 'outline' })} href="/productos">
              <Package />
              Mercadería
            </Link>
            <Link className={buttonVariants({ size: 'sm', variant: 'ghost' })} href="/ventas/historial">
              <History />
              Historial
            </Link>
          </>
        }
      />

      {sold === '1' ? (
        <div
          className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm"
          role="status"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="size-4 text-primary" />
            <span className="font-medium text-foreground">Venta registrada.</span>
            <span className="text-muted-foreground">El stock y la caja ya quedaron actualizados.</span>
          </span>
          <Link className="font-medium text-primary hover:underline" href="/ventas/historial">
            Ver historial
          </Link>
        </div>
      ) : null}

      <PosClient products={quickProducts} />
    </div>
  );
}

