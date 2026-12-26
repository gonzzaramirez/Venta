import { desc, eq, sql } from 'drizzle-orm';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { Activity, ArrowLeftRight, Package, ShoppingCart } from 'lucide-react';
import Image from 'next/image';
import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { withTenant } from '@/db';
import { auditLog, products, stockMovements, users } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';
import {
  argentinaDateKey,
  formatARS,
  formatDateTimeFull,
  formatDayLabel,
  formatNumber,
  formatTime,
} from '@/lib/format';
import { tenantDayStartSql } from '@/lib/timezone';
import { cn } from '@/lib/utils';

export const instant = false;

type Entry = {
  id: string;
  at: Date;
  kind: 'sale' | 'catalog' | 'stock' | 'cash';
  title: string;
  detail: string;
  amount?: string;
  actor: string;
  imageUrl?: string | null;
  href?: string;
};

const FILTERS = {
  todo: 'Todo',
  ventas: 'Ventas',
  caja: 'Caja',
  catalogo: 'Catálogo',
  stock: 'Stock',
} as const;

type FilterKey = keyof typeof FILTERS;

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ tipo?: string }>;
}) {
  await connection();
  const { tipo } = await searchParams;
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;
  const filter: FilterKey = tipo && tipo in FILTERS ? (tipo as FilterKey) : 'todo';

  const auditRows = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: auditLog.id,
        action: auditLog.action,
        entity: auditLog.entity,
        metadata: auditLog.metadata,
        createdAt: auditLog.createdAt,
        actor: sql<string>`coalesce(${users.name}, ${users.email}, 'Sistema')`,
        imageUrl: products.imageUrl,
      })
      .from(auditLog)
      .leftJoin(users, eq(users.id, auditLog.userId))
      .leftJoin(products, sql`${products.id}::text = ${auditLog.entityId}`)
      .where(sql`${auditLog.tenantId} = ${tenantId}`)
      .orderBy(desc(auditLog.createdAt))
      .limit(120),
  );

  const stockRows = await withTenant(tenantId, (tx) =>
    tx
      .select({
        id: stockMovements.id,
        type: stockMovements.type,
        delta: stockMovements.quantityDelta,
        balance: stockMovements.balanceAfter,
        reason: stockMovements.reason,
        createdAt: stockMovements.createdAt,
        productName: products.name,
        imageUrl: products.imageUrl,
        actor: sql<string>`coalesce(${users.name}, ${users.email}, 'Sistema')`,
      })
      .from(stockMovements)
      .innerJoin(products, eq(products.id, stockMovements.productId))
      .leftJoin(users, eq(users.id, stockMovements.userId))
      .where(sql`${stockMovements.tenantId} = ${tenantId}`)
      .orderBy(desc(stockMovements.createdAt))
      .limit(80),
  );

  const dayStart = tenantDayStartSql(ctx.timezone);
  const [stats] = await withTenant(tenantId, (tx) =>
    tx
      .select({
        salesToday: sql<number>`count(*) filter (where ${auditLog.action} = 'sale.created' and ${auditLog.createdAt} >= ${dayStart})::int`,
        catalogToday: sql<number>`count(*) filter (where ${auditLog.entity} in ('product','category') and ${auditLog.createdAt} >= ${dayStart})::int`,
        total: sql<number>`count(*)::int`,
      })
      .from(auditLog)
      .where(sql`${auditLog.tenantId} = ${tenantId}`),
  );

  const entries: Entry[] = [];

  for (const row of auditRows) {
    const meta = (row.metadata ?? {}) as Record<string, unknown>;
    if (row.action === 'sale.created') {
      const items = Array.isArray(meta.items) ? (meta.items as Array<{ name?: string; quantity?: number }>) : [];
      const itemCount = Number(meta.itemCount ?? items.length);
      entries.push({
        id: row.id,
        at: new Date(row.createdAt),
        kind: 'sale',
        title: `Venta #${String(meta.number ?? '')} cobrada`,
        detail: `${itemCount} ${itemCount === 1 ? 'ítem' : 'ítems'}${
          items.length > 0 ? ` · ${items.slice(0, 2).map((item) => item.name).filter(Boolean).join(', ')}` : ''
        }`,
        amount: typeof meta.totalCents === 'number' ? formatARS(meta.totalCents) : undefined,
        actor: row.actor,
        imageUrl: null,
        href: '/ventas/historial',
      });
      continue;
    }
    if (row.action === 'sale.cancelled') {
      entries.push({
        id: row.id,
        at: new Date(row.createdAt),
        kind: 'sale',
        title: `Venta #${String(meta.number ?? '')} anulada`,
        detail: typeof meta.reason === 'string' ? meta.reason : 'Venta anulada',
        amount: typeof meta.totalCents === 'number' ? `-${formatARS(meta.totalCents)}` : undefined,
        actor: row.actor,
        href: '/ventas/historial',
      });
      continue;
    }
    if (row.action === 'cash.movement_created') {
      const isOut = meta.type === 'out';
      entries.push({
        id: row.id,
        at: new Date(row.createdAt),
        kind: 'cash',
        title: isOut ? 'Retiro de efectivo de caja' : 'Ingreso de efectivo a caja',
        detail: typeof meta.reason === 'string' ? meta.reason : 'Movimiento manual de caja',
        amount:
          typeof meta.amountCents === 'number'
            ? `${isOut ? '-' : '+'}${formatARS(meta.amountCents)}`
            : undefined,
        actor: row.actor,
        href: '/caja',
      });
      continue;
    }
    if (row.entity === 'product' || row.entity === 'category') {
      entries.push({
        id: row.id,
        at: new Date(row.createdAt),
        kind: 'catalog',
        title: catalogTitle(row.action, row.entity),
        detail: typeof meta.name === 'string' ? meta.name : 'Cambio de catálogo',
      imageUrl: row.imageUrl,
        actor: row.actor,
        href: '/productos',
      });
    }
  }

  for (const row of stockRows) {
    const delta = Number(row.delta);
    entries.push({
      id: row.id,
      at: new Date(row.createdAt),
      kind: 'stock',
      title:
        row.type === 'sale'
          ? `Stock descontado · ${row.productName}`
          : row.type === 'purchase'
            ? `Ingreso de stock · ${row.productName}`
            : `Ajuste de stock · ${row.productName}`,
      detail: `${delta > 0 ? '+' : ''}${formatNumber(delta)} · queda ${formatNumber(Number(row.balance))}${
        row.reason ? ` · ${row.reason}` : ''
      }`,
      actor: row.actor,
      imageUrl: row.imageUrl,
    });
  }

  entries.sort((a, b) => b.at.getTime() - a.at.getTime());
  const visible = entries.filter((entry) => {
    if (filter === 'todo') return true;
    if (filter === 'ventas') return entry.kind === 'sale';
    if (filter === 'caja') return entry.kind === 'cash';
    if (filter === 'catalogo') return entry.kind === 'catalog';
    return entry.kind === 'stock';
  });

  const grouped = new Map<string, { label: string; items: Entry[] }>();
  for (const entry of visible) {
    const key = argentinaDateKey(entry.at, ctx.timezone);
    const group = grouped.get(key) ?? { label: formatDayLabel(entry.at, ctx.timezone), items: [] };
    group.items.push(entry);
    grouped.set(key, group);
  }

  return (
    <div className="mx-auto max-w-[1000px]">
      <PageHeader
        description="Quién vendió, quién tocó el catálogo y cómo se movió el stock. Todo con hora y responsable."
        meta={
          <div className="flex items-center gap-1 rounded-full bg-muted p-0.5">
            {(Object.keys(FILTERS) as FilterKey[]).map((key) => (
              <Link
                className={cn(
                  'rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors',
                  filter === key
                    ? 'bg-card text-ink shadow-[0_1px_2px_rgba(15,29,7,0.08)]'
                    : 'text-muted-foreground hover:text-ink',
                )}
                href={`/actividad?tipo=${key}`}
                key={key}
              >
                {FILTERS[key]}
              </Link>
            ))}
          </div>
        }
        title="Actividad"
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <Stat label="Ventas hoy" value={String(stats?.salesToday ?? 0)} />
        <Stat label="Cambios de catálogo hoy" value={String(stats?.catalogToday ?? 0)} />
        <Stat label="Eventos registrados" value={String(stats?.total ?? 0)} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Línea de tiempo</CardTitle>
          <CardDescription>
            Los últimos {visible.length} movimientos, del más nuevo al más viejo.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {grouped.size === 0 ? (
            <div className="flex flex-col items-center gap-1.5 rounded-xl border border-dashed border-line bg-muted/25 px-4 py-12 text-center">
              <Activity className="size-4 text-muted-foreground" />
              <p className="text-[13px] font-medium text-foreground">Todavía no hay movimientos</p>
              <p className="max-w-xs text-[12.5px] text-muted-foreground">
                Vendé algo o cargá un producto y aparecen acá con su responsable.
              </p>
            </div>
          ) : (
            [...grouped.entries()].map(([day, group]) => (
              <div key={day}>
                <div className="mb-2 flex items-center gap-2">
                  <span className="text-[11.5px] font-semibold text-ink">{group.label}</span>
                  <span className="h-px flex-1 bg-line" />
                  <span className="text-[11px] text-muted-foreground">{group.items.length} eventos</span>
                </div>
                <ul className="space-y-1">
                  {group.items.map((entry) => (
                    <li className="flex items-start gap-2.5 rounded-lg px-1.5 py-1.5 hover:bg-muted/40" key={entry.id}>
                      {entry.imageUrl ? (
                        <Image
                          alt=""
                          className="mt-0.5 size-6 shrink-0 rounded-md object-cover"
                          height={24}
                          src={entry.imageUrl}
                          unoptimized
                          width={24}
                        />
                      ) : (
                        <span
                          className={cn(
                            'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md',
                            entry.kind === 'sale' && 'bg-ok-soft text-forest-ink',
                            entry.kind === 'catalog' && 'bg-[#e8f1fb] text-[#175a96]',
                            entry.kind === 'cash' && 'bg-[#e8f1fb] text-[#175a96]',
                            entry.kind === 'stock' && 'bg-warn-soft text-warn',
                          )}
                        >
                          {entry.kind === 'sale' ? (
                            <ShoppingCart className="size-3" />
                          ) : entry.kind === 'catalog' ? (
                            <Package className="size-3" />
                          ) : (
                            <ArrowLeftRight className="size-3" />
                          )}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <p className="text-[12.5px] font-medium text-ink">{entry.title}</p>
                          {entry.amount ? (
                            <span className="nums text-[12.5px] font-semibold text-ink">{entry.amount}</span>
                          ) : null}
                        </div>
                        <p className="truncate text-[12px] text-muted-foreground">{entry.detail}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="nums text-[11px] text-muted-foreground">{formatTime(entry.at)}</p>
                        <p className="max-w-28 truncate text-[11px] text-muted-foreground/80">{entry.actor}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <p className="mt-3 text-[11.5px] text-muted-foreground">
        Última actividad registrada: {auditRows[0] ? formatDateTimeFull(auditRows[0].createdAt) : '—'}
      </p>
    </div>
  );
}

function catalogTitle(action: string, entity: string) {
  const object = entity === 'category' ? 'categoría' : 'producto';
  if (action.includes('create')) return `Alta de ${object}`;
  if (action.includes('update')) return `Edición de ${object}`;
  if (action.includes('delete') || action.includes('archive')) return `Baja de ${object}`;
  return `Cambio en ${object}`;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-card px-4 py-3.5 ring-1 ring-line">
      <p className="text-[11.5px] font-medium text-muted-foreground">{label}</p>
      <p className="nums display mt-1 text-[24px] leading-none font-semibold text-ink">{value}</p>
    </div>
  );
}

