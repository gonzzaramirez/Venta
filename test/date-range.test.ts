import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveDateRange } from '../lib/date-range';

test('resolveDateRange computes local boundaries in Argentina timezone', () => {
  // 2026-12-02 15:00 ART = 2026-12-02 18:00 UTC
  const now = new Date('2026-12-02T18:00:00.000Z');
  const today = resolveDateRange({ range: 'today' }, 'America/Argentina/Buenos_Aires', '30d', now);

  assert.equal(today.preset, 'today');
  assert.equal(today.fromInput, '2026-12-02');
  assert.equal(today.toInput, '2026-12-02');
  // 00:00 ART = 03:00 UTC
  assert.equal(today.fromDate?.toISOString(), '2026-12-02T03:00:00.000Z');
  // 23:59:59.999 ART = next day 02:59:59.999 UTC
  assert.equal(today.toDate?.toISOString(), '2026-12-03T02:59:59.999Z');

  const prevMonth = resolveDateRange(
    { range: 'prev_month' },
    'America/Argentina/Buenos_Aires',
    '30d',
    now,
  );
  assert.equal(prevMonth.fromInput, '2026-11-01');
  assert.equal(prevMonth.toInput, '2026-11-30');

  const all = resolveDateRange({ range: 'all' }, 'America/Argentina/Buenos_Aires', '30d', now);
  assert.equal(all.fromDate, null);
  assert.equal(all.toDate, null);
});

test('resolveDateRange swaps inverted custom dates cleanly', () => {
  const custom = resolveDateRange(
    { range: 'custom', from: '2026-12-10', to: '2026-12-01' },
    'UTC',
  );
  assert.equal(custom.fromInput, '2026-12-01');
  assert.equal(custom.toInput, '2026-12-10');
});
