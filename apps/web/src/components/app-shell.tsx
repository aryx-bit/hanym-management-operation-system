'use client';

import type { Role } from '@/types/hanym';
import {
  getDefaultPermissionsForRole,
  HanymSessionBoundary,
  useHanymStore,
  type SessionSyncInput,
} from '@/store/hanym-store';
import { normalizeRole } from '@/lib/role';
import { getDefaultRouteForRole, hasRouteAccess } from '@/config/route-access';
import {
  Bell,
  Building2,
  LogOut,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useMemo, useState } from 'react';

import { clsx } from 'clsx';
import { getVisibleNavigationItems } from '@/config/navigation';

function isActivePath(pathname: string, href: string): boolean {
  if (href === '/dashboard') {
    return pathname === '/' || pathname === '/dashboard';
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export interface AppShellUser {
  userId: string;
  fullName: string;
  email: string;
  role: Role;
  warehouseId: string | null;
  warehouseCode?: string | null;
  warehouseName?: string | null;
  warehouseCity?: string | null;
}

export interface AppShellProps {
  user: AppShellUser;
  children: React.ReactNode;
}

export function AppShell({ user, children }: AppShellProps) {
  const role = normalizeRole(user.role);

  const session = useMemo<SessionSyncInput>(
    () => ({
      userId: user.userId,
      role,
      warehouseId: user.warehouseId,
      warehouseCode: user.warehouseCode ?? null,
      warehouseName: user.warehouseName ?? null,
      warehouseCity: user.warehouseCity ?? null,
    }),
    [
      user.userId,
      role,
      user.warehouseId,
      user.warehouseCode,
      user.warehouseName,
      user.warehouseCity,
    ],
  );

  return (
    <HanymSessionBoundary session={session}>
      <AppShellContent user={user} role={role}>
        {children}
      </AppShellContent>
    </HanymSessionBoundary>
  );
}

function AppShellContent({
  user,
  role,
  children,
}: {
  user: AppShellUser;
  role: Role;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { activeWarehouse } = useHanymStore();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Fallback route guard di client (server-side sudah dijaga middleware).
  useEffect(() => {
    if (!pathname) return;
    if (!hasRouteAccess(role, pathname)) {
      router.replace(getDefaultRouteForRole(role));
    }
  }, [pathname, role, router]);

  // Semua nav surface menggunakan helper yang sama agar link tanpa akses tidak dirender.
  const visibleNav = useMemo(
    () => getVisibleNavigationItems(role, getDefaultPermissionsForRole(role)),
    [role],
  );

  // Mobile dock keeps four frequent destinations visible; less-used links live
  // behind a labelled More button instead of squeezing icons into the bar.
  const mobileBottomNav = useMemo(() => {
    const prioritized = visibleNav.filter((item) => item.mobilePriority);
    return prioritized.slice(0, 4);
  }, [visibleNav]);
  const mobileOverflowNav = useMemo(
    () => visibleNav.filter((item) => !mobileBottomNav.some((primary) => primary.href === item.href)),
    [visibleNav, mobileBottomNav],
  );
  const activeOverflowItem = mobileOverflowNav.find((item) =>
    isActivePath(pathname, item.href),
  );

  const initials = useMemo(
    () =>
      user.fullName
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join(''),
    [user.fullName],
  );

  const isOwner = role === 'Owner' || !user.warehouseId;
  const friendlyCode = isOwner
    ? 'Semua'
    : (user.warehouseCode?.trim() || activeWarehouse.code);
  const friendlyCityOrName = isOwner
    ? ''
    : (user.warehouseCity?.trim() || activeWarehouse.city || user.warehouseName?.trim() || activeWarehouse.name);
  const warehouseLabel = isOwner
    ? 'Semua Cabang'
    : `Cabang ${friendlyCityOrName} (${friendlyCode})`;

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen && !notifOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [mobileMenuOpen, notifOpen]);

  const handleLogout = () => {
    setMobileMenuOpen(false);
    void fetch('/api/auth/logout', { method: 'POST' }).then(() =>
      router.push('/login'),
    );
  };

  return (
    <div className="min-h-screen bg-off-white text-ink flex flex-col md:flex-row">
      <a href="#main-content" className="skip-link">
        Lewati navigasi, ke konten utama
      </a>

      {/* Desktop Collapsible Sidebar — grid simetris, lebar tetap */}
      <aside
        aria-label="Navigasi Utama Hanym"
        className={clsx(
          'hidden md:flex md:flex-col md:shrink-0 border-r border-line bg-white transition-[width] duration-200 ease-out sticky top-0 h-screen',
          sidebarCollapsed ? 'w-[76px]' : 'w-[256px]',
        )}
      >
        {/* Brand + Collapse Control */}
        <div className="h-16 px-3.5 border-b border-line bg-off-white flex items-center justify-between gap-2">
          {!sidebarCollapsed && (
            <Link
              href="/dashboard"
              className="flex items-center gap-2.5 min-w-0 rounded-xl focus-visible:ring-2 focus-visible:ring-bottle-hijau focus-visible:outline-none"
            >
              <div className="h-9 w-9 shrink-0 rounded-full bg-ink text-white flex items-center justify-center font-display font-bold text-lg tracking-tight">
                H
              </div>
              <div className="min-w-0">
                <p className="font-display font-bold text-base leading-tight text-ink truncate">
                  Hanym
                </p>
                <p className="text-[10px] text-ink-muted truncate font-bold uppercase tracking-widest">
                  Management Ops
                </p>
              </div>
            </Link>
          )}

          <button
            type="button"
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            aria-label={sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            title={sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            className="min-h-[44px] min-w-[44px] rounded-xl border border-line bg-white hover:bg-paper text-ink flex items-center justify-center transition focus-visible:ring-2 focus-visible:ring-bottle-hijau focus-visible:outline-none"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-[18px] w-[18px]" />
            ) : (
              <PanelLeftClose className="h-[18px] w-[18px]" />
            )}
          </button>
        </div>

        {/* Warehouse Isolation Badge in Sidebar */}
        {!sidebarCollapsed && (
          <div className="px-3.5 py-3 border-b border-line bg-paper/60">
            <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-ink-muted">
              <Building2 className="h-3.5 w-3.5 text-ink" />
              <span>Isolasi Cabang</span>
            </div>
            <p className="mt-1 text-sm font-bold text-ink truncate">
              {warehouseLabel}
            </p>
            <div className="mt-1.5 flex items-center gap-1.5">
              <span className="inline-flex h-2 w-2 rounded-full bg-bottle-ungu" />
              <span className="inline-flex h-2 w-2 rounded-full bg-bottle-hijau" />
              <span className="inline-flex h-2 w-2 rounded-full bg-bottle-biru" />
              <span className="text-[11px] text-ink-muted font-mono font-semibold">
                {friendlyCode}
              </span>
            </div>
          </div>
        )}

        {/* Navigation Links — grid simetris, satu baris per item */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = isActivePath(pathname, item.href);
            const isArchiveLink = item.href === '/archive';

            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                title={sidebarCollapsed ? item.label : undefined}
                className={clsx(
                  'group flex items-center gap-3 rounded-xl px-2.5 py-2.5 text-sm font-semibold transition min-h-[44px] focus-visible:ring-2 focus-visible:ring-bottle-hijau focus-visible:outline-none',
                  sidebarCollapsed && 'justify-center px-2',
                  active
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 shadow-sm'
                    : 'text-ink-muted hover:bg-paper hover:text-ink border border-transparent',
                )}
              >
                <Icon
                  className={clsx(
                    'h-5 w-5 shrink-0',
                    active
                      ? 'text-bottle-hijau'
                      : 'text-ink-muted group-hover:text-ink',
                  )}
                />
                {!sidebarCollapsed && (
                  <span className="flex-1 truncate">{item.label}</span>
                )}
                {!sidebarCollapsed && isArchiveLink && (
                  <span className="rounded-full bg-ink px-2 py-0.5 text-[10px] font-bold text-white tabular">
                    Arsip
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Active User Footer */}
        <div className="p-3 border-t border-line bg-paper/40">
          <div
            className={clsx(
              'flex items-center gap-2.5',
              sidebarCollapsed && 'justify-center',
            )}
          >
            <div className="h-9 w-9 shrink-0 rounded-full bg-white border border-line text-ink font-bold text-xs flex items-center justify-center">
              {initials}
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-ink truncate">
                  {user.fullName}
                </p>
                <p className="text-[10px] text-ink-muted truncate font-bold uppercase tracking-wider">
                  {role} · {friendlyCode}
                </p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Keluar dari sesi"
            className="mt-2.5 w-full min-h-[44px] rounded-xl border border-line bg-white text-ink font-semibold text-sm flex items-center justify-center hover:bg-paper transition focus-visible:ring-2 focus-visible:ring-bottle-hijau focus-visible:outline-none"
          >
            <LogOut className="h-4 w-4 mr-2" /> {!sidebarCollapsed && 'Keluar'}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Adaptive Header — single row even at 320px, zero duplicate <h1> */}
        <header className="sticky top-0 z-40 border-b border-line bg-off-white/95 backdrop-blur-sm">
          <div className="px-3 sm:px-6 py-3 flex items-center justify-between gap-2 sm:gap-3">
            {/* Left: Brand (mobile) + Greeting + Name */}
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
              <Link
                href="/dashboard"
                className="md:hidden h-9 w-9 sm:h-10 sm:w-10 shrink-0 rounded-full bg-ink text-white flex items-center justify-center font-display font-bold text-base sm:text-lg focus-visible:ring-2 focus-visible:ring-bottle-hijau focus-visible:outline-none"
                aria-label="Hanym Beranda"
              >
                H
              </Link>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-ink-muted leading-none">
                  Selamat datang
                </p>
                <p className="mt-0.5 font-display text-base sm:text-lg font-bold leading-tight tracking-tight text-ink truncate">
                  {user.fullName}
                </p>
                <p className="text-[11px] text-ink-muted truncate font-semibold">
                  {warehouseLabel} · {role}
                </p>
              </div>
            </div>

            {/* Right: Notifications + Profile */}
            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((prev) => !prev)}
                  aria-label="Notifikasi Operasional"
                  aria-expanded={notifOpen}
                  aria-controls="operational-notifications"
                  className="relative min-h-[44px] min-w-[44px] rounded-xl border border-line bg-white text-ink flex items-center justify-center transition hover:bg-paper focus-visible:ring-2 focus-visible:ring-bottle-hijau focus-visible:outline-none"
                >
                  <Bell className="h-5 w-5" />
                </button>

                {notifOpen && (
                  <div
                    id="operational-notifications"
                    role="region"
                    aria-label="Notifikasi operasional"
                    className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-line bg-white shadow-lift z-50 overflow-hidden"
                  >
                    <div className="px-3.5 py-2.5 border-b border-line flex items-center justify-between bg-paper/60">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <ShieldCheck className="h-4 w-4 shrink-0 text-ink" />
                        <span className="text-xs font-bold text-ink uppercase tracking-wider truncate">
                          Notifikasi ({friendlyCode})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        className="min-h-[44px] px-3 text-[11px] font-bold text-ink-muted hover:text-ink uppercase tracking-wider focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau rounded-lg"
                      >
                        Tutup
                      </button>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-line p-3">
                      <p
                        className="p-4 text-center text-sm font-medium text-ink-muted"
                        role="status"
                        aria-live="polite"
                      >
                        Pusat notifikasi operasional belum tersedia.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div
                aria-hidden="true"
                className="h-9 w-9 sm:h-11 sm:w-11 shrink-0 rounded-full border-2 border-white bg-ink text-white flex items-center justify-center font-display font-bold text-xs sm:text-sm shadow-sm overflow-hidden"
              >
                {initials}
              </div>
            </div>
          </div>
        </header>

        {/* Active Page Canvas (rendered synchronously, never blanked) */}
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 w-full max-w-6xl mx-auto px-3.5 sm:px-6 py-4 sm:py-6 pb-28 md:pb-10"
        >
          <div className="fade-in">{children}</div>
        </main>
      </div>

      {/* Backdrop for mobile overflow menu */}
      {mobileMenuOpen && mobileOverflowNav.length > 0 && (
        <div
          className="md:hidden fixed inset-0 z-[58] bg-ink/25"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Mobile navigation dock with labels and unobstructed overflow menu */}
      <nav
        aria-label="Navigasi bawah mobile"
        className="md:hidden fixed inset-x-0 bottom-0 z-[60] border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_28px_rgba(21,29,24,0.10)] backdrop-blur"
      >
        <div className="relative mx-auto flex h-[68px] max-w-2xl items-stretch px-1.5">
          {mobileBottomNav.map((item) => {
            const Icon = item.icon;
            const active = isActivePath(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={clsx(
                  'flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10px] font-semibold leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau',
                  active ? 'text-bottle-hijau' : 'text-ink-muted hover:text-ink',
                )}
              >
                <span
                  className={clsx(
                    'flex h-8 w-12 items-center justify-center rounded-full transition-colors',
                    active && 'bg-emerald-50',
                  )}
                >
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <span className="max-w-full truncate">{item.shortLabel}</span>
              </Link>
            );
          })}
          {mobileOverflowNav.length > 0 && (
            <button
              type="button"
              onClick={() => setMobileMenuOpen((open) => !open)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-more-navigation"
              aria-label={activeOverflowItem ? `Menu lainnya, aktif: ${activeOverflowItem.label}` : 'Buka menu lainnya'}
              className={clsx(
                'flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10px] font-semibold leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau',
                activeOverflowItem || mobileMenuOpen
                  ? 'text-bottle-hijau'
                  : 'text-ink-muted hover:text-ink',
              )}
            >
              <span
                className={clsx(
                  'flex h-8 w-12 items-center justify-center rounded-full transition-colors',
                  (activeOverflowItem || mobileMenuOpen) && 'bg-emerald-50',
                )}
              >
                <MoreHorizontal className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <span className="max-w-full truncate">
                {activeOverflowItem?.shortLabel ?? 'Menu'}
              </span>
            </button>
          )}

          {mobileMenuOpen && mobileOverflowNav.length > 0 && (
            <div
              id="mobile-more-navigation"
              className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-3 z-[65] w-[min(18rem,calc(100vw-1.5rem))] max-h-[calc(100vh-6rem)] overflow-y-auto rounded-2xl border border-line bg-white p-2 shadow-[0_16px_48px_rgba(21,29,24,0.20)]"
            >
              <p className="px-3 pb-2 pt-1 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-muted">
                Menu lainnya
              </p>
              <div className="space-y-1">
                {mobileOverflowNav.map((item) => {
                  const Icon = item.icon;
                  const active = isActivePath(pathname, item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => setMobileMenuOpen(false)}
                      className={clsx(
                        'flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau',
                        active
                          ? 'bg-emerald-50 text-emerald-800'
                          : 'text-ink hover:bg-paper',
                      )}
                    >
                      <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      {active && <span className="h-1.5 w-1.5 rounded-full bg-bottle-hijau" />}
                    </Link>
                  );
                })}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold text-ink transition-colors hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau"
                >
                  <LogOut className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                  Keluar
                </button>
              </div>
            </div>
          )}
        </div>
      </nav>
    </div>
  );
}
