import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import Link from 'next/link';
import { connection } from 'next/server';
import { Percent } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { PurchaseDialog } from '@/components/purchases/purchase-dialog';
import {
  PurchaseRowActions,
  type PendingPurchaseItem,
} from '@/components/purchases/purchase-row-actions';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { withTenant } from '@/db';
import {
  cashSessions,
  products,
  purchaseItems,
  purchases,
  suppliers,
  users,
} from '@/db/schema';
import { requirePageContext } from '@/lib/auth-context';
import { formatARS, formatNumber } from '@/lib/format';
import { roundQuantity } from '@/lib/sales-validation';

export const instant = false;

export default async function PurchasesPage() {
  await connection();
  const ctx = await requirePageContext('suppliers:manage');
  const tenantId = ctx.tenantId;
  const tz = ctx.timezone;

  const [purchaseRows, productRows, supplierRows, [totals], openSessions] = await Promise.all([
    withTenant(tenantId, (tx) =>
      tx
        .select({
          id: purchases.id,
          number: purchases.number,
          totalCents: purchases.totalCents,
          purchasedAt: purchases.purchasedAt,
          notes: purchases.notes,
          cancelledAt: purchases.cancelledAt,
          cancelReason: purchases.cancelReason,
          supplierName: suppliers.name,
          actorName: users.name,
          actorEmail: users.email,
          itemCount: sql<number>`(select count(*)::int from purchase_items where purchase_id = ${purchases.id})`,
        })
        .from(purchases)
        .leftJoin(suppliers, eq(purchases.supplierId, suppliers.id))
        .leftJoin(users, eq(purchases.userId, users.id))
        .where(eq(purchases.tenantId, tenantId))
        .orderBy(desc(purchases.purchasedAt))
        .limit(50),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({
          id: products.id,
          name: products.name,
          barcode: products.barcode,
          purchasePriceCents: products.purchasePriceCents,
        })
        .from(products)
        .where(
          and(
            eq(products.tenantId, tenantId),
            eq(products.active, true),
            isNull(products.deletedAt),
          ),
        )
        .orderBy(products.name),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({ id: suppliers.id, name: suppliers.name })
        .from(suppliers)
        .where(and(eq(suppliers.tenantId, tenantId), eq(suppliers.active, true)))
        .orderBy(suppliers.name),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({
          count: sql<number>`count(*) filter (where ${purchases.cancelledAt} is null)::int`,
          totalCents: sql<number>`coalesce(sum(${purchases.totalCents}) filter (where ${purchases.cancelledAt} is null), 0)::float`,
          units: sql<number>`coalesce((select sum(pi.received_quantity)::float8 from purchase_items pi inner join purchases p2 on p2.id = pi.purchase_id where pi.tenant_id = ${tenantId} and p2.tenant_id = ${tenantId} and p2.cancelled_at is null), 0)`,
        })
        .from(purchases)
        .where(eq(purchases.tenantId, tenantId)),
    ),
    withTenant(tenantId, (tx) =>
      tx
        .select({ id: cashSessions.id })
        .from(cashSessions)
        .where(and(eq(cashSessions.tenantId, tenantId), isNull(cashSessions.closedAt)))
        .limit(1),
    ),
  ]);

  const hasOpenCash = openSessions.length > 0;
  const purchaseIds = purchaseRows.map((r) => r.id);
  const itemRows =
    purchaseIds.length > 0
      ? await withTenant(tenantId, (tx) =>
          tx
            .select({
              id: purchaseItems.id,
              purchaseId: purchaseItems.purchaseId,
              productId: purchaseItems.productId,
              productName: products.name,
              quantity: purchaseItems.quantity,
              receivedQuantity: purchaseItems.receivedQuantity,
              unitCostCents: purchaseItems.unitCostCents,
              batchCode: purchaseItems.batchCode,
            })
            .from(purchaseItems)
            .leftJoin(products, eq(purchaseItems.productId, products.id))
            .where(
              and(
                eq(purchaseItems.tenantId, tenantId),
                inArray(purchaseItems.purchaseId, purchaseIds),
              ),
            )
            .orderBy(purchaseItems.id),
        )
      : [];

  const itemsByPurchase = new Map<string, typeof itemRows>();
  for (const item of itemRows) {
    const list = itemsByPurchase.get(item.purchaseId) ?? [];
    list.push(item);
    itemsByPurchase.set(item.purchaseId, list);
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Compras e ingresos"
        description="Registrá compras o remitos: recibí todo o en partes, pagá desde caja y anulá sin perder el historial."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link className={buttonVariants({ variant: 'outline' })} href="/precios">
              <Percent />
              Actualizar precios
            </Link>
            <PurchaseDialog hasOpenCash={hasOpenCash} products={productRows} suppliers={supplierRows} />
          </div>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Compras vigentes</CardDescription>
            <CardTitle className="font-mono text-3xl tabular-nums">{totals?.count ?? 0}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total invertido (remitos vigentes)</CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {formatARS(totals?.totalCents ?? 0)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Unidades recibidas</CardDescription>
            <CardTitle className="font-mono text-3xl tabular-nums">
              {formatNumber(Math.round((totals?.units ?? 0) * 100) / 100)}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <div className="space-y-1">
            <CardTitle>Historial de compras</CardTitle>
            <CardDescription>Últimos 50 ingresos de mercadería o remitos cargados.</CardDescription>
          </div>
          <Badge variant="secondary">{purchaseRows.length}</Badge>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-20">Compra</TableHead>
                  <TableHead>Fecha y hora</TableHead>
                  <TableHead>Proveedor</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Remito / Notas</TableHead>
                  <TableHead>Ítems</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {purchaseRows.length === 0 ? (
                  <TableRow>
                    <TableCell className="h-24 text-center text-muted-foreground" colSpan={8}>
                      Todavía no registraste compras. Usá &ldquo;Ingresar mercadería&rdquo; para cargar
                      un remito.
                    </TableCell>
                  </TableRow>
                ) : (
                  purchaseRows.map((row) => {
                    const items = itemsByPurchase.get(row.id) ?? [];
                    let receivedTotalCents = 0;
                    const pendingItems: PendingPurchaseItem[] = [];
                    for (const item of items) {
                      const orderedQty = Number(item.quantity);
                      const receivedQty = Number(item.receivedQuantity);
                      receivedTotalCents += Math.round(item.unitCostCents * receivedQty);
                      const pendingQty = roundQuantity(orderedQty - receivedQty);
                      if (pendingQty > 0) {
                        pendingItems.push({
                          id: item.id,
                          productId: item.productId,
                          name: item.productName ?? 'Producto eliminado',
                          orderedQty,
                          receivedQty,
                          pendingQty,
                          unitCostCents: item.unitCostCents,
                          batchCode: item.batchCode,
                        });
                      }
                    }

                    const cancelled = Boolean(row.cancelledAt);
                    const status = cancelled
                      ? { label: 'Anulada', variant: 'destructive' as const }
                      : pendingItems.length === 0
                        ? { label: 'Recibida', variant: 'ok' as const }
                        : receivedTotalCents > 0
                          ? { label: 'Parcial', variant: 'warn' as const }
                          : { label: 'Pendiente', variant: 'neutral' as const };

                    return (
                      <TableRow key={row.id}>
                        <TableCell className="font-mono font-medium tabular-nums">
                          #{row.number}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                          {row.purchasedAt.toLocaleString('es-AR', { timeZone: tz })}
                        </TableCell>
                        <TableCell className="font-medium">
                          {row.supplierName ?? 'Sin proveedor'}
                        </TableCell>
                        <TableCell>
                          <Badge variant={status.variant}>{status.label}</Badge>
                          {cancelled && row.cancelReason ? (
                            <p className="mt-1 max-w-[180px] text-[11px] text-muted-foreground">
                              {row.cancelReason}
                            </p>
                          ) : null}
                        </TableCell>
                        <TableCell className="max-w-[200px] truncate text-xs text-muted-foreground">
                          {row.notes ?? '—'}
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {row.itemCount}
                          {!cancelled && pendingItems.length > 0 ? (
                            <span className="block text-[11px] text-warn">
                              {pendingItems.length} pendiente{pendingItems.length === 1 ? '' : 's'}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-right font-mono font-medium tabular-nums">
                          {formatARS(row.totalCents)}
                          {!cancelled && receivedTotalCents !== row.totalCents ? (
                            <span className="block text-[11px] font-normal text-muted-foreground">
                              Recibido: {formatARS(receivedTotalCents)}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-right">
                          <PurchaseRowActions
                            cancelled={cancelled}
                            hasOpenCash={hasOpenCash}
                            pendingItems={pendingItems}
                            purchaseId={row.id}
                            purchaseNumber={row.number}
                          />
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
