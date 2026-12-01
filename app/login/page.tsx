import { signIn } from '@/auth';
import { HaloButton } from '@/components/ui/halo-button';
import { HaloField, HaloFieldContent, HaloFieldLabel } from '@/components/ui/halo-field';
import { HaloInput } from '@/components/ui/halo-input';

const mockAuth = process.env.MOCK_AUTH === 'true' && process.env.NODE_ENV !== 'production';

async function mockSignIn(formData: FormData) {
  'use server';
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const name = String(formData.get('name') ?? '').trim();
  await signIn('credentials', { email, name, redirectTo: '/' });
}

async function googleSignIn() {
  'use server';
  await signIn('google', { redirectTo: '/' });
}

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6 text-foreground">
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-8 shadow-sm">
        <h1 className="text-xl font-semibold tracking-tight">Venta</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {mockAuth
            ? 'Ingresá con tu email para comenzar (modo desarrollo).'
            : 'Ingresá con tu cuenta de Google para comenzar.'}
        </p>

        {mockAuth ? (
          <form action={mockSignIn} className="mt-8 flex flex-col gap-5">
            <HaloField>
              <HaloFieldLabel htmlFor="email">Email</HaloFieldLabel>
              <HaloFieldContent>
                <HaloInput
                  id="email"
                  name="email"
                  type="email"
                  placeholder="vos@ejemplo.com"
                  autoComplete="email"
                  required
                />
              </HaloFieldContent>
            </HaloField>
            <HaloField>
              <HaloFieldLabel htmlFor="name">Nombre (opcional)</HaloFieldLabel>
              <HaloFieldContent>
                <HaloInput
                  id="name"
                  name="name"
                  type="text"
                  placeholder="Tu nombre"
                  autoComplete="name"
                />
              </HaloFieldContent>
            </HaloField>
            <HaloButton type="submit">Ingresar</HaloButton>
          </form>
        ) : (
          <form action={googleSignIn} className="mt-8">
            <HaloButton type="submit">Ingresar con Google</HaloButton>
          </form>
        )}
      </div>
    </main>
  );
}
