import { connection } from 'next/server';
import { Store } from 'lucide-react';
import { isMockAuthEnabled, signIn } from '@/auth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldContent, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

export const instant = false;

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

export default async function LoginPage() {
  await connection();
  const mockAuth = isMockAuthEnabled();

  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-6 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-[10px] bg-lime-voltage text-forest-ink">
            <Store className="size-5" />
          </div>
          <div>
            <p className="text-lg font-semibold tracking-tight text-forest-ink">Venta</p>
            <p className="text-xs text-muted-foreground">Punto de venta para kioscos</p>
          </div>
        </div>

        <h1 className="mb-6 text-4xl font-black tracking-[-0.04em] text-obsidian">
          Vendé rápido.
        </h1>

        <Card>
          <CardHeader>
            <CardTitle>Entrá a tu comercio</CardTitle>
            <CardDescription>
              {mockAuth
                ? 'Modo desarrollo: usá cualquier email para entrar.'
                : 'Ingresá con tu cuenta de Google.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {mockAuth ? (
              <form action={mockSignIn} className="flex flex-col gap-4">
                <Field>
                  <FieldLabel htmlFor="email">Email</FieldLabel>
                  <FieldContent>
                    <Input
                      id="email"
                      name="email"
                      type="email"
                      placeholder="vos@ejemplo.com"
                      autoComplete="email"
                      required
                    />
                  </FieldContent>
                </Field>
                <Field>
                  <FieldLabel htmlFor="name">Nombre (opcional)</FieldLabel>
                  <FieldContent>
                    <Input id="name" name="name" placeholder="Tu nombre" autoComplete="name" />
                  </FieldContent>
                </Field>
                <Button type="submit" size="lg" className="mt-2 w-full">
                  Ingresar
                </Button>
              </form>
            ) : (
              <form action={googleSignIn}>
                <Button type="submit" size="lg" className="w-full">
                  Ingresar con Google
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
