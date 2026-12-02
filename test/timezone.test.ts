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
