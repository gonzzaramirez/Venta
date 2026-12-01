import { eq } from 'drizzle-orm';
import { Store } from 'lucide-react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createTenant, finishEmployees, inviteEmployee, saveBranding } from '@/app/actions/onboarding';
import { SelectField } from '@/components/forms/select-field';
import { ActionForm } from '@/components/ui/action-form';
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
    <main className="min-h-svh bg-background px-6 py-10">
      <div className="mx-auto w-full max-w-xl">
        <div className="mb-9 flex items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-[10px] bg-lime-voltage text-forest-ink">
            <Store className="size-4.5" strokeWidth={2.2} />
          </div>
          <div>
            <p className="text-[14px] font-semibold text-ink">Venta</p>
            <p className="text-[11.5px] text-muted-foreground">Configurá tu comercio en cuatro pasos</p>
          </div>
        </div>

        <ol className="mb-7 flex items-center gap-2">
          {steps.map((label, index) => {
            const done = index < step;
            const active = index === step;
            return (
              <li className="flex flex-1 items-center gap-2" key={label}>
                <span
                  className={`nums flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                    done
                      ? 'bg-forest-ink text-lime-voltage'
                      : active
                        ? 'bg-lime-voltage text-forest-ink'
                        : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {done ? '✓' : index + 1}
                </span>
                <span
                  className={`text-[12px] ${active ? 'font-medium text-ink' : 'text-muted-foreground'}`}
                >
                  {label}
                </span>
                {index < steps.length - 1 ? <span className="h-px flex-1 bg-line" /> : null}
              </li>
            );
          })}
        </ol>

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
          <CardTitle className="display text-[26px] font-bold text-ink">Tu comercio</CardTitle>
          <CardDescription>Empezá con el nombre y la dirección del local.</CardDescription>
        </CardHeader>
        <CardContent>
          <ActionForm action={createTenant} className="flex flex-col gap-4">
            <Field label="Nombre del comercio" name="name" placeholder="Kiosco La Esquina" required />
            <Field label="Dirección" name="address" placeholder="Av. Rivadavia 1234" />
            <Field label="CUIT (opcional)" name="cuit" placeholder="20-12345678-9" />
            <Button className="mt-2" size="lg" type="submit">
              Continuar
            </Button>
          </ActionForm>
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
          <CardTitle className="display text-[26px] font-bold text-ink">Imagen del comercio</CardTitle>
          <CardDescription>Podés dejar el logo y la portada para después.</CardDescription>
        </CardHeader>
        <CardContent>
          <ActionForm action={saveBranding} className="flex flex-col gap-4">
            <Field label="URL del logo" name="logoUrl" placeholder="https://..." defaultValue={tenant.logoUrl ?? ''} />
            <Field label="URL de la imagen" name="imageUrl" placeholder="https://..." defaultValue={tenant.imageUrl ?? ''} />
            <Button className="mt-2" size="lg" type="submit">
              Continuar
            </Button>
          </ActionForm>
        </CardContent>
      </OnboardingShell>
    );
  }

  if (tenant.onboardingStep === 'employees') {
    return (
      <OnboardingShell step={2}>
        <CardHeader>
          <CardTitle className="display text-[26px] font-bold text-ink">Tu equipo</CardTitle>
          <CardDescription>Invitá por email de Google a quienes van a vender.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <ActionForm action={inviteEmployee} className="flex flex-col gap-4" resetOnSuccess>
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
            <Button size="lg" type="submit" variant="outline">
              Agregar empleado
            </Button>
          </ActionForm>
          <ActionForm action={finishEmployees}>
            <Button className="w-full" size="lg" type="submit">
              Ya cargué mi equipo, continuar
            </Button>
          </ActionForm>
        </CardContent>
      </OnboardingShell>
    );
  }

  redirect('/productos');
}


