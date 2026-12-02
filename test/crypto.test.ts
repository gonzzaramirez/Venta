import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decryptSecret, encryptSecret } from '../lib/crypto';

test('encryptSecret y decryptSecret realizan ida y vuelta AES-256-GCM con IV aleatorio', () => {
  const original = 'APP_USR-1234567890-token-secreto-mercadopago';
  const c1 = encryptSecret(original);
  const c2 = encryptSecret(original);

  assert.notEqual(c1, original);
  assert.notEqual(c1, c2, 'Cada cifrado debe usar un IV distinto');
  assert.equal(c1.split('.').length, 3);
  assert.equal(decryptSecret(c1), original);
  assert.equal(decryptSecret(c2), original);
});

test('decryptSecret rechaza payloads adulterados o malformados', () => {
  const payload = encryptSecret('certificado-arca-privado');
  const [iv, tag, data] = payload.split('.');
  const tamperedData = Buffer.from(data, 'base64');
  tamperedData[0] = tamperedData[0] ^ 0xff;
  const tampered = `${iv}.${tag}.${tamperedData.toString('base64')}`;

  assert.throws(() => decryptSecret(tampered));
  assert.throws(() => decryptSecret('formato-invalido'));
});
