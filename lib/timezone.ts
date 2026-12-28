import { sql, type AnyColumn } from 'drizzle-orm';
import { DEFAULT_TIMEZONE } from './timezone-constants';

export { DEFAULT_TIMEZONE };

const SAFE_TIMEZONE_PATTERN = /^[A-Za-z0-9_/+.-]+$/;
const VALID_TIMEZONE_CACHE = new Map<string, boolean>();

function isValidTimeZone(candidate: string): boolean {
  if (!SAFE_TIMEZONE_PATTERN.test(candidate)) return false;
  const cached = VALID_TIMEZONE_CACHE.get(candidate);
  if (cached !== undefined) return cached;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate });
    VALID_TIMEZONE_CACHE.set(candidate, true);
    return true;
  } catch {
    VALID_TIMEZONE_CACHE.set(candidate, false);
    return false;
  }
}

export function normalizeTimezone(timezone: string | null | undefined): string {
  const candidate = timezone?.trim();
  if (candidate && isValidTimeZone(candidate)) {
    return candidate;
  }
  return DEFAULT_TIMEZONE;
}

/**
 * Emits a SQL string literal for an IANA timezone validated by both Intl and SAFE_TIMEZONE_PATTERN.
 * Using a literal instead of a bind parameter ensures PostgreSQL recognizes identical expressions
 * across SELECT, GROUP BY, and ORDER BY (distinct $1/$6 bind params fail Postgres GROUP BY checks).
 */
function timezoneLiteralSql(timezone: string) {
  const tz = normalizeTimezone(timezone);
  return sql.raw(`'${tz}'`);
}

/** SQL expression: start of the current local day in the tenant timezone, converted back to timestamptz. */
export function tenantDayStartSql(timezone: string) {
  const tz = timezoneLiteralSql(timezone);
  return sql`(date_trunc('day', now() AT TIME ZONE ${tz}) AT TIME ZONE ${tz})`;
}

/** SQL expression: YYYY-MM-DD formatted in the tenant timezone. */
export function tenantLocalDateSql(column: AnyColumn, timezone: string) {
  const tz = timezoneLiteralSql(timezone);
  return sql<string>`to_char(${column} AT TIME ZONE ${tz}, 'YYYY-MM-DD')`;
}

/** SQL expression: local YYYY-MM-DD for the current moment in the tenant timezone. */
export function tenantTodayKeySql(timezone: string) {
  const tz = timezoneLiteralSql(timezone);
  return sql<string>`to_char(now() AT TIME ZONE ${tz}, 'YYYY-MM-DD')`;
}

/** SQL expression: local hour (0-23) in the tenant timezone. */
export function tenantLocalHourSql(column: AnyColumn, timezone: string) {
  const tz = timezoneLiteralSql(timezone);
  return sql<number>`extract(hour from (${column} AT TIME ZONE ${tz}))::int`;
}

/**
 * Convierte una fecha y hora local (YYYY-MM-DD + hora/minuto) en la zona horaria indicada
 * a su instante UTC exacto, independientemente de la TZ del servidor o navegador.
 * Lanza error si el formato de fecha no es válido o el día no existe en el calendario.
 */
export function zonedLocalDateTimeToUtc(
  ymd: string,
  hour: number,
  minute: number,
  timezone: string,
): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
    throw new Error('La fecha ingresada no tiene un formato válido.');
  }
  const [y, m, d] = ymd.split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    throw new Error('La fecha ingresada no existe en el calendario.');
  }

  const tz = normalizeTimezone(timezone);
  const targetMs = Date.UTC(y, m - 1, d, hour, minute, 0, 0);
  const probe = new Date(targetMs);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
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
  );
  const offsetMs = observedAsUtc - targetMs;
  return new Date(targetMs - offsetMs);
}
