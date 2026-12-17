import type { Role } from '@/types/hanym';

/**
 * Hanym Management Operation System — Route Access Map
 *
 * Peta route yang boleh diakses tiap role.
 * Modul ini murni (tanpa lucide/react) agar aman diimpor dari Next.js middleware (edge).
 */
export const ROUTE_ACCESS_MAP: Record<Role, readonly string[]> = {
  Boxer: [
    '/dashboard',
    '/demo-slots',
    '/sp',
    '/payroll',
    '/leaderboard',
    '/archive',
    '/kasbon',
    '/boxer',
  ],
  Demonstrator: [
    '/dashboard',
    '/demo-slots',
    '/sp',
    '/payroll',
    '/leaderboard',
    '/archive',
    '/kasbon',
    '/demonstrator',
  ],
  Gudang: [
    '/dashboard',
    '/sp',
    '/inventory',
    '/penagihan',
    '/leaderboard',
    '/archive',
    '/gudang',
  ],
  Kurir: [
    '/dashboard',
    '/sp',
    '/penagihan',
    '/leaderboard',
    '/archive',
    '/kurir',
  ],
  Admin: [
    '/dashboard',
    '/demo-slots',
    '/sp',
    '/inventory',
    '/penagihan',
    '/kasbon',
    '/closing',
    '/payroll',
    '/leaderboard',
    '/archive',
    '/admin',
  ],
  Owner: [
    '/dashboard',
    '/demo-slots',
    '/sp',
    '/inventory',
    '/penagihan',
    '/kasbon',
    '/closing',
    '/payroll',
    '/leaderboard',
    '/archive',
    '/admin',
    '/owner',
  ],
};

/**
 * Cek apakah role diizinkan mengakses route tertentu (termasuk sub-route).
 */
export function hasRouteAccess(role: Role, pathname: string): boolean {
  const allowedRoutes = ROUTE_ACCESS_MAP[role];
  if (!allowedRoutes) return false;

  const normalizedPath = pathname === '/' ? '/dashboard' : pathname;

  return allowedRoutes.some((route) => {
    if (route === normalizedPath) return true;
    return normalizedPath.startsWith(`${route}/`);
  });
}

/**
 * Route default untuk role (semua role landing di dashboard masing-masing).
 */
export function getDefaultRouteForRole(_role: Role): string {
  return '/dashboard';
}
