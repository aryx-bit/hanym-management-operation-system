/**
 * Resolve a client address only when the deployment has a trusted proxy that
 * appends the actual client IP as the final X-Forwarded-For entry.
 *
 * X-Real-IP is intentionally ignored: trusting it while the proxy only appends
 * X-Forwarded-For would let a caller spoof X-Real-IP and bypass the IP bucket.
 */
export function resolveTrustedClientIp(
  headers: Pick<Headers, 'get'>,
  trustProxyHeaders: boolean,
): string {
  if (!trustProxyHeaders) return '';

  const chain = headers
    .get('x-forwarded-for')
    ?.split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

  return chain?.at(-1) ?? '';
}
