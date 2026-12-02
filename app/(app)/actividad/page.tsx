import { and, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { connection } from 'next/server';
import { Download } from 'lucide-react';
import { DateRangeFilter } from '@/components/analytics/date-range-filter';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { withTenant } from '@/db';
import { auditLog, products, saleItems, sales, stockMovements, users } from '@/db/schema';
import { requirePageContext } from '@/lib/auth-context';
import { resolveDateRange } from '@/lib/date-range';
import { formatARS, formatNumber } from '@/lib/format';
import { tenantDayStartSql } from '@/lib/timezone';

export const instant = false;

const METHOD_LABELS: Record<string, string> = {
  cash: 'Efectivo',
  debit: 'Débito',
  credit: 'Crédito',
  transfer: 'Transferencia',
  mercadopago: 'Mercado Pago',
  other: 'Otro',
};

const ENTITY_LABELS: Record<string, string> = {
  product: 'Producto',
  category: 'Categoría',
};

type BadgeVariant = 'default' | 'secondary' | 'outline' | 'destructive';

const ACTION_LABELS: Record<string, { label: string; variant: BadgeVariant }> = {
  'product.created': { label: 'Producto creado', variant: 'secondary' },
  'product.updated': { label: 'Producto editado', variant: 'outline' },
  'product.stock_adjusted': { label: 'Stock ajustado', variant: 'default' },
  'product.deactivated': { label: 'Producto dado de baja', variant: 'destructive' },
  'category.created': { label: 'Categoría creada', variant: 'secondary' },
  'category.renamed': { label: 'Categoría renombrada', variant: 'outline' },
  'category.deactivated': { label: 'Categoría dada de baja', variant: 'destructive' },
};

const MOVEMENT_LABELS: Record<string, { label: string; variant: BadgeVariant }> = {
  sale: { label: 'Venta', variant: 'secondary' },
  adjustment: { label: 'Ajuste', variant: 'outline' },
  purchase: { label: 'Compra', variant: 'default' },
};

type Meta = Record<string, unknown> | null;

function asMeta(value: unknown): Meta {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function metaString(meta: Meta, key: string) {
  const value = meta?.[key];
  return typeof value === 'string' ? value : null;
}

function metaNumber(meta: Meta, key: string) {
  const value = meta?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function formatDelta(value: number) {
  return `${value > 0 ? '+' : ''}${formatNumber(value)}`;
}

function auditDetails(meta: Meta) {
  if (!meta) return null;
  const parts: string[] = [];

  const delta = metaNumber(meta, 'delta');
  if (delta !== null) parts.push(`Movimiento: ${formatDelta(delta)}`);

  const balance = metaNumber(meta, 'balance');
  if (balance !== null) parts.push(`Stock final: ${formatNumber(balance)}`);

  const stock = metaNumber(meta, 'stock');
  if (stock !== null) parts.push(`Stock inicial: ${formatNumber(stock)}`);

  const reason = metaString(meta, 'reason');
  if (reason) parts.push(`Motivo: ${reason}`);

  const previousName = metaString(meta, 'previousName');
  if (previousName) parts.push(`Antes: ${previousName}`);

  if (Array.isArray(meta.changed)) {
    const changed = meta.changed.filter((item) => typeof item === 'string');
    parts.push(changed.length > 0 ? `Campos: ${changed.join(', ')}` : 'Sin cambios de campos');
  }

  return parts.length > 0 ? parts.join(' · ') : null;
}

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  await connection();
  const [params, ctx] = await Promise.all([searchParams, requirePageContext('activity:view')]);
  const tenantId = ctx.tenantId;
  const dayStart = tenantDayStartSql(ctx.timezone);
  const range = resolveDateRange(params, ctx.timezone, '30d');

  const auditRangeConds = [eq(auditLog.tenantId, tenantId)];
  if (range.fromDate) auditRangeConds.push(gte(auditLog.createdAt, range.fromDate));
  if (range.toDate) auditRangeConds.push(lte(auditLog.createdAt, range.toDate));

  const movementRangeConds = [eq(stockMovements.tenantId, tenantId)];
  if (range.fromDate) movementRangeConds.push(gte(stockMovements.createdAt, range.fromDate));
  if (range.toDate) movementRangeConds.push(lte(stockMovements.createdAt, range.toDate));

  const [[today], [unitsToday], [catalogAudit], saleAudit, catalogEntries, movements] =
    await Promise.all([
      withTenant(tenantId, (tx) =>
        tx
          .select({
            count: sql<number>`count(*)::int`,
            totalCents: sql<number>`coalesce(sum(${sales.totalCents}), 0)::int`,
          })
          .from(sales)
          .where(
            and(
              eq(sales.tenantId, tenantId),
              eq(sales.status, 'completed'),
              gte(sales.soldAt, dayStart),
            ),
          ),
      ),
      withTenant(tenantId, (tx) =>
        tx
          .select({
            units: sql<number>`coalesce(sum(${saleItems.quantity}), 0)::float8`,
          })
          .from(saleItems)
          .innerJoin(sales, eq(sales.id, saleItems.saleId))
          .where(
            and(
              eq(sales.tenantId, tenantId),
              eq(sales.status, 'completed'),
              gte(sales.soldAt, dayStart),
            ),
          ),
      ),
      withTenant(tenantId, (tx) =>
        tx
          .select({
            created: sql<number>`(count(*) filter (where ${auditLog.action} = 'product.created'))::int`,
            adjusted: sql<number>`(count(*) filter (where ${auditLog.action} = 'product.stock_adjusted'))::int`,
          })
          .from(auditLog)
          .where(and(...auditRangeConds)),
      ),
      withTenant(tenantId, (tx) =>
        tx
          .select({
            id: auditLog.id,
            metadata: auditLog.metadata,
            createdAt: auditLog.createdAt,
            actorName: users.name,
            actorEmail: users.email,
          })
          .from(auditLog)
          .leftJoin(users, eq(users.id, auditLog.userId))
          .where(and(...auditRangeConds, eq(auditLog.action, 'sale.created')))
          .orderBy(desc(auditLog.createdAt))
          .limit(50),
      ),
      withTenant(tenantId, (tx) =>
        tx
          .select({
            id: auditLog.id,
            action: auditLog.action,
            entity: auditLog.entity,
            entityId: auditLog.entityId,
            metadata: auditLog.metadata,
            createdAt: auditLog.createdAt,
            actorName: users.name,
            actorEmail: users.email,
          })
          .from(auditLog)
          .leftJoin(users, eq(users.id, auditLog.userId))
          .where(and(...auditRangeConds, inArray(auditLog.entity, ['product', 'category'])))
          .orderBy(desc(auditLog.createdAt))
          .limit(50),
      ),
      withTenant(tenantId, (tx) =>
        tx
          .select({
            id: stockMovements.id,
            type: stockMovements.type,
            quantityDelta: stockMovements.quantityDelta,
            balanceAfter: stockMovements.balanceAfter,
            reason: stockMovements.reason,
            createdAt: stockMovements.createdAt,
            productName: products.name,
            actorName: users.name,
            actorEmail: users.email,
            saleNumber: sales.number,
          })
          .from(stockMovements)
          .leftJoin(products, eq(products.id, stockMovements.productId))
          .leftJoin(users, eq(users.id, stockMovements.userId))
          .leftJoin(sales, eq(sales.id, stockMovements.saleId))
          .where(and(...movementRangeConds))
          .orderBy(desc(stockMovements.createdAt))
          .limit(50),
      ),
    ]);

  const exportQuery = new URLSearchParams({ type: 'stock', range: range.preset });
  if (range.fromInput) exportQuery.set('from', range.fromInput);
  if (range.toInput) exportQuery.set('to', range.toInput);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Actividad"
        description={`Quién vendió, quién cargó productos y cómo se movió el stock · ${range.label}.`}
        actions={
          <a
            className={buttonVariants({ size: 'sm', variant: 'outline' })}
            href={`/api/reports/export?${exportQuery.toString()}`}
          >
            <Download className="size-4" />
            Exportar stock CSV
          </a>
        }
      />

      <DateRangeFilter fromInput={range.fromInput} preset={range.preset} toInput={range.toInput} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Ventas hoy</CardDescription>
            <CardTitle className="font-mono text-3xl tabular-nums">
              {formatNumber(today?.count ?? 0)}
            </CardTitle>
            <p className="text-xs text-muted-foreground">{formatARS(today?.totalCents ?? 0)} vendidos</p>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Unidades vendidas hoy</CardDescription>
            <CardTitle className="font-mono text-3xl tabular-nums">
              {formatNumber(unitsToday?.units ?? 0)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Productos cargados</CardDescription>
            <CardTitle className="font-mono text-3xl tabular-nums">
              {formatNumber(catalogAudit?.created ?? 0)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Ajustes de stock</CardDescription>
            <CardTitle className="font-mono text-3xl tabular-nums">
              {formatNumber(catalogAudit?.adjusted ?? 0)}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader className="flex-row items-center justify-between">
          <div className="space-y-1">
            <CardTitle>Ventas registradas</CardTitle>
            <CardDescription>
              Cada venta con su cajero, medio de pago y total. Últimas 50.
            </CardDescription>
          </div>
          <Badge variant="secondary">{saleAudit.length}</Badge>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha y hora</TableHead>
                <TableHead>Usuario</TableHead>
                <TableHead>Venta</TableHead>
                <TableHead className="text-right">Ítems</TableHead>
                <TableHead>Medio de pago</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {saleAudit.length === 0 ? (
                <TableRow>
                  <TableCell className="h-24 text-center text-muted-foreground" colSpan={6}>
                    Todavía no hay ventas registradas.
                  </TableCell>
                </TableRow>
              ) : (
                saleAudit.map((entry) => {
                  const meta = asMeta(entry.metadata);
                  const number = metaNumber(meta, 'number');
                  const totalCents = metaNumber(meta, 'totalCents');
                  const itemCount = metaNumber(meta, 'itemCount');
                  const method = metaString(meta, 'method');
                  const actor = entry.actorName ?? entry.actorEmail ?? 'Sistema';

                  return (
                    <TableRow key={entry.id}>
                      <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                        {entry.createdAt.toLocaleString('es-AR')}
                      </TableCell>
                      <TableCell>
                        <p className="font-medium">{actor}</p>
                        {entry.actorName && entry.actorEmail ? (
                          <p className="text-xs text-muted-foreground">{entry.actorEmail}</p>
                        ) : null}
                      </TableCell>
                      <TableCell className="font-mono font-medium tabular-nums">
                        {number !== null ? `#${number}` : '—'}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {itemCount !== null ? formatNumber(itemCount) : '—'}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{method ? (METHOD_LABELS[method] ?? method) : '—'}</Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono font-medium tabular-nums">
                        {totalCents !== null ? formatARS(totalCents) : '—'}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader className="flex-row items-center justify-between">
          <div className="space-y-1">
            <CardTitle>Productos y categorías</CardTitle>
            <CardDescription>
              Altas, ediciones, ajustes de stock y bajas del catálogo. Últimas 50.
            </CardDescription>
          </div>
          <Badge variant="secondary">{catalogEntries.length}</Badge>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Acción</TableHead>
                <TableHead>Entidad</TableHead>
                <TableHead>Detalle</TableHead>
                <TableHead>Usuario</TableHead>
                <TableHead>Fecha y hora</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {catalogEntries.length === 0 ? (
                <TableRow>
                  <TableCell className="h-24 text-center text-muted-foreground" colSpan={5}>
                    Todavía no hay movimientos en el catálogo.
                  </TableCell>
                </TableRow>
              ) : (
                catalogEntries.map((entry) => {
                  const meta = asMeta(entry.metadata);
                  const action = ACTION_LABELS[entry.action] ?? {
                    label: entry.action,
                    variant: 'outline' as BadgeVariant,
                  };
                  const name = metaString(meta, 'name');
                  const details = auditDetails(meta);
                  const actor = entry.actorName ?? entry.actorEmail ?? 'Sistema';

                  return (
                    <TableRow key={entry.id}>
                      <TableCell>
                        <Badge variant={action.variant}>{action.label}</Badge>
                      </TableCell>
                      <TableCell>
                        <p className="font-medium">{name ?? entry.entityId?.slice(0, 8) ?? '—'}</p>
                        <p className="text-xs text-muted-foreground">
                          {ENTITY_LABELS[entry.entity] ?? entry.entity}
                        </p>
                      </TableCell>
                      <TableCell className="max-w-[320px] whitespace-normal text-xs text-muted-foreground">
                        {details ?? '—'}
                      </TableCell>
                      <TableCell>
                        <p className="font-medium">{actor}</p>
                        {entry.actorName && entry.actorEmail ? (
                          <p className="text-xs text-muted-foreground">{entry.actorEmail}</p>
                        ) : null}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                        {entry.createdAt.toLocaleString('es-AR')}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader className="flex-row items-center justify-between">
          <div className="space-y-1">
            <CardTitle>Movimientos de stock</CardTitle>
            <CardDescription>
              El descuento automático de cada venta, los ajustes manuales y las compras. Últimos 50.
            </CardDescription>
          </div>
          <Badge variant="secondary">{movements.length}</Badge>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha y hora</TableHead>
                <TableHead>Producto</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead className="text-right">Movimiento</TableHead>
                <TableHead className="text-right">Stock final</TableHead>
                <TableHead>Motivo</TableHead>
                <TableHead>Usuario</TableHead>
                <TableHead>Venta</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {movements.length === 0 ? (
                <TableRow>
                  <TableCell className="h-24 text-center text-muted-foreground" colSpan={8}>
                    Todavía no hay movimientos de stock.
                  </TableCell>
                </TableRow>
              ) : (
                movements.map((movement) => {
                  const type = MOVEMENT_LABELS[movement.type] ?? {
                    label: movement.type,
                    variant: 'outline' as BadgeVariant,
                  };
                  const actor = movement.actorName ?? movement.actorEmail ?? 'Sistema';

                  return (
                    <TableRow key={movement.id}>
                      <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                        {movement.createdAt.toLocaleString('es-AR')}
                      </TableCell>
                      <TableCell className="font-medium">{movement.productName ?? '—'}</TableCell>
                      <TableCell>
                        <Badge variant={type.variant}>{type.label}</Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatDelta(Number(movement.quantityDelta))}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatNumber(Number(movement.balanceAfter))}
                      </TableCell>
                      <TableCell className="max-w-[240px] whitespace-normal text-xs text-muted-foreground">
                        {movement.reason ?? '—'}
                      </TableCell>
                      <TableCell>
                        <p className="font-medium">{actor}</p>
                        {movement.actorName && movement.actorEmail ? (
                          <p className="text-xs text-muted-foreground">{movement.actorEmail}</p>
                        ) : null}
                      </TableCell>
                      <TableCell className="font-mono tabular-nums">
                        {movement.saleNumber !== null ? `#${movement.saleNumber}` : '—'}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
