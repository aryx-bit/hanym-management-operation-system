import { test, expect, type APIRequestContext } from '@playwright/test';

const BASE_URL = 'http://localhost:3000';

type CaptureRole = 'owner' | 'boxer' | 'demonstrator' | 'gudang' | 'kurir';

interface CookieEntry {
  name: string;
  value: string;
  domain: string;
  path: string;
}

interface CaptureRoute {
  name: string;
  path: string;
  role: CaptureRole | null;
  isAppRoute: boolean;
}

const CREDENTIALS: Record<CaptureRole, { email: string; password: string }> = {
  owner: { email: 'owner@hanyym.id', password: 'HanyymOwner#2026' },
  boxer: { email: 'boxer@hanyym.id', password: 'HanyymDemo#2026' },
  demonstrator: { email: 'demonstrator@hanyym.id', password: 'HanyymDemo#2026' },
  gudang: { email: 'coordinator@hanyym.id', password: 'HanyymDemo#2026' },
  kurir: { email: 'delivery@hanyym.id', password: 'HanyymDemo#2026' },
};

// Role per route matches apps/web/src/config/route-access.ts (ROUTE_ACCESS_MAP).
const ROUTES: readonly CaptureRoute[] = [
  { name: 'login', path: '/login', role: null, isAppRoute: false },
  { name: 'dashboard', path: '/dashboard', role: 'owner', isAppRoute: true },
  { name: 'sp', path: '/sp', role: 'owner', isAppRoute: true },
  { name: 'gudang', path: '/gudang', role: 'gudang', isAppRoute: true },
  { name: 'kasbon', path: '/kasbon', role: 'owner', isAppRoute: true },
  { name: 'closing', path: '/closing', role: 'owner', isAppRoute: true },
  { name: 'payroll', path: '/payroll', role: 'owner', isAppRoute: true },
  { name: 'admin', path: '/admin', role: 'owner', isAppRoute: true },
  { name: 'owner', path: '/owner', role: 'owner', isAppRoute: true },
  { name: 'archive', path: '/archive', role: 'owner', isAppRoute: true },
  { name: 'demo-slots', path: '/demo-slots', role: 'owner', isAppRoute: true },
  { name: 'penagihan', path: '/penagihan', role: 'owner', isAppRoute: true },
  { name: 'boxer', path: '/boxer', role: 'boxer', isAppRoute: true },
  { name: 'demonstrator', path: '/demonstrator', role: 'demonstrator', isAppRoute: true },
  { name: 'kurir', path: '/kurir', role: 'kurir', isAppRoute: true },
  { name: 'inventory', path: '/inventory', role: 'owner', isAppRoute: true },
  { name: 'leaderboard', path: '/leaderboard', role: 'owner', isAppRoute: true },
  { name: 'age-consent', path: '/age-consent', role: null, isAppRoute: false },
  { name: 'privacy', path: '/privacy', role: null, isAppRoute: false },
  { name: 'terms', path: '/terms', role: null, isAppRoute: false },
];

async function loginRole(request: APIRequestContext, role: CaptureRole): Promise<CookieEntry[]> {
  const creds = CREDENTIALS[role];
  const response = await request.post(`${BASE_URL}/api/auth/login`, {
    headers: { 'Content-Type': 'application/json' },
    data: { email: creds.email, password: creds.password },
  });
  expect(response.ok(), `Login failed for ${role} (${creds.email}): ${response.status()}`).toBe(true);

  const cookies: CookieEntry[] = [];
  for (const header of response.headersArray()) {
    if (header.name.toLowerCase() !== 'set-cookie') continue;
    const rawCookie = header.value.split(';')[0] ?? '';
    const eqIndex = rawCookie.indexOf('=');
    if (eqIndex > 0) {
      cookies.push({
        name: rawCookie.slice(0, eqIndex).trim(),
        value: rawCookie.slice(eqIndex + 1).trim(),
        domain: 'localhost',
        path: '/',
      });
    }
  }
  expect(cookies.length).toBeGreaterThan(0);
  return cookies;
}

test.describe('Hanym UI Screenshot Capture', () => {
  const cookieCache = new Map<CaptureRole, CookieEntry[]>();

  test.beforeAll(async ({ request }) => {
    const roles: readonly CaptureRole[] = ['owner', 'boxer', 'demonstrator', 'gudang', 'kurir'];
    for (const role of roles) {
      cookieCache.set(role, await loginRole(request, role));
    }
  });

  for (const route of ROUTES) {
    test(`Capture ${route.name} (${route.path})`, async ({ page }) => {
      if (route.role) {
        const cookies = cookieCache.get(route.role);
        if (!cookies || cookies.length === 0) {
          throw new Error(`Missing cached cookies for role ${route.role}`);
        }
        await page.context().addCookies(cookies);
      }

      await page.addInitScript((skipAgeConsent: boolean) => {
        window.localStorage.setItem(
          'hanym_cookie_prefs',
          JSON.stringify({
            essential: true,
            analytics: false,
            marketing: false,
            updatedAt: new Date().toISOString(),
          }),
        );
        if (!skipAgeConsent) {
          window.localStorage.setItem('hanym_age_consent', 'true');
          document.cookie = 'hanym_age_consent=true; path=/; max-age=31536000; SameSite=Lax';
        }
      }, route.path === '/age-consent');

      await page.goto(`${BASE_URL}${route.path}`, { waitUntil: 'networkidle' });
      expect(new URL(page.url()).pathname).toBe(route.path);

      const bodyText = (await page.locator('body').innerText()).trim();
      expect(bodyText.length).toBeGreaterThan(20);
      expect(bodyText).not.toContain('Internal Server Error');

      if (route.isAppRoute) {
        await expect(page.locator('main')).toBeVisible();
        await expect(page.locator('h1:visible')).toHaveCount(1);
      }

      await page.screenshot({
        path: `.audit-screenshots/${route.name}-desktop.png`,
        fullPage: true,
        caret: 'initial',
      });
    });
  }
});
