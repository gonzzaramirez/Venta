import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allocateBatchDeductions, classifyBatchExpiry } from '../lib/batches';

test('allocateBatchDeductions consumes earliest-expiring batches first under FEFO', () => {
  const batches = [
    {
      id: 'older-later-exp',
      quantity: 5,
      receivedAt: new Date('2026-10-01T00:00:00Z'),
      expiresAt: new Date('2027-03-01T00:00:00Z'),
    },
    {
      id: 'newer-sooner-exp',
      quantity: 3,
      receivedAt: new Date('2026-11-01T00:00:00Z'),
      expiresAt: new Date('2026-12-10T00:00:00Z'),
    },
    {
      id: 'no-exp',
      quantity: 10,
      receivedAt: new Date('2026-09-01T00:00:00Z'),
      expiresAt: null,
    },
  ];

  const fefo = allocateBatchDeductions(batches, 6, 'fefo');
  assert.deepEqual(fefo, [
    { batchId: 'newer-sooner-exp', deducted: 3, remaining: 0 },
    { batchId: 'older-later-exp', deducted: 3, remaining: 2 },
  ]);

  const fifo = allocateBatchDeductions(batches, 6, 'fifo');
  assert.deepEqual(fifo, [{ batchId: 'no-exp', deducted: 6, remaining: 4 }]);
});

test('classifyBatchExpiry distinguishes expired, soon and ok batches', () => {
  const now = new Date('2026-12-02T12:00:00Z');
  assert.equal(classifyBatchExpiry(new Date('2026-12-01T00:00:00Z'), now), 'expired');
  assert.equal(classifyBatchExpiry(new Date('2026-12-20T00:00:00Z'), now), 'soon');
  assert.equal(classifyBatchExpiry(new Date('2027-06-01T00:00:00Z'), now), 'ok');
  assert.equal(classifyBatchExpiry(null, now), 'none');
});
