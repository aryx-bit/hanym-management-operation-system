'use client';

import type { Role } from '@hanyym/domain';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@hanyym/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import React, { Suspense, useEffect, useState } from 'react';
import { apiFetch, fmtRp } from '@/lib/api-client';
import { CLOSING_STATUS_LABEL, formatEnumLabel } from '@/lib/labels';

interface PreClosingIssueItem {
  code: string;
  severity: 'BLOCKER' | 'WARNING';
  entity: string;
  entity_id: string;
  message: string;
  money_impact: string | null;
}

function ClosingReviewContent() {
  const searchParams = useSearchParams();
  const qc = useQueryClient();
  const [selectedClosingId, setSelectedClosingId] = useState(searchParams.get('closingId') ?? '');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLocking, setIsLocking] = useState(false);

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => apiFetch<{ user: { role: Role } }>('/api/auth/me'),
  });

  const periodsQuery = useQuery({
    queryKey: ['closing-periods'],
    queryFn: () =>
      apiFetch<{
        periods: Array<{
          id: string;
          warehouseCode: string;
          year: number;
          month: number;
          closingNo: number;
          status: string;
        }>;
      }>('/api/closing'),
  });

  useEffect(() => {
    if (!selectedClosingId && periodsQuery.data?.periods[0]?.id) {
      setSelectedClosingId(periodsQuery.data.periods[0].id);
    }
  }, [selectedClosingId, periodsQuery.data]);

  const reviewQuery = useQuery({
    queryKey: ['closing-review', selectedClosingId],
    enabled: Boolean(selectedClosingId),
    queryFn: () =>
      apiFetch<{
        period: { id: string; status: string; periodStart: string; periodEnd: string };
        issues: PreClosingIssueItem[];
        blockerCount: number;
        warningCount: number;
        canLock: boolean;
      }>(`/api/closing?reviewClosingId=${selectedClosingId}`),
  });

  async function handleOwnerLock() {
    if (!selectedClosingId) return;
    setError(null);
    setNotice(null);
    setIsLocking(true);
    try {
      await apiFetch('/api/closing', {
        method: 'POST',
        idempotent: true,
        body: JSON.stringify({ kind: 'LOCK', closingId: selectedClosingId }),
      });
      setNotice(
        'Terkunci: Periode dikunci secara atomik, snapshot payroll dibekukan, dan Slip Gaji PDF terkunci telah diarsipkan.',
      );
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['closing-review', selectedClosingId] }),
        qc.invalidateQueries({ queryKey: ['closing-periods'] }),
        qc.invalidateQueries({ queryKey: ['payroll'] }),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kunci closing gagal');
    } finally {
      setIsLocking(false);
    }
  }

  const periods = periodsQuery.data?.periods ?? [];
  const review = reviewQuery.data;
  const role = meQuery.data?.user.role;
  const roleUpper = String(role ?? '').toUpperCase();

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0 flex-1">
          <h1 className="text-heading">Validasi pra-closing</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-muted">
            Memeriksa duplikasi CN, pembagian MINREF 50:50, unit yang belum jadi omzet, kasbon lintas bulan, dan selisih opname sebelum buku ditutup.
          </p>
        </div>

        <div className="flex w-full min-w-0 flex-col md:w-auto md:min-w-[260px] md:max-w-xs">
          <label htmlFor="closing-review-period" className="text-label mb-1 block">
            Periode closing
          </label>
          <select
            id="closing-review-period"
            value={selectedClosingId}
            onChange={(e) => setSelectedClosingId(e.target.value)}
            disabled={periods.length === 0}
            className="field"
          >
            <option value="">Pilih periode closing</option>
            {periods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.warehouseCode} · {p.year}-{String(p.month).padStart(2, '0')} C{p.closingNo} (
                {formatEnumLabel(CLOSING_STATUS_LABEL, p.status)})
              </option>
            ))}
          </select>
        </div>
      </div>

      {notice && (
        <div
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          role="status"
          aria-live="polite"
        >
          {notice}
        </div>
      )}
      {error && (
        <div
          id="closing-review-error-msg"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
          role="alert"
        >
          {error}
        </div>
      )}

      {periodsQuery.isLoading || reviewQuery.isLoading ? (
        <div
          className="rounded-2xl border border-line bg-white px-4 py-12 text-center text-sm text-ink-muted"
          role="status"
          aria-live="polite"
        >
          Memeriksa kelengkapan data pra-closing…
        </div>
      ) : periodsQuery.isError || reviewQuery.isError ? (
        <div
          className="flex flex-col items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-8 text-center text-sm text-rose-700"
          role="alert"
        >
          <p>
            {(periodsQuery.error ?? reviewQuery.error) instanceof Error
              ? (periodsQuery.error ?? reviewQuery.error)?.message
              : 'Gagal memuat hasil validasi pra-closing.'}
          </p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              void periodsQuery.refetch();
              if (selectedClosingId) void reviewQuery.refetch();
            }}
            className="min-h-[44px]"
          >
            Coba lagi
          </Button>
        </div>
      ) : periods.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <p className="text-sm font-semibold text-ink">Belum ada periode closing</p>
            <p className="text-xs text-ink-muted">
              Buat periode closing terlebih dahulu sebelum menjalankan validasi pra-closing.
            </p>
            <Link
              href="/closing"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-line-strong bg-white px-4 text-xs font-semibold text-ink transition hover:bg-paper"
            >
              Ke Siklus Closing
            </Link>
          </CardContent>
        </Card>
      ) : review ? (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-ink-muted">Status Periode</div>
                <div className="mt-1 text-lg font-bold text-ink">
                  {formatEnumLabel(CLOSING_STATUS_LABEL, review.period.status)}
                </div>
                <div className="mt-1 font-mono text-xs text-ink-muted">
                  {review.period.periodStart} s/d {review.period.periodEnd}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-ink-muted">Temuan penghambat</div>
                <div
                  className={`mt-1 font-mono text-2xl font-bold ${
                    review.blockerCount > 0 ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {review.blockerCount}
                </div>
                <div className="mt-1 text-xs text-ink-muted">Harus nol sebelum closing dikunci</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-ink-muted">Temuan peringatan</div>
                <div className="mt-1 font-mono text-2xl font-bold text-amber-700">
                  {review.warningCount}
                </div>
                {roleUpper === 'OWNER' && (
                  <div className="mt-3">
                    <Button
                      disabled={!review.canLock || isLocking}
                      onClick={handleOwnerLock}
                      className="min-h-[44px] w-full"
                    >
                      {isLocking ? 'Mengunci dan mencetak PDF…' : 'Kunci closing'}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Rincian temuan</CardTitle>
            </CardHeader>
            <CardContent>
              {review.issues.length === 0 ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center">
                  <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                    Tidak ada temuan. Buku siap dikunci.
                  </p>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {review.issues.map((issue, idx) => {
                    const isBlocker = issue.severity === 'BLOCKER';
                    return (
                      <Card key={`${issue.entity_id}-${idx}`} className="p-4 sm:p-5">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0 flex-1">
                            <div className="mb-2 flex items-center justify-between gap-2">
                              <Badge variant={isBlocker ? 'danger' : 'warning'}>
                                {isBlocker ? 'Penghambat' : 'Peringatan'}
                              </Badge>
                              <span className="font-mono text-[11px] font-bold tabular text-ink-muted">
                                #{idx + 1}
                              </span>
                            </div>
                            <div className="truncate font-mono text-xs font-bold tabular text-ink">
                              {issue.code}
                            </div>
                            <div className="mt-1 text-xs leading-relaxed text-ink-soft">
                              {issue.message}
                            </div>
                          </div>
                          <div className="sm:text-right">
                            <div className="font-mono text-sm font-bold tabular text-ink">
                              {issue.money_impact ? fmtRp(issue.money_impact) : '—'}
                            </div>
                            <div className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                              Dampak Rupiah
                            </div>
                          </div>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}

export default function ClosingReviewPage() {
  return (
    <Suspense
      fallback={
        <div
          className="rounded-2xl border border-line bg-white px-4 py-12 text-center text-sm text-ink-muted"
          role="status"
          aria-live="polite"
        >
          Memuat review pra-closing…
        </div>
      }
    >
      <ClosingReviewContent />
    </Suspense>
  );
}
