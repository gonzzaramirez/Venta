import { and, desc, eq, isNull } from 'drizzle-orm';
import { connection, NextResponse } from 'next/server';
import { withTenant } from '@/db';
import { categories, products } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';
import { serializeCatalogCsv } from '@/lib/csv';
import { hasPermission } from '@/lib/permissions';

export async function GET() {
  await connection();
  const ctx = await getAuthContext();
  if (!ctx || !ctx.tenantId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }
  if (!hasPermission(ctx.role, 'catalog:view_costs')) {
    return NextResponse.json({ error: 'Sin permisos para exportar catálogo' }, { status: 403 });
  }

  const rows = await withTenant(ctx.tenantId, (tx) =>
    tx
      .select({
        name: products.name,
        barcode: products.barcode,
        categoryName: categories.name,
        purchasePriceCents: products.purchasePriceCents,
        salePriceCents: products.salePriceCents,
        stockQuantity: products.stockQuantity,
        minStockQuantity: products.minStockQuantity,
        unit: products.unit,
        quickSale: products.quickSale,
      })
      .from(products)
      .leftJoin(categories, eq(products.categoryId, categories.id))
      .where(
        and(
          eq(products.tenantId, ctx.tenantId!),
          eq(products.active, true),
          isNull(products.deletedAt),
        ),
      )
      .orderBy(desc(products.createdAt)),
  );

  const csv = serializeCatalogCsv(
    rows.map((row) => ({
      name: row.name,
      barcode: row.barcode,
      categoryName: row.categoryName,
      purchasePriceCents: row.purchasePriceCents,
      salePriceCents: row.salePriceCents,
      stockQuantity: Number(row.stockQuantity),
      minStockQuantity: Number(row.minStockQuantity),
      unit: row.unit,
      quickSale: row.quickSale,
    })),
  );

  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="catalogo-venta.csv"',
    },
  });
}
