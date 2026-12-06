import { and, desc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { connection } from 'next/server';
import { PackagePlus } from 'lucide-react';
import { createSupplier } from '@/app/actions/suppliers';
import { CreateDialog } from '@/components/catalog/create-dialog';
import { SuppliersTable } from '@/components/catalog/suppliers-table';
import { TextField } from '@/components/forms/text-field';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { withTenant } from '@/db';
import { suppliers } from '@/db/schema';
import { requirePageContext } from '@/lib/auth-context';

export const instant = false;

export default async function SuppliersPage() {
  await connection();
  const ctx = await requirePageContext('suppliers:manage');
  const tenantId = ctx.tenantId;

  const items = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(suppliers)
      .where(and(eq(suppliers.tenantId, tenantId), eq(suppliers.active, true)))
      .orderBy(desc(suppliers.createdAt)),
  );

  const withEmail = items.filter((item) => item.email).length;
  const withCuit = items.filter((item) => item.cuit).length;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Proveedores"
        description="Cargá quiénes te abastecen y tené sus datos a mano cuando repongas."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link className={buttonVariants({ variant: 'outline' })} href="/compras">
              <PackagePlus />
              Ingresar compras
            </Link>
            <CreateDialog
              action={createSupplier}
              description="Nombre obligatorio; CUIT y contacto son opcionales."
              submitLabel="Agregar proveedor"
              title="Nuevo proveedor"
              triggerLabel="Nuevo proveedor"
            >
              <TextField label="Nombre" name="name" placeholder="Distribuidora Sur" required />
              <TextField label="CUIT" name="cuit" placeholder="20-12345678-9" />
              <TextField label="Email" name="email" type="email" placeholder="ventas@..." />
              <TextField label="Teléfono" name="phone" placeholder="11 5555 5555" />
            </CreateDialog>
          </div>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Proveedores</CardDescription>
            <CardTitle className="font-mono text-3xl tabular-nums">{items.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Con email</CardDescription>
            <CardTitle className="font-mono text-3xl tabular-nums">{withEmail}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Con CUIT</CardDescription>
            <CardTitle className="font-mono text-3xl tabular-nums">{withCuit}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <div className="space-y-1">
            <CardTitle>Proveedores</CardTitle>
            <CardDescription>Datos de contacto para reponer mercadería.</CardDescription>
          </div>
          <Badge variant="secondary">{items.length}</Badge>
        </CardHeader>
        <CardContent>
          <SuppliersTable
            data={items.map((item) => ({
              id: item.id,
              name: item.name,
              cuit: item.cuit,
              email: item.email,
              phone: item.phone,
              notes: item.notes,
              createdAt: item.createdAt,
            }))}
          />
        </CardContent>
      </Card>
    </div>
  );
}

