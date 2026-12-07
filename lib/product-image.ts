const MAX_REMOTE_URL_LENGTH = 2048;
// ~220 KB encoded data URL (enough for a crisp 360x360 WebP/JPEG thumbnail).
const MAX_DATA_URL_LENGTH = 220_000;
const SAFE_DATA_IMAGE_RE = /^data:image\/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;

/**
 * Validates and normalizes a product image URL or client-compressed base64 data URI.
 * Blocks unsafe schemes (javascript:, data:image/svg+xml, etc.) and oversized payloads.
 */
export function sanitizeProductImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('data:')) {
    if (trimmed.length > MAX_DATA_URL_LENGTH) {
      throw new Error('La imagen es demasiado pesada. Probá con una foto más chica.');
    }
    if (!SAFE_DATA_IMAGE_RE.test(trimmed)) {
      throw new Error('Formato de imagen no soportado. Usá JPG, PNG o WebP.');
    }
    return trimmed.replace(/\s+/g, '');
  }

  if (trimmed.length > MAX_REMOTE_URL_LENGTH) {
    throw new Error('La URL de imagen es demasiado larga.');
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('La URL de imagen debe comenzar con https:// o http://.');
    }
    return parsed.toString();
  } catch (error) {
    if (error instanceof Error && error.message.includes('URL de imagen')) {
      throw error;
    }
    throw new Error('La URL de imagen no es válida.');
  }
}
