'use client';

import { gooeyToast } from '@/components/ui/goey-toaster';
import type { ActionResult } from '@/lib/action-result';
import { userFacingErrorMessage } from '@/lib/error-message';
import { isRedirectError } from '@/lib/router-errors';

export type { ActionResult };

export type ToastTone = 'success' | 'error' | 'info' | 'warning';

/** Aviso corto y consistente para todas las acciones de la app. */
export function notify(title: string, description?: string, tone: ToastTone = 'success') {
  const options = { description, duration: tone === 'error' ? 5200 : 3400 };
  if (tone === 'error') return gooeyToast.error(title, options);
  if (tone === 'info') return gooeyToast.info(title, options);
  if (tone === 'warning') return gooeyToast.warning(title, options);
  return gooeyToast.success(title, options);
}

export function notifyError(
  cause: unknown,
  fallback = 'No pudimos guardar los cambios. Revisá los datos e intentá de nuevo.',
) {
  if (isRedirectError(cause)) return;
  const message = userFacingErrorMessage(cause, fallback);
  if (message === fallback) console.error('Acción fallida:', cause);
  return notify('No se pudo completar', message, 'error');
}
