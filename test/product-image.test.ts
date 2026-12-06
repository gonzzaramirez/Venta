import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sanitizeProductImageUrl } from '../lib/product-image';

test('sanitizeProductImageUrl accepts valid https/http URLs and empty values', () => {
  assert.equal(sanitizeProductImageUrl(''), null);
  assert.equal(sanitizeProductImageUrl('   '), null);
  assert.equal(sanitizeProductImageUrl(null), null);
  assert.equal(
    sanitizeProductImageUrl(' https://images.openfoodfacts.org/images/products/779/item.jpg '),
    'https://images.openfoodfacts.org/images/products/779/item.jpg',
  );
  assert.equal(
    sanitizeProductImageUrl('http://cdn.example.com/foto.png'),
    'http://cdn.example.com/foto.png',
  );
});

test('sanitizeProductImageUrl accepts safe base64 image data URIs and rejects unsafe ones', () => {
  const validWebp = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
  assert.equal(sanitizeProductImageUrl(validWebp), validWebp);

  assert.throws(() => sanitizeProductImageUrl('javascript:alert(1)'));
  assert.throws(() => sanitizeProductImageUrl('data:image/svg+xml;base64,PHN2Zz4='));
  assert.throws(() => sanitizeProductImageUrl('ftp://example.com/a.jpg'));
  assert.throws(() => sanitizeProductImageUrl('not-a-url'));
  assert.throws(() =>
    sanitizeProductImageUrl(`data:image/jpeg;base64,${'A'.repeat(230_000)}`),
  );
});
