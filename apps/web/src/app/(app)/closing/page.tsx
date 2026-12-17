'use client';

import type { Role } from '@hanyym/domain';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@hanyym/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import React, { useState } from 'react';
import { OfficeSheet } from '@/components/hanym/office/office-sheet';
import { apiFetch } from '@/lib/api-client';
import { CLOSING_STATUS_LABEL, formatEnumLabel } from '@/lib/labels';

interface ClosingPeriodRow {
  id: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  year: number;
  month: number;
  closingNo: 1 | 2;
  periodStart: string;
  periodEnd: string;
  status: 'OPEN' | 'REVIEW' | 'LOCKED';
  lockedAt: string | null;
}

export default function ClosingPage() {
  const qc = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [reopenTarget, setReopenTarget] = useState<ClosingPeriodRow | null>(null);
  const [reopenReason, setReopenReason] = useState('');
  const [reopenError, setReopenError] = useState<string | null>(null);
  const [isReopening, setIsReopening] = useState(false);

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => apiFetch<{ user: { role: Role } }>('/api/auth/me'),
  });

  const masterQuery = useQuery({
    queryKey: ['master'],
    queryFn: () =>
      apiFetch<{ warehouses: Array<{ id: string; code: string; name: string }> }>('/api/master'),
  });

  const periodsQuery = useQuery({
    queryKey: ['closing-periods'],
    queryFn: () => apiFetch<{ periods: ClosingPeriodRow[] }>('/api/closing'),
  });

  const now = new Date();
  const [warehouseId, setWarehouseId] = useState('');
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [closingNo, setClosingNo] = useState<1 | 2>(1);

  const role = meQuery.data?.user.role;
  const roleUpper = String(role ?? '').toUpperCase();

  async function handleCreatePeriod(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/closing', {
        method: 'POST',
        idempotent: true,
        body: JSON.stringify({
          kind: 'CREATE',
          warehouseId: roleUpper === 'OWNER' ? warehouseId : undefined,
          year: Number(year),
          month: Number(month),
          closingNo,
        }),
      });
      setNotice('Periode closing baru beserta 5 folder arsip virtual berhasil dibuat.');
      await qc.invalidateQueries({ queryKey: ['closing-periods'] });
      await qc.invalidateQueries({ queryKey: ['master'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat periode closing');
    }
  }

  async function handleStartReview(closingId: string) {
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/closing', {
        method: 'PATCH',
        body: JSON.stringify({ closingId, action: 'START_REVIEW' }),
      });
      setNotice('Status berubah ke Dalam tinjauan dan validasi pra-closing dijalankan.');
      await qc.invalidateQueries({ queryKey: ['closing-periods'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memulai review');
    }
  }

  function openReopenSheet(period: ClosingPeriodRow) {
    setReopenError(null);
    setReopenReason('');
    setReopenTarget(period);
  }

  async function handleReopenSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!reopenTarget) return;
    setReopenError(null);
    setError(null);
    setNotice(null);
    if (reopenReason.trim().length < 5) {
      setReopenError('Alasan membuka kembali periode minimal 5 karakter.');
      return;
    }

    try {
      setIsReopening(true);
      await apiFetch('/api/closing', {
        method: 'PATCH',
        body: JSON.stringify({
          closingId: reopenTarget.id,
          action: 'REOPEN',
          reason: reopenReason.trim(),
        }),
      });
      setNotice('Periode dikembalikan ke Terbuka.');
      setReopenTarget(null);
      setReopenReason('');
      await qc.invalidateQueries({ queryKey: ['closing-periods'] });
    } catch (err) {
      setReopenError(err instanceof Error ? err.message : 'Gagal membuka kembali periode');
    } finally {
      setIsReopening(false);
    }
  }

  async function handleOwnerLock(closingId: string) {
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/closing', {
        method: 'POST',
        idempotent: true,
        body: JSON.stringify({ kind: 'LOCK', closingId }),
      });
      setNotice('Periode berhasil dikunci. Snapshot payroll dibekukan.');
      await qc.invalidateQueries({ queryKey: ['closing-periods'] });
      await qc.invalidateQueries({ queryKey: ['payroll'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kunci closing gagal');
    }
  }

  const periods = periodsQuery.data?.periods ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-heading">Siklus Closing 2 Mingguan</h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-muted">
          Dua periode tiap bulan — tanggal 1–15 dan 16 sampai akhir bulan. Setiap periode dibuka, direview, lalu dikunci.
        </p>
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
          id="closing-error-msg"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
          role="alert"
        >
          {error}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Buka periode closing</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreatePeriod} className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {roleUpper === 'OWNER' && (
              <div className="flex min-w-0 flex-col">
                <label htmlFor="closing-warehouse" className="text-label mb-1 block">
                  Gudang
                </label>
                <select
                  id="closing-warehouse"
                  required
                  value={warehouseId}
                  onChange={(e) => setWarehouseId(e.target.value)}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'closing-error-msg' : undefined}
                >
                  <option value="">Pilih gudang</option>
                  {(masterQuery.data?.warehouses ?? []).map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} — {w.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex min-w-0 flex-col">
              <label htmlFor="closing-year" className="text-label mb-1 block">
                Tahun
              </label>
              <input
                id="closing-year"
                required
                type="number"
                min={2024}
                max={2100}
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="field"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'closing-error-msg' : undefined}
              />
            </div>
            <div className="flex min-w-0 flex-col">
              <label htmlFor="closing-month" className="text-label mb-1 block">
                Bulan
              </label>
              <input
                id="closing-month"
                required
                type="number"
                min={1}
                max={12}
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
                className="field"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'closing-error-msg' : undefined}
              />
            </div>
            <div className="flex min-w-0 flex-col">
              <label htmlFor="closing-no" className="text-label mb-1 block">
                Closing ke
              </label>
              <select
                id="closing-no"
                value={closingNo}
                onChange={(e) => setClosingNo(Number(e.target.value) as 1 | 2)}
                className="field"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'closing-error-msg' : undefined}
              >
                <option value={1}>Closing 1 (Tgl 1–15)</option>
                <option value={2}>Closing 2 (Tgl 16–Akhir Bulan)</option>
              </select>
            </div>
            <Button type="submit" className="min-h-[44px] sm:col-span-2 lg:col-span-4">
              Buka periode closing
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Daftar periode closing</CardTitle>
        </CardHeader>
        <CardContent>
          {periodsQuery.isLoading ? (
            <div
              className="rounded-xl border border-line bg-paper/50 px-4 py-10 text-center text-sm text-ink-muted"
              role="status"
              aria-live="polite"
            >
              Memuat daftar periode closing…
            </div>
          ) : periodsQuery.isError ? (
            <div
              className="flex flex-col items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-8 text-center text-sm text-rose-700"
              role="alert"
            >
              <p>
                {periodsQuery.error instanceof Error
                  ? periodsQuery.error.message
                  : 'Gagal memuat daftar periode closing.'}
              </p>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void periodsQuery.refetch()}
                className="min-h-[44px]"
              >
                Coba lagi
              </Button>
            </div>
          ) : periods.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line-strong bg-paper/50 p-8 text-center">
              <p className="text-sm font-semibold text-ink">Belum ada periode closing dibuat</p>
              <p className="mt-1 text-xs text-ink-muted">
                Buka periode closing baru menggunakan formulir di atas.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {periods.map((p) => {
                const isLocked = p.status === 'LOCKED';
                const isReview = p.status === 'REVIEW';
                const isOpen = p.status === 'OPEN';
                const badgeVariant = isLocked ? 'default' : isReview ? 'warning' : 'success';
                return (
                  <Card key={p.id} className="flex flex-col justify-between p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold tabular text-ink">
                            {p.warehouseCode}
                          </span>
                          <Badge variant={badgeVariant}>
                            {formatEnumLabel(CLOSING_STATUS_LABEL, p.status)}
                          </Badge>
                        </div>
                        <div className="truncate text-sm font-bold text-ink">
                          {p.warehouseName}
                        </div>
                        <div className="mt-0.5 text-xs font-semibold text-ink-muted">
                          {p.year}-{String(p.month).padStart(2, '0')} · Closing {p.closingNo}
                        </div>
                        <div className="mt-1.5 font-mono text-[11px] tabular text-ink-faint">
                          {p.periodStart} s/d {p.periodEnd}
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2 border-t border-line/80 pt-3">
                      <Link
                        href={`/closing/review?closingId=${p.id}`}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-line-strong bg-white px-3.5 py-2 text-xs font-semibold text-ink transition hover:bg-paper"
                      >
                        Cek Validasi
                      </Link>
                      {isOpen && (
                        <Button
                          size="sm"
                          onClick={() => handleStartReview(p.id)}
                          className="min-h-[44px]"
                        >
                          Mulai Review
                        </Button>
                      )}
                      {isReview && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => openReopenSheet(p)}
                          className="min-h-[44px]"
                        >
                          Buka Kembali
                        </Button>
                      )}
                      {isReview && roleUpper === 'OWNER' && (
                        <Button
                          size="sm"
                          onClick={() => handleOwnerLock(p.id)}
                          className="min-h-[44px]"
                        >
                          Kunci Closing
                        </Button>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <OfficeSheet
        open={reopenTarget !== null}
        onClose={() => {
          setReopenTarget(null);
          setReopenError(null);
        }}
        title="Buka Kembali Periode Closing"
      >
        {reopenTarget && (
          <form onSubmit={handleReopenSubmit} className="space-y-4">
            <div className="rounded-xl border border-line bg-paper/60 p-3 text-xs text-ink-muted">
              <div className="font-semibold text-ink">
                {reopenTarget.warehouseCode} — {reopenTarget.warehouseName}
              </div>
              <div className="mt-0.5">
                {reopenTarget.year}-{String(reopenTarget.month).padStart(2, '0')} · Closing{' '}
                {reopenTarget.closingNo}
              </div>
            </div>

            {reopenError && (
              <div
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
                role="alert"
              >
                {reopenError}
              </div>
            )}

            <div className="flex flex-col">
              <label htmlFor="closing-reopen-reason" className="text-label mb-1 block">
                Alasan Membuka Kembali ke Terbuka
              </label>
              <textarea
                id="closing-reopen-reason"
                required
                rows={3}
                value={reopenReason}
                onChange={(e) => setReopenReason(e.target.value)}
                placeholder="Jelaskan koreksi yang perlu dilakukan (min. 5 karakter)"
                className="field min-h-[96px]"
              />
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setReopenTarget(null)}
                className="min-h-[44px]"
              >
                Batal
              </Button>
              <Button type="submit" disabled={isReopening} className="min-h-[44px]">
                {isReopening ? 'Memproses…' : 'Kembalikan ke Terbuka'}
              </Button>
            </div>
          </form>
        )}
      </OfficeSheet>
    </div>
  );
}
