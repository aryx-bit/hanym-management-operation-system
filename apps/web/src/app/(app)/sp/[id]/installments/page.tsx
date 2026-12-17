'use client';

import type { Role } from '@hanyym/domain';
import { splitMinref5050 } from '@hanyym/domain';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, CurrencyInput } from '@hanyym/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import React, { useMemo, useState } from 'react';
import { apiFetch, fmtRp } from '@/lib/api-client';
import {
  CLOSING_STATUS_LABEL,
  INSTALLMENT_STATUS_LABEL,
  SP_STATUS_LABEL,
  SP_TYPE_LABEL,
  formatEnumLabel,
} from '@/lib/labels';

interface ScheduleRow {
  id: string;
  periodNo: number;
  dueDate: string;
  expectedAmount: string;
  paidAmount: string;
  status: 'UNPAID' | 'PARTIAL' | 'PAID' | 'WRITTEN_OFF';
  settledBy: string | null;
  paidAt: string | null;
}

interface SpDetailResponse {
  sp: {
    id: string;
    spNumber: string;
    customerName: string;
    customerAddress: string;
    spType: string;
    tenor: number;
    monthlyInstallment: string;
    totalValue: string;
    status: string;
    orderDate: string;
    pjtDate: string;
  };
  schedules: ScheduleRow[];
  ledger: Array<{
    id: string;
    entryType: string;
    periodNo: number | null;
    amount: string;
    entryDate: string;
    reason: string | null;
  }>;
  followups: Array<{
    id: string;
    followupDate: string;
    method: string;
    result: string;
    nextActionDate: string | null;
  }>;
  summary: {
    totalPaid: string;
    totalCn: string;
    totalMinref: string;
    remainingPrincipal: string;
  };
}

export default function SpInstallmentsPage() {
  const params = useParams<{ id: string }>();
  const spId = params.id;
  const qc = useQueryClient();

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => apiFetch<{ user: { role: Role } }>('/api/auth/me'),
  });

  const detailQuery = useQuery({
    queryKey: ['sp-detail', spId],
    queryFn: () => apiFetch<SpDetailResponse>(`/api/sp/${spId}`),
  });

  const closingQuery = useQuery({
    queryKey: ['closing-periods'],
    queryFn: () =>
      apiFetch<{
        periods: Array<{ id: string; year: number; month: number; closingNo: number; status: string }>;
      }>('/api/closing'),
  });

  const horizontalQuery = useQuery({
    queryKey: ['horizontal-overdue'],
    queryFn: () =>
      apiFetch<{
        horizontal: Array<{
          sp: { id: string; spNumber: string; customerName: string; totalValue: string };
          schedules: ScheduleRow[];
          remainingPrincipal: string;
          daysOverdue: number;
          latestFollowup: { method: string; result: string } | null;
        }>;
      }>('/api/installments'),
  });

  const [closingId, setClosingId] = useState('');
  const [periodNo, setPeriodNo] = useState(1);
  const [payAmount, setPayAmount] = useState('0');
  const [cnReason, setCnReason] = useState('');
  const [minrefAmount, setMinrefAmount] = useState('0');
  const [minrefReason, setMinrefReason] = useState('');
  const [followupMethod, setFollowupMethod] = useState<'PHONE' | 'VISIT' | 'LETTER' | 'LEGAL'>('PHONE');
  const [followupResult, setFollowupResult] = useState('');

  const minrefPreview = useMemo(() => {
    try {
      const amt = BigInt(minrefAmount || '0');
      if (amt <= 0n) return null;
      return splitMinref5050(amt);
    } catch {
      return null;
    }
  }, [minrefAmount]);

  async function refreshAll() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['sp-detail', spId] }),
      qc.invalidateQueries({ queryKey: ['horizontal-overdue'] }),
      qc.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
  }

  async function submitLedgerAction(payload: Record<string, unknown>, successMsg: string) {
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/installments', {
        method: 'POST',
        idempotent: true,
        body: JSON.stringify(payload),
      });
      setNotice(successMsg);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transaksi gagal');
    }
  }

  const detail = detailQuery.data;
  const role = meQuery.data?.user.role;
  const roleUpper = String(role ?? '').toUpperCase();
  const openPeriods = (closingQuery.data?.periods ?? []).filter((p) => p.status !== 'LOCKED');

  if (detailQuery.isLoading) {
    return (
      <div
        className="rounded-2xl border border-line bg-white px-4 py-12 text-center text-sm text-ink-muted"
        role="status"
        aria-live="polite"
      >
        Memuat detail dan jadwal surat pesanan…
      </div>
    );
  }

  if (detailQuery.isError) {
    return (
      <div
        className="flex flex-col items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-10 text-center text-sm text-rose-700"
        role="alert"
      >
        <p>
          {detailQuery.error instanceof Error
            ? detailQuery.error.message
            : 'Gagal memuat detail surat pesanan.'}
        </p>
        <Button size="sm" variant="secondary" onClick={() => void detailQuery.refetch()} className="min-h-[44px]">
          Coba lagi
        </Button>
      </div>
    );
  }

  if (!detail) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-sm text-rose-700">
          Surat Pesanan tidak ditemukan atau berada di luar cakupan gudang Anda.
        </CardContent>
      </Card>
    );
  }

  const isCredit = detail.sp.spType === 'CREDIT';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-heading">
            {isCredit ? 'Penagihan' : 'Detail SP'} · {detail.sp.spNumber}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-muted">
            Pelanggan: <span className="font-semibold text-ink">{detail.sp.customerName}</span> ({detail.sp.customerAddress}) · Skema {formatEnumLabel(SP_TYPE_LABEL, detail.sp.spType)} · PJT A: {detail.sp.pjtDate}
          </p>
        </div>
        <Badge
          variant={
            detail.sp.status === 'ACTIVE' || detail.sp.status === 'PAID_OFF' ? 'success' : 'warning'
          }
          className="shrink-0 whitespace-nowrap"
        >
          {formatEnumLabel(SP_STATUS_LABEL, detail.sp.status)}
        </Badge>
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
          id="sp-installments-error-msg"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
          role="alert"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card>
          <CardContent className="p-3.5 sm:p-4">
            <div className="text-xs text-ink-muted">Nilai Kontrak SP</div>
            <div className="mt-1 font-display text-lg font-semibold leading-tight tracking-tight tabular text-ink sm:text-[22px]">
              {fmtRp(detail.sp.totalValue)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5 sm:p-4">
            <div className="text-xs text-ink-muted">Total Pembayaran Masuk</div>
            <div className="mt-1 font-display text-lg font-semibold leading-tight tracking-tight tabular text-emerald-700 sm:text-[22px]">
              {fmtRp(detail.summary.totalPaid)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5 sm:p-4">
            <div className="text-xs text-ink-muted">Total CN + MINREF</div>
            <div className="mt-1 font-display text-lg font-semibold leading-tight tracking-tight tabular text-amber-700 sm:text-[22px]">
              {fmtRp(BigInt(detail.summary.totalCn) + BigInt(detail.summary.totalMinref))}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5 sm:p-4">
            <div className="text-xs text-ink-muted">Sisa Pokok Piutang</div>
            <div className="mt-1 font-display text-lg font-semibold leading-tight tracking-tight tabular text-ink sm:text-[22px]">
              {fmtRp(detail.summary.remainingPrincipal)}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{isCredit ? 'Jadwal angsuran' : 'Jadwal pembayaran'}</CardTitle>
        </CardHeader>
        <CardContent>
          {detail.schedules.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line-strong bg-paper/50 p-6 text-center">
              <p className="text-xs font-semibold text-ink-muted">
                Jadwal terbentuk otomatis setelah pengiriman JB diaktifkan.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {detail.schedules.map((s) => (
                <Card key={s.id} className="p-3 sm:p-4">
                  <div className="flex flex-col gap-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      Bulan {s.periodNo}
                    </div>
                    <div className="font-mono text-xs font-bold tabular text-ink">
                      {fmtRp(s.expectedAmount)}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant={
                          s.status === 'PAID'
                            ? 'success'
                            : s.status === 'PARTIAL'
                              ? 'warning'
                              : s.status === 'WRITTEN_OFF'
                                ? 'danger'
                                : 'default'
                        }
                      >
                        {formatEnumLabel(INSTALLMENT_STATUS_LABEL, s.status)}
                      </Badge>
                      {s.paidAt && (
                        <span className="font-mono text-[10px] text-ink-muted">
                          {new Date(s.paidAt).toLocaleDateString('id-ID')}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[10px] text-ink-muted">{s.dueDate}</div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {(roleUpper === 'ADMIN' || roleUpper === 'DELIVERY' || roleUpper === 'OWNER') && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle>Input Setoran Angsuran</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-col">
                <label htmlFor="spi-closing-id" className="text-label mb-1 block">
                  Periode Closing
                </label>
                <select
                  id="spi-closing-id"
                  value={closingId}
                  onChange={(e) => setClosingId(e.target.value)}
                  className="field"
                >
                  <option value="">Pilih periode closing</option>
                  {openPeriods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.year}-{String(p.month).padStart(2, '0')} C{p.closingNo} (
                      {formatEnumLabel(CLOSING_STATUS_LABEL, p.status)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col">
                <label htmlFor="spi-period-no" className="text-label mb-1 block">
                  Periode Bulan (1–10)
                </label>
                <input
                  id="spi-period-no"
                  type="number"
                  min={1}
                  max={10}
                  value={periodNo}
                  onChange={(e) => setPeriodNo(Number(e.target.value))}
                  placeholder="Periode Bulan (1..10)"
                  className="field"
                />
              </div>
              <div className="flex flex-col">
                <label htmlFor="spi-pay-amount" className="text-label mb-1 block">
                  Nominal Setoran (Rp)
                </label>
                <CurrencyInput
                  id="spi-pay-amount"
                  value={payAmount}
                  onChange={setPayAmount}
                  placeholder="Nominal Setoran"
                />
              </div>
              <Button
                className="min-h-[44px] w-full"
                disabled={!closingId}
                onClick={() =>
                  submitLedgerAction(
                    {
                      kind: 'INSTALLMENT',
                      spId,
                      closingId,
                      periodNo,
                      amount: payAmount,
                    },
                    'Setoran angsuran tercatat atomik.',
                  )
                }
              >
                Simpan Setoran
              </Button>
            </CardContent>
          </Card>

          {(roleUpper === 'ADMIN' || roleUpper === 'OWNER') && (
            <Card>
              <CardHeader>
                <CardTitle>CN (Macet) &amp; MINREF (Split 50:50)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-col">
                  <label htmlFor="spi-minref-amount" className="text-label mb-1 block">
                    Nominal MINREF (Rp)
                  </label>
                  <CurrencyInput
                    id="spi-minref-amount"
                    value={minrefAmount}
                    onChange={setMinrefAmount}
                    placeholder="Nominal MINREF"
                  />
                </div>
                {minrefPreview && (
                  <div className="rounded-xl bg-paper p-2.5 text-xs text-ink-soft">
                    Split otomatis Kasbon Barang: Boxer{' '}
                    <span className="font-mono font-semibold">{fmtRp(minrefPreview.boxerShare)}</span> ·
                    Demonstrator{' '}
                    <span className="font-mono font-semibold">{fmtRp(minrefPreview.demonstratorShare)}</span>
                  </div>
                )}
                <div className="flex flex-col">
                  <label htmlFor="spi-minref-reason" className="text-label mb-1 block">
                    Alasan MINREF
                  </label>
                  <input
                    id="spi-minref-reason"
                    placeholder="Alasan MINREF"
                    value={minrefReason}
                    onChange={(e) => setMinrefReason(e.target.value)}
                    className="field"
                  />
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  className="min-h-[44px] w-full"
                  disabled={!closingId}
                  onClick={() =>
                    submitLedgerAction(
                      {
                        kind: 'MINREF',
                        spId,
                        closingId,
                        amount: minrefAmount,
                        reason: minrefReason,
                      },
                      'MINREF & 2 baris kasbon 50:50 berhasil dicatat.',
                    )
                  }
                >
                  Proses MINREF 50:50
                </Button>

                <hr className="border-line" />
                <div className="flex flex-col">
                  <label htmlFor="spi-cn-reason" className="text-label mb-1 block">
                    Alasan CN
                  </label>
                  <input
                    id="spi-cn-reason"
                    placeholder="Alasan CN (min. 5 karakter, mis. pindah domisili)"
                    value={cnReason}
                    onChange={(e) => setCnReason(e.target.value)}
                    className="field"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="danger"
                    className="min-h-[44px] flex-1"
                    disabled={!closingId}
                    onClick={() =>
                      submitLedgerAction(
                        {
                          kind: 'CN',
                          spId,
                          closingId,
                          reason: cnReason,
                        },
                        'CN sebesar sisa pokok berhasil dicatat (unik per closing + SP).',
                      )
                    }
                  >
                    Proses CN Macet
                  </Button>
                  {roleUpper === 'OWNER' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="min-h-[44px]"
                      disabled={!closingId}
                      onClick={() =>
                        submitLedgerAction(
                          {
                            kind: 'WRITE_OFF',
                            spId,
                            closingId,
                            reason: cnReason,
                          },
                          'Hapus buku oleh Owner tercatat.',
                        )
                      }
                    >
                      Hapus Buku
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Tindak Lanjut Penagihan</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-col">
                <label htmlFor="spi-followup-method" className="text-label mb-1 block">
                  Metode Tindak Lanjut
                </label>
                <select
                  id="spi-followup-method"
                  value={followupMethod}
                  onChange={(e) =>
                    setFollowupMethod(e.target.value as 'PHONE' | 'VISIT' | 'LETTER' | 'LEGAL')
                  }
                  className="field"
                >
                  <option value="PHONE">Telepon</option>
                  <option value="VISIT">Kunjungan Lapangan</option>
                  <option value="LETTER">Surat Peringatan</option>
                  <option value="LEGAL">Eskalasi Hukum</option>
                </select>
              </div>
              <div className="flex flex-col">
                <label htmlFor="spi-followup-result" className="text-label mb-1 block">
                  Hasil Tindak Lanjut
                </label>
                <input
                  id="spi-followup-result"
                  placeholder="Hasil tindak lanjut"
                  value={followupResult}
                  onChange={(e) => setFollowupResult(e.target.value)}
                  className="field"
                />
              </div>
              <Button
                size="sm"
                className="min-h-[44px] w-full"
                onClick={() =>
                  submitLedgerAction(
                    {
                      kind: 'FOLLOWUP',
                      spId,
                      followupDate: new Date().toISOString().slice(0, 10),
                      method: followupMethod,
                      result: followupResult,
                    },
                    'Riwayat tindak lanjut tersimpan.',
                  )
                }
              >
                Catat tindak lanjut
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Ledger Horizontal Piutang Kredit Gudang (B1–B10 &amp; Hari Lewat)</CardTitle>
        </CardHeader>
        <CardContent>
          {horizontalQuery.isLoading ? (
            <div
              className="rounded-xl border border-line bg-paper/50 px-4 py-8 text-center text-sm text-ink-muted"
              role="status"
              aria-live="polite"
            >
              Memuat ledger horizontal piutang…
            </div>
          ) : horizontalQuery.isError ? (
            <div
              className="flex flex-col items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-6 text-center text-sm text-rose-700"
              role="alert"
            >
              <p>
                {horizontalQuery.error instanceof Error
                  ? horizontalQuery.error.message
                  : 'Gagal memuat ledger horizontal piutang.'}
              </p>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void horizontalQuery.refetch()}
                className="min-h-[44px]"
              >
                Coba lagi
              </Button>
            </div>
          ) : !horizontalQuery.data || horizontalQuery.data.horizontal.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line-strong bg-paper/50 p-6 text-center">
              <p className="text-xs font-semibold text-ink-muted">
                Belum ada data ledger horizontal piutang kredit.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {horizontalQuery.data.horizontal.map((row) => {
                const statusBadge = (st: string | undefined) => {
                  if (st === 'PAID') return 'success';
                  if (st === 'PARTIAL') return 'warning';
                  if (st === 'WRITTEN_OFF') return 'danger';
                  return 'default';
                };
                return (
                  <Card key={row.sp.id} className="p-4 sm:p-5">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-mono text-xs font-bold tabular text-ink">
                          {row.sp.spNumber}
                        </div>
                        <div className="mt-1 truncate text-sm font-bold text-ink">
                          {row.sp.customerName}
                        </div>
                      </div>
                      <div className="flex justify-between gap-4 sm:block sm:text-right">
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                            Sisa Pokok
                          </div>
                          <div className="font-mono text-xs font-bold tabular text-ink">
                            {fmtRp(row.remainingPrincipal)}
                          </div>
                        </div>
                        <div className="sm:mt-2">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                            Hari Lewat
                          </div>
                          <div className="font-mono text-xs font-bold tabular text-rose-700">
                            {row.daysOverdue} hari
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 border-t border-line/80 pt-3">
                      <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                        Status Bulan B1–B10
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {Array.from({ length: 10 }, (_, i) => i + 1).map((bn) => {
                          const s = row.schedules.find((it) => it.periodNo === bn);
                          const cls = statusBadge(s?.status);
                          return (
                            <Badge key={bn} variant={cls} className="px-2 py-0.5 text-[10px]">
                              B{bn}: {s ? formatEnumLabel(INSTALLMENT_STATUS_LABEL, s.status) : '—'}
                            </Badge>
                          );
                        })}
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
