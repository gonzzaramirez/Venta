import { desc, sql } from 'drizzle-orm';
import { withTenant } from '@/db';
import { cashSessions, products, saleItems, salePayments, sales } from '@/db/schema';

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
 */
export async function getSnapshot(tenantId: string): Promise<Snapshot> {
  const [today] = await withTenant(tenantId, (tx) =>
    tx
      .select({
        count: sql<number>`count(*)::int`,
        totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::int`,
      })
      .from(sales)
      .where(
        sql`${sales.tenantId} = ${tenantId} and ${sales.status} = 'completed' and ${sales.soldAt} >= date_trunc('day', now())`,
      ),
  );

  const [yesterday] = await withTenant(tenantId, (tx) =>
    tx
      .select({
        count: sql<number>`count(*)::int`,
        totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::int`,
      })
      .from(sales)
      .where(
        sql`${sales.tenantId} = ${tenantId} and ${sales.status} = 'completed'
            and ${sales.soldAt} >= date_trunc('day', now()) - interval '1 day'
            and ${sales.soldAt} < date_trunc('day', now())`,
      ),
  );

  const byDay = await withTenant(tenantId, (tx) =>
    tx
      .select({
        day: sql<string>`to_char(${sales.soldAt}, 'YYYY-MM-DD')`,
        totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::int`,
        count: sql<number>`count(*)::int`,
      })
      .from(sales)
      .where(
        sql`${sales.tenantId} = ${tenantId} and ${sales.status} = 'completed'
            and ${sales.soldAt} >= date_trunc('day', now()) - interval '13 days'`,
      )
      .groupBy(sql`to_char(${sales.soldAt}, 'YYYY-MM-DD')`),
  );

  const lowStock = await withTenant(tenantId, (tx) =>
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
  );

  const [session] = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: cashSessions.id,
        openedAt: cashSessions.openedAt,
        openingCents: cashSessions.openingAmountCents,
      })
      .from(cashSessions)
      .where(sql`${cashSessions.tenantId} = ${tenantId} and ${cashSessions.closedAt} is null`)
      .orderBy(desc(cashSessions.openedAt))
      .limit(1),
  );

  const sessionByMethod = session
    ? await withTenant(tenantId, (tx) =>
        tx
          .select({
            method: salePayments.method,
            count: sql<number>`count(distinct ${salePayments.saleId})::int`,
            totalCents: sql<number>`coalesce(sum(${salePayments.amountCents}), 0)::int`,
          })
          .from(salePayments)
          .where(
            sql`${salePayments.tenantId} = ${tenantId} and ${salePayments.paidAt} >= ${session.openedAt}`,
          )
          .groupBy(salePayments.method),
      )
    : [];

  const [bestHour] = await withTenant(tenantId, (tx) =>
    tx
      .select({
        hour: sql<number>`extract(hour from ${sales.soldAt})::int`,
        totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::int`,
      })
      .from(sales)
      .where(sql`${sales.tenantId} = ${tenantId} and ${sales.status} = 'completed'`)
      .groupBy(sql`extract(hour from ${sales.soldAt})`)
      .orderBy(sql`2 desc`)
      .limit(1),
  );

  const [topProduct] = await withTenant(tenantId, (tx) =>
    tx
      .select({
        name: saleItems.nameSnapshot,
        units: sql<number>`coalesce(sum(${saleItems.quantity}), 0)::int`,
      })
      .from(saleItems)
      .where(
        sql`${saleItems.tenantId} = ${tenantId} and ${saleItems.createdAt} >= now() - interval '7 days'`,
      )
      .groupBy(saleItems.nameSnapshot)
      .orderBy(sql`2 desc`)
      .limit(1),
  );

  const [slowProduct] = await withTenant(tenantId, (tx) =>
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
              select 1 from ${saleItems} si
              where si.product_id = ${products.id} and si.created_at >= now() - interval '14 days'
            )`,
      )
      .orderBy(sql`${products.stockQuantity} desc`)
      .limit(1),
  );

  const cashCents =
    sessionByMethod.find((row) => row.method === 'cash')?.totalCents ?? 0;

  const totalsByDay = new Map(byDay.map((row) => [row.day, row]));
  const todayKey = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
  const anchor = new Date(`${todayKey}T00:00:00`);
  const last14 = Array.from({ length: 14 }, (_, index) => {
    const day = new Date(anchor);
    day.setDate(day.getDate() - (13 - index));
    const key = day.toLocaleDateString('en-CA');
    const row = totalsByDay.get(key);
    return { date: key, value: row?.totalCents ?? 0, count: row?.count ?? 0 };
  });

  const count = today?.count ?? 0;
  const totalCents = today?.totalCents ?? 0;

  return {
    today: { count, totalCents, ticketCents: count > 0 ? Math.round(totalCents / count) : 0 },
    yesterday: { count: yesterday?.count ?? 0, totalCents: yesterday?.totalCents ?? 0 },
    last14,
    lowStock,
    session: session ? { ...session, openedAt: new Date(session.openedAt) } : null,
    sessionByMethod: [...sessionByMethod].sort(
      (a, b) => METHOD_ORDER.indexOf(a.method) - METHOD_ORDER.indexOf(b.method),
    ),
    cashExpectedCents: (session?.openingCents ?? 0) + cashCents,
    bestHour: bestHour ? { hour: bestHour.hour, totalCents: bestHour.totalCents } : null,
    topProduct: topProduct ? { name: topProduct.name, units: topProduct.units } : null,
    slowProduct: slowProduct ? { name: slowProduct.name, stock: slowProduct.stock } : null,
  };
}

/** Datos mínimos para el shell: estado de caja y cuántos productos reponer. */
export async function getShellStatus(tenantId: string) {
  const [session] = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: cashSessions.id,
        openedAt: cashSessions.openedAt,
        openingCents: cashSessions.openingAmountCents,
      })
      .from(cashSessions)
      .where(sql`${cashSessions.tenantId} = ${tenantId} and ${cashSessions.closedAt} is null`)
      .orderBy(desc(cashSessions.openedAt))
      .limit(1),
  );

  const [cashToday] = session
    ? await withTenant(tenantId, (tx) =>
        tx
          .select({ totalCents: sql<number>`coalesce(sum(${salePayments.amountCents}), 0)::int` })
          .from(salePayments)
          .where(
            sql`${salePayments.tenantId} = ${tenantId} and ${salePayments.method} = 'cash'
                and ${salePayments.paidAt} >= ${session.openedAt}`,
          ),
      )
    : [{ totalCents: 0 }];

  const [low] = await withTenant(tenantId, (tx) =>
    tx
      .select({ count: sql<number>`count(*)::int` })
      .from(products)
      .where(
        sql`${products.tenantId} = ${tenantId} and ${products.active} = true and ${products.trackStock} = true
            and ${products.stockQuantity} <= ${products.minStockQuantity}`,
      ),
  );

  return {
    cash: {
      open: Boolean(session),
      expectedCents: (session?.openingCents ?? 0) + (cashToday?.totalCents ?? 0),
    },
    lowStockCount: low?.count ?? 0,
  };
}

export type Insight = {
  tone: 'warn' | 'info' | 'ok';
  title: string;
  detail: string;
  href?: string;
};

/** Sugerencias determinísticas: sin IA, sin costo, siempre con un dato detrás. */
export function buildInsights(snapshot: Snapshot): Insight[] {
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
    const pct = Math.round((top.totalCents / total) * 100);
    const label = methodHuman(top.method);
    if (pct >= 45) {
      insights.push({
        tone: 'info',
        title: `${pct}% de la caja de hoy fue ${label}`,
        detail:
          top.method === 'cash'
            ? `Tené cambio: el efectivo esperado es ${formatMoney(cashExpectedCents)}.`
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

