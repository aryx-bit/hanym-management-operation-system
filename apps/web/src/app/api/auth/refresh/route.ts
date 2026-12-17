import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  applyAuthCookiesOn,
  clearAuthCookiesOn,
  REFRESH_COOKIE,
  rotateRefreshToken,
} from '@/server/auth';
import { handleApiError, jsonOk } from '@/server/http';

function sanitizeNextPath(raw: string | null): string {
  if (!raw) return '/dashboard';
  try {
    const decoded = decodeURIComponent(raw);
    if (
      !decoded.startsWith('/') ||
      decoded.startsWith('//') ||
      decoded.includes('\\') ||
      decoded.includes('\r') ||
      decoded.includes('\n')
    ) {
      return '/dashboard';
    }
    return decoded;
  } catch {
    return '/dashboard';
  }
}

async function tryRotate() {
  const jar = await cookies();
  const refresh = jar.get(REFRESH_COOKIE)?.value;
  if (!refresh) return null;
  return rotateRefreshToken(refresh);
}

/**
 * GET /api/auth/refresh?next=/path
 * Dipakai middleware / layout saat access token kedaluwarsa namun refresh
 * cookie masih berlaku. Berhasil → set cookie baru lalu kembali ke halaman.
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const nextPath = sanitizeNextPath(url.searchParams.get('next'));
    const rotated = await tryRotate();

    if (!rotated) {
      const res = NextResponse.redirect(new URL('/login', url.origin));
      clearAuthCookiesOn(res);
      return res;
    }

    const res = NextResponse.redirect(new URL(nextPath, url.origin));
    applyAuthCookiesOn(res, rotated.accessToken, rotated.refreshToken);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}

/**
 * POST /api/auth/refresh
 * Dipakai apiFetch untuk memulihkan sesi setelah access token kedaluwarsa.
 */
export async function POST() {
  try {
    const rotated = await tryRotate();
    if (!rotated) {
      const res = NextResponse.json(
        {
          error: {
            code: 'SESSION_EXPIRED',
            message: 'Sesi berakhir, silakan masuk kembali',
            details: {},
          },
        },
        { status: 401 },
      );
      clearAuthCookiesOn(res);
      return res;
    }

    const res = jsonOk({ user: rotated.user });
    applyAuthCookiesOn(res, rotated.accessToken, rotated.refreshToken);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
