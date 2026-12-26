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
