import { desc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createCustomer } from '@/app/actions/customers';
import { CreateDialog } from '@/components/catalog/create-dialog';
import { CustomersTable } from '@/components/catalog/customers-table';
import { TextField } from '@/components/forms/text-field';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { withTenant } from '@/db';
import { customers } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';

export const instant = false;

export default async function CustomersPage() {
  await connection();
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;

  const items = await withTenant(tenantId, (tx) =>
    tx.select().from(customers).where(eq(customers.tenantId, tenantId)).orderBy(desc(customers.createdAt)),
  );

  const withContact = items.filter((item) => item.phone || item.email).length;
  const withDocument = items.filter((item) => item.document).length;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Clientes"
        description="Guardá a tus clientes una vez para asociarlos a cada venta sin volver a tipear."
        actions={
          <CreateDialog
            action={createCustomer}
            description="El nombre es lo único obligatorio; el contacto ayuda a encontrarlo."
            submitLabel="Agregar cliente"
            title="Nuevo cliente"
            triggerLabel="Nuevo cliente"
          >
            <TextField label="Nombre" name="name" placeholder="Juan Pérez" required />
            <TextField label="Teléfono" name="phone" placeholder="11 5555 5555" />
            <TextField label="Email" name="email" type="email" placeholder="juan@ejemplo.com" />
            <TextField label="Documento" name="document" placeholder="DNI" />
            <TextField label="Notas" name="notes" placeholder="Referencias, horarios de entrega" />
          </CreateDialog>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Clientes</CardDescription>
            <CardTitle className="font-mono text-3xl tabular-nums">{items.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Con contacto</CardDescription>
            <CardTitle className="font-mono text-3xl tabular-nums">{withContact}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Con documento</CardDescription>
            <CardTitle className="font-mono text-3xl tabular-nums">{withDocument}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <div className="space-y-1">
            <CardTitle>Base de clientes</CardTitle>
            <CardDescription>Contacto y documento de cada persona registrada.</CardDescription>
          </div>
          <Badge variant="secondary">{items.length}</Badge>
        </CardHeader>
        <CardContent>
          <CustomersTable
            data={items.map((item) => ({
              id: item.id,
              name: item.name,
              phone: item.phone,
              email: item.email,
              document: item.document,
              createdAt: item.createdAt,
            }))}
          />
        </CardContent>
      </Card>
    </div>
  );
}

