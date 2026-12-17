'use client';

import { useQuery } from '@tanstack/react-query';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@hanyym/ui';
import Link from 'next/link';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getVisibleNavigationItems } from '@/config/navigation';
import { apiFetch, fmtRp } from '@/lib/api-client';
import { formatEnumLabel, SP_STATUS_LABEL, SP_TYPE_LABEL } from '@/lib/labels';
import { normalizeRole } from '@/lib/role';
import { useHanymStore } from '@/store/hanym-store';
import type { Role } from '@/types/hanym';

type DashboardMetricsResponse = {
  role: string;
  grossActiveValue: string;
  pendingValue: string;
  activeSpCount: number;
  pendingSpCount: number;
  approvedKasbonTotal: string;
  byWarehouse: Array<{
    warehouseCode: string;
    warehouseName: string;
    grossValue: string;
    spCount: number;
  }>;
  stockByVariant: Array<{
    variant: string;
    qty_on_hand: number;
    qty_quarantine: number;
  }>;
  recentSp: Array<{
    id: string;
    spNumber: string;
    customerName: string;
    spType: string;
    totalValue: string;
    status: string;
    orderDate: string;
  }>;
};

type QuickActionDefinition = {
  href: string;
  label: string;
};

const QUICK_ACTIONS_BY_ROLE: Record<Role, readonly QuickActionDefinition[]> = {
  Boxer: [
    { href: '/demo-slots', label: 'Atur jadwal demo' },
    { href: '/sp', label: 'Pantau SP pasangan' },
    { href: '/kasbon', label: 'Ajukan advance' },
  ],
  Demonstrator: [
    { href: '/demo-slots', label: 'Cari slot demo' },
    { href: '/sp', label: 'Catat pembeli' },
    { href: '/kasbon', label: 'Ajukan advance' },
  ],
  Gudang: [
    { href: '/penagihan', label: 'Pantau pengiriman' },
    { href: '/inventory', label: 'Lihat stok' },
    { href: '/sp', label: 'Lihat SP' },
  ],
  Kurir: [
    { href: '/penagihan', label: 'Buka pengiriman & PJT' },
    { href: '/sp', label: 'Cari SP' },
  ],
  Admin: [
    { href: '/penagihan', label: 'Proses pengiriman & PJT' },
    { href: '/inventory', label: 'Kelola stok' },
    { href: '/closing', label: 'Tinjau closing' },
    { href: '/admin', label: 'Kelola akun & tim' },
  ],
  Owner: [
    { href: '/closing', label: 'Pantau closing' },
    { href: '/payroll', label: 'Tinjau payroll' },
    { href: '/leaderboard', label: 'Lihat Top Pair' },
  ],
};

const ROLE_SUMMARIES: Record<Role, string> = {
  Boxer: 'Atur jadwal demo dan pantau SP pasangan Anda.',
  Demonstrator: 'Cari jadwal demo, catat pembeli, dan pantau SP Anda.',
  Gudang: 'Pantau pengiriman dan ketersediaan stok.',
  Kurir: 'Buka tugas pengiriman dan catatan PJT.',
  Admin: 'Ringkasan operasional untuk gudang akun Anda.',
  Owner: 'Pantau aktivitas lintas cabang. Nilai SP ditampilkan sebagai bruto, bukan pendapatan bersih.',
};

const EMPTY_SP_STATES: Record<
  Role,
  { message: string; actionHref: string; actionLabel: string }
> = {
  Boxer: {
    message: 'Belum ada SP pasangan dalam daftar terbaru.',
    actionHref: '/demo-slots',
    actionLabel: 'Buka jadwal demo',
  },
  Demonstrator: {
    message: 'Belum ada SP yang Anda input dalam daftar terbaru.',
    actionHref: '/sp',
    actionLabel: 'Catat pembeli',
  },
  Gudang: {
    message: 'Belum ada SP aktif dalam daftar terbaru untuk cakupan akun Anda.',
    actionHref: '/inventory',
    actionLabel: 'Lihat stok',
  },
  Kurir: {
    message: 'Belum ada SP aktif dalam daftar terbaru untuk cakupan akun Anda.',
    actionHref: '/penagihan',
    actionLabel: 'Buka pengiriman & PJT',
  },
  Admin: {
    message: 'Belum ada SP aktif dalam daftar terbaru di gudang akun Anda.',
    actionHref: '/sp',
    actionLabel: 'Lihat Surat Pesanan',
  },
  Owner: {
    message: 'Belum ada SP aktif dalam daftar terbaru lintas cabang.',
    actionHref: '/sp',
    actionLabel: 'Lihat Surat Pesanan',
  },
};

const ARCHIVED_SP_STATUSES = new Set([
  'PAID_OFF',
  'CN_CANCELLED',
  'GAJADI',
  'WRITTEN_OFF',
]);

function toIntegerAmount(raw: string): number {
  try {
    const integerPart = String(raw ?? '0').split('.')[0] || '0';
    return Number(BigInt(integerPart));
  } catch {
    return 0;
  }
}

function formatCompactRpTick(val: number): string {
  if (!Number.isFinite(val)) return 'Rp 0';
  const n = BigInt(Math.trunc(Math.max(0, val)));
  if (n >= 1_000_000_000n) return `Rp${n / 1_000_000_000n}M`;
  if (n >= 1_000_000n) return `Rp${n / 1_000_000n}jt`;
  if (n >= 1_000n) return `Rp${n / 1_000n}rb`;
  return `Rp${n}`;
}

export default function DashboardPage() {
  const { currentUser } = useHanymStore();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const dashboardQuery = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => apiFetch<DashboardMetricsResponse>('/api/dashboard'),
  });
  const metrics = dashboardQuery.data;
  const role = metrics ? normalizeRole(metrics.role) : null;
  const visibleNavigationItems = useMemo(
    () => (role ? getVisibleNavigationItems(role, currentUser.permissions) : []),
    [role, currentUser.permissions],
  );

  if (dashboardQuery.isLoading) {
    return (
      <div className="min-h-[calc(100vh-72px)] space-y-5">
        <h1 className="text-heading">Dashboard</h1>
        <Card className="border border-line bg-white shadow-card">
          <CardContent className="p-4 sm:p-5">
            <div role="status" aria-live="polite" className="text-sm text-ink-muted font-medium">
              Memuat ringkasan operasional…
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (dashboardQuery.isError || !metrics || !role) {
    return (
      <div className="min-h-[calc(100vh-72px)] space-y-5">
        <h1 className="text-heading">Dashboard</h1>
        <Card className="border border-line bg-white shadow-card">
          <CardContent className="space-y-3 p-4 sm:p-5">
            <p role="alert" className="text-sm text-ink">
              Ringkasan operasional belum dapat dimuat. Data tidak ditampilkan sampai cakupannya
              berhasil diverifikasi.
            </p>
            <Button
              type="button"
              variant="secondary"
              className="min-h-[44px]"
              onClick={() => void dashboardQuery.refetch()}
            >
              Coba lagi
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const isAdmin = role === 'Admin';
  const isOwner = role === 'Owner';
  const scopeLabel = isOwner
    ? 'Semua cabang'
    : isAdmin
      ? metrics.byWarehouse[0]?.warehouseName ?? 'Gudang akun'
      : 'Gudang akun';
  const visibleHrefs = new Set(visibleNavigationItems.map((item) => item.href));
  const quickActions = QUICK_ACTIONS_BY_ROLE[role].flatMap((action) => {
    const navigationItem = visibleNavigationItems.find((item) => item.href === action.href);
    return navigationItem ? [{ ...action, icon: navigationItem.icon }] : [];
  });
  const availableStockCount = metrics.stockByVariant.reduce(
    (total, variant) => total + variant.qty_on_hand,
    0,
  );
  const pendingQueueIsVisible = (isAdmin || isOwner) && visibleHrefs.has('/sp');
  const recentSp = metrics.recentSp.filter((sp) => !ARCHIVED_SP_STATUSES.has(sp.status));
  const emptySpState = EMPTY_SP_STATES[role];
  const recentSpTitle =
    role === 'Boxer'
      ? 'SP terbaru pasangan'
      : role === 'Demonstrator'
        ? 'SP terbaru yang Anda input'
        : isOwner
          ? 'SP terbaru lintas cabang'
          : 'SP terbaru';

  const warehouseChartData = metrics.byWarehouse.map((warehouse) => ({
    warehouseCode: warehouse.warehouseCode,
    warehouseName: warehouse.warehouseName,
    grossNumeric: toIntegerAmount(warehouse.grossValue),
    grossFormatted: fmtRp(warehouse.grossValue),
    spCount: warehouse.spCount,
  }));

  const quickActionsSection = (
    <section
      aria-labelledby="dashboard-actions-title"
      className="rounded-2xl border border-line bg-white p-4 shadow-card sm:p-5"
    >
      <div className="mb-3">
        <h2 id="dashboard-actions-title" className="font-display text-base font-semibold text-ink">
          Aksi cepat
        </h2>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {quickActions.map((action, index) => {
          const Icon = action.icon;
          return (
            <Link
              key={action.href}
              href={action.href}
              className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau focus-visible:ring-offset-2 ${
                index === 0
                  ? 'border-ink bg-ink text-white hover:bg-ink-soft'
                  : 'border-line-strong bg-white text-ink hover:bg-paper'
              }`}
            >
              <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
              {action.label}
            </Link>
          );
        })}
      </div>
    </section>
  );

  const attentionSection = pendingQueueIsVisible ? (
    <section
      aria-labelledby="dashboard-attention-title"
      className="rounded-2xl border border-line bg-paper/70 p-4 sm:p-5"
    >
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id="dashboard-attention-title" className="font-display text-base font-semibold text-ink">
          Perlu ditangani
        </h2>
      </div>
      {metrics.pendingSpCount === 0 ? (
        <p className="text-sm text-ink-muted">
          Tidak ada SP menunggu JB dalam cakupan data ini.
        </p>
      ) : (
        <Link
          href="/sp"
          className="flex min-h-[44px] items-center justify-between gap-3 rounded-xl px-2 py-2 text-sm text-ink hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau focus-visible:ring-offset-2"
        >
          <span className="font-semibold">SP menunggu JB</span>
          <span className="flex shrink-0 items-center gap-2">
            <Badge variant="warning">{metrics.pendingSpCount}</Badge>
            <span className="text-xs font-bold text-bottle-hijau">Buka</span>
          </span>
        </Link>
      )}
    </section>
  ) : null;

  const spCards = recentSp.map((sp) => (
    <Card
      key={sp.id}
      className="border border-line bg-white shadow-card flex flex-col justify-between"
    >
      <CardContent className="p-4 sm:p-5 flex flex-col gap-3 flex-1 justify-between">
        <div className="space-y-2 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              href={`/sp/${sp.id}/installments`}
              className="min-w-0 truncate font-mono text-xs font-bold tabular text-ink hover:text-bottle-hijau focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau rounded"
            >
              {sp.spNumber}
            </Link>
            <Badge
              variant={sp.status === 'ACTIVE' || sp.status === 'PARTIAL_MINREF' ? 'success' : 'warning'}
              className="shrink-0 whitespace-nowrap"
            >
              {formatEnumLabel(SP_STATUS_LABEL, sp.status)}
            </Badge>
          </div>
          <div className="truncate text-sm font-bold text-ink">{sp.customerName}</div>
          <div className="text-xs text-ink-muted">
            {formatEnumLabel(SP_TYPE_LABEL, sp.spType)}
          </div>
        </div>

        <div className="border-t border-line/70 pt-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-ink-muted">Nilai SP bruto</div>
            <div className="font-bold tabular text-sm text-ink">{fmtRp(sp.totalValue)}</div>
          </div>
          <Link
            href={`/sp/${sp.id}/installments`}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border border-line-strong bg-white px-3.5 py-2 text-xs font-semibold text-ink hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau"
          >
            Detail
          </Link>
        </div>
      </CardContent>
    </Card>
  ));

  const kpiCards =
    isAdmin || isOwner ? (
      <>
        <KpiCard
          label="Nilai SP bruto"
          value={fmtRp(metrics.grossActiveValue)}
          sublabel="Status Aktif, Lunas, dan MINREF sebagian; bukan pendapatan bersih."
        />
        <KpiCard
          label="SP menunggu JB"
          value={metrics.pendingSpCount}
          sublabel="Pesanan berstatus Menunggu JB dalam cakupan akun."
        />
        <KpiCard
          label="Nilai SP menunggu JB"
          value={fmtRp(metrics.pendingValue)}
          sublabel="Total nilai bruto pesanan Menunggu JB."
        />
        <KpiCard
          label="Advance disetujui"
          value={fmtRp(metrics.approvedKasbonTotal)}
          sublabel="Total kasbon Disetujui dan Terposting dalam cakupan."
        />
      </>
    ) : role === 'Gudang' ? (
      <>
        <KpiCard
          label="SP menunggu JB"
          value={metrics.pendingSpCount}
          sublabel="Pesanan berstatus Menunggu JB dalam cakupan akun."
        />
        <KpiCard
          label="Unit stok tersedia"
          value={availableStockCount}
          sublabel="Stok tersedia di gudang akun."
        />
      </>
    ) : role === 'Kurir' ? (
      <KpiCard
        label="SP menunggu JB"
        value={metrics.pendingSpCount}
        sublabel="Pesanan berstatus Menunggu JB dalam cakupan akun."
      />
    ) : null;

  return (
    <div className="min-h-[calc(100vh-72px)] space-y-5 fade-in">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-heading">Dashboard {role}</h1>
          <p className="mt-1 text-sm text-ink-muted">{ROLE_SUMMARIES[role]}</p>
        </div>
        <div className="rounded-xl border border-line bg-white px-3 py-2 text-xs font-semibold text-ink">
          {scopeLabel}
        </div>
      </header>

      {quickActionsSection}
      {attentionSection}

      {kpiCards && (
        <section
          aria-label="Ringkasan operasional"
          className="grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4"
        >
          {kpiCards}
        </section>
      )}

      {isOwner && metrics.byWarehouse.length > 0 && (
        <Card className="border border-line bg-white shadow-card">
          <CardHeader>
            <CardTitle>Nilai SP bruto per gudang</CardTitle>
            <p className="mt-1 text-xs text-ink-muted">
              Total bruto pada status Aktif, Lunas, dan MINREF sebagian; bukan pendapatan bersih.
            </p>
          </CardHeader>
          <CardContent className="p-4 sm:p-5 space-y-4">
            <figure aria-label="Grafik nilai SP bruto per gudang" className="space-y-2">
              <div className="h-64 w-full min-w-0">
                {mounted ? (
                  <ResponsiveContainer width="100%" height={256} minWidth={0}>
                    <BarChart
                      data={warehouseChartData}
                      margin={{ top: 8, right: 12, left: 4, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#DDE3D6" vertical={false} />
                      <XAxis
                        dataKey="warehouseCode"
                        tick={{ fill: '#5C6A61', fontSize: 12 }}
                        axisLine={{ stroke: '#C7D0BF' }}
                        tickLine={false}
                      />
                      <YAxis
                        tickFormatter={formatCompactRpTick}
                        tick={{ fill: '#5C6A61', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                        width={64}
                      />
                      <Tooltip
                        formatter={(value) => [
                          fmtRp(
                            typeof value === 'number' || typeof value === 'string' ? value : 0,
                          ),
                          'Nilai SP bruto',
                        ]}
                        labelFormatter={(label) => `Gudang ${String(label)}`}
                        contentStyle={{
                          borderRadius: '12px',
                          borderColor: '#DDE3D6',
                          backgroundColor: '#FFFFFF',
                          fontSize: '12px',
                        }}
                      />
                      <Bar
                        dataKey="grossNumeric"
                        name="Nilai SP bruto"
                        fill="#1E7A54"
                        radius={[8, 8, 0, 0]}
                        maxBarSize={56}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div
                    role="status"
                    className="h-64 w-full rounded-xl bg-paper/70 flex items-center justify-center text-xs text-ink-muted"
                  >
                    Memuat grafik gudang…
                  </div>
                )}
              </div>
              <figcaption className="sr-only">
                {metrics.byWarehouse
                  .map(
                    (w) =>
                      `${w.warehouseName}: ${w.spCount} SP, ${fmtRp(w.grossValue)}`,
                  )
                  .join('; ')}
              </figcaption>
            </figure>

            <ul
              aria-label="Rincian nilai SP bruto per gudang"
              className="divide-y divide-line border-t border-line pt-2"
            >
              {metrics.byWarehouse.map((warehouse) => (
                <li
                  key={warehouse.warehouseCode}
                  className="flex min-h-[44px] flex-wrap items-center justify-between gap-2 py-2 text-sm"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-ink">{warehouse.warehouseName}</span>
                    <span className="ml-2 text-xs text-ink-muted">
                      ({warehouse.spCount} SP)
                    </span>
                  </div>
                  <span className="shrink-0 font-bold tabular text-ink">
                    {fmtRp(warehouse.grossValue)}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card className="border border-line bg-white shadow-card">
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <CardTitle>{recentSpTitle}</CardTitle>
            <p className="mt-1 text-xs text-ink-muted">{scopeLabel}</p>
          </div>
          {visibleHrefs.has('/sp') && (
            <Link
              href="/sp"
              className="flex min-h-[44px] shrink-0 items-center text-xs font-bold text-bottle-hijau hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau rounded-lg px-2"
            >
              Lihat semua
            </Link>
          )}
        </CardHeader>
        <CardContent className="p-4 sm:p-5">
          {recentSp.length === 0 ? (
            <div className="rounded-xl border border-line bg-paper/60 p-4">
              <p className="text-sm font-semibold text-ink">{emptySpState.message}</p>
              {visibleHrefs.has(emptySpState.actionHref) && (
                <Link
                  href={emptySpState.actionHref}
                  className="mt-3 inline-flex min-h-[44px] items-center rounded-xl border border-line-strong bg-white px-3.5 py-2 text-sm font-semibold text-ink hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau"
                >
                  {emptySpState.actionLabel}
                </Link>
              )}
            </div>
          ) : (
            <div className="grid gap-3 grid-cols-1 md:grid-cols-2 xl:grid-cols-3">{spCards}</div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sublabel,
}: {
  label: string;
  value: string | number;
  sublabel: string;
}) {
  return (
    <Card className="border border-line bg-white shadow-card">
      <CardContent className="p-4 sm:p-5">
        <div className="text-label">{label}</div>
        <div className="mt-2 font-bold text-2xl leading-none tracking-tight tabular text-ink">
          {value}
        </div>
        <div className="mt-2 text-xs font-medium text-ink-muted">{sublabel}</div>
      </CardContent>
    </Card>
  );
}
