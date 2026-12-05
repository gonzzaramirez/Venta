import 'dotenv/config';
import assert from 'node:assert/strict';
import test from 'node:test';
import { isMockAuthEnabled, mockAuthorize } from '../auth';

test('mock gate is development-only and opt-in', () => {
  assert.equal(isMockAuthEnabled({ MOCK_AUTH: 'true', NODE_ENV: 'development' }), true);
  assert.equal(
    isMockAuthEnabled({ MOCK_AUTH: 'true', NODE_ENV: 'production', APP_ENV: 'development' }),
    true,
  );
  assert.equal(isMockAuthEnabled({ MOCK_AUTH: 'true', NODE_ENV: 'production' }), false);
  assert.equal(isMockAuthEnabled({ MOCK_AUTH: 'false', NODE_ENV: 'development' }), false);
  assert.equal(isMockAuthEnabled({ MOCK_AUTH: undefined, NODE_ENV: 'development' }), false);
});

test('mock identity normalizes email and rejects invalid input', async () => {
  const user = await mockAuthorize({ email: ' Demo@Venta.TEST ', name: ' Demo ' });
  assert.equal(user?.id, 'mock:demo@venta.test');
  assert.equal(user?.email, 'demo@venta.test');
  assert.equal(user?.name, 'Demo');
  assert.equal(await mockAuthorize({ email: 'notanemail' }), null);
  assert.equal(await mockAuthorize({ email: '' }), null);
});
