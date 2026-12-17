import { describe, expect, it } from 'vitest';
import { resolveTrustedClientIp } from '../../apps/web/src/server/client-ip.js';

describe('trusted reverse-proxy client IP resolution', () => {
  it('ignores forwarding headers unless the deployment trusts its proxy', () => {
    const headers = new Headers({
      'X-Forwarded-For': '198.51.100.10, 203.0.113.20',
      'X-Real-IP': '192.0.2.50',
    });

    expect(resolveTrustedClientIp(headers, false)).toBe('');
  });

  it('uses only the final appended X-Forwarded-For address and ignores X-Real-IP', () => {
    const headers = new Headers({
      'X-Forwarded-For': '198.51.100.10, 203.0.113.20',
      'X-Real-IP': '192.0.2.50',
    });

    expect(resolveTrustedClientIp(headers, true)).toBe('203.0.113.20');
    expect(resolveTrustedClientIp(new Headers({ 'X-Real-IP': '192.0.2.50' }), true)).toBe('');
  });
});
