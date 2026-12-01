import { eq } from 'drizzle-orm';
import { Store } from 'lucide-react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createTenant, finishEmployees, inviteEmployee, saveBranding } from '@/app/actions/onboarding';
import { SelectField } from '@/components/forms/select-field';
import { TextField as Field } from '@/components/forms/text-field';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { db } from '@/db';
import { tenants } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';

export const instant = false;

const steps = ['Comercio', 'Imagen', 'Equipo', 'Mercadería'];

function OnboardingShell({ step, children }: { step: number; children: React.ReactNode }) {
  return (
    <main className="min-h-svh bg-fog/50 px-6 py-10">
      <div className="mx-auto w-full max-w-2xl">
        <div className="mb-8 flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Store className="size-5" />
          </div>
          <div>
            <p className="text-lg font-semibold tracking-tight">Venta</p>
            <p className="text-xs text-muted-foreground">Configurá tu comercio en cuatro pasos</p>
          </div>
        </div>

        <div className="mb-8 space-y-3">
          <div className="h-2 w-full overflow-hidden rounded-full bg-fog">
            <div
              className="h-full rounded-full bg-lime-voltage transition-[width] duration-300"
              style={{ width: `${((step + 1) / steps.length) * 100}%` }}
            />
          </div>
          <div className="flex justify-between text-xs text-muted-foreground">
            {steps.map((label, index) => (
              <span key={label} className={index <= step ? 'font-medium text-foreground' : undefined}>
                {label}
              </span>
            ))}
          </div>
        </div>

        <Card>{children}</Card>
      </div>
    </main>
  );
}

export default async function OnboardingPage() {
  await connection();
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');

  if (!ctx.tenantId) {
    return (
      <OnboardingShell step={0}>
        <CardHeader>
          <CardTitle className="text-3xl font-black tracking-[-0.04em] text-obsidian">Tu comercio</CardTitle>
          <CardDescription>Empezá con el nombre y la dirección del local.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={createTenant} className="flex flex-col gap-4">
            <Field label="Nombre del comercio" name="name" placeholder="Kiosco La Esquina" required />
            <Field label="Dirección" name="address" placeholder="Av. Rivadavia 1234" />
            <Field label="CUIT (opcional)" name="cuit" placeholder="20-12345678-9" />
            <Button type="submit" size="lg" className="mt-2">
              Continuar
            </Button>
          </form>
        </CardContent>
      </OnboardingShell>
    );
  }

  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, ctx.tenantId)).limit(1);
  if (!tenant) redirect('/onboarding');

  if (tenant.onboardingStep === 'branding') {
    return (
      <OnboardingShell step={1}>
        <CardHeader>
          <CardTitle className="text-3xl font-black tracking-[-0.04em] text-obsidian">Imagen del comercio</CardTitle>
          <CardDescription>Podés dejar el logo y la portada para después.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={saveBranding} className="flex flex-col gap-4">
            <Field label="URL del logo" name="logoUrl" placeholder="https://..." defaultValue={tenant.logoUrl ?? ''} />
            <Field label="URL de la imagen" name="imageUrl" placeholder="https://..." defaultValue={tenant.imageUrl ?? ''} />
            <Button type="submit" size="lg" className="mt-2">
              Continuar
            </Button>
          </form>
        </CardContent>
      </OnboardingShell>
    );
  }

  if (tenant.onboardingStep === 'employees') {
    return (
      <OnboardingShell step={2}>
        <CardHeader>
          <CardTitle className="text-3xl font-black tracking-[-0.04em] text-obsidian">Tu equipo</CardTitle>
          <CardDescription>Invitá por email de Google a quienes van a vender.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <form action={inviteEmployee} className="flex flex-col gap-4">
            <input type="hidden" name="returnTo" value="/onboarding" />
            <Field label="Email de Google" name="email" type="email" placeholder="empleado@gmail.com" required />
            <SelectField
              label="Rol"
              name="role"
              defaultValue="employee"
              options={[
                { value: 'employee', label: 'Empleado' },
                { value: 'admin', label: 'Administrador' },
              ]}
            />
            <Button type="submit" variant="outline" size="lg">
              Agregar empleado
            </Button>
          </form>
          <form action={finishEmployees}>
            <Button type="submit" size="lg" className="w-full">
              Ya cargué mi equipo, continuar
            </Button>
          </form>
        </CardContent>
      </OnboardingShell>
    );
  }

  redirect('/productos');
}
