function getErrorDigest(cause: unknown): string | null {
  if (typeof cause === 'object' && cause !== null && 'digest' in cause) {
    const digest = (cause as { digest: unknown }).digest;
    return typeof digest === 'string' ? digest : null;
  }
  return null;
}

/**
 * En Next 16 `redirect()` / `permanentRedirect()` dentro de una server action rechaza
 * la promesa en el cliente con un error cuyo `digest` empieza con `NEXT_REDIRECT;`,
 * aunque la navegación ya la ejecuta el router. No es un error de la operación.
 */
export function isRedirectError(cause: unknown): boolean {
  return getErrorDigest(cause)?.startsWith('NEXT_REDIRECT;') ?? false;
}

/**
 * `notFound()`, `forbidden()` y `unauthorized()` usan el digest `NEXT_HTTP_ERROR_FALLBACK;`
 * como señal de control de render; deben llegar al boundary de Next, no a un toast.
 */
export function isHttpAccessFallbackError(cause: unknown): boolean {
  return getErrorDigest(cause)?.startsWith('NEXT_HTTP_ERROR_FALLBACK;') ?? false;
}
