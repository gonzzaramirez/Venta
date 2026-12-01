import { desc } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createSupplier } from '@/app/actions/suppliers';
import { TextField } from '@/components/forms/text-field';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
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
import { suppliers } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';
import { formatDate } from '@/lib/format';

export const instant = false;

export default async function SuppliersPage() {
  await connection();
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;

  const items = await withTenant(tenantId, (tx) =>
    tx.select().from(suppliers).orderBy(desc(suppliers.createdAt)),
  );

  return (
    <div className="flex flex-col">
      <PageHeader
        title="Proveedores"
        description="Tené a mano quién te abastece y cómo contactarlo."
        actions={
          <Badge variant="secondary">{items.length}</Badge>
        }
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <HaloCard aria-label="Nuevo proveedor" interactive={false} translucent={false}>
          <HaloCardHeader>
            <HaloCardTitle>Nuevo proveedor</HaloCardTitle>
            <HaloCardDescription>
              Nombre y un contacto alcanzan para volver a pedirle mercadería.
            </HaloCardDescription>
          </HaloCardHeader>
          <HaloCardContent>
            <form action={createSupplier} className="flex flex-col gap-4">
              <TextField label="Nombre" name="name" placeholder="Distribuidora Sur" required />
              <TextField label="CUIT" name="cuit" placeholder="20-12345678-9" />
              <TextField label="Email" name="email" type="email" placeholder="ventas@proveedor.com" />
              <TextField label="Teléfono" name="phone" type="tel" placeholder="11 5555 5555" />
              <Button type="submit" size="lg" className="mt-1 w-full">
                Agregar proveedor
              </Button>
            </form>
          </HaloCardContent>
        </HaloCard>

        <Card>
          <CardHeader>
            <CardTitle>Proveedores</CardTitle>
            <CardDescription>CUIT y contactos de cada proveedor.</CardDescription>
          </CardHeader>
          <CardContent>
            {items.length === 0 ? (
              <div className="flex flex-col items-center gap-1.5 rounded-lg border border-dashed border-border px-6 py-12 text-center">
                <p className="text-sm font-medium text-foreground">Todavía no hay proveedores</p>
                <p className="max-w-xs text-sm text-muted-foreground">
                  Cargá el primero con el formulario para tener su contacto a mano.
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
                      CUIT
                    </TableHead>
                    <TableHead className="h-8 px-3 text-xs font-medium text-muted-foreground">
                      Email
                    </TableHead>
                    <TableHead className="h-8 px-3 text-xs font-medium text-muted-foreground">
                      Teléfono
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
                      <TableCell className="px-3 py-2.5 font-mono text-xs text-muted-foreground">
                        {item.cuit ?? '—'}
                      </TableCell>
                      <TableCell className="px-3 py-2.5 text-muted-foreground">
                        {item.email ?? '—'}
                      </TableCell>
                      <TableCell className="px-3 py-2.5 font-mono tabular-nums text-muted-foreground">
                        {item.phone ?? '—'}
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

