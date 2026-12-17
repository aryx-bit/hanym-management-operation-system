import { jwtVerify } from 'jose';
import { NextResponse, type NextRequest } from 'next/server';
import { getDefaultRouteForRole, hasRouteAccess } from '@/config/route-access';
import { readJwtSecret } from '@/lib/auth-secret';
import { normalizeRole } from '@/lib/role';

/**
 * Hanym Management Operation System — Server-side Route Protection & CSRF Guard
 *
 * - Verifikasi cookie akses (JWT HS256) sebelum halaman app dirender.
 * - Cek role terhadap ROUTE_ACCESS_MAP; role yang tidak berhak dialihkan ke /dashboard.
 * - Bila access token kedaluwarsa tetapi refresh cookie masih ada, arahkan ke
 *   /api/auth/refresh agar sesi dipulihkan tanpa memaksa user login ulang.
 * - Mutasi API (/api/* non-GET) wajib same-origin berdasarkan header
 *   Origin / Sec-Fetch-Site / Referer.
 */

const ACCESS_COOKIE = 'hanyym_access';
const REFRESH_COOKIE = 'hanyym_refresh';

const PUBLIC_PATHS = ['/login', '/age-consent', '/privacy', '/terms'];
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function redirectTo(req: NextRequest, pathname: string): NextResponse {
  const url = req.nextUrl.clone();
  url.pathname = pathname;
  url.search = '';
  return NextResponse.redirect(url);
}

function redirectToRefresh(req: NextRequest): NextResponse {
  const url = req.nextUrl.clone();
  const nextPath = `${req.nextUrl.pathname}${req.nextUrl.search}`;
  url.pathname = '/api/auth/refresh';
  url.search = `?next=${encodeURIComponent(nextPath)}`;
  return NextResponse.redirect(url);
}

function isSameOriginMutation(req: NextRequest): boolean {
  const secFetchSite = req.headers.get('sec-fetch-site');
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }

  const expectedHost = req.nextUrl.host;
  const origin = req.headers.get('origin');
  if (origin) {
    try {
      return new URL(origin).origin === req.nextUrl.origin && new URL(origin).host === expectedHost;
    } catch {
      return false;
    }
  }

  const referer = req.headers.get('referer');
  if (referer) {
    try {
      return new URL(referer).origin === req.nextUrl.origin && new URL(referer).host === expectedHost;
    } catch {
      return false;
    }
  }

  // Klien non-browser (curl/test internal) tanpa Origin/Referer tetap
  // dilindungi autentikasi cookie/JWT pada route masing-masing.
  return true;
}

function csrfRejected(): NextResponse {
  return NextResponse.json(
    {
      error: {
        code: 'CSRF_BLOCKED',
        message: 'Permintaan lintas situs ditolak',
        details: {},
      },
    },
    { status: 403 },
  );
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Proteksi CSRF untuk seluruh mutasi API.
  if (pathname.startsWith('/api/') && !SAFE_METHODS.has(req.method.toUpperCase())) {
    if (!isSameOriginMutation(req)) {
      return csrfRejected();
    }
    return NextResponse.next();
  }
  // Refresh GET rotates a one-time credential, so it is treated as a
  // state-changing navigation and must not be triggerable cross-site.
  if (pathname === '/api/auth/refresh' && req.method.toUpperCase() === 'GET') {
    if (!isSameOriginMutation(req)) {
      return csrfRejected();
    }
    return NextResponse.next();
  }

  // Lewatkan halaman publik, API, aset internal Next, dan file statis.
  if (
    PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`)) ||
    pathname.startsWith('/api/') ||
    pathname.startsWith('/_next/') ||
    pathname === '/favicon.ico' ||
    pathname === '/robots.txt'
  ) {
    return NextResponse.next();
  }

  // Root page menangani redirect sendiri (server component).
  if (pathname === '/') {
    return NextResponse.next();
  }

  const hasRefreshCookie = Boolean(req.cookies.get(REFRESH_COOKIE)?.value);
  const token = req.cookies.get(ACCESS_COOKIE)?.value;
  if (!token) {
    return hasRefreshCookie ? redirectToRefresh(req) : redirectTo(req, '/login');
  }

  try {
    const { payload } = await jwtVerify(token, readJwtSecret());
    if (typeof payload.role !== 'string') {
      return hasRefreshCookie ? redirectToRefresh(req) : redirectTo(req, '/login');
    }
    const role = normalizeRole(payload.role);

    if (!hasRouteAccess(role, pathname)) {
      return redirectTo(req, getDefaultRouteForRole(role));
    }

    return NextResponse.next();
  } catch {
    // Token tidak valid / kedaluwarsa → coba refresh bila cookie tersedia.
    return hasRefreshCookie ? redirectToRefresh(req) : redirectTo(req, '/login');
  }
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots.txt).*)'],
};
