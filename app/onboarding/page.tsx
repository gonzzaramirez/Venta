import { eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { saveBranding, createTenant, finishEmployees, inviteEmployee } from '@/app/actions/onboarding';
import { TextField as Field } from '@/components/forms/text-field';
import { HaloBadge } from '@/components/ui/halo-badge';
import { HaloButton } from '@/components/ui/halo-button';
import { HaloCard, HaloCardButton } from '@/components/ui/halo-card';
import { HaloField, HaloFieldContent, HaloFieldLabel } from '@/components/ui/halo-field';
import { HaloProgress } from '@/components/ui/halo-progress';
import {
  HaloSelect,
  HaloSelectContent,
  HaloSelectItem,
  HaloSelectTrailingIndicator,
  HaloSelectTrigger,
  HaloSelectValue,
} from '@/components/ui/halo-select';
import { db } from '@/db';
import { tenants } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';

export const instant = false;

const steps = ['Comercio', 'Imagen', 'Equipo', 'Mercadería'];

function Shell({ step, children }: { step: number; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen justify-center bg-background px-6 py-16">
      <div className="w-full max-w-xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">Venta</h1>
            <p className="mt-1 text-sm text-muted-foreground">Configurá tu comercio en cuatro pasos.</p>
          </div>
          <HaloBadge interactive={false} tabularNums translucent={false} variant="secondary">
            {step + 1}/{steps.length}
          </HaloBadge>
        </div>

        <HaloProgress
          aria-label={`Paso ${step + 1} de ${steps.length}: ${steps[step]}`}
          className="mt-8"
          label={steps[step]}
          max={steps.length}
          translucent={false}
          value={step + 1}
        />

        <HaloCard
          aria-label={steps[step]}
          className="mt-8"
          interactive={false}
          padding="lg"
          translucent={false}
        >
          <div className="flex flex-col gap-5">{children}</div>
        </HaloCard>
      </div>
    </main>
  );
}

export default async function OnboardingPage() {
  const ctx = await getAuthContext();
  if (!ctx) redirect('/login');

  if (!ctx.tenantId) {
    return (
      <Shell step={0}>
        <div className="flex flex-col gap-1.5">
          <h2 className="text-lg font-semibold text-foreground">Tu comercio</h2>
          <p className="text-sm text-muted-foreground">Empezá con los datos básicos.</p>
        </div>
        <form action={createTenant} className="flex flex-col gap-4">
          <Field label="Nombre del comercio" name="name" placeholder="Kiosco La Esquina" required />
          <Field label="Dirección" name="address" placeholder="Av. Rivadavia 1234" />
          <Field label="CUIT (opcional)" name="cuit" placeholder="20-12345678-9" />
          <div className="pt-1">
            <HaloButton translucent={false} type="submit">
              Continuar
            </HaloButton>
          </div>
        </form>
      </Shell>
    );
  }

  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, ctx.tenantId)).limit(1);
  if (!tenant) redirect('/onboarding');

  if (tenant.onboardingStep === 'branding') {
    return (
      <Shell step={1}>
        <div className="flex flex-col gap-1.5">
          <h2 className="text-lg font-semibold text-foreground">Imagen de tu comercio</h2>
          <p className="text-sm text-muted-foreground">Podés dejarlo para después.</p>
        </div>
        <form action={saveBranding} className="flex flex-col gap-4">
          <Field label="URL del logo" name="logoUrl" placeholder="https://..." defaultValue={tenant.logoUrl ?? ''} />
          <Field label="URL de la imagen" name="imageUrl" placeholder="https://..." defaultValue={tenant.imageUrl ?? ''} />
          <div className="pt-1">
            <HaloButton translucent={false} type="submit">
              Continuar
            </HaloButton>
          </div>
        </form>
      </Shell>
    );
  }

  if (tenant.onboardingStep === 'employees') {
    return (
      <Shell step={2}>
        <div className="flex flex-col gap-1.5">
          <h2 className="text-lg font-semibold text-foreground">Tu equipo</h2>
          <p className="text-sm text-muted-foreground">Invitá por email de Google a quienes van a vender.</p>
        </div>
        <form action={inviteEmployee} className="flex flex-col gap-4">
          <Field label="Email de Google" name="email" type="email" placeholder="empleado@gmail.com" required />
          <HaloField>
            <HaloFieldLabel htmlFor="role">Rol</HaloFieldLabel>
            <HaloFieldContent>
              <HaloSelect defaultValue="employee" name="role" placeholder="Elegí un rol" translucent={false}>
                <HaloSelectTrigger id="role">
                  <HaloSelectValue />
                  <HaloSelectTrailingIndicator />
                </HaloSelectTrigger>
                <HaloSelectContent>
                  <HaloSelectItem value="employee">Empleado</HaloSelectItem>
                  <HaloSelectItem value="admin">Administrador</HaloSelectItem>
                </HaloSelectContent>
              </HaloSelect>
            </HaloFieldContent>
          </HaloField>
          <div className="pt-1">
            <HaloCardButton type="submit" variant="secondary">
              Agregar empleado
            </HaloCardButton>
          </div>
        </form>
        <form action={finishEmployees}>
          <HaloCardButton type="submit" variant="secondary">
            Ya cargué mi equipo, continuar
          </HaloCardButton>
        </form>
      </Shell>
    );
  }

  redirect('/productos');
}
