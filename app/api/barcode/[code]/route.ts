import { connection, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth-context';
import { lookupGlobalBarcode } from '@/lib/global-catalog-seed';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  await connection();
  const ctx = await getAuthContext();
  if (!ctx || !ctx.tenantId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }

  const { code } = await params;
  const hit = await lookupGlobalBarcode(code, { requireImage: true });
  if (!hit) {
    return NextResponse.json({ found: false });
  }

  return NextResponse.json({
    found: true,
    barcode: hit.barcode,
    name: hit.name,
    brand: hit.brand,
    categoryHint: hit.categoryHint,
    imageUrl: hit.imageUrl,
    source: hit.source,
  });
}
