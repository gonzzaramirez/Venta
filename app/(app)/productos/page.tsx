import { desc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createProduct, finishOnboarding } from '@/app/actions/products';
import { SelectField } from '@/components/forms/select-field';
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
import { Field, FieldLabel } from '@/components/ui/field';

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
import { products, tenants } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';
import { formatARS, formatNumber } from '@/lib/format';

export const instant = false;

const UNIT_LABEL: Record<string, string> = {
  unit: 'Por unidad',
  kg: 'Por kilo',
  gram: 'Por gramo',
  liter: 'Por litro',
};

export default async function ProductsPage() {
  await connection();
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');
  if (!ctx.tenantId) redirect('/onboarding');
  const tenantId = ctx.tenantId;

  const [tenant] = await withTenant(tenantId, (tx) =>
    tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1),
  );
  const items = await withTenant(tenantId, (tx) =>
    tx.select().from(products).where(eq(products.tenantId, tenantId)).orderBy(desc(products.createdAt)),
  );

  return (
    <div className="flex flex-col">
      <PageHeader
        title="Productos"
        description="Cargá tu mercadería una vez y vendela desde el POS en dos toques."
        actions={
          <>
            {tenant?.onboardingStep === 'products' ? (
              <form action={finishOnboarding}>
                <Button type="submit" variant="secondary" size="lg">
                  Terminar configuración
                </Button>
              </form>
            ) : null}
            <Badge variant="secondary">{items.length}</Badge>
          </>
        }
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <HaloCard aria-label="Nuevo producto" interactive={false} translucent={false}>
          <HaloCardHeader>
            <HaloCardTitle>Nuevo producto</HaloCardTitle>
            <HaloCardDescription>
              Con nombre y precio de venta ya podés venderlo. El resto lo completás después.
            </HaloCardDescription>
          </HaloCardHeader>
          <HaloCardContent>
            <form action={createProduct} className="flex flex-col gap-4">
              <TextField label="Nombre" name="name" placeholder="Coca-Cola 500 ml" required />
              <TextField label="Código de barras" name="barcode" placeholder="7791234567890" />
              <div className="grid grid-cols-2 gap-3">
                <TextField label="Precio de compra" name="purchasePrice" placeholder="0,00" />
                <TextField label="Precio de venta" name="salePrice" placeholder="0,00" required />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <TextField label="Stock inicial" name="quantity" placeholder="0" />
                <SelectField
                  label="Unidad"
                  name="unit"
                  defaultValue="unit"
                  options={[
                    { value: 'unit', label: 'Unidad' },
                    { value: 'kg', label: 'Kilo' },
                  ]}
                />
              </div>
              <Field
                orientation="horizontal"
                className="rounded-lg border border-border bg-muted/40 px-3 py-2"
              >
                <FieldLabel
                  htmlFor="quickSale"
                  className="cursor-pointer text-sm font-normal text-foreground"
                >
                  Mostrar en venta rápida
                </FieldLabel>
                <input
                  id="quickSale"
                  name="quickSale"
                  type="checkbox"
                  className="size-4 shrink-0 accent-primary"
                />
              </Field>
              <Button type="submit" size="lg" className="mt-1 w-full">
                Agregar producto
              </Button>
            </form>
          </HaloCardContent>
        </HaloCard>

        <Card>
          <CardHeader>
            <CardTitle>Catálogo</CardTitle>
            <CardDescription>Código de barras, stock y precio de venta.</CardDescription>
          </CardHeader>
          <CardContent>
            {items.length === 0 ? (
              <div className="flex flex-col items-center gap-1.5 rounded-lg border border-dashed border-border px-6 py-12 text-center">
                <p className="text-sm font-medium text-foreground">Todavía no hay productos</p>
                <p className="max-w-xs text-sm text-muted-foreground">
                  Cargá el primero con el formulario y aparecerá acá para venderlo.
                </p>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="h-8 px-3 text-xs font-medium text-muted-foreground">
                      Producto
                    </TableHead>
                    <TableHead className="h-8 px-3 text-xs font-medium text-muted-foreground">
                      Código
                    </TableHead>
                    <TableHead className="h-8 px-3 text-right text-xs font-medium text-muted-foreground">
                      Stock
                    </TableHead>
                    <TableHead className="h-8 px-3 text-right text-xs font-medium text-muted-foreground">
                      Precio
                    </TableHead>
                    <TableHead className="h-8 px-3 text-xs font-medium text-muted-foreground">
                      Venta rápida
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => {
                    const stock = Number(item.stockQuantity);
                    return (
                      <TableRow key={item.id}>
                        <TableCell className="px-3 py-2.5">
                          <p className="font-medium text-foreground">{item.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {UNIT_LABEL[item.unit] ?? 'Por unidad'}
                          </p>
                        </TableCell>
                        <TableCell className="px-3 py-2.5 font-mono text-xs text-muted-foreground">
                          {item.barcode ?? '—'}
                        </TableCell>
                        <TableCell className="px-3 py-2.5 text-right font-mono tabular-nums">
                          <span className={stock <= 0 ? 'text-destructive' : 'text-foreground'}>
                            {formatNumber(stock)}
                          </span>
                        </TableCell>
                        <TableCell className="px-3 py-2.5 text-right font-mono tabular-nums text-foreground">
                          {formatARS(item.salePriceCents)}
                        </TableCell>
                        <TableCell className="px-3 py-2.5">
                          {item.quickSale ? (
                            <Badge variant="outline" className="gap-1.5">
                              <span aria-hidden className="size-1.5 rounded-full bg-primary" />
                              Rápida
                            </Badge>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

