import { desc, sql } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { withTenant } from '@/db';
import { sales } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';
import { formatARS } from '@/lib/format';

export const instant = false;

export default async function SalesHistoryPage() {
  await connection();
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;

  const rows = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(sales)
      .where(sql`${sales.tenantId} = ${tenantId}`)
      .orderBy(desc(sales.soldAt))
      .limit(100),
  );

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Historial de ventas"
        description="Cada venta registrada, con su método y su total."
        actions={<Badge variant="secondary">{rows.length} ventas</Badge>}
      />

      <Card>
        <CardContent className="pt-6">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-24">Venta</TableHead>
                <TableHead>Fecha</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Descuento</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-32 text-center text-muted-foreground">
                    Todavía no registraste ventas.
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((sale) => (
                  <TableRow key={sale.id}>
                    <TableCell className="font-mono text-sm tabular-nums">#{sale.number}</TableCell>
                    <TableCell>{sale.soldAt.toLocaleString('es-AR')}</TableCell>
                    <TableCell>
                      <Badge variant={sale.status === 'completed' ? 'secondary' : 'outline'}>
                        {sale.status === 'completed' ? 'Completada' : 'Anulada'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {sale.discountCents > 0 ? formatARS(sale.discountCents) : '—'}
                    </TableCell>
                    <TableCell className="text-right font-mono font-medium tabular-nums">
                      {formatARS(sale.totalCents)}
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

