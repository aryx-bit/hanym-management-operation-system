import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  applyAuthCookiesOn,
  clearAuthCookiesOn,
  getSessionUser,
  REFRESH_COOKIE,
  rotateRefreshToken,
} from '@/server/auth';
import { handleApiError, jsonOk } from '@/server/http';

export async function GET() {
  try {
    const current = await getSessionUser();
    if (current) {
      return jsonOk({ user: current });
    }
    const jar = await cookies();
    const refresh = jar.get(REFRESH_COOKIE)?.value;
    if (refresh) {
      const rotated = await rotateRefreshToken(refresh);
      if (rotated) {
        const res = jsonOk({ user: rotated.user });
        applyAuthCookiesOn(res, rotated.accessToken, rotated.refreshToken);
        return res;
      }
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
    return NextResponse.json(
      {
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Sesi tidak ditemukan',
          details: {},
        },
      },
      { status: 401 },
    );
  } catch (err) {
    return handleApiError(err);
  }
}
