import { normalizeMoneyString } from '@/lib/format';

const MAX_INT_DIGITS = 10;
const MAX_DECIMAL_DIGITS = 2;

/**
 * Normaliza un valor crudo interno (sin puntos de miles, con `.` como separador
 * decimal y conservando `.` final mientras se escribe un decimal, ej. `"1234."`).
 */
export function normalizeRawMoney(value: string): string {
  const cleaned = value.replace(/[^\d.]/g, '');
  const dotIndex = cleaned.indexOf('.');
  if (dotIndex === -1) {
    const intPart = cleaned.slice(0, MAX_INT_DIGITS).replace(/^0+(?=\d)/, '');
    return intPart;
  }

  const intPart = cleaned
    .slice(0, dotIndex)
    .slice(0, MAX_INT_DIGITS)
    .replace(/^0+(?=\d)/, '');
  const decPart = cleaned.slice(dotIndex + 1).replace(/\./g, '').slice(0, MAX_DECIMAL_DIGITS);
  return `${intPart || '0'}.${decPart}`;
}

/** Convierte un valor entrante (prop/defaultValue con `.` o `,` decimal) a crudo interno. */
export function rawMoneyFromProp(value: string | number | undefined | null): string {
  if (value === undefined || value === null) return '';
  const text = String(value).replace(/\s|\$/g, '');
  if (!text) return '';
  if (text.includes(',')) {
    return normalizeRawMoney(text.replace(/\./g, '').replace(',', '.'));
  }
  return normalizeRawMoney(text);
}

/** Valor limpio para guardar/enviar (sin separador decimal colgando). */
export function cleanMoneyValue(raw: string): string {
  return raw.endsWith('.') ? raw.slice(0, -1) : raw;
}

/** Formatea el valor crudo para pantalla: miles con `.` y decimal con `,`. */
export function formatRawMoney(raw: string): string {
  if (!raw) return '';
  const dotIndex = raw.indexOf('.');
  const intPart = dotIndex === -1 ? raw : raw.slice(0, dotIndex);
  const grouped = (intPart || '0').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (dotIndex === -1) return grouped;
  return `${grouped},${raw.slice(dotIndex + 1)}`;
}

function rawFromDisplaySlice(slice: string): string {
  return slice.replace(/\./g, '').replace(',', '.');
}

/** Posición de cursor en `display` luego de `rawCount` caracteres de datos (saltea `.` de miles). */
export function displayOffsetFromRawCount(display: string, rawCount: number): number {
  if (rawCount <= 0) return 0;
  let count = 0;
  for (let i = 0; i < display.length; i++) {
    if (display[i] === '.') continue;
    count++;
    if (count === rawCount) return i + 1;
  }
  return display.length;
}

function cleanInsertedSegment(inserted: string): string {
  const stripped = inserted.replace(/[\s$]/g, '').replace(/[^0-9.,]/g, '');
  if (!stripped) return '';
  if (stripped.includes(',')) {
    return stripped.replace(/\./g, '').replace(',', '.').replace(/,/g, '');
  }
  // Una sola tecla `.` se interpreta como separador decimal (hábito en teclado numérico).
  if (stripped === '.') return '.';
  if (stripped.includes('.')) {
    return normalizeMoneyString(stripped).replace(/[^0-9.]/g, '');
  }
  return stripped;
}

/** Reemplaza el rango de display `[startDisplay, endDisplay)` insertando texto. */
export function replaceMoneyRange(
  prevRaw: string,
  startDisplay: number,
  endDisplay: number,
  insertedText: string,
  insertedIsRaw = false,
): { raw: string; cursor: number } {
  const prevDisplay = formatRawMoney(prevRaw);
  const beforeRaw = rawFromDisplaySlice(prevDisplay.slice(0, startDisplay));
  const afterRaw = rawFromDisplaySlice(prevDisplay.slice(endDisplay));

  const cleanIns = insertedIsRaw
    ? insertedText.replace(/[^0-9.]/g, '')
    : cleanInsertedSegment(insertedText);

  // No permitir un segundo separador decimal dentro del valor.
  const finalIns = beforeRaw.includes('.') || afterRaw.includes('.') ? cleanIns.replace(/\./g, '') : cleanIns;
  const nextRaw = normalizeRawMoney(beforeRaw + finalIns + afterRaw);
  const cursorRawCount = Math.min(nextRaw.length, beforeRaw.length + finalIns.length);
  const nextDisplay = formatRawMoney(nextRaw);
  return { raw: nextRaw, cursor: displayOffsetFromRawCount(nextDisplay, cursorRawCount) };
}

/** Calcula el nuevo valor y cursor a partir del `onChange` nativo del input. */
export function computeMoneyEdit(
  prevRaw: string,
  nextDisplay: string,
  nextCursorPos: number,
): { raw: string; cursor: number } {
  const prevDisplay = formatRawMoney(prevRaw);
  const cursor = Math.max(0, Math.min(nextCursorPos, nextDisplay.length));
  const tailLength = nextDisplay.length - cursor;

  let prefix = 0;
  const maxPrefix = Math.min(cursor, prevDisplay.length);
  while (prefix < maxPrefix && prevDisplay[prefix] === nextDisplay[prefix]) prefix++;

  let suffix = 0;
  const maxSuffix = Math.min(tailLength, prevDisplay.length - prefix);
  while (suffix < maxSuffix && prevDisplay[prevDisplay.length - 1 - suffix] === nextDisplay[nextDisplay.length - 1 - suffix]) {
    suffix++;
  }

  const startDisplay = prefix;
  const endDisplay = prevDisplay.length - suffix;
  const inserted = nextDisplay.slice(startDisplay, nextDisplay.length - suffix);
  return replaceMoneyRange(prevRaw, startDisplay, endDisplay, inserted);
}

/** Backspace/Delete que trata los puntos de miles como decorativos. */
export function deleteMoneyChar(
  prevRaw: string,
  pos: number,
  direction: 'backward' | 'forward',
): { raw: string; cursor: number } {
  const display = formatRawMoney(prevRaw);
  const cursor = Math.max(0, Math.min(pos, display.length));

  if (direction === 'backward') {
    if (cursor === 0) return { raw: prevRaw, cursor: 0 };
    let start = cursor - 1;
    if (display[start] === '.' && start > 0) start--;
    return computeMoneyEdit(prevRaw, display.slice(0, start) + display.slice(cursor), start);
  }

  if (cursor >= display.length) return { raw: prevRaw, cursor };
  let end = cursor + 1;
  if (display[cursor] === '.' && end < display.length) end++;
  return computeMoneyEdit(prevRaw, display.slice(0, cursor) + display.slice(end), cursor);
}
