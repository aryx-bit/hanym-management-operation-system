import { cookies } from 'next/headers';
import { clearAuthCookies, REFRESH_COOKIE, revokeRefreshToken } from '@/server/auth';
import { handleApiError, jsonOk } from '@/server/http';

export async function POST() {
  try {
    const jar = await cookies();
    const refresh = jar.get(REFRESH_COOKIE)?.value;
    if (refresh) {
      await revokeRefreshToken(refresh);
    }
    await clearAuthCookies();
    return jsonOk({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
