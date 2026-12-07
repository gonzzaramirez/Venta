import { connection } from 'next/server';
import { ArrowRight, ScanLine, Store, Wallet } from 'lucide-react';
import { isMockAuthEnabled, signIn } from '@/auth';
import { Button } from '@/components/ui/button';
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

const promises = [
  { icon: ScanLine, title: 'Escaneá y cobrá', detail: 'Enter agrega, F9 cobra. Sin mouse.' },
  { icon: Wallet, title: 'Caja que se cuadra sola', detail: 'El efectivo esperado se calcula por vos.' },
  { icon: Store, title: 'Todo en una pantalla', detail: 'Stock, ventas y reposición del día.' },
];

export default async function LoginPage() {
  await connection();
  const mockAuth = isMockAuthEnabled();

  return (
    <main className="grid min-h-svh lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-forest-deep p-10 text-paper lg:flex xl:p-14">
        <div className="flex items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-[10px] bg-lime-voltage text-forest-ink">
            <Store className="size-4.5" strokeWidth={2.2} />
          </div>
          <div>
            <p className="text-[14px] font-semibold">Venta</p>
            <p className="text-[11.5px] text-paper/45">Punto de venta</p>
          </div>
        </div>

        <div>
          <h1 className="display max-w-[420px] text-[44px] leading-[0.95] font-bold tracking-[-0.035em] text-paper xl:text-[54px]">
            El mostrador, sin fricción.
          </h1>
          <p className="mt-5 max-w-sm text-[14px] leading-relaxed text-paper/55">
            Un punto de venta que piensa en la cola del kiosco: vender rápido, reponer a tiempo y cerrar
            la caja sin cuentas a mano.
          </p>

          <ul className="mt-10 space-y-5">
            {promises.map((item) => (
              <li className="flex items-start gap-3" key={item.title}>
                <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-white/8 text-lime-voltage">
                  <item.icon className="size-3.5" />
                </span>
                <div>
                  <p className="text-[13px] font-medium text-paper">{item.title}</p>
                  <p className="text-[12px] text-paper/45">{item.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-[11px] text-paper/30">Hecho para locales chicos de Argentina.</p>
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 -bottom-24 size-80 rounded-full bg-lime-voltage/10 blur-3xl"
        />
      </section>

      <section className="flex items-center justify-center bg-background px-6 py-12">
        <div className="w-full max-w-[360px]">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="flex size-9 items-center justify-center rounded-[10px] bg-lime-voltage text-forest-ink">
              <Store className="size-4.5" strokeWidth={2.2} />
            </div>
            <div>
              <p className="text-[14px] font-semibold text-ink">Venta</p>
              <p className="text-[11.5px] text-muted-foreground">Punto de venta</p>
            </div>
          </div>

          <h2 className="display text-[26px] leading-tight font-bold text-ink">Entrá a tu comercio</h2>
          <p className="mt-1.5 text-[13px] text-muted-foreground">
            {mockAuth
              ? 'Modo desarrollo: usá cualquier email para entrar.'
              : 'Ingresá con la cuenta de Google del local.'}
          </p>

          {mockAuth ? (
            <form action={mockSignIn} className="mt-6 flex flex-col gap-3.5">
              <Field>
                <FieldLabel htmlFor="email">Email</FieldLabel>
                <FieldContent>
                  <Input
                    autoComplete="email"
                    className="h-10 rounded-[10px] border-line-strong bg-card"
                    id="email"
                    name="email"
                    placeholder="vos@ejemplo.com"
                    required
                    type="email"
                  />
                </FieldContent>
              </Field>
              <Field>
                <FieldLabel htmlFor="name">Nombre (opcional)</FieldLabel>
                <FieldContent>
                  <Input
                    autoComplete="name"
                    className="h-10 rounded-[10px] border-line-strong bg-card"
                    id="name"
                    name="name"
                    placeholder="Tu nombre"
                  />
                </FieldContent>
              </Field>
              <Button className="mt-2 w-full" size="lg" type="submit">
                Ingresar
                <ArrowRight className="size-4" />
              </Button>
            </form>
          ) : (
            <form action={googleSignIn} className="mt-6">
              <Button className="w-full" size="lg" type="submit">
                Ingresar con Google
              </Button>
            </form>
          )}

          <p className="mt-8 text-[11px] leading-relaxed text-muted-foreground/80">
            Tus datos quedan en tu base. Cada local ve solo lo suyo.
          </p>
        </div>
      </section>
    </main>
  );
}
