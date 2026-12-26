import { and, desc, eq, sql } from 'drizzle-orm';
import { connection, NextResponse } from 'next/server';
import { withTenant } from '@/db';
import { invoices } from '@/db/schema';
import { formatInvoiceNumber, INVOICE_TYPE_LABELS, type InvoiceType } from '@/lib/arca-rules';
import { getAuthContext } from '@/lib/auth-context';
import { resolveDateRange } from '@/lib/date-range';
import { argentinaDateKey } from '@/lib/format';
import { hasPermission } from '@/lib/permissions';

function esc(value: string | number | null | undefined) {
  const str = value === null || value === undefined ? '' : String(value);
  return /[",\n\r;]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export async function GET(request: Request) {
  await connection();
  const ctx = await getAuthContext();
  if (!ctx || !ctx.tenantId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }
  if (!hasPermission(ctx.role, 'reports:view')) {
    return NextResponse.json({ error: 'Sin permisos para exportar Libro IVA' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const range = resolveDateRange(
    {
      range: searchParams.get('range') ?? undefined,
      from: searchParams.get('from') ?? undefined,
      to: searchParams.get('to') ?? undefined,
    },
    ctx.timezone,
    'month',
  );

  // Filtra por fecha fiscal del CAE (issuedAt, fallback createdAt) en límites de día hora argentina.
  const issueDateExpr = sql`coalesce(${invoices.issuedAt}, ${invoices.createdAt})`;
  const conds = [eq(invoices.tenantId, ctx.tenantId), eq(invoices.status, 'issued')];
  if (range.fromDate) conds.push(sql`${issueDateExpr} >= ${range.fromDate}`);
  if (range.toDate) conds.push(sql`${issueDateExpr} <= ${range.toDate}`);

  const rows = await withTenant(ctx.tenantId, (tx) =>
    tx
      .select()
      .from(invoices)
      .where(and(...conds))
      .orderBy(desc(invoices.issuedAt), desc(invoices.createdAt))
      .limit(10000),
  );

  const headers = [
    'fecha',
    'tipo',
    'cod_afip',
    'comprobante',
    'receptor',
    'doc_receptor',
    'neto',
    'iva_21',
    'total',
    'cae',
    'vto_cae',
  ];

  const lines = [
    headers.join(','),
    ...rows.map((inv) => {
      const sign = inv.invoiceType.startsWith('NC_') ? -1 : 1;
      return [
        argentinaDateKey(inv.issuedAt ?? inv.createdAt, ctx.timezone),
        INVOICE_TYPE_LABELS[inv.invoiceType as InvoiceType] ?? inv.invoiceType,
        inv.cbteTipo,
        formatInvoiceNumber(inv.pointOfSale, inv.number),
        inv.customerName ?? 'Consumidor Final',
        inv.customerDocNumber ?? '',
        ((inv.netCents * sign) / 100).toFixed(2),
        ((inv.vatCents * sign) / 100).toFixed(2),
        ((inv.totalCents * sign) / 100).toFixed(2),
        inv.cae ?? '',
        inv.caeExpiresAt ? argentinaDateKey(inv.caeExpiresAt, ctx.timezone) : '',
      ]
        .map(esc)
        .join(',');
    }),
  ];

  return new NextResponse(`\uFEFF${lines.join('\n')}\n`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="libro-iva-ventas-${range.preset}.csv"`,
    },
  });
}
