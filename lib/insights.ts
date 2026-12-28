import { eq, sql } from 'drizzle-orm';
import { withTenant } from '@/db';
import { products, saleItems, sales } from '@/db/schema';
import { getOpenSessionOverview } from '@/lib/cash';
import { argentinaDateKey, shiftDateKey } from '@/lib/format';
import {
  DEFAULT_TIMEZONE,
  normalizeTimezone,
  tenantDayStartSql,
  tenantLocalDateSql,
  tenantLocalHourSql,
} from '@/lib/timezone';

export type DayPoint = { date: string; value: number; count: number };

export type Snapshot = {
  today: { count: number; totalCents: number; ticketCents: number };
  yesterday: { count: number; totalCents: number };
  last14: DayPoint[];
  lowStock: Array<{ id: string; name: string; stock: number; min: number }>;
  session: { id: string; openedAt: Date; openingCents: number } | null;
  sessionByMethod: Array<{ method: string; count: number; totalCents: number }>;
  cashExpectedCents: number;
  bestHour: { hour: number; totalCents: number } | null;
  topProduct: { name: string; units: number } | null;
  slowProduct: { name: string; stock: number } | null;
};

const METHOD_ORDER = ['cash', 'mercadopago', 'debit', 'credit', 'transfer', 'other'];

/**
 * Foto del negocio para hoy: ventas, comparación con ayer, serie de 14 días,
 * reposición, estado de caja y datos para las sugerencias automáticas.
 * Todas las franjas de día/hora se calculan en la zona horaria del comercio (ART por defecto).
 */
export async function getSnapshot(
  tenantId: string,
  timezone: string = DEFAULT_TIMEZONE,
): Promise<Snapshot> {
  const tz = normalizeTimezone(timezone);
  const dayStart = tenantDayStartSql(tz);
  const dayExpr = tenantLocalDateSql(sales.soldAt, tz);
  const hourExpr = tenantLocalHourSql(sales.soldAt, tz);

  const [todayRows, yesterdayRows, byDayRows, lowStock, overview, bestHourList, topProductList, slowProductList] =
    await Promise.all([
      withTenant(tenantId, (tx) =>
        tx
          .select({
            count: sql<number>`count(*)::int`,
            totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::float`,
          })
          .from(sales)
          .where(
            sql`${sales.tenantId} = ${tenantId} and ${sales.status} = 'completed' and ${sales.soldAt} >= ${dayStart}`,
          ),
      ),
      withTenant(tenantId, (tx) =>
        tx
          .select({
            count: sql<number>`count(*)::int`,
            totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::float`,
          })
          .from(sales)
          .where(
            sql`${sales.tenantId} = ${tenantId} and ${sales.status} = 'completed'
                and ${sales.soldAt} >= ${dayStart} - interval '1 day'
                and ${sales.soldAt} < ${dayStart}`,
          ),
      ),
      withTenant(tenantId, (tx) =>
        tx
          .select({
            day: dayExpr,
            totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::float`,
            count: sql<number>`count(*)::int`,
          })
          .from(sales)
          .where(
            sql`${sales.tenantId} = ${tenantId} and ${sales.status} = 'completed'
                and ${sales.soldAt} >= ${dayStart} - interval '13 days'`,
          )
          .groupBy(dayExpr),
      ),
      withTenant(tenantId, (tx) =>
        tx
          .select({
            id: products.id,
            name: products.name,
            stock: sql<number>`${products.stockQuantity}::float`,
            min: sql<number>`${products.minStockQuantity}::float`,
          })
          .from(products)
          .where(
            sql`${products.tenantId} = ${tenantId} and ${products.active} = true and ${products.trackStock} = true
                and ${products.stockQuantity} <= ${products.minStockQuantity}`,
          )
          .orderBy(sql`${products.stockQuantity} asc`)
          .limit(6),
      ),
      getOpenSessionOverview(tenantId),
      withTenant(tenantId, (tx) =>
        tx
          .select({
            hour: hourExpr,
            totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::float`,
          })
          .from(sales)
          .where(sql`${sales.tenantId} = ${tenantId} and ${sales.status} = 'completed'`)
          .groupBy(hourExpr)
          .orderBy(sql`sum(${sales.totalCents}) desc`)
          .limit(1),
      ),
    withTenant(tenantId, (tx) =>
      tx
        .select({
          name: saleItems.nameSnapshot,
          units: sql<number>`coalesce(sum(${saleItems.quantity}), 0)::float`,
        })
        .from(saleItems)
        .innerJoin(sales, eq(saleItems.saleId, sales.id))
        .where(
          sql`${sales.tenantId} = ${tenantId} and ${sales.status} = 'completed'
              and ${saleItems.createdAt} >= now() - interval '7 days'`,
        )
        .groupBy(saleItems.nameSnapshot)
        .orderBy(sql`2 desc`)
        .limit(1),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({
          name: products.name,
          stock: sql<number>`${products.stockQuantity}::float`,
        })
        .from(products)
        .where(
          sql`${products.tenantId} = ${tenantId} and ${products.active} = true and ${products.trackStock} = true
              and ${products.stockQuantity} > ${products.minStockQuantity}
              and not exists (
                select 1 from ${saleItems} si inner join ${sales} s on s.id = si.sale_id
                where si.product_id = ${products.id} and s.status = 'completed'
                  and si.created_at >= now() - interval '14 days'
              )`,
        )
        .orderBy(sql`${products.stockQuantity} desc`)
        .limit(1),
    ),
  ]);

  const todayRow = todayRows[0];
  const yesterdayRow = yesterdayRows[0];
  const bestHour = bestHourList[0];
  const topProduct = topProductList[0];
  const slowProduct = slowProductList[0];

  const sessionByMethod = overview.byMethod.map((row) => ({
    method: row.method,
    count: row.count,
    totalCents: row.totalCents,
  }));

  const totalsByDay = new Map(byDayRows.map((row) => [row.day, row]));
  const todayKey = argentinaDateKey(new Date(), tz);
  const last14 = Array.from({ length: 14 }, (_, index) => {
    const key = shiftDateKey(todayKey, -(13 - index));
    const row = totalsByDay.get(key);
    return { date: key, value: Number(row?.totalCents ?? 0), count: Number(row?.count ?? 0) };
  });

  const count = Number(todayRow?.count ?? 0);
  const totalCents = Number(todayRow?.totalCents ?? 0);

  return {
    today: { count, totalCents, ticketCents: count > 0 ? Math.round(totalCents / count) : 0 },
    yesterday: {
      count: Number(yesterdayRow?.count ?? 0),
      totalCents: Number(yesterdayRow?.totalCents ?? 0),
    },
    last14,
    lowStock,
    session: overview.session
      ? { id: overview.session.id, openedAt: overview.session.openedAt, openingCents: overview.session.openingAmountCents }
      : null,
    sessionByMethod: [...sessionByMethod].sort(
      (a, b) => METHOD_ORDER.indexOf(a.method) - METHOD_ORDER.indexOf(b.method),
    ),
    cashExpectedCents: overview.summary?.expectedCashCents ?? 0,
    bestHour: bestHour ? { hour: bestHour.hour, totalCents: Number(bestHour.totalCents) } : null,
    topProduct: topProduct ? { name: topProduct.name, units: Number(topProduct.units) } : null,
    slowProduct: slowProduct ? { name: slowProduct.name, stock: slowProduct.stock } : null,
  };
}

/** Datos mínimos para el shell: estado de caja y cuántos productos reponer. */
export async function getShellStatus(tenantId: string) {
  const [overview, lowRows] = await Promise.all([
    getOpenSessionOverview(tenantId),
    withTenant(tenantId, (tx) =>
      tx
        .select({ count: sql<number>`count(*)::int` })
        .from(products)
        .where(
          sql`${products.tenantId} = ${tenantId} and ${products.active} = true and ${products.trackStock} = true
              and ${products.stockQuantity} <= ${products.minStockQuantity}`,
        ),
    ),
  ]);

  return {
    cash: {
      open: Boolean(overview.session),
      expectedCents: overview.summary?.expectedCashCents ?? 0,
    },
    lowStockCount: lowRows[0]?.count ?? 0,
  };
}

export type Insight = {
  tone: 'warn' | 'info' | 'ok';
  title: string;
  detail: string;
  href?: string;
};

/** Sugerencias determinísticas: sin IA, sin costo, siempre con un dato detrás. */
export function buildInsights(
  snapshot: Snapshot,
  options: { canViewCashExpected?: boolean } = {},
): Insight[] {
  const insights: Insight[] = [];
  const { today, yesterday, lowStock, sessionByMethod, cashExpectedCents, bestHour, topProduct, slowProduct } =
    snapshot;

  if (lowStock.length > 0) {
    const first = lowStock[0];
    insights.push({
      tone: 'warn',
      title: `${lowStock.length} ${lowStock.length === 1 ? 'producto necesita' : 'productos necesitan'} reposición`,
      detail: `Empezá por ${first.name}: quedan ${formatUnits(first.stock)} y el mínimo es ${formatUnits(first.min)}.`,
      href: '/productos',
    });
  }

  if (yesterday.totalCents > 0 && today.count > 0) {
    const diff = Math.round(((today.totalCents - yesterday.totalCents) / yesterday.totalCents) * 100);
    if (Math.abs(diff) >= 8) {
      insights.push({
        tone: diff > 0 ? 'ok' : 'info',
        title: diff > 0 ? `Hoy vas ${diff}% arriba de ayer` : `Hoy vas ${Math.abs(diff)}% abajo de ayer`,
        detail:
          diff > 0
            ? 'Buen momento para chequear que no falte stock de lo que más sale.'
            : `Ayer vendiste ${formatMoney(yesterday.totalCents)}. Si la tarde viene floja, empujá los productos de margen.`,
      });
    }
  }

  if (sessionByMethod.length > 1) {
    const total = sessionByMethod.reduce((sum, row) => sum + row.totalCents, 0);
    const top = [...sessionByMethod].sort((a, b) => b.totalCents - a.totalCents)[0];
    const pct = total > 0 ? Math.round((top.totalCents / total) * 100) : 0;
    const label = methodHuman(top.method);
    if (pct >= 45) {
      insights.push({
        tone: 'info',
        title: `${pct}% de la caja de hoy fue ${label}`,
        detail:
          top.method === 'cash'
            ? options.canViewCashExpected === false
              ? 'Tené cambio suficiente en el cajón para el resto del turno.'
              : `Tené cambio: el efectivo esperado es ${formatMoney(cashExpectedCents)}.`
            : `Cobraste ${formatMoney(top.totalCents)} sin tocar efectivo. Buen momento para un retiro parcial.`,
      });
    }
  }

  if (bestHour) {
    insights.push({
      tone: 'info',
      title: `Tu mejor hora histórica es ${String(bestHour.hour).padStart(2, '0')}:00`,
      detail: `Ahí facturaste ${formatMoney(bestHour.totalCents)} en total. Abrí la caja y reponé antes de ese horario.`,
    });
  }

  if (topProduct) {
    insights.push({
      tone: 'ok',
      title: `${topProduct.name} es lo que más salió esta semana`,
      detail: `${formatUnits(topProduct.units)} unidades. Si lo tenés en venta rápida, queda a un toque en el mostrador.`,
      href: '/productos',
    });
  }

  if (slowProduct) {
    insights.push({
      tone: 'warn',
      title: `${slowProduct.name} no se vendió en 14 días`,
      detail: `Tenés ${formatUnits(slowProduct.stock)} en stock. Probá con una promo o dejalo de reponer.`,
      href: '/reportes',
    });
  }

  return insights.slice(0, 4);
}

function methodHuman(method: string) {
  return (
    {
      cash: 'efectivo',
      debit: 'débito',
      credit: 'crédito',
      transfer: 'transferencia',
      mercadopago: 'Mercado Pago',
      other: 'otros medios',
    }[method] ?? method
  );
}

function formatMoney(cents: number) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

function formatUnits(value: number) {
  return new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(value);
}
