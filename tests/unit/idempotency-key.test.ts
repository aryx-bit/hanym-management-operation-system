import { describe, expect, it } from 'vitest';
import { requireIdempotencyKey } from '../../apps/web/src/server/http.js';

function requestWithKey(key: string): Request {
  return {
    headers: {
      get: (name: string) => (name.toLowerCase() === 'idempotency-key' ? key : null),
    },
  } as unknown as Request;
}

describe('Idempotency-Key validation', () => {
  it('accepts printable ASCII keys from 8 through 128 characters', () => {
    expect(requireIdempotencyKey(requestWithKey('req-12345'))).toBe('req-12345');
    expect(() => requireIdempotencyKey(requestWithKey('x'.repeat(128)))).not.toThrow();
  });

  it('rejects empty, short, oversized, whitespace, and control-character keys', () => {
    for (const key of ['', 'short', 'x'.repeat(129), 'key with spaces', 'key\ninjected']) {
      expect(() => requireIdempotencyKey(requestWithKey(key))).toThrowError(
        expect.objectContaining({ code: 'IDEMPOTENCY_KEY_REQUIRED' }),
      );
    }
  });
});
