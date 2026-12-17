import { describe, expect, it } from 'vitest';
import { getVisibleNavigationItems } from '../../apps/web/src/config/navigation.js';
import { getDefaultPermissionsForRole } from '../../apps/web/src/store/hanym-store.js';
import type { Role } from '../../apps/web/src/types/hanym.js';

const EXPECTED_ROLE_NAVIGATION: Record<Role, readonly string[]> = {
  Boxer: [
    '/dashboard',
    '/demo-slots',
    '/sp',
    '/kasbon',
    '/payroll',
    '/leaderboard',
    '/archive',
  ],
  Demonstrator: [
    '/dashboard',
    '/demo-slots',
    '/sp',
    '/kasbon',
    '/payroll',
    '/leaderboard',
    '/archive',
  ],
  Gudang: [
    '/dashboard',
    '/sp',
    '/inventory',
    '/penagihan',
    '/leaderboard',
    '/archive',
  ],
  Kurir: ['/dashboard', '/sp', '/penagihan', '/leaderboard', '/archive'],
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
  ],
};

describe('role-aware navigation visibility', () => {
  it.each(Object.entries(EXPECTED_ROLE_NAVIGATION) as [Role, readonly string[]][])(
    'shows only the allowed navigation links for %s',
    (role, expectedHrefs) => {
      const visibleItems = getVisibleNavigationItems(
        role,
        getDefaultPermissionsForRole(role),
      );

      expect(visibleItems.map((item) => item.href)).toEqual(expectedHrefs);
    },
  );

  it('hides permission-gated links when the active role lacks their permission', () => {
    const adminItems = getVisibleNavigationItems('Admin', []);
    const ownerItems = getVisibleNavigationItems('Owner', []);

    expect(adminItems.map((item) => item.href)).not.toContain('/kasbon');
    expect(adminItems.map((item) => item.href)).not.toContain('/closing');
    expect(adminItems.map((item) => item.href)).not.toContain('/admin');
    expect(ownerItems.map((item) => item.href)).not.toContain('/kasbon');
    expect(ownerItems.map((item) => item.href)).not.toContain('/closing');
  });

  it('does not grant a link based on permission when its role is not allowed', () => {
    const boxerItems = getVisibleNavigationItems('Boxer', [
      'advances.manage',
      'closing.review',
      'admin.panel',
    ]);

    expect(boxerItems.map((item) => item.href)).toContain('/kasbon');
    expect(boxerItems.map((item) => item.href)).not.toContain('/closing');
    expect(boxerItems.map((item) => item.href)).not.toContain('/admin');
  });
});
