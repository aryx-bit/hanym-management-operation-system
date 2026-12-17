/**
 * Hanym Management Operation System — Centralized Navigation Configuration
 *
 * File ini menjadi single source of truth untuk mapping menu per role.
 * Setiap item menu deklarasikan role yang boleh melihatnya dan permission yang diperlukan.
 * Role yang tidak terdaftar di `roles` → menu tidak ada sama sekali di DOM dan tidak dapat diakses.
 */

import type { Role, PermissionKey } from '@/types/hanym';
import {
  Archive,
  CalendarClock,
  CheckCircle2,
  FileSpreadsheet,
  LayoutDashboard,
  Lock,
  Package,
  Settings,
  Trophy,
  Truck,
  Wallet,
} from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: readonly Role[];
  requiredPermission?: PermissionKey;
  mobilePriority?: boolean;
  description?: string;
}

export const NAV_ITEMS: readonly NavItem[] = [
  {
    href: '/dashboard',
    label: 'Ringkasan',
    shortLabel: 'Beranda',
    description: 'Dashboard utama sesuai peran aktif',
    icon: LayoutDashboard,
    roles: ['Boxer', 'Demonstrator', 'Gudang', 'Kurir', 'Admin', 'Owner'],
    mobilePriority: true,
  },
  {
    href: '/demo-slots',
    label: 'Jadwal Demo',
    shortLabel: 'Jadwal',
    description: 'Buat dan kelola jadwal demo kelompok',
    icon: CalendarClock,
    roles: ['Boxer', 'Demonstrator', 'Admin', 'Owner'],
    mobilePriority: true,
  },
  {
    href: '/sp',
    label: 'Surat Pesanan',
    shortLabel: 'Pesanan',
    description: 'Daftar dan detail Surat Pesanan pembeli',
    icon: FileSpreadsheet,
    roles: ['Boxer', 'Demonstrator', 'Gudang', 'Kurir', 'Admin', 'Owner'],
    mobilePriority: true,
  },
  {
    href: '/inventory',
    label: 'Gudang & Stok',
    shortLabel: 'Stok',
    description: 'Stok 3 warna, inbound, opname, dan retur',
    icon: Package,
    roles: ['Gudang', 'Admin', 'Owner'],
    mobilePriority: true,
  },
  {
    href: '/penagihan',
    label: 'Pengiriman & PJT',
    shortLabel: 'Kurir',
    description: 'Konfirmasi kirim dan catatan angsuran bulanan',
    icon: Truck,
    roles: ['Kurir', 'Gudang', 'Admin', 'Owner'],
    mobilePriority: true,
  },
  {
    href: '/kasbon',
    label: 'Advance 3 Lajur',
    shortLabel: 'Advance',
    description: 'Ajukan dan setujui kasbon 3 lajur',
    icon: Wallet,
    roles: ['Boxer', 'Demonstrator', 'Admin', 'Owner'],
    requiredPermission: 'advances.manage',
    mobilePriority: true,
  },
  {
    href: '/closing',
    label: 'Closing 2 Mingguan',
    shortLabel: 'Closing',
    description: 'Tutup buku dua kali sebulan',
    icon: Lock,
    roles: ['Admin', 'Owner'],
    requiredPermission: 'closing.review',
    mobilePriority: true,
  },
  {
    href: '/payroll',
    label: 'Slip Gaji & Carryover',
    shortLabel: 'Gaji',
    description: 'Slip gaji dan deficit carryover',
    icon: CheckCircle2,
    roles: ['Boxer', 'Demonstrator', 'Admin', 'Owner'],
    mobilePriority: false,
  },
  {
    href: '/leaderboard',
    label: 'Top Pair Leaderboard',
    shortLabel: 'Top Pair',
    description: 'Peringkat pasangan Boxer–Demonstrator terbaik',
    icon: Trophy,
    roles: ['Boxer', 'Demonstrator', 'Gudang', 'Kurir', 'Admin', 'Owner'],
    mobilePriority: true,
  },
  {
    href: '/archive',
    label: 'Auto-Archive',
    shortLabel: 'Archive',
    description: 'Item berstatus terminal otomatis pindah ke sini',
    icon: Archive,
    roles: ['Boxer', 'Demonstrator', 'Gudang', 'Kurir', 'Admin', 'Owner'],
    mobilePriority: true,
  },
  {
    href: '/admin',
    label: 'Admin Panel',
    shortLabel: 'Admin',
    description: 'Kelola user, role, gudang, dan Team Pairing',
    icon: Settings,
    roles: ['Admin', 'Owner'],
    requiredPermission: 'admin.panel',
    mobilePriority: false,
  },
] as const;

/**
 * Return only links allowed by both the active role and its permissions.
 * Every navigation surface should derive its links from this list.
 */
export function getVisibleNavigationItems(
  role: Role,
  permissions: readonly PermissionKey[],
): NavItem[] {
  return NAV_ITEMS.filter(
    (item) =>
      item.roles.includes(role) &&
      (!item.requiredPermission || permissions.includes(item.requiredPermission)),
  );
}

/**
 * Route protection helpers — single source of truth ada di `route-access.ts`
 * (modul murni agar bisa dipakai Next.js middleware/edge tanpa ikut menarik lucide).
 */
export {
  ROUTE_ACCESS_MAP,
  hasRouteAccess,
  getDefaultRouteForRole,
} from '@/config/route-access';
