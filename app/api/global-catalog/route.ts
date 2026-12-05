import { and, desc, eq, ilike, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import { connection, NextResponse } from 'next/server';
import { db, withTenant } from '@/db';
import { globalBarcodes, products } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';
import {
  type GlobalCatalogEntry,
  type OnlineSearchScope,
  mergeAndRankCatalogEntries,
} from '@/lib/global-catalog';
import { searchOnlineCatalog } from '@/lib/global-catalog-seed';
import { hasPermission } from '@/lib/permissions';

function parseScope(raw: string | null): OnlineSearchScope {
  if (raw === 'food' || raw === 'beauty' || raw === 'general' || raw === 'local') return raw;
  return 'all';
}

export async function GET(request: Request) {
  await connection();
  const ctx = await getAuthContext();
  if (!ctx || !ctx.tenantId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }
  if (!hasPermission(ctx.role, 'catalog:manage')) {
    return NextResponse.json(
      { error: 'Sin permisos para consultar el buscador de productos' },
      { status: 403 },
    );
  }
  const tenantId = ctx.tenantId;

  const url = new URL(request.url);
  const q = (url.searchParams.get('q') ?? '').trim();
  const scope = parseScope(url.searchParams.get('scope'));
  const page = Math.max(1, Math.min(20, Number(url.searchParams.get('page') ?? 1) || 1));
  const pageSize = 24;

  const localConditions: SQL[] = [];
  if (q) {
    const pattern = `%${q}%`;
    const searchCond = or(
      ilike(globalBarcodes.barcode, pattern),
      ilike(globalBarcodes.name, pattern),
      ilike(globalBarcodes.brand, pattern),
      ilike(globalBarcodes.categoryHint, pattern),
    );
    if (searchCond) localConditions.push(searchCond);
  }
  const localWhere = localConditions.length > 0 ? and(...localConditions) : undefined;

  const [onlineResult, localRows, tenantBarcodeRows] = await Promise.all([
    scope === 'local'
      ? Promise.resolve({ items: [] as GlobalCatalogEntry[], hasMore: false })
      : searchOnlineCatalog({ query: q, scope, page, pageSize }),
    scope === 'local' || page === 1
      ? db
          .select({
            barcode: globalBarcodes.barcode,
            name: globalBarcodes.name,
            brand: globalBarcodes.brand,
            categoryHint: globalBarcodes.categoryHint,
            imageUrl: globalBarcodes.imageUrl,
            source: globalBarcodes.source,
          })
          .from(globalBarcodes)
          .where(localWhere)
          .orderBy(
            sql`case when ${globalBarcodes.imageUrl} is not null then 0 else 1 end`,
            desc(globalBarcodes.updatedAt),
          )
          .limit(scope === 'local' ? pageSize : 12)
          .offset(scope === 'local' ? (page - 1) * pageSize : 0)
      : Promise.resolve([]),
    withTenant(tenantId, (tx) =>
      tx
        .select({ barcode: products.barcode })
        .from(products)
        .where(
          and(
            eq(products.tenantId, tenantId),
            eq(products.active, true),
            isNull(products.deletedAt),
            isNotNull(products.barcode),
          ),
        ),
    ),
  ]);

  const localEntries: GlobalCatalogEntry[] = localRows.map((row) => ({
    barcode: row.barcode,
    name: row.name,
    brand: row.brand,
    categoryHint: row.categoryHint,
    imageUrl: row.imageUrl,
    source: row.source,
  }));

  let merged: GlobalCatalogEntry[];
  let offlineFallback = false;

  if (scope === 'local') {
    merged = localEntries;
  } else if (onlineResult.items.length > 0) {
    // Only merge local rows that match an explicit query and have images or came from SEPA/online.
    const usefulLocal = q
      ? localEntries.filter((entry) => entry.source !== 'ar_starter' || Boolean(entry.imageUrl))
      : [];
    merged = mergeAndRankCatalogEntries([onlineResult.items, usefulLocal]);
  } else {
    merged = localEntries;
    offlineFallback = localEntries.length > 0;
  }

  const ownedBarcodes = new Set(
    tenantBarcodeRows.map((r) => r.barcode?.toLowerCase()).filter((b): b is string => Boolean(b)),
  );

  return NextResponse.json({
    items: merged.map((item) => ({
      ...item,
      imageUrl: item.imageUrl ?? null,
      inCatalog: ownedBarcodes.has(item.barcode.toLowerCase()),
    })),
    page,
    hasMore: scope === 'local' ? localEntries.length === pageSize : onlineResult.hasMore,
    offlineFallback,
  });
}
