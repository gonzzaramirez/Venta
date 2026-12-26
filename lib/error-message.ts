const MAX_TOAST_MESSAGE_LENGTH = 240;

/**
 * Devuelve un mensaje apto para mostrar en un toast. Oculta SQL crudo de Drizzle
 * (`Failed query: ...`), digests internos de Next o textos excesivamente largos.
 */
export function userFacingErrorMessage(cause: unknown, fallback: string): string {
  const raw =
    cause instanceof Error && typeof cause.message === 'string'
      ? cause.message
      : typeof cause === 'string'
        ? cause
        : '';

  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith('Failed query:')) return fallback;
  if (trimmed.startsWith('NEXT_')) return fallback;
  if (trimmed.length > MAX_TOAST_MESSAGE_LENGTH) return fallback;
  return trimmed;
}
