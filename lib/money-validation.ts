import { normalizeMoneyString } from '@/lib/format';

/** Máximo representable en columnas `integer` de 32 bits de Postgres (en centavos). */
export const MAX_MONEY_CENTS = 2_147_483_647;

/**
 * Convierte un importe ingresado en pesos a centavos válidos para columnas `integer`,
 * usando el mismo formato numérico argentino que la vista previa de la interfaz.
 */
export function parseMoneyCents(
  value: unknown,
  options: { label?: string; requirePositive?: boolean } = {},
): number {
  const { label, requirePositive = false } = options;
  const invalidMessage = label ? `${label} inválido` : 'Monto inválido';
  const positiveMessage = 'El monto debe ser mayor a cero';
  const tooLargeMessage = label
    ? `${label} es demasiado alto. Revisá la cantidad de ceros.`
    : 'El monto es demasiado grande. Revisá la cantidad de ceros.';

  const normalized = normalizeMoneyString(String(value ?? ''));
  if (!normalized) {
    if (requirePositive) throw new Error(positiveMessage);
    return 0;
  }

  if (!/^-?(?:\d+|\d*\.\d+)$/.test(normalized)) throw new Error(invalidMessage);
  const cents = Math.round(Number(normalized) * 100);
  if (!Number.isSafeInteger(cents) || cents < 0) throw new Error(invalidMessage);
  if (cents > MAX_MONEY_CENTS) throw new Error(tooLargeMessage);
  if (requirePositive && cents <= 0) throw new Error(positiveMessage);
  return cents;
}

/** Verifica que un total ya calculado entre en una columna `integer` de Postgres. */
export function fitsIntegerCents(cents: number): boolean {
  return Number.isInteger(cents) && Math.abs(cents) <= MAX_MONEY_CENTS;
}
