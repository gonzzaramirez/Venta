export type WeightInputUnit = 'kg' | 'g' | 'L';

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Normaliza texto numérico de cantidades/pesos:
 * - Si hay coma, la coma es decimal (y los puntos previos son de miles: "1.250,5").
 * - Si NO hay coma, el punto se interpreta como decimal ("0.350" kg = 0,350 kg, nunca 350).
 */
export function normalizeQuantityString(value: string): string {
  const trimmed = value.trim().replace(/\s+/g, '');
  if (!trimmed) return '';
  if (trimmed.includes(',')) {
    return trimmed.replace(/\./g, '').replace(',', '.');
  }
  return trimmed;
}

/**
 * Parsea cantidades decimales (stock, kilos, gramos, litros) con precisión de milésimas.
 * Lanza error con mensaje claro en español en vez de devolver 0 silencioso ante texto inválido.
 */
export function parseDecimalQuantity(
  value: unknown,
  options: { label?: string; requirePositive?: boolean; maxDecimals?: number } = {},
): number {
  const label = options.label ?? 'Cantidad';
  const maxDecimals = options.maxDecimals ?? 3;
  const invalidMessage = `${label}: ingresá un número válido (ej. 0,350 o 1,5).`;

  const cleaned = normalizeQuantityString(String(value ?? ''));
  if (!cleaned || !/^-?\d+(?:\.\d+)?$/.test(cleaned)) {
    throw new Error(invalidMessage);
  }

  const decimals = cleaned.includes('.') ? cleaned.split('.')[1].length : 0;
  if (decimals > maxDecimals) {
    throw new Error(`${label} admite hasta ${maxDecimals} decimales.`);
  }

  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) throw new Error(invalidMessage);
  const result = roundTo(parsed, maxDecimals);

  if (result < 0) throw new Error(`${label} no puede ser negativa.`);
  if (options.requirePositive && result <= 0) {
    throw new Error(`${label} debe ser mayor a cero.`);
  }
  return result;
}

/**
 * Convierte lo que carga el cajero en el diálogo de peso a la unidad base del producto
 * (`product.unit`):
 * - Si `productUnit` es `'kg'`, devuelve kilogramos (0,350 kg -> 0.35). Se permite ingresar en kg o g.
 * - Si `productUnit` es `'gram'`, devuelve gramos (0,35 kg -> 350 g). Se puede ingresar en g o kg.
 * - Si `productUnit` es `'liter'`, devuelve litros con decimal de coma o punto.
 */
export function quantityFromWeightInput(
  value: string,
  inputUnit: WeightInputUnit,
  productUnit: 'kg' | 'gram' | 'liter',
): number {
  const parsed = parseDecimalQuantity(value, {
    label: inputUnit === 'g' ? 'El peso en gramos' : inputUnit === 'L' ? 'El volumen' : 'El peso',
    requirePositive: true,
  });

  if (productUnit === 'liter') {
    return roundTo(inputUnit === 'L' || inputUnit === 'g' ? (inputUnit === 'g' ? parsed / 1000 : parsed) : parsed, 3);
  }

  if (productUnit === 'kg') {
    const kg = inputUnit === 'g' ? parsed / 1000 : parsed;
    return roundTo(kg, 3);
  }

  // productUnit === 'gram'
  const grams = inputUnit === 'kg' ? parsed * 1000 : inputUnit === 'L' ? parsed * 1000 : parsed;
  return roundTo(grams, 3);
}
