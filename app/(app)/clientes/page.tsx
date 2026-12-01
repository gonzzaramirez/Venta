import { desc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createCustomer } from '@/app/actions/customers';
import { TextField } from '@/components/forms/text-field';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

import {
  HaloCard,
  HaloCardContent,
  HaloCardDescription,
  HaloCardHeader,
  HaloCardTitle,
} from '@/components/ui/halo-card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { withTenant } from '@/db';
import { customers } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';
import { formatDate } from '@/lib/format';

export const instant = false;

export default async function CustomersPage() {
  await connection();
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;

  const items = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(customers)
      .where(eq(customers.tenantId, tenantId))
      .orderBy(desc(customers.createdAt)),
  );

  return (
    <div className="flex flex-col">
      <PageHeader
        title="Clientes"
        description="Guardá a tus clientes una vez para asociarlos a cada venta sin volver a tipear."
        actions={
          <Badge variant="secondary">{items.length}</Badge>
        }
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <HaloCard aria-label="Nuevo cliente" interactive={false} translucent={false}>
          <HaloCardHeader>
            <HaloCardTitle>Nuevo cliente</HaloCardTitle>
            <HaloCardDescription>
              El nombre es lo único obligatorio; los contactos ayudan a encontrarlo.
            </HaloCardDescription>
          </HaloCardHeader>
          <HaloCardContent>
            <form action={createCustomer} className="flex flex-col gap-4">
              <TextField label="Nombre" name="name" placeholder="Juan Pérez" required />
              <TextField label="Teléfono" name="phone" type="tel" placeholder="11 5555 5555" />
              <TextField label="Email" name="email" type="email" placeholder="juan@ejemplo.com" />
              <TextField label="Documento" name="document" placeholder="DNI" />
              <TextField label="Notas" name="notes" placeholder="Referencias, horarios de entrega" />
              <Button type="submit" size="lg" className="mt-1 w-full">
                Agregar cliente
              </Button>
            </form>
          </HaloCardContent>
        </HaloCard>

        <Card>
          <CardHeader>
            <CardTitle>Base de clientes</CardTitle>
            <CardDescription>Contacto y documento de cada persona registrada.</CardDescription>
          </CardHeader>
          <CardContent>
            {items.length === 0 ? (
              <div className="flex flex-col items-center gap-1.5 rounded-lg border border-dashed border-border px-6 py-12 text-center">
                <p className="text-sm font-medium text-foreground">Todavía no hay clientes</p>
                <p className="max-w-xs text-sm text-muted-foreground">
                  Sumá el primero con el formulario para vincularlo a una venta.
                </p>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="h-8 px-3 text-xs font-medium text-muted-foreground">
                      Nombre
                    </TableHead>
                    <TableHead className="h-8 px-3 text-xs font-medium text-muted-foreground">
                      Teléfono
                    </TableHead>
                    <TableHead className="h-8 px-3 text-xs font-medium text-muted-foreground">
                      Email
                    </TableHead>
                    <TableHead className="h-8 px-3 text-xs font-medium text-muted-foreground">
                      Documento
                    </TableHead>
                    <TableHead className="h-8 px-3 text-xs font-medium text-muted-foreground">
                      Alta
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="px-3 py-2.5 font-medium text-foreground">
                        {item.name}
                      </TableCell>
                      <TableCell className="px-3 py-2.5 font-mono tabular-nums text-muted-foreground">
                        {item.phone ?? '—'}
                      </TableCell>
                      <TableCell className="px-3 py-2.5 text-muted-foreground">
                        {item.email ?? '—'}
                      </TableCell>
                      <TableCell className="px-3 py-2.5 font-mono text-xs text-muted-foreground">
                        {item.document ?? '—'}
                      </TableCell>
                      <TableCell className="px-3 py-2.5 text-muted-foreground">
                        {formatDate(item.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

