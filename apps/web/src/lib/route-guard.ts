/**
 * Hanym Management Operation System — Route Protection Utilities
 *
 * Utilitas untuk melindungi route berdasarkan role user.
 * Route protection utama berjalan di `apps/web/src/middleware.ts` (server-side),
 * dan `AppShell` memasang fallback guard di client untuk navigasi SPA.
 */

import { redirect } from 'next/navigation';
import { getDefaultPermissionsForRole } from '@/store/hanym-store';
import {
  hasRouteAccess,
  getDefaultRouteForRole,
} from '@/config/route-access';
import type { Role, PermissionKey } from '@/types/hanym';

/**
 * Cek apakah user dengan role tertentu diizinkan mengakses pathname.
 * Jika tidak diizinkan, redirect ke dashboard default role tersebut.
 *
 * Dipakai di Server Component (layout atau page) sebelum render konten.
 */
export function requireRouteAccess(role: Role | undefined | null, pathname: string): void {
  if (!role) {
    redirect('/login');
    return;
  }

  if (!hasRouteAccess(role, pathname)) {
    redirect(getDefaultRouteForRole(role));
    return;
  }
}

/**
 * Dapatkan permission default untuk role.
 * Digunakan untuk gate fitur spesifik dalam halaman.
 */
export function getRolePermissions(role: Role): PermissionKey[] {
  return getDefaultPermissionsForRole(role);
}

/**
 * Cek apakah role memiliki permission tertentu.
 */
export function hasPermission(role: Role, permission: PermissionKey): boolean {
  return getDefaultPermissionsForRole(role).includes(permission);
}

export type { Role, PermissionKey };
