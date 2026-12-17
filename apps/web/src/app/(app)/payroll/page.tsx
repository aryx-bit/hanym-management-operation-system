'use client';

import type { Role as DomainRole } from '@hanyym/domain';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@hanyym/ui';
import { useQuery } from '@tanstack/react-query';
import {
  BadgeCheck,
  Clock3,
  Download,
  Lock,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import React, { useMemo, useState } from 'react';
import { apiFetch, fmtRp } from '@/lib/api-client';
import { CLOSING_STATUS_LABEL, PAYROLL_STATUS_LABEL, formatEnumLabel } from '@/lib/labels';
import { normalizeRole } from '@/lib/role';
import { useHanymStore } from '@/store/hanym-store';

type ClosingPeriodStatus = 'OPEN' | 'REVIEW' | 'LOCKED';
type PayrollRowStatus = 'DRAFT' | 'LOCKED' | 'DEFISIT';

interface ClosingPeriodDto {
  id: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  year: number;
  month: number;
  closingNo: 1 | 2;
  periodStart: string;
  periodEnd: string;
  status: ClosingPeriodStatus;
  reviewStartedAt: string | null;
  lockedAt: string | null;
  lockedBy: string | null;
  createdAt: string;
}

interface PayrollPeriodSummaryDto {
  id: string;
  warehouseId: string;
  year: number;
  month: number;
  closingNo: 1 | 2;
  periodStart: string;
  periodEnd: string;
  status: ClosingPeriodStatus;
  reviewStartedAt: string | null;
  lockedAt: string | null;
  lockedBy: string | null;
  createdAt: string;
}

interface PayrollRowDto {
  id: string;
  closingId: string;
  warehouseId: string;
  userId: string;
  partnerTeamId: string;
  grossValue: string;
  cnTotal: string;
  minrefTotal: string;
  netValue: string;
  incentivePerPartner: string;
  kasbonOps: string;
  kasbonTunai: string;
  kasbonBarang: string;
  kasbonTotal: string;
  carryoverIn: string;
  netSalary: string;
  carryoverOut: string;
  status: PayrollRowStatus;
  pdfUrl: string | null;
  pdfGeneratedAt?: string | null;
  lockedAt?: string | null;
  lockedBy?: string | null;
  userFullName: string;
  userRole: DomainRole;
  partnerTeamLabel: string;
  transferAmount: string;
  isDraft: boolean;
  presignedPdfUrl: string | null;
}

interface PayrollResponse {
  period: PayrollPeriodSummaryDto | null;
  rows: PayrollRowDto[];
}

function parseRupiahBigInt(value: string | null | undefined): bigint {
  if (!value) return 0n;
  const intPart = value.split('.')[0]?.trim() || '0';
  try {
    return BigInt(intPart);
  } catch {
    return 0n;
  }
}

function formatPeriodLabel(period: Pick<ClosingPeriodDto, 'closingNo' | 'year' | 'month'>): string {
  const monthYear = new Date(period.year, period.month - 1).toLocaleDateString('id-ID', {
    month: 'short',
    year: 'numeric',
  });
  return `C${period.closingNo} · ${monthYear}`;
}

function statusBadgeVariant(status: PayrollRowStatus): 'warning' | 'success' | 'danger' {
  if (status === 'LOCKED') return 'success';
  if (status === 'DEFISIT') return 'danger';
  return 'warning';
}

export default function PayrollPage() {
  const { currentRole } = useHanymStore();
  const [periodId, setPeriodId] = useState<string>('');
  const [selfPeriodId, setSelfPeriodId] = useState<string>('');

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () =>
      apiFetch<{ user: { userId: string; role: DomainRole; warehouseId: string | null } }>(
        '/api/auth/me',
      ),
  });

  const meUserId = meQuery.data?.user.userId ?? '';
  const effectiveRole = meQuery.data?.user.role
    ? normalizeRole(meQuery.data.user.role)
    : currentRole;
  const isSelfServiceRole = effectiveRole === 'Boxer' || effectiveRole === 'Demonstrator';

  const selfPeriodsQuery = useQuery({
    queryKey: ['self-payroll-periods', meUserId],
    queryFn: () => apiFetch<{ periods: ClosingPeriodDto[] }>('/api/closing'),
    enabled: !meQuery.isLoading && isSelfServiceRole && Boolean(meUserId),
  });

  const selfPeriods = selfPeriodsQuery.data?.periods ?? [];
  const selectedSelfPeriodId = selfPeriodId || selfPeriods[0]?.id || '';

  const selfPayrollQuery = useQuery({
    queryKey: ['self-payroll', meUserId, selectedSelfPeriodId],
    queryFn: () =>
      apiFetch<PayrollResponse>(
        `/api/payroll?closingId=${encodeURIComponent(selectedSelfPeriodId)}`,
      ),
    enabled: !meQuery.isLoading && isSelfServiceRole && Boolean(meUserId) && Boolean(selectedSelfPeriodId),
  });

  const selfPayrollRow = selfPayrollQuery.data?.rows.find((row) => row.userId === meUserId);

  const periodsQuery = useQuery({
    queryKey: ['closing-periods'],
    queryFn: () => apiFetch<{ periods: ClosingPeriodDto[] }>('/api/closing'),
    enabled: !meQuery.isLoading && !isSelfServiceRole,
  });

  const periods = periodsQuery.data?.periods ?? [];
  const defaultPeriod = useMemo(
    () => periods.find((p) => p.status !== 'LOCKED') ?? periods[0],
    [periods],
  );
  const selectedPeriodId = periodId || defaultPeriod?.id || '';
  const selectedPeriod = useMemo(
    () => periods.find((p) => p.id === selectedPeriodId) ?? defaultPeriod,
    [periods, selectedPeriodId, defaultPeriod],
  );

  const payrollQuery = useQuery({
    queryKey: ['payroll', selectedPeriodId],
    queryFn: () =>
      apiFetch<PayrollResponse>(
        `/api/payroll?closingId=${encodeURIComponent(selectedPeriodId)}`,
      ),
    enabled: !meQuery.isLoading && !isSelfServiceRole && Boolean(selectedPeriodId),
  });

  const rows = payrollQuery.data?.rows ?? [];

  const kpiSummary = useMemo(() => {
    const teamNetSeen = new Map<string, bigint>();
    let totalIncentive = 0n;
    let totalKasbon = 0n;
    let totalTransfer = 0n;

    for (const row of rows) {
      if (!teamNetSeen.has(row.partnerTeamId)) {
        teamNetSeen.set(row.partnerTeamId, parseRupiahBigInt(row.netValue));
      }
      totalIncentive += parseRupiahBigInt(row.incentivePerPartner);
      totalKasbon += parseRupiahBigInt(row.kasbonTotal);
      totalTransfer += parseRupiahBigInt(row.transferAmount);
    }

    let totalNetValue = 0n;
    for (const net of teamNetSeen.values()) {
      totalNetValue += net;
    }

    return { totalNetValue, totalIncentive, totalKasbon, totalTransfer };
  }, [rows]);

  if (meQuery.isLoading) {
    return (
      <div
        className="rounded-2xl border border-line bg-white px-4 py-12 text-center text-sm text-ink-muted"
        role="status"
        aria-live="polite"
      >
        Memuat sesi pengguna…
      </div>
    );
  }

  if (meQuery.isError) {
    return (
      <div
        className="flex flex-col items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-8 text-center text-sm text-rose-700"
        role="alert"
      >
        <p>
          {meQuery.error instanceof Error
            ? meQuery.error.message
            : 'Gagal memverifikasi sesi pengguna.'}
        </p>
        <Button size="sm" variant="secondary" onClick={() => void meQuery.refetch()} className="min-h-[44px]">
          Coba lagi
        </Button>
      </div>
    );
  }

  if (isSelfServiceRole) {
    const selectedSelfPeriod = selfPeriods.find((item) => item.id === selectedSelfPeriodId);
    const periodLabel = selectedSelfPeriod ? formatPeriodLabel(selectedSelfPeriod) : '';

    return (
      <div className="mx-auto max-w-3xl space-y-5 fade-in">
        <section className="overflow-hidden rounded-3xl bg-charcoal text-white shadow-card">
          <div className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-7">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/60">
                Area pribadi · {effectiveRole}
              </p>
              <h1 className="mt-2 font-display text-2xl font-bold tracking-tight sm:text-3xl">
                Slip gaji saya
              </h1>
              <p className="mt-2 max-w-xl text-sm leading-6 text-white/70">
                Hanya slip milik akun Anda yang ditampilkan di sini.
              </p>
            </div>
            <div className="inline-flex min-h-9 shrink-0 items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 text-xs font-semibold">
              {selfPayrollRow?.isDraft ? (
                <Clock3 className="h-4 w-4 text-amber-300" />
              ) : (
                <BadgeCheck className="h-4 w-4 text-emerald-300" />
              )}
              {selfPayrollRow?.isDraft ? 'Pratinjau draf' : 'Data pribadi'}
            </div>
          </div>
        </section>

        <Card>
          <CardContent className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <label htmlFor="self-payroll-period" className="text-label block">
                Periode closing
              </label>
              {periodLabel && (
                <p className="mt-1 text-xs text-ink-muted">{periodLabel}</p>
              )}
            </div>
            <select
              id="self-payroll-period"
              value={selectedSelfPeriodId}
              onChange={(event) => setSelfPeriodId(event.target.value)}
              disabled={selfPeriods.length === 0}
              className="field sm:w-auto sm:min-w-[240px] sm:max-w-xs"
            >
              {selfPeriods.map((item) => (
                <option key={item.id} value={item.id}>
                  {formatPeriodLabel(item)} · {formatEnumLabel(CLOSING_STATUS_LABEL, item.status)}
                </option>
              ))}
            </select>
          </CardContent>
        </Card>

        {selfPeriodsQuery.isLoading || selfPayrollQuery.isLoading ? (
          <div
            className="rounded-2xl border border-line bg-white px-4 py-12 text-center text-sm text-ink-muted"
            role="status"
            aria-live="polite"
          >
            Memuat slip gaji pribadi…
          </div>
        ) : selfPeriodsQuery.isError || selfPayrollQuery.isError ? (
          <div
            className="flex flex-col items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-8 text-center text-sm text-rose-700"
            role="alert"
          >
            <p>Slip gaji belum dapat dimuat.</p>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                void selfPeriodsQuery.refetch();
                if (selectedSelfPeriodId) void selfPayrollQuery.refetch();
              }}
              className="min-h-[44px]"
            >
              Coba lagi
            </Button>
          </div>
        ) : !selfPayrollRow ? (
          <div className="rounded-2xl border border-dashed border-line-strong bg-white px-4 py-12 text-center">
            <Wallet className="mx-auto h-7 w-7 text-ink-muted" />
            <p className="mt-3 font-semibold text-ink">Belum ada slip untuk periode ini</p>
            <p className="mt-1 text-sm text-ink-muted">
              Pratinjau akan muncul setelah data closing tersedia.
            </p>
          </div>
        ) : (
          <Card className="overflow-hidden">
            <CardHeader className="bg-paper/50">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                    {selfPayrollRow.partnerTeamLabel || 'Partner'}
                  </p>
                  <CardTitle className="mt-1">{selfPayrollRow.userFullName}</CardTitle>
                  <p className="mt-1 text-xs text-ink-muted">
                    {selectedSelfPeriod?.warehouseName} · {periodLabel}
                  </p>
                </div>
                <Badge variant={statusBadgeVariant(selfPayrollRow.status)}>
                  {selfPayrollRow.isDraft
                    ? 'Draf · Belum final'
                    : formatEnumLabel(PAYROLL_STATUS_LABEL, selfPayrollRow.status)}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-5 p-4 sm:p-6">
              {selfPayrollRow.isDraft && (
                <div
                  className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900"
                  role="status"
                  aria-live="polite"
                >
                  <Clock3 className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>
                    Ini pratinjau sementara. Nilai bisa berubah sampai closing dikunci Owner;
                    setelah terkunci, snapshot slip tidak dapat diubah.
                  </p>
                </div>
              )}

              <div className="rounded-2xl bg-emerald-50 p-4 sm:p-5">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                  Perkiraan gaji bersih
                </p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-950 sm:text-4xl">
                  {fmtRp(selfPayrollRow.netSalary)}
                </p>
                <p className="mt-1 text-xs text-emerald-800">
                  {parseRupiahBigInt(selfPayrollRow.netSalary) < 0n
                    ? 'Defisit akan dibawa sebagai carry-over sesuai aturan.'
                    : 'Estimasi transfer jika periode dikunci.'}
                </p>
              </div>

              <dl className="divide-y divide-line/80">
                {[
                  ['Value kotor', fmtRp(selfPayrollRow.grossValue)],
                  ['(−) CN', `− ${fmtRp(selfPayrollRow.cnTotal)}`],
                  ['(−) MINREF', `− ${fmtRp(selfPayrollRow.minrefTotal)}`],
                  ['Value bersih', fmtRp(selfPayrollRow.netValue)],
                  ['Insentif partner', fmtRp(selfPayrollRow.incentivePerPartner)],
                  ['(−) Kasbon Operasional', `− ${fmtRp(selfPayrollRow.kasbonOps)}`],
                  ['(−) Kasbon Tunai', `− ${fmtRp(selfPayrollRow.kasbonTunai)}`],
                  ['(−) Kasbon Barang', `− ${fmtRp(selfPayrollRow.kasbonBarang)}`],
                  ['Total kasbon', fmtRp(selfPayrollRow.kasbonTotal)],
                  ['Carry-over masuk', fmtRp(selfPayrollRow.carryoverIn)],
                  ['Carry-over keluar', fmtRp(selfPayrollRow.carryoverOut)],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between gap-4 py-3">
                    <dt className="text-sm text-ink-muted">{label}</dt>
                    <dd className="text-right font-mono text-sm font-semibold tabular-nums text-ink">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>

              {selfPayrollRow.presignedPdfUrl && (
                <a
                  href={selfPayrollRow.presignedPdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 text-sm font-semibold text-white transition hover:bg-ink-soft sm:w-auto"
                >
                  <Download className="h-4 w-4" />
                  Unduh slip final
                </a>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    );
  }

  const isLocked = selectedPeriod?.status === 'LOCKED';
  const queryError = periodsQuery.error ?? payrollQuery.error;

  return (
    <div className="min-h-[calc(100vh-72px)] space-y-5 fade-in">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 flex-1">
          <h1 className="text-heading">Slip Gaji &amp; Carry-Over</h1>
          <p className="mt-1 text-xs font-medium text-ink-muted">
            Value Kotor → (−) CN &amp; MINREF → Value Bersih → Insentif (21% ÷ 2) → (−) Kasbon 3 Lajur → Carry-Over → Gaji Bersih.
          </p>
        </div>
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex min-w-0 flex-1 flex-col sm:flex-initial">
            <label className="text-label mb-1 block" htmlFor="payroll-period">
              Periode
            </label>
            <select
              id="payroll-period"
              value={selectedPeriodId}
              onChange={(e) => setPeriodId(e.target.value)}
              disabled={periods.length === 0}
              className="field min-w-0 md:w-auto md:max-w-xs"
            >
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {formatPeriodLabel(p)} · {p.warehouseCode} (
                  {formatEnumLabel(CLOSING_STATUS_LABEL, p.status)})
                </option>
              ))}
            </select>
          </div>
          <Link
            href="/kasbon"
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-line-strong bg-white px-4 text-xs font-semibold text-ink transition hover:bg-paper"
          >
            <Wallet className="h-4 w-4 shrink-0" />
            Kelola Kasbon 3 Lajur
          </Link>
        </div>
      </div>

      {(periodsQuery.isError || payrollQuery.isError) && (
        <div
          id="payroll-error-msg"
          className="flex flex-col items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-6 text-center text-sm text-rose-700"
          role="alert"
        >
          <p>
            {queryError instanceof Error
              ? queryError.message
              : 'Gagal memuat data slip gaji. Silakan coba lagi.'}
          </p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              void periodsQuery.refetch();
              if (selectedPeriodId) void payrollQuery.refetch();
            }}
            className="min-h-[44px]"
          >
            Coba lagi
          </Button>
        </div>
      )}

      {selectedPeriod && isLocked && (
        <div
          id="payroll-locked-notice"
          className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800"
          role="status"
          aria-live="polite"
        >
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Periode {formatPeriodLabel(selectedPeriod)} ({selectedPeriod.warehouseName}) berstatus{' '}
            {formatEnumLabel(CLOSING_STATUS_LABEL, selectedPeriod.status)} — snapshot slip gaji bersifat immutable. Pengajuan atau revisi kasbon dilakukan di halaman Kasbon.
          </span>
        </div>
      )}

      {selectedPeriod && !isLocked && (
        <div
          id="payroll-draft-notice"
          className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-800"
          role="status"
          aria-live="polite"
        >
          <Clock3 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Pratinjau draf untuk {formatPeriodLabel(selectedPeriod)} ({selectedPeriod.warehouseName}) · Status{' '}
            {formatEnumLabel(CLOSING_STATUS_LABEL, selectedPeriod.status)}. Nominal dihitung dinamis hingga closing dikunci Owner.
          </span>
        </div>
      )}

      {periodsQuery.isLoading || payrollQuery.isLoading ? (
        <div
          className="rounded-2xl border border-line bg-white px-4 py-12 text-center text-sm text-ink-muted"
          role="status"
          aria-live="polite"
        >
          Memuat data slip gaji…
        </div>
      ) : periodsQuery.isError || payrollQuery.isError ? null : periods.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line-strong bg-white p-8 text-center">
          <p className="text-sm font-semibold text-ink">Belum ada periode closing untuk gudang ini</p>
          <p className="mt-1 text-xs text-ink-muted">
            Buka periode closing di halaman Closing untuk melihat perhitungan slip gaji.
          </p>
        </div>
      ) : (
        <>
          {rows.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Card>
                <CardContent className="p-3.5 sm:p-4">
                  <div className="text-label">Total Value Bersih</div>
                  <div className="mt-2 font-mono text-base font-bold tabular-nums text-emerald-700 sm:text-xl">
                    {fmtRp(kpiSummary.totalNetValue)}
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-3.5 sm:p-4">
                  <div className="text-label">Total Insentif</div>
                  <div className="mt-2 font-mono text-base font-bold tabular-nums text-ink sm:text-xl">
                    {fmtRp(kpiSummary.totalIncentive)}
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-3.5 sm:p-4">
                  <div className="text-label">Total Kasbon</div>
                  <div className="mt-2 font-mono text-base font-bold tabular-nums text-red-vibrant sm:text-xl">
                    {fmtRp(kpiSummary.totalKasbon)}
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-3.5 sm:p-4">
                  <div className="text-label">Total Transfer</div>
                  <div className="mt-2 font-mono text-base font-bold tabular-nums text-emerald-700 sm:text-xl">
                    {fmtRp(kpiSummary.totalTransfer)}
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {rows.length > 0 ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {rows.map((row) => {
                const netSalaryVal = parseRupiahBigInt(row.netSalary);
                const isDeficit = row.status === 'DEFISIT' || netSalaryVal < 0n;

                return (
                  <Card key={row.id}>
                    <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 bg-paper/40">
                      <div className="min-w-0 flex-1">
                        <CardTitle className="truncate">{row.userFullName}</CardTitle>
                        <p className="mt-0.5 truncate text-xs font-semibold text-ink-muted">
                          {normalizeRole(row.userRole)} · {row.partnerTeamLabel}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <Badge variant={statusBadgeVariant(row.status)}>
                          {formatEnumLabel(PAYROLL_STATUS_LABEL, row.status)}
                        </Badge>
                        {row.status === 'DRAFT' && isDeficit && (
                          <Badge variant="danger">
                            {formatEnumLabel(PAYROLL_STATUS_LABEL, 'DEFISIT')}
                          </Badge>
                        )}
                      </div>
                    </CardHeader>

                    <CardContent className="space-y-4">
                      <div
                        className={`rounded-xl p-3.5 ${
                          isDeficit ? 'bg-rose-50 text-rose-950' : 'bg-emerald-50 text-emerald-950'
                        }`}
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider">
                            Gaji Bersih
                          </span>
                          <span className="font-mono text-xl font-bold tabular-nums sm:text-2xl">
                            {fmtRp(row.netSalary)}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span>Carry-over Keluar</span>
                          <span className="font-mono font-bold tabular-nums">
                            {fmtRp(row.carryoverOut)}
                          </span>
                        </div>
                      </div>

                      <dl className="divide-y divide-line/80 text-xs">
                        {[
                          ['Value Kotor', fmtRp(row.grossValue), 'text-ink'],
                          ['(−) CN', `− ${fmtRp(row.cnTotal)}`, 'text-red-vibrant'],
                          ['(−) MINREF', `− ${fmtRp(row.minrefTotal)}`, 'text-red-vibrant'],
                          ['Value Bersih', fmtRp(row.netValue), 'text-emerald-700'],
                          ['Insentif / Partner (21% ÷ 2)', fmtRp(row.incentivePerPartner), 'text-emerald-700'],
                          ['(−) Kasbon Operasional', `− ${fmtRp(row.kasbonOps)}`, 'text-ink'],
                          ['(−) Kasbon Tunai', `− ${fmtRp(row.kasbonTunai)}`, 'text-ink'],
                          ['(−) Kasbon Barang', `− ${fmtRp(row.kasbonBarang)}`, 'text-ink'],
                          ['Total Kasbon', fmtRp(row.kasbonTotal), 'text-red-vibrant'],
                          ['Carry-over Masuk', fmtRp(row.carryoverIn), 'text-ink'],
                          ['Transfer Bersih', fmtRp(row.transferAmount), 'text-emerald-700'],
                        ].map(([label, value, tone]) => (
                          <div key={label} className="flex items-center justify-between gap-4 py-2">
                            <dt className="font-semibold text-ink-muted">{label}</dt>
                            <dd className={`text-right font-mono font-bold tabular-nums ${tone}`}>
                              {value}
                            </dd>
                          </div>
                        ))}
                      </dl>

                      {row.presignedPdfUrl && (
                        <div className="pt-1">
                          <a
                            href={row.presignedPdfUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 text-xs font-semibold text-white transition hover:bg-ink-soft sm:w-auto"
                          >
                            <Download className="h-4 w-4" />
                            Unduh Slip PDF
                          </a>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-line-strong bg-white p-8 text-center">
              <p className="text-sm font-semibold text-ink">
                Belum ada data slip gaji untuk periode ini
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Slip gaji akan tampil setelah ada pesanan aktif atau kasbon pada periode ini.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
