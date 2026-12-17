import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

const BASE_URL = 'http://localhost:3000';

const BREAKPOINTS = [
  { name: 'mobile-320', width: 320, height: 800 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'laptop-1024', width: 1024, height: 768 },
  { name: 'desktop-1440', width: 1440, height: 900 },
] as const;

type RoleKey = 'owner' | 'admin' | 'boxer' | 'demonstrator' | 'gudang' | 'kurir';

interface CookieEntry {
  name: string;
  value: string;
  domain: string;
  path: string;
}

interface AuditRoute {
  name: string;
  path: string;
  roles: readonly RoleKey[];
  isAppRoute: boolean;
  requiresAuth: boolean;
}

// Role permissions aligned with apps/web/src/config/route-access.ts (ROUTE_ACCESS_MAP).
const ROUTES: readonly AuditRoute[] = [
  { name: 'login', path: '/login', roles: ['owner'], isAppRoute: false, requiresAuth: false },
  {
    name: 'dashboard',
    path: '/dashboard',
    roles: ['owner', 'admin', 'boxer', 'demonstrator', 'gudang', 'kurir'],
    isAppRoute: true,
    requiresAuth: true,
  },
  {
    name: 'sp',
    path: '/sp',
    roles: ['owner', 'admin', 'boxer', 'demonstrator', 'gudang', 'kurir'],
    isAppRoute: true,
    requiresAuth: true,
  },
  {
    name: 'demo-slots',
    path: '/demo-slots',
    roles: ['owner', 'admin', 'boxer', 'demonstrator'],
    isAppRoute: true,
    requiresAuth: true,
  },
  {
    name: 'inventory',
    path: '/inventory',
    roles: ['owner', 'admin', 'gudang'],
    isAppRoute: true,
    requiresAuth: true,
  },
  {
    name: 'kasbon',
    path: '/kasbon',
    roles: ['owner', 'admin', 'boxer', 'demonstrator'],
    isAppRoute: true,
    requiresAuth: true,
  },
  { name: 'closing', path: '/closing', roles: ['owner', 'admin'], isAppRoute: true, requiresAuth: true },
  {
    name: 'closing-review',
    path: '/closing/review',
    roles: ['owner', 'admin'],
    isAppRoute: true,
    requiresAuth: true,
  },
  {
    name: 'payroll',
    path: '/payroll',
    roles: ['owner', 'admin', 'boxer', 'demonstrator'],
    isAppRoute: true,
    requiresAuth: true,
  },
  {
    name: 'archive',
    path: '/archive',
    roles: ['owner', 'admin', 'boxer', 'demonstrator', 'gudang', 'kurir'],
    isAppRoute: true,
    requiresAuth: true,
  },
  {
    name: 'leaderboard',
    path: '/leaderboard',
    roles: ['owner', 'admin', 'boxer', 'demonstrator', 'gudang', 'kurir'],
    isAppRoute: true,
    requiresAuth: true,
  },
  {
    name: 'penagihan',
    path: '/penagihan',
    roles: ['owner', 'admin', 'gudang', 'kurir'],
    isAppRoute: true,
    requiresAuth: true,
  },
  { name: 'owner', path: '/owner', roles: ['owner'], isAppRoute: true, requiresAuth: true },
  { name: 'admin', path: '/admin', roles: ['owner', 'admin'], isAppRoute: true, requiresAuth: true },
  { name: 'boxer', path: '/boxer', roles: ['boxer'], isAppRoute: true, requiresAuth: true },
  { name: 'demonstrator', path: '/demonstrator', roles: ['demonstrator'], isAppRoute: true, requiresAuth: true },
  { name: 'gudang', path: '/gudang', roles: ['gudang'], isAppRoute: true, requiresAuth: true },
  { name: 'kurir', path: '/kurir', roles: ['kurir'], isAppRoute: true, requiresAuth: true },
];

// Credentials matching packages/db/src/seed-demo.ts and bootstrap.ts.
const CREDENTIALS: Record<RoleKey, { email: string; password: string }> = {
  owner: { email: 'owner@hanyym.id', password: 'HanyymOwner#2026' },
  admin: { email: 'admin@hanyym.id', password: 'HanyymDemo#2026' },
  boxer: { email: 'boxer@hanyym.id', password: 'HanyymDemo#2026' },
  demonstrator: { email: 'demonstrator@hanyym.id', password: 'HanyymDemo#2026' },
  gudang: { email: 'coordinator@hanyym.id', password: 'HanyymDemo#2026' },
  kurir: { email: 'delivery@hanyym.id', password: 'HanyymDemo#2026' },
};

const ALL_ROLES: readonly RoleKey[] = ['owner', 'admin', 'boxer', 'demonstrator', 'gudang', 'kurir'];

const UNAUTHORIZED_REDIRECT_CASES: readonly { role: RoleKey; path: string }[] = [
  { role: 'admin', path: '/owner' },
  { role: 'owner', path: '/boxer' },
  { role: 'boxer', path: '/admin' },
  { role: 'boxer', path: '/closing' },
  { role: 'demonstrator', path: '/inventory' },
  { role: 'gudang', path: '/kasbon' },
  { role: 'kurir', path: '/payroll' },
];

async function fetchRoleCookies(request: APIRequestContext, role: RoleKey): Promise<CookieEntry[]> {
  const creds = CREDENTIALS[role];
  const response = await request.post(`${BASE_URL}/api/auth/login`, {
    headers: { 'Content-Type': 'application/json' },
    data: { email: creds.email, password: creds.password },
  });

  if (!response.ok()) {
    const body = await response.text();
    throw new Error(`Login failed for role "${role}" (${creds.email}): HTTP ${response.status()} — ${body}`);
  }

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

  if (cookies.length === 0) {
    throw new Error(`No Set-Cookie headers returned for role "${role}"`);
  }

  return cookies;
}

async function applyConsentInitScript(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.localStorage.setItem('hanym_age_consent', 'true');
    window.localStorage.setItem(
      'hanym_cookie_prefs',
      JSON.stringify({
        essential: true,
        analytics: false,
        marketing: false,
        updatedAt: new Date().toISOString(),
      }),
    );
    document.cookie = 'hanym_age_consent=true; path=/; max-age=31536000; SameSite=Lax';
  });
}

test.describe('Hanym UI Multi-Breakpoint Multi-Role Audit', () => {
  test.describe.configure({ timeout: 60_000 });

  const cookieCache = new Map<RoleKey, CookieEntry[]>();

  test.beforeAll(async ({ request }) => {
    for (const role of ALL_ROLES) {
      const cookies = await fetchRoleCookies(request, role);
      cookieCache.set(role, cookies);
    }
  });

  for (const bp of BREAKPOINTS) {
    for (const route of ROUTES) {
      for (const role of route.roles) {
        test(`UI ${route.name} @${bp.name} as ${role}`, async ({ page }) => {
          const consoleErrors: string[] = [];
          const pageErrors: string[] = [];
          const serverErrors: string[] = [];

          page.on('console', (msg) => {
            if (msg.type() === 'error') {
              const text = msg.text();
              if (
                !route.requiresAuth &&
                text.includes('401') &&
                msg.location().url.includes('/api/auth/me')
              ) {
                return;
              }
              consoleErrors.push(text);
            }
          });
          page.on('pageerror', (err) => {
            pageErrors.push(err.message);
          });
          page.on('response', (res) => {
            if (res.status() >= 500) {
              serverErrors.push(`${res.status()} ${res.url()}`);
            }
          });

          if (route.requiresAuth) {
            const cookies = cookieCache.get(role);
            if (!cookies || cookies.length === 0) {
              throw new Error(`Missing cached auth cookies for role "${role}"`);
            }
            await page.context().addCookies(cookies);
          }

          await applyConsentInitScript(page);
          await page.setViewportSize({ width: bp.width, height: bp.height });
          await page.goto(`${BASE_URL}${route.path}`, { waitUntil: 'networkidle' });

          // Verify route stayed on expected destination (no unexpected /login or /dashboard redirect).
          expect(new URL(page.url()).pathname).toBe(route.path);

          // Assert rendered body is non-blank and free of internal server errors.
          await expect(page.locator('body')).toBeVisible();
          const bodyText = (await page.locator('body').innerText()).trim();
          expect(bodyText.length).toBeGreaterThan(20);
          expect(bodyText).not.toContain('Internal Server Error');

          if (route.isAppRoute) {
            const main = page.locator('main');
            await expect(main).toBeVisible();
            await expect(page.locator('h1:visible')).toHaveCount(1);
            const mainText = (await main.innerText()).trim();
            expect(mainText.length).toBeGreaterThan(0);
          }

          // Zero horizontal overflow across all breakpoints.
          const overflow = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth,
          }));
          expect(
            overflow.scrollWidth,
            `Horizontal overflow on ${route.path} (${role}@${bp.name}): ${overflow.scrollWidth} > ${overflow.clientWidth}`,
          ).toBeLessThanOrEqual(overflow.clientWidth);

          // Route-specific UI & accessibility checks.
          if (route.path === '/dashboard' && role === 'owner') {
            const warehouseBreakdown = page.locator('[aria-label="Rincian nilai SP bruto per gudang"]');
            await expect(warehouseBreakdown).toBeVisible();
            expect((await warehouseBreakdown.innerText()).trim().length).toBeGreaterThan(0);

            const chartSvg = page.locator('svg.recharts-surface').first();
            const chartSection = page
              .locator('figure, [role="figure"], [aria-label*="Nilai SP bruto per gudang"]')
              .first();
            await expect(chartSection).toBeVisible();
            await expect(chartSvg).toBeVisible();
          }

          if (route.path === '/archive') {
            const selectHasAccessibleName = await page.evaluate(() => {
              const select = document.querySelector('main select');
              if (!select) return false;
              const ariaLabel = select.getAttribute('aria-label')?.trim();
              const ariaLabelledBy = select.getAttribute('aria-labelledby')?.trim();
              const id = select.getAttribute('id');
              const matchingLabel = id ? document.querySelector(`label[for="${CSS.escape(id)}"]`) : null;
              const wrappingLabel = select.closest('label');
              return Boolean(
                ariaLabel ||
                  (ariaLabelledBy && document.getElementById(ariaLabelledBy)?.textContent?.trim()) ||
                  matchingLabel?.textContent?.trim() ||
                  wrappingLabel?.textContent?.trim(),
              );
            });
            expect(selectHasAccessibleName, 'Archive filter <select> lacks accessible name').toBe(true);
          }

          // Wait for two animation frames so client hydration & charts settle before capture.
          await page.evaluate(
            () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
          );

          // Capture screenshot before opening interactive mobile overlay menus.
          await page.screenshot({
            path: `.audit-screenshots/ui-${route.name}-${bp.name}-${role}.png`,
            fullPage: true,
            caret: 'initial',
          });

          // Mobile 320px overflow menu check on /dashboard.
          if (bp.name === 'mobile-320' && route.path === '/dashboard') {
            const moreBtn = page.locator('button[aria-label="Buka menu lainnya"]');
            await expect(moreBtn).toBeVisible();
            await moreBtn.click();
            const logoutBtn = page.locator('#mobile-more-navigation button', { hasText: 'Keluar' });
            await expect(logoutBtn).toBeVisible();
            await expect(logoutBtn).toBeInViewport();
          }

          expect(consoleErrors, `Console errors on ${route.path} (${role}@${bp.name})`).toEqual([]);
          expect(pageErrors, `Page errors on ${route.path} (${role}@${bp.name})`).toEqual([]);
          expect(serverErrors, `HTTP >=500 errors on ${route.path} (${role}@${bp.name})`).toEqual([]);
        });
      }
    }
  }

  test.describe('RBAC Route Redirect Verification', () => {
    for (const tc of UNAUTHORIZED_REDIRECT_CASES) {
      test(`Unauthorized ${tc.role} visiting ${tc.path} redirects to /dashboard`, async ({ page }) => {
        const cookies = cookieCache.get(tc.role);
        if (!cookies || cookies.length === 0) {
          throw new Error(`Missing cached auth cookies for role "${tc.role}"`);
        }
        await page.context().addCookies(cookies);
        await applyConsentInitScript(page);
        await page.goto(`${BASE_URL}${tc.path}`, { waitUntil: 'networkidle' });
        expect(new URL(page.url()).pathname).toBe('/dashboard');
      });
    }
  });
});
