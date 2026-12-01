import { signIn } from '@/auth';

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-50 px-6">
      <div className="w-full max-w-sm rounded-xl border border-neutral-200 bg-white p-8 shadow-sm">
        <h1 className="text-xl font-semibold tracking-tight text-neutral-900">Venta</h1>
        <p className="mt-2 text-sm text-neutral-600">
          Ingresá con tu cuenta de Google para comenzar.
        </p>
        <form
          className="mt-8"
          action={async () => {
            'use server';
            await signIn('google', { redirectTo: '/' });
          }}
        >
          <button
            type="submit"
            className="w-full rounded-lg bg-neutral-900 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-neutral-800"
          >
            Ingresar con Google
          </button>
        </form>
      </div>
    </main>
  );
}
