'use client';

import { useRef, useTransition, type FormEvent, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { notify, notifyError, type ActionResult } from '@/lib/toast';
import { isHttpAccessFallbackError, isRedirectError } from '@/lib/router-errors';
import { cn } from '@/lib/utils';

/**
 * Formulario que llama a una server action, muestra el toast del resultado y
 * refresca los datos. Evita repetir try/catch en cada diálogo.
 */
export function ActionForm({
  action,
  success,
  children,
  className,
  onSuccess,
  resetOnSuccess = false,
}: {
  action: (formData: FormData) => Promise<ActionResult | void>;
  success?: { title: string; description?: string };
  children: ReactNode;
  className?: string;
  onSuccess?: (result: ActionResult | void) => void;
  resetOnSuccess?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const inFlightRef = useRef(false);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    const form = event.currentTarget;
    const formData = new FormData(form);

    startTransition(async () => {
      try {
        const result = await action(formData);
        const title = result?.title ?? success?.title ?? 'Listo';
        const description = result?.description ?? success?.description;
        notify(title, description);
        if (resetOnSuccess) formRef.current?.reset();
        router.refresh();
        onSuccess?.(result);
      } catch (cause) {
        if (isRedirectError(cause)) {
          // La navegación ya la hace el router; cerramos/limpiamos sin mostrar error.
          if (resetOnSuccess) formRef.current?.reset();
          onSuccess?.();
          return;
        }
        if (isHttpAccessFallbackError(cause)) {
          throw cause;
        }
        notifyError(cause);
      } finally {
        inFlightRef.current = false;
      }
    });
  };

  return (
    <form
      aria-busy={pending}
      className={cn(pending && 'opacity-80', className)}
      onSubmit={handleSubmit}
      ref={formRef}
    >
      <fieldset className="contents" disabled={pending}>
        {children}
      </fieldset>
    </form>
  );
}
