import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import Link from 'next/link';
import { connection } from 'next/server';
import { Percent } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { PurchaseDialog } from '@/components/purchases/purchase-dialog';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { withTenant } from '@/db';
import { products, purchaseItems, purchases, suppliers, users } from '@/db/schema';
import { requirePageContext } from '@/lib/auth-context';
import { formatARS, formatNumber } from '@/lib/format';

export const instant = false;

export default async function PurchasesPage() {
  await connection();
  const ctx = await requirePageContext('suppliers:manage');
  const tenantId = ctx.tenantId;
  const tz = ctx.timezone;

  const [purchaseRows, productRows, supplierRows, [totals]] = await Promise.all([
    withTenant(tenantId, (tx) =>
      tx
        .select({
          id: purchases.id,
          number: purchases.number,
          totalCents: purchases.totalCents,
          purchasedAt: purchases.purchasedAt,
          notes: purchases.notes,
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
          count: sql<number>`count(*)::int`,
          totalCents: sql<number>`coalesce(sum(${purchases.totalCents}), 0)::int`,
          units: sql<number>`coalesce((select sum(${purchaseItems.quantity})::float8 from ${purchaseItems} where ${purchaseItems.tenantId} = ${tenantId}), 0)`,
        })
        .from(purchases)
        .where(eq(purchases.tenantId, tenantId)),
    ),
  ]);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Compras e ingresos"
        description="Registrá compras a proveedores: suma stock, actualiza costos y vincula productos al proveedor."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link className={buttonVariants({ variant: 'outline' })} href="/precios">
              <Percent />
              Actualizar precios
            </Link>
            <PurchaseDialog products={productRows} suppliers={supplierRows} />
          </div>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Compras registradas</CardDescription>
            <CardTitle className="font-mono text-3xl tabular-nums">{totals?.count ?? 0}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total invertido</CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {formatARS(totals?.totalCents ?? 0)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Unidades ingresadas</CardDescription>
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
            <CardDescription>Últimos 50 ingresos de mercadería.</CardDescription>
          </div>
          <Badge variant="secondary">{purchaseRows.length}</Badge>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-24">Compra</TableHead>
                <TableHead>Fecha y hora</TableHead>
                <TableHead>Proveedor</TableHead>
                <TableHead>Remito / Notas</TableHead>
                <TableHead>Usuario</TableHead>
                <TableHead className="text-right">Ítems</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {purchaseRows.length === 0 ? (
                <TableRow>
                  <TableCell className="h-24 text-center text-muted-foreground" colSpan={7}>
                    Todavía no registraste compras. Usá &ldquo;Ingresar mercadería&rdquo; para cargar
                    un remito.
                  </TableCell>
                </TableRow>
              ) : (
                purchaseRows.map((row) => (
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
                    <TableCell className="max-w-[220px] truncate text-xs text-muted-foreground">
                      {row.notes ?? '—'}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {row.actorName ?? row.actorEmail ?? 'Usuario'}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {row.itemCount}
                    </TableCell>
                    <TableCell className="text-right font-mono font-medium tabular-nums">
                      {formatARS(row.totalCents)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
