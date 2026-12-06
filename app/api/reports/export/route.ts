import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { connection, NextResponse } from 'next/server';
import { withTenant } from '@/db';
import { expenses, products, saleItems, sales, stockMovements, users } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';
import { resolveDateRange } from '@/lib/date-range';
import { hasPermission } from '@/lib/permissions';

function esc(value: string | number | null | undefined) {
  const str = value === null || value === undefined ? '' : String(value);
  return /[",\n\r;]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

function toCsv(headers: string[], rows: Array<Array<string | number | null | undefined>>) {
  return `\uFEFF${[headers.join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n')}\n`;
}

export async function GET(request: Request) {
  await connection();
  const ctx = await getAuthContext();
  if (!ctx || !ctx.tenantId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }
  if (!hasPermission(ctx.role, 'reports:view')) {
    return NextResponse.json({ error: 'Sin permisos para exportar reportes' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const type = searchParams.get('type') ?? 'sales';
  const range = resolveDateRange(
    {
      range: searchParams.get('range') ?? undefined,
      from: searchParams.get('from') ?? undefined,
      to: searchParams.get('to') ?? undefined,
    },
    ctx.timezone,
    '30d',
  );
  const tenantId = ctx.tenantId;
  const tz = ctx.timezone;

  if (type === 'sales') {
    const conds = [eq(sales.tenantId, tenantId)];
    if (range.fromDate) conds.push(gte(sales.soldAt, range.fromDate));
    if (range.toDate) conds.push(lte(sales.soldAt, range.toDate));

    const rows = await withTenant(tenantId, (tx) =>
      tx
        .select({
          number: sales.number,
          soldAt: sales.soldAt,
          status: sales.status,
          subtotalCents: sales.subtotalCents,
          discountCents: sales.discountCents,
          totalCents: sales.totalCents,
          cashierName: users.name,
          cashierEmail: users.email,
        })
        .from(sales)
        .innerJoin(users, eq(sales.userId, users.id))
        .where(and(...conds))
        .orderBy(desc(sales.soldAt))
        .limit(5000),
    );

    const csv = toCsv(
      ['numero', 'fecha_hora', 'estado', 'cajero', 'subtotal', 'descuento', 'total'],
      rows.map((r) => [
        r.number,
        r.soldAt.toLocaleString('es-AR', { timeZone: tz }),
        r.status === 'completed' ? 'Completada' : 'Anulada',
        r.cashierName ?? r.cashierEmail,
        (r.subtotalCents / 100).toFixed(2),
        (r.discountCents / 100).toFixed(2),
        (r.totalCents / 100).toFixed(2),
      ]),
    );
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="ventas-${range.preset}.csv"`,
      },
    });
  }

  if (type === 'items') {
    const conds = [eq(sales.tenantId, tenantId), eq(sales.status, 'completed')];
    if (range.fromDate) conds.push(gte(sales.soldAt, range.fromDate));
    if (range.toDate) conds.push(lte(sales.soldAt, range.toDate));

    const rows = await withTenant(tenantId, (tx) =>
      tx
        .select({
          saleNumber: sales.number,
          soldAt: sales.soldAt,
          name: saleItems.nameSnapshot,
          quantity: saleItems.quantity,
          unitCostCents: saleItems.unitCostCents,
          unitPriceCents: saleItems.unitPriceCents,
          subtotalCents: saleItems.subtotalCents,
        })
        .from(saleItems)
        .innerJoin(sales, eq(saleItems.saleId, sales.id))
        .where(and(...conds))
        .orderBy(desc(sales.soldAt))
        .limit(10000),
    );

    const csv = toCsv(
      ['venta', 'fecha_hora', 'producto', 'cantidad', 'costo_unit', 'precio_unit', 'subtotal'],
      rows.map((r) => [
        r.saleNumber,
        r.soldAt.toLocaleString('es-AR', { timeZone: tz }),
        r.name,
        r.quantity,
        (r.unitCostCents / 100).toFixed(2),
        (r.unitPriceCents / 100).toFixed(2),
        (r.subtotalCents / 100).toFixed(2),
      ]),
    );
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="items-vendidos-${range.preset}.csv"`,
      },
    });
  }

  if (type === 'expenses') {
    const conds = [eq(expenses.tenantId, tenantId)];
    if (range.fromDate) conds.push(gte(expenses.spentAt, range.fromDate));
    if (range.toDate) conds.push(lte(expenses.spentAt, range.toDate));

    const rows = await withTenant(tenantId, (tx) =>
      tx
        .select({
          spentAt: expenses.spentAt,
          category: expenses.category,
          description: expenses.description,
          paymentMethod: expenses.paymentMethod,
          amountCents: expenses.amountCents,
          actorName: users.name,
          actorEmail: users.email,
        })
        .from(expenses)
        .leftJoin(users, eq(expenses.userId, users.id))
        .where(and(...conds))
        .orderBy(desc(expenses.spentAt))
        .limit(5000),
    );

    const csv = toCsv(
      ['fecha', 'categoria', 'descripcion', 'medio_pago', 'monto', 'usuario'],
      rows.map((r) => [
        r.spentAt.toLocaleDateString('es-AR', { timeZone: tz }),
        r.category,
        r.description,
        r.paymentMethod,
        (r.amountCents / 100).toFixed(2),
        r.actorName ?? r.actorEmail ?? 'Sistema',
      ]),
    );
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="gastos-${range.preset}.csv"`,
      },
    });
  }

  // Default: stock movements
  const conds = [eq(stockMovements.tenantId, tenantId)];
  if (range.fromDate) conds.push(gte(stockMovements.createdAt, range.fromDate));
  if (range.toDate) conds.push(lte(stockMovements.createdAt, range.toDate));

  const rows = await withTenant(tenantId, (tx) =>
    tx
      .select({
        createdAt: stockMovements.createdAt,
        productName: products.name,
        type: stockMovements.type,
        quantityDelta: stockMovements.quantityDelta,
        balanceAfter: stockMovements.balanceAfter,
        reason: stockMovements.reason,
        actorName: users.name,
        actorEmail: users.email,
      })
      .from(stockMovements)
      .leftJoin(products, eq(stockMovements.productId, products.id))
      .leftJoin(users, eq(stockMovements.userId, users.id))
      .where(and(...conds))
      .orderBy(desc(stockMovements.createdAt))
      .limit(5000),
  );

  const csv = toCsv(
    ['fecha_hora', 'producto', 'tipo', 'movimiento', 'saldo', 'motivo', 'usuario'],
    rows.map((r) => [
      r.createdAt.toLocaleString('es-AR', { timeZone: tz }),
      r.productName ?? '',
      r.type,
      r.quantityDelta,
      r.balanceAfter,
      r.reason ?? '',
      r.actorName ?? r.actorEmail ?? 'Sistema',
    ]),
  );

  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="movimientos-stock-${range.preset}.csv"`,
    },
  });
}
