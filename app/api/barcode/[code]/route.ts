import { eq } from 'drizzle-orm';
import { connection, NextResponse } from 'next/server';
import { db } from '@/db';
import { globalBarcodes } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  await connection();
  const ctx = await getAuthContext();
  if (!ctx || !ctx.tenantId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }

  const { code: rawCode } = await params;
  const code = rawCode.replace(/[^0-9A-Za-z-]/g, '').slice(0, 64);
  if (code.length < 6) {
    return NextResponse.json({ found: false });
  }

  // 1. Check local shared cache first.
  const [cached] = await db
    .select()
    .from(globalBarcodes)
    .where(eq(globalBarcodes.barcode, code))
    .limit(1);

  if (cached) {
    return NextResponse.json({
      found: true,
      barcode: cached.barcode,
      name: cached.name,
      brand: cached.brand,
      categoryHint: cached.categoryHint,
      source: cached.source,
    });
  }

  // 2. Fallback to Open Food Facts public API (Argentina & global EAN catalog).
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    const response = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_es,brands,quantity,categories_tags_es,categories,image_front_small_url`,
      {
        signal: controller.signal,
        headers: { 'User-Agent': 'VentaPOS/1.0 (https://venta.local)' },
      },
    );
    clearTimeout(timeout);

    if (!response.ok) {
      return NextResponse.json({ found: false });
    }

    const payload = (await response.json()) as {
      status?: number;
      product?: {
        product_name_es?: string;
        product_name?: string;
        brands?: string;
        quantity?: string;
        categories?: string;
        image_front_small_url?: string;
      };
    };

    if (payload.status !== 1 || !payload.product) {
      return NextResponse.json({ found: false });
    }

    const p = payload.product;
    const baseName = (p.product_name_es || p.product_name || '').trim();
    if (!baseName) {
      return NextResponse.json({ found: false });
    }
    const brand = p.brands?.split(',')[0]?.trim() || null;
    const quantity = p.quantity?.trim() || '';
    const fullName = [baseName, quantity].filter(Boolean).join(' ').slice(0, 120);
    const categoryHint = p.categories?.split(',')[0]?.trim().slice(0, 80) || null;

    // Best-effort cache insert so future lookups across all tenants are instant.
    try {
      await db
        .insert(globalBarcodes)
        .values({
          barcode: code,
          name: fullName,
          brand,
          categoryHint,
          imageUrl: p.image_front_small_url ?? null,
          source: 'openfoodfacts',
        })
        .onConflictDoNothing();
    } catch {
      // Non-fatal if cache write fails.
    }

    return NextResponse.json({
      found: true,
      barcode: code,
      name: fullName,
      brand,
      categoryHint,
      source: 'openfoodfacts',
    });
  } catch {
    return NextResponse.json({ found: false });
  }
}
