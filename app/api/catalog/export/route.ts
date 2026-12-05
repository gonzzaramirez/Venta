import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { connection, NextResponse } from 'next/server';
import { withTenant } from '@/db';
import { categories, products } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';
import {
  type CatalogExportPreset,
  serializeCatalogCsv,
  serializePurchaseListCsv,
  serializeSaleListCsv,
  serializeStockCsv,
} from '@/lib/csv';
import { hasPermission } from '@/lib/permissions';

function parsePreset(raw: string | null): CatalogExportPreset {
  if (raw === 'venta' || raw === 'compra' || raw === 'stock') return raw;
  return 'completo';
}

export async function GET(request: Request) {
  await connection();
  const ctx = await getAuthContext();
  if (!ctx || !ctx.tenantId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }

  const url = new URL(request.url);
  const preset = parsePreset(url.searchParams.get('preset'));
  const onlyLowStock = url.searchParams.get('onlyLowStock') === '1';

  const requiresCosts = preset === 'completo' || preset === 'compra';
  const requiredPerm = requiresCosts ? 'catalog:view_costs' : 'catalog:view';
  if (!hasPermission(ctx.role, requiredPerm)) {
    return NextResponse.json({ error: 'Sin permisos para exportar esta lista' }, { status: 403 });
  }
  const tenantId = ctx.tenantId;

  const rows = await withTenant(tenantId, (tx) =>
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
          eq(products.tenantId, tenantId),
          eq(products.active, true),
          isNull(products.deletedAt),
        ),
      )
      .orderBy(preset === 'completo' ? desc(products.createdAt) : asc(products.name)),
  );

  const normalized = rows
    .map((row) => ({
      name: row.name,
      barcode: row.barcode,
      categoryName: row.categoryName,
      purchasePriceCents: row.purchasePriceCents,
      salePriceCents: row.salePriceCents,
      stockQuantity: Number(row.stockQuantity),
      minStockQuantity: Number(row.minStockQuantity),
      unit: row.unit,
      quickSale: row.quickSale,
    }))
    .filter((row) => (!onlyLowStock ? true : row.stockQuantity <= row.minStockQuantity));

  let csv: string;
  let filename: string;

  if (preset === 'venta') {
    csv = serializeSaleListCsv(normalized);
    filename = 'lista-venta-codigos.csv';
  } else if (preset === 'compra') {
    csv = serializePurchaseListCsv(normalized);
    filename = onlyLowStock ? 'lista-compra-faltantes.csv' : 'lista-compra-codigos.csv';
  } else if (preset === 'stock') {
    csv = serializeStockCsv(normalized);
    filename = onlyLowStock ? 'planilla-stock-bajo.csv' : 'planilla-stock.csv';
  } else {
    csv = serializeCatalogCsv(normalized);
    filename = 'catalogo-venta.csv';
  }

  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}
