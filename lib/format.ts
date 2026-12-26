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

const time = new Intl.DateTimeFormat('es-AR', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const dayMonth = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short' });
const weekdayShort = new Intl.DateTimeFormat('es-AR', { weekday: 'short' });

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

export function formatDate(value: Date | string) {
  return new Date(value).toLocaleDateString('es-AR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/** "14:32" — 24 h, como se lee un ticket. */
export function formatTime(value: Date | string) {
  return time.format(new Date(value));
}

/** "Hoy", "Ayer" o "lun 24 nov". */
export function formatDayLabel(value: Date | string) {
  const date = new Date(value);
  const today = new Date();
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOf(today) - startOf(date)) / 86_400_000);
  if (diffDays === 0) return 'Hoy';
  if (diffDays === 1) return 'Ayer';
  const label = `${weekdayShort.format(date)} ${dayMonth.format(date)}`;
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** "lun 24" — eje de gráfico. */
export function formatAxisDay(value: Date | string) {
  const date = new Date(value);
  const label = `${weekdayShort.format(date)} ${date.getDate()}`;
  return label.replace('.', '');
}

export function formatDateTimeFull(value: Date | string) {
  return `${formatDayLabel(value)} · ${formatTime(value)}`;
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


