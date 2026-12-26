import { DEFAULT_TIMEZONE } from './timezone-constants';

const arsWhole = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const arsExact = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const number = new Intl.NumberFormat('es-AR');

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getDateFormatter(key: string, options: Intl.DateTimeFormatOptions, timeZone: string) {
  const cacheKey = `${key}|${timeZone}`;
  let formatter = formatterCache.get(cacheKey);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('es-AR', { ...options, timeZone });
    formatterCache.set(cacheKey, formatter);
  }
  return formatter;
}

const partFormatters = new Map<string, Intl.DateTimeFormat>();

/**
 * Devuelve la fecha local en formato `YYYY-MM-DD` dentro de la zona horaria indicada
 * (por defecto Argentina/Buenos_Aires), independientemente de la TZ del servidor o navegador.
 */
export function argentinaDateKey(value: Date | string | number, timeZone: string = DEFAULT_TIMEZONE): string {
  let partsFormatter = partFormatters.get(timeZone);
  if (!partsFormatter) {
    partsFormatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    partFormatters.set(timeZone, partsFormatter);
  }
  const parts = partsFormatter.formatToParts(new Date(value));
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/** Suma o resta días enteros a una clave `YYYY-MM-DD` sin depender de zona horaria. */
export function shiftDateKey(key: string, deltaDays: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const anchor = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12));
  anchor.setUTCDate(anchor.getUTCDate() + deltaDays);
  return anchor.toISOString().slice(0, 10);
}

/** Fin del día local argentino (`23:59:59.999 -03:00`) para una fecha `YYYY-MM-DD`. */
export function argentinaEndOfDay(key: string): Date {
  return new Date(`${key}T23:59:59.999-03:00`);
}

/** "$29.875" — centavos solo cuando existen. Es el formato de tablas y KPIs. */
export function formatARS(cents: number) {
  const value = Math.round(cents) / 100;
  const formatted =
    Math.abs(value % 1) < 0.005 ? arsWhole.format(value) : arsExact.format(value);
  return formatted.replace(/\u00a0/g, '');
}

/** "$29.875,00" — para tickets y comprobantes. */
export function formatARSExact(cents: number) {
  return arsExact.format(Math.round(cents) / 100);
}

/** "$29,9k" / "$1,2M" — para ejes de gráficos y espacios chicos. */
export function formatARSCompact(cents: number) {
  const value = Math.round(cents) / 100;
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `$${number.format(Math.round(value / 100_000) / 10)}M`;
  if (abs >= 10_000) return `$${number.format(Math.round(value / 1_000))}k`;
  return arsWhole.format(value);
}

export function formatNumber(value: number) {
  return number.format(value);
}

export function formatDate(value: Date | string, timeZone: string = DEFAULT_TIMEZONE) {
  return getDateFormatter(
    'date-short',
    { day: '2-digit', month: 'short', year: 'numeric' },
    timeZone,
  ).format(new Date(value));
}

/** "26/12/2026" en hora de Argentina (o la zona indicada). */
export function formatDateNumeric(value: Date | string, timeZone: string = DEFAULT_TIMEZONE) {
  return getDateFormatter(
    'date-numeric',
    { day: '2-digit', month: '2-digit', year: 'numeric' },
    timeZone,
  ).format(new Date(value));
}

/** "26/12/2026 14:32" en 24 h y hora argentina (sin segundos). */
export function formatDateTime(value: Date | string, timeZone: string = DEFAULT_TIMEZONE) {
  return `${formatDateNumeric(value, timeZone)} ${formatTime(value, timeZone)}`;
}

/** "14:32" — 24 h, en zona horaria Argentina por defecto (no la del servidor Node). */
export function formatTime(value: Date | string, timeZone: string = DEFAULT_TIMEZONE) {
  return getDateFormatter(
    'time-h23',
    { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' },
    timeZone,
  ).format(new Date(value));
}

/** "Hoy", "Ayer" o "lun 24 dic" — calculado siempre contra el calendario de Argentina. */
export function formatDayLabel(value: Date | string, timeZone: string = DEFAULT_TIMEZONE) {
  const key = argentinaDateKey(value, timeZone);
  const todayKey = argentinaDateKey(new Date(), timeZone);
  if (key === todayKey) return 'Hoy';
  if (key === shiftDateKey(todayKey, -1)) return 'Ayer';
  const date = new Date(value);
  const weekday = getDateFormatter('weekday', { weekday: 'short' }, timeZone).format(date);
  const dayMonth = getDateFormatter('day-month', { day: 'numeric', month: 'short' }, timeZone).format(date);
  const label = `${weekday} ${dayMonth}`;
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** "lun 24" — eje de gráfico, en fecha local argentina. */
export function formatAxisDay(value: Date | string, timeZone: string = DEFAULT_TIMEZONE) {
  const date = new Date(value);
  const weekday = getDateFormatter('weekday', { weekday: 'short' }, timeZone).format(date);
  const day = getDateFormatter('day-only', { day: 'numeric' }, timeZone).format(date);
  const label = `${weekday} ${day}`;
  return label.replace('.', '');
}

export function formatDateTimeFull(value: Date | string, timeZone: string = DEFAULT_TIMEZONE) {
  return `${formatDayLabel(value, timeZone)} · ${formatTime(value, timeZone)}`;
}

export function formatDelta(current: number, previous: number) {
  if (previous <= 0) return current > 0 ? { pct: null as number | null, direction: 'up' as const } : { pct: 0, direction: 'flat' as const };
  const pct = Math.round(((current - previous) / previous) * 100);
  return {
    pct,
    direction: pct > 0 ? ('up' as const) : pct < 0 ? ('down' as const) : ('flat' as const),
  };
}

/** Normaliza "1.234,56", "1.234" o "1234.56" a un string numérico con punto decimal. */
export function normalizeMoneyString(value: string): string {
  const normalized = value.trim().replace(/\s|\$/g, '');
  if (!normalized) return '';
  const lastComma = normalized.lastIndexOf(',');
  if (lastComma > -1) {
    // Coma decimal: los puntos son separadores de miles.
    return normalized.replace(/\./g, '').replace(',', '.');
  }
  if (/^\d{1,3}(\.\d{3})+$/.test(normalized)) {
    // "36.000" en es-AR es treinta y seis mil, no treinta y seis.
    return normalized.replace(/\./g, '');
  }
  return normalized.replace(/,/g, '');
}

/** Convierte "1.234,56", "1.234" o "1234.56" a centavos. */
export function centsFromInput(value: string) {
  const cleaned = normalizeMoneyString(value);
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
}

const METHOD_LABELS: Record<string, string> = {
  cash: 'Efectivo',
  debit: 'Débito',
  credit: 'Crédito',
  transfer: 'Transferencia',
  mercadopago: 'Mercado Pago',
  other: 'Otro',
};

export function methodLabel(method: string) {
  return METHOD_LABELS[method] ?? method;
}

const quantity = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 });

/** Unidades que se venden por peso o volumen. */
export function isWeightUnit(unit: string) {
  return unit === 'kg' || unit === 'gram' || unit === 'liter';
}

export function unitSuffix(unit: string) {
  if (unit === 'kg') return 'kg';
  if (unit === 'gram') return 'g';
  if (unit === 'liter') return 'L';
  return 'u.';
}

/** "0,5 kg", "2 u.", "1,25 L" */
export function formatQuantity(value: number, unit: string) {
  return `${quantity.format(value)} ${unitSuffix(unit)}`;
}

/** "$1.000 /kg" para productos que se venden por peso. */
export function formatUnitPrice(cents: number, unit: string) {
  return isWeightUnit(unit) ? `${formatARS(cents)} /${unitSuffix(unit)}` : formatARS(cents);
}
