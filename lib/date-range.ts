import { normalizeTimezone } from '@/lib/timezone';

export type DateRangePreset =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | 'month'
  | 'prev_month'
  | 'all'
  | 'custom';

export const DATE_RANGE_LABELS: Record<DateRangePreset, string> = {
  today: 'Hoy',
  yesterday: 'Ayer',
  '7d': 'Últimos 7 días',
  '30d': 'Últimos 30 días',
  month: 'Este mes',
  prev_month: 'Mes pasado',
  all: 'Todo el historial',
  custom: 'Personalizado',
};

export type ResolvedDateRange = {
  preset: DateRangePreset;
  label: string;
  fromDate: Date | null;
  toDate: Date | null;
  fromInput: string;
  toInput: string;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function localYmd(date: Date, timeZone: string): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');
  return { year: get('year'), month: get('month'), day: get('day') };
}

function formatYmd(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Converts a local calendar date (YYYY-MM-DD at 00:00:00 or 23:59:59.999) in the given IANA timezone
 * into its exact UTC Date instant.
 */
function zonedBoundaryToUtc(ymd: string, timeZone: string, endOfDay: boolean): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  const targetMs = Date.UTC(
    y,
    m - 1,
    d,
    endOfDay ? 23 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 999 : 0,
  );
  // Estimate timezone offset at this instant using Intl.
  const probe = new Date(targetMs);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(probe);
  const num = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');
  const observedAsUtc = Date.UTC(
    num('year'),
    num('month') - 1,
    num('day'),
    num('hour'),
    num('minute'),
    num('second'),
    endOfDay ? 999 : 0,
  );
  const offsetMs = observedAsUtc - targetMs;
  return new Date(targetMs - offsetMs);
}

function addDays(ymd: string, delta: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return formatYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function resolveDateRange(
  params: { range?: string; from?: string; to?: string },
  timezone: string,
  defaultPreset: DateRangePreset = '30d',
  now: Date = new Date(),
): ResolvedDateRange {
  const tz = normalizeTimezone(timezone);
  const todayParts = localYmd(now, tz);
  const todayStr = formatYmd(todayParts.year, todayParts.month, todayParts.day);

  const rawRange = (params.range ?? '').trim() as DateRangePreset;
  const fromParam = params.from && DATE_RE.test(params.from) ? params.from : '';
  const toParam = params.to && DATE_RE.test(params.to) ? params.to : '';

  let preset: DateRangePreset =
    rawRange in DATE_RANGE_LABELS ? rawRange : fromParam || toParam ? 'custom' : defaultPreset;

  if (preset === 'custom' && !fromParam && !toParam) {
    preset = defaultPreset;
  }

  let fromStr = '';
  let toStr = '';

  switch (preset) {
    case 'today':
      fromStr = todayStr;
      toStr = todayStr;
      break;
    case 'yesterday': {
      const y = addDays(todayStr, -1);
      fromStr = y;
      toStr = y;
      break;
    }
    case '7d':
      fromStr = addDays(todayStr, -6);
      toStr = todayStr;
      break;
    case '30d':
      fromStr = addDays(todayStr, -29);
      toStr = todayStr;
      break;
    case 'month':
      fromStr = formatYmd(todayParts.year, todayParts.month, 1);
      toStr = todayStr;
      break;
    case 'prev_month': {
      const firstThisMonth = new Date(Date.UTC(todayParts.year, todayParts.month - 1, 1));
      const lastPrevMonth = new Date(firstThisMonth.getTime() - 86_400_000);
      fromStr = formatYmd(lastPrevMonth.getUTCFullYear(), lastPrevMonth.getUTCMonth() + 1, 1);
      toStr = formatYmd(
        lastPrevMonth.getUTCFullYear(),
        lastPrevMonth.getUTCMonth() + 1,
        lastPrevMonth.getUTCDate(),
      );
      break;
    }
    case 'all':
      return {
        preset: 'all',
        label: DATE_RANGE_LABELS.all,
        fromDate: null,
        toDate: null,
        fromInput: '',
        toInput: '',
      };
    case 'custom':
      fromStr = fromParam;
      toStr = toParam;
      if (fromStr && toStr && fromStr > toStr) {
        [fromStr, toStr] = [toStr, fromStr];
      }
      break;
  }

  const label =
    preset === 'custom'
      ? `${fromStr || '...'} → ${toStr || '...'}`
      : DATE_RANGE_LABELS[preset];

  return {
    preset,
    label,
    fromDate: fromStr ? zonedBoundaryToUtc(fromStr, tz, false) : null,
    toDate: toStr ? zonedBoundaryToUtc(toStr, tz, true) : null,
    fromInput: fromStr,
    toInput: toStr,
  };
}
