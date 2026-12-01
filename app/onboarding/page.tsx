import { eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { saveBranding, createTenant, finishEmployees, inviteEmployee } from '@/app/actions/onboarding';
import { Field } from '@/components/ui/field';
import { db } from '@/db';
import { tenants } from '@/db/schema';
import { getAuthContext } from '@/lib/auth-context';

export const instant = false;

const steps = ['Comercio', 'Imagen', 'Equipo', 'Mercadería'];

function Shell({ step, children }: { step: number; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen justify-center bg-neutral-50 px-6 py-16">
      <div className="w-full max-w-xl">
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">Venta</h1>
        <p className="mt-1 text-sm text-neutral-600">Configurá tu comercio en cuatro pasos.</p>
        <ol className="mt-8 flex gap-2">
          {steps.map((label, index) => (
            <li
              key={label}
              className={`h-1 flex-1 rounded-full ${index <= step ? 'bg-neutral-900' : 'bg-neutral-200'}`}
              aria-label={label}
            />
          ))}
        </ol>
        <div className="mt-8 rounded-xl border border-neutral-200 bg-white p-8 shadow-sm">{children}</div>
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
        <h2 className="text-lg font-semibold text-neutral-900">Tu comercio</h2>
        <p className="mt-1 text-sm text-neutral-600">Empezá con los datos básicos.</p>
        <form action={createTenant} className="mt-6 flex flex-col gap-5">
          <Field label="Nombre del comercio" name="name" placeholder="Kiosco La Esquina" required />
          <Field label="Dirección" name="address" placeholder="Av. Rivadavia 1234" />
          <Field label="CUIT (opcional)" name="cuit" placeholder="20-12345678-9" />
          <button
            type="submit"
            className="rounded-lg bg-neutral-900 px-4 py-3 text-sm font-medium text-white hover:bg-neutral-800"
          >
            Continuar
          </button>
        </form>
      </Shell>
    );
  }

  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, ctx.tenantId)).limit(1);
  if (!tenant) redirect('/onboarding');

  if (tenant.onboardingStep === 'branding') {
    return (
      <Shell step={1}>
        <h2 className="text-lg font-semibold text-neutral-900">Imagen de tu comercio</h2>
        <p className="mt-1 text-sm text-neutral-600">Podés dejarlo para después.</p>
        <form action={saveBranding} className="mt-6 flex flex-col gap-5">
          <Field label="URL del logo" name="logoUrl" placeholder="https://..." defaultValue={tenant.logoUrl ?? ''} />
          <Field label="URL de la imagen" name="imageUrl" placeholder="https://..." defaultValue={tenant.imageUrl ?? ''} />
          <button type="submit" className="rounded-lg bg-neutral-900 px-4 py-3 text-sm font-medium text-white hover:bg-neutral-800">
            Continuar
          </button>
        </form>
      </Shell>
    );
  }

  if (tenant.onboardingStep === 'employees') {
    return (
      <Shell step={2}>
        <h2 className="text-lg font-semibold text-neutral-900">Tu equipo</h2>
        <p className="mt-1 text-sm text-neutral-600">Invitá por email de Google a quienes van a vender.</p>
        <form action={inviteEmployee} className="mt-6 flex flex-col gap-5">
          <Field label="Email de Google" name="email" type="email" placeholder="empleado@gmail.com" required />
          <label className="flex flex-col gap-2 text-sm text-neutral-700">
            <span className="font-medium text-neutral-900">Rol</span>
            <select name="role" className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-neutral-900 outline-none focus:border-neutral-900">
              <option value="employee">Empleado</option>
              <option value="admin">Administrador</option>
            </select>
          </label>
          <button type="submit" className="rounded-lg border border-neutral-300 px-4 py-3 text-sm font-medium text-neutral-900 hover:bg-neutral-50">
            Agregar empleado
          </button>
        </form>
        <form action={finishEmployees} className="mt-4">
          <button type="submit" className="text-sm font-medium text-neutral-900 underline underline-offset-4">
            Ya cargué mi equipo, continuar
          </button>
        </form>
      </Shell>
    );
  }

  redirect('/productos');
}
