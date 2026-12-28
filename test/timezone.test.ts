import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PgDialect } from 'drizzle-orm/pg-core';
import { sales } from '../db/schema';
import {
  DEFAULT_TIMEZONE,
  normalizeTimezone,
  tenantDayStartSql,
  tenantLocalDateSql,
  tenantLocalHourSql,
  zonedLocalDateTimeToUtc,
} from '../lib/timezone';

test('normalizeTimezone accepts valid IANA zones and falls back safely', () => {
  assert.equal(normalizeTimezone('America/Argentina/Buenos_Aires'), 'America/Argentina/Buenos_Aires');
  assert.equal(normalizeTimezone('America/Argentina/Cordoba'), 'America/Argentina/Cordoba');
  assert.equal(normalizeTimezone('UTC'), 'UTC');
  assert.equal(normalizeTimezone(''), DEFAULT_TIMEZONE);
  assert.equal(normalizeTimezone(null), DEFAULT_TIMEZONE);
  assert.equal(normalizeTimezone('Invalid/Timezone'), DEFAULT_TIMEZONE);
  assert.equal(normalizeTimezone("UTC'; DROP TABLE sales; --"), DEFAULT_TIMEZONE);
});

test('timezone SQL helpers emit validated constant literals without bind parameters', () => {
  const dialect = new PgDialect();
  const dateQuery = dialect.sqlToQuery(
    tenantLocalDateSql(sales.soldAt, 'America/Argentina/Buenos_Aires'),
  );
  assert.equal(dateQuery.params.length, 0);
  assert.ok(dateQuery.sql.includes("'America/Argentina/Buenos_Aires'"));

  const hourQuery = dialect.sqlToQuery(tenantLocalHourSql(sales.soldAt, 'UTC'));
  assert.equal(hourQuery.params.length, 0);
  assert.ok(hourQuery.sql.includes("'UTC'"));

  const dayStartQuery = dialect.sqlToQuery(tenantDayStartSql("bad'tz"));
  assert.equal(dayStartQuery.params.length, 0);
  assert.ok(dayStartQuery.sql.includes(`'${DEFAULT_TIMEZONE}'`));
});

test('zonedLocalDateTimeToUtc convierte hora local argentina a UTC y rechaza fechas inexistentes', () => {
  assert.equal(
    zonedLocalDateTimeToUtc('2026-12-28', 12, 0, 'America/Argentina/Buenos_Aires').toISOString(),
    '2026-12-28T15:00:00.000Z',
  );
  assert.equal(
    zonedLocalDateTimeToUtc('2026-12-28', 9, 0, 'UTC').toISOString(),
    '2026-12-28T09:00:00.000Z',
  );
  assert.throws(() => zonedLocalDateTimeToUtc('2026-02-31', 12, 0, 'UTC'), /no existe en el calendario/);
  assert.throws(() => zonedLocalDateTimeToUtc('28/12/2026', 12, 0, 'UTC'), /formato/);
});
