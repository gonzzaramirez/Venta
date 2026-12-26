import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isHttpAccessFallbackError, isRedirectError } from '../lib/router-errors';

test('detects NEXT_REDIRECT control-flow errors thrown by server action redirects', () => {
  const redirectError = Object.assign(new Error('NEXT_REDIRECT'), {
    digest: 'NEXT_REDIRECT;push;/caja;307;',
    handled: true,
  });

  assert.equal(isRedirectError(redirectError), true);
  assert.equal(isRedirectError(Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;replace;/a?x=1;2;307;' })), true);
});

test('detects HTTP access fallback control-flow errors separately from redirects', () => {
  const notFoundError = Object.assign(new Error('NEXT_HTTP_ERROR_FALLBACK'), {
    digest: 'NEXT_HTTP_ERROR_FALLBACK;404',
  });

  assert.equal(isHttpAccessFallbackError(notFoundError), true);
  assert.equal(isRedirectError(notFoundError), false);
});

test('does not misclassify real action errors', () => {
  assert.equal(isRedirectError(new Error('Monto inválido')), false);
  assert.equal(isHttpAccessFallbackError(new Error('Monto inválido')), false);
  assert.equal(isRedirectError(new Error('NEXT_REDIRECT')), false);
  assert.equal(isRedirectError(Object.assign(new Error('boom'), { digest: 'abc123hash' })), false);
  assert.equal(isRedirectError('NEXT_REDIRECT'), false);
  assert.equal(isRedirectError(null), false);
  assert.equal(isRedirectError(undefined), false);
});
