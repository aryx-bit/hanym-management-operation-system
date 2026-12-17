'use client';

import type { KasbonLane, Role } from '@hanyym/domain';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, CurrencyInput } from '@hanyym/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import React, { useState } from 'react';
import { OfficeSheet } from '@/components/hanym/office/office-sheet';
import { apiFetch, fmtRp, uploadFileToArchive } from '@/lib/api-client';
import {
  CLOSING_STATUS_LABEL,
  KASBON_CATEGORY_LABEL,
  KASBON_LANE_LABEL,
  KASBON_STATUS_LABEL,
  formatEnumLabel,
} from '@/lib/labels';
import { normalizeRole } from '@/lib/role';

interface KasbonRow {
  id: string;
  userId: string;
  userFullName: string;
  closingIdTarget: string;
  targetPeriodLabel: string;
  lane: KasbonLane;
  category: string;
  description: string;
  amount: string;
  entryDate: string;
  crossMonthReason: string | null;
  status: 'DRAFT' | 'APPROVED' | 'POSTED' | 'REJECTED';
}

export default function KasbonPage() {
  const qc = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [reviseRow, setReviseRow] = useState<KasbonRow | null>(null);
  const [reviseAmount, setReviseAmount] = useState('0');
  const [reviseReason, setReviseReason] = useState('');
  const [reviseError, setReviseError] = useState<string | null>(null);
  const [isRevising, setIsRevising] = useState(false);

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () =>
      apiFetch<{ user: { userId: string; role: Role; warehouseId: string | null } }>(
        '/api/auth/me',
      ),
  });

  const masterQuery = useQuery({
    queryKey: ['master'],
    queryFn: () =>
      apiFetch<{
        users: Array<{ id: string; fullName: string; role: Role }>;
        closingPeriods: Array<{
          id: string;
          year: number;
          month: number;
          closingNo: number;
          periodEnd: string;
          status: string;
        }>;
      }>('/api/master'),
  });

  const kasbonQuery = useQuery({
    queryKey: ['kasbon'],
    queryFn: () =>
      apiFetch<{
        entries: KasbonRow[];
        plans: Array<{ id: string; title: string; totalAmount: string; periods: number; perPeriod: string }>;
      }>('/api/kasbon'),
  });

  const today = new Date().toISOString().slice(0, 10);
  const [targetUserId, setTargetUserId] = useState('');
  const [closingIdTarget, setClosingIdTarget] = useState('');
  const [lane, setLane] = useState<KasbonLane>('OPS');
  const [category, setCategory] = useState('UANG_JALAN');
  const [customCategory, setCustomCategory] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('0');
  const [entryDate, setEntryDate] = useState(today);
  const [crossMonthReason, setCrossMonthReason] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);

  const [planUserId, setPlanUserId] = useState('');
  const [planTitle, setPlanTitle] = useState('');
  const [planTotal, setPlanTotal] = useState('0');
  const [planPeriods, setPlanPeriods] = useState(10);
  const [planStartClosingId, setPlanStartClosingId] = useState('');

  const role = meQuery.data?.user.role;
  const roleUpper = String(role ?? '').toUpperCase();
  const isSelfOnly = roleUpper === 'BOXER' || roleUpper === 'DEMONSTRATOR';

  async function handleDecide(kasbonId: string, decision: 'APPROVED' | 'REJECTED') {
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/kasbon', {
        method: 'PATCH',
        idempotent: true,
        body: JSON.stringify({ action: 'DECIDE', kasbonId, decision }),
      });
      setNotice(`Kasbon diperbarui menjadi ${formatEnumLabel(KASBON_STATUS_LABEL, decision)}.`);
      await qc.invalidateQueries({ queryKey: ['kasbon'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui status kasbon');
    }
  }

  function openReviseSheet(row: KasbonRow) {
    setReviseError(null);
    setReviseRow(row);
    setReviseAmount(String(row.amount).split('.')[0] || '0');
    setReviseReason('');
  }

  async function handleReviseSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!reviseRow) return;
    setReviseError(null);
    setError(null);
    setNotice(null);

    const cleanAmt = reviseAmount.replace(/[^\d]/g, '') || '0';
    if (cleanAmt === '0') {
      setReviseError('Nominal baru harus lebih dari Rp 0.');
      return;
    }
    if (reviseReason.trim().length < 5) {
      setReviseError('Alasan revisi wajib diisi minimal 5 karakter.');
      return;
    }

    try {
      setIsRevising(true);
      await apiFetch('/api/kasbon', {
        method: 'PATCH',
        idempotent: true,
        body: JSON.stringify({
          action: 'REVISE',
          kasbonId: reviseRow.id,
          amount: cleanAmt,
          reason: reviseReason.trim(),
        }),
      });
      setNotice('Revisi kasbon tersimpan ke log revisi & audit.');
      setReviseRow(null);
      setReviseReason('');
      await qc.invalidateQueries({ queryKey: ['kasbon'] });
    } catch (err) {
      setReviseError(err instanceof Error ? err.message : 'Gagal merevisi kasbon');
    } finally {
      setIsRevising(false);
    }
  }

  const openPeriods = (masterQuery.data?.closingPeriods ?? []).filter(
    (p) => p.status !== 'LOCKED',
  );

  async function handleCreateKasbon(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      let receiptUrl: string | null = null;
      if (receiptFile) {
        const now = new Date();
        const uploaded = await uploadFileToArchive({
          file: receiptFile,
          year: now.getFullYear(),
          month: now.getMonth() + 1,
          closingNo: now.getDate() <= 15 ? 1 : 2,
          category: 'BUKTI_KASBON',
        });
        receiptUrl = uploaded.storageKey;
      }

      await apiFetch('/api/kasbon', {
        method: 'POST',
        idempotent: true,
        body: JSON.stringify({
          kind: 'ENTRY',
          userId: isSelfOnly ? undefined : targetUserId,
          closingIdTarget,
          lane,
          category: category === 'LAIN_LAIN' ? customCategory : category,
          description,
          amount,
          entryDate,
          crossMonthReason: crossMonthReason || null,
          receiptUrl,
        }),
      });
      setDescription('');
      setAmount('0');
      setCrossMonthReason('');
      setReceiptFile(null);
      setNotice('Entri kasbon berhasil dicatat.');
      await qc.invalidateQueries({ queryKey: ['kasbon'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan kasbon');
    }
  }

  async function handleCreatePlan(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/kasbon', {
        method: 'POST',
        idempotent: true,
        body: JSON.stringify({
          kind: 'PLAN',
          userId: planUserId,
          title: planTitle,
          totalAmount: planTotal,
          periods: Number(planPeriods),
          startClosingId: planStartClosingId,
          entryDate: today,
        }),
      });
      setPlanTitle('');
      setPlanTotal('0');
      setNotice('Rencana cicilan aset berjangka berhasil dibuat.');
      await qc.invalidateQueries({ queryKey: ['kasbon'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat rencana cicilan');
    }
  }

  const entries = kasbonQuery.data?.entries ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-heading">Kasbon 3 Lajur &amp; Cicilan Aset</h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-muted">
          Tiga lajur kasbon: operasional (wajib nota di atas Rp100.000), tunai
          (persetujuan owner mulai Rp5.000.000), dan barang dengan porsi MINREF
          50%.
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
          id="kasbon-error-msg"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
          role="alert"
        >
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Ajukan kasbon</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateKasbon} className="grid min-w-0 gap-3 sm:grid-cols-2">
              {!isSelfOnly && (
                <div className="flex min-w-0 flex-col">
                  <label htmlFor="kasbon-target-user" className="text-label mb-1 block">
                    Partner
                  </label>
                  <select
                    id="kasbon-target-user"
                    required
                    value={targetUserId}
                    onChange={(e) => setTargetUserId(e.target.value)}
                    className="field"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'kasbon-error-msg' : undefined}
                  >
                    <option value="">Pilih partner</option>
                    {(masterQuery.data?.users ?? [])
                      .filter(
                        (u) =>
                          String(u.role).toUpperCase() === 'BOXER' ||
                          String(u.role).toUpperCase() === 'DEMONSTRATOR',
                      )
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.fullName} ({normalizeRole(u.role)})
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div className="flex min-w-0 flex-col">
                <label htmlFor="kasbon-closing-target" className="text-label mb-1 block">
                  Target closing potong
                </label>
                <select
                  id="kasbon-closing-target"
                  required
                  value={closingIdTarget}
                  onChange={(e) => setClosingIdTarget(e.target.value)}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'kasbon-error-msg' : undefined}
                >
                  <option value="">Target closing potong</option>
                  {openPeriods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.year}-{String(p.month).padStart(2, '0')} C{p.closingNo} (
                      {formatEnumLabel(CLOSING_STATUS_LABEL, p.status)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex min-w-0 flex-col">
                <label htmlFor="kasbon-lane" className="text-label mb-1 block">
                  Lajur Kasbon
                </label>
                <select
                  id="kasbon-lane"
                  value={lane}
                  onChange={(e) => setLane(e.target.value as KasbonLane)}
                  className="field"
                >
                  <option value="OPS">Lajur 1 — Operasional</option>
                  <option value="KASBON_TUNAI">Lajur 2 — Kasbon Tunai</option>
                  <option value="KASBON_BARANG">Lajur 3 — Kasbon Barang</option>
                </select>
              </div>

              <div className="flex min-w-0 flex-col">
                <label htmlFor="kasbon-category" className="text-label mb-1 block">
                  Kategori
                </label>
                <select
                  id="kasbon-category"
                  required
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'kasbon-error-msg' : undefined}
                >
                  <option value="UANG_JALAN">Uang Jalan</option>
                  <option value="SEABANK">Seabank</option>
                  <option value="LAIN_LAIN">Dan lain-lain</option>
                </select>
                {category === 'LAIN_LAIN' && (
                  <div className="mt-2">
                    <label htmlFor="kasbon-custom-category" className="text-label mb-1 block">
                      Keterangan Kategori Lainnya
                    </label>
                    <input
                      id="kasbon-custom-category"
                      required
                      placeholder="Contoh: Uang makan atau cicilan"
                      value={customCategory}
                      onChange={(e) => setCustomCategory(e.target.value)}
                      className="field"
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? 'kasbon-error-msg' : undefined}
                    />
                  </div>
                )}
              </div>

              <div className="flex min-w-0 flex-col">
                <label htmlFor="kasbon-amount" className="text-label mb-1 block">
                  Nominal Kasbon (Rp)
                </label>
                <CurrencyInput
                  id="kasbon-amount"
                  value={amount}
                  onChange={setAmount}
                  placeholder="Nominal Kasbon"
                />
              </div>

              <div className="flex min-w-0 flex-col">
                <label htmlFor="kasbon-entry-date" className="text-label mb-1 block">
                  Tanggal Entri
                </label>
                <input
                  id="kasbon-entry-date"
                  required
                  type="date"
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'kasbon-error-msg' : undefined}
                />
              </div>

              <div className="flex min-w-0 flex-col sm:col-span-2">
                <label htmlFor="kasbon-description" className="text-label mb-1 block">
                  Deskripsi Kasbon
                </label>
                <input
                  id="kasbon-description"
                  required
                  placeholder="Deskripsi kasbon"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'kasbon-error-msg' : undefined}
                />
              </div>

              <div className="flex min-w-0 flex-col sm:col-span-2">
                <label htmlFor="kasbon-cross-month-reason" className="text-label mb-1 block">
                  Alasan Lintas Bulan
                </label>
                <input
                  id="kasbon-cross-month-reason"
                  placeholder="Alasan lintas bulan (wajib >= 10 karakter bila beda bulan)"
                  value={crossMonthReason}
                  onChange={(e) => setCrossMonthReason(e.target.value)}
                  className="field"
                />
              </div>

              <div className="flex min-w-0 flex-col sm:col-span-2">
                <span className="text-label mb-1 block">Lampiran Bukti / Nota</span>
                <label
                  htmlFor="kasbon-receipt-file"
                  className="flex min-h-[44px] w-full cursor-pointer items-center gap-2 rounded-xl border border-line-strong bg-white px-3 py-2 text-xs text-ink transition hover:border-bottle-hijau hover:bg-paper/60 focus-within:ring-2 focus-within:ring-bottle-hijau/30"
                >
                  <Upload className="h-4 w-4 shrink-0 text-bottle-hijau" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {receiptFile ? receiptFile.name : 'Pilih foto nota atau PDF…'}
                  </span>
                  <span className="shrink-0 rounded-lg bg-paper-deep px-2 py-0.5 text-[11px] font-semibold text-ink-soft">
                    Unggah
                  </span>
                  <input
                    id="kasbon-receipt-file"
                    type="file"
                    accept="image/*,application/pdf"
                    onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                    className="sr-only"
                  />
                </label>
                <p className="mt-1 text-xs text-ink-muted">
                  Wajib dilampirkan untuk kasbon Operasional di atas Rp100.000.
                </p>
              </div>

              <Button type="submit" className="min-h-[44px] sm:col-span-2">
                Simpan kasbon
              </Button>
            </form>
          </CardContent>
        </Card>

        {roleUpper === 'OWNER' && (
          <Card>
            <CardHeader>
              <CardTitle>Cicilan aset berjangka</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreatePlan} className="space-y-3">
                <div className="flex flex-col">
                  <label htmlFor="kasbon-plan-user" className="text-label mb-1 block">
                    Partner
                  </label>
                  <select
                    id="kasbon-plan-user"
                    required
                    value={planUserId}
                    onChange={(e) => setPlanUserId(e.target.value)}
                    className="field"
                  >
                    <option value="">Pilih partner</option>
                    {(masterQuery.data?.users ?? [])
                      .filter(
                        (u) =>
                          String(u.role).toUpperCase() === 'BOXER' ||
                          String(u.role).toUpperCase() === 'DEMONSTRATOR',
                      )
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.fullName}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="flex flex-col">
                  <label htmlFor="kasbon-plan-title" className="text-label mb-1 block">
                    Nama Aset
                  </label>
                  <input
                    id="kasbon-plan-title"
                    required
                    placeholder="Nama Aset (mis. Cicilan Motor Operasional)"
                    value={planTitle}
                    onChange={(e) => setPlanTitle(e.target.value)}
                    className="field"
                  />
                </div>
                <div className="flex flex-col">
                  <label htmlFor="kasbon-plan-total" className="text-label mb-1 block">
                    Total Nilai Aset (Rp)
                  </label>
                  <CurrencyInput
                    id="kasbon-plan-total"
                    value={planTotal}
                    onChange={setPlanTotal}
                    placeholder="Total Nilai Aset"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex min-w-0 flex-col">
                    <label htmlFor="kasbon-plan-periods" className="text-label mb-1 block">
                      Jumlah Periode
                    </label>
                    <input
                      id="kasbon-plan-periods"
                      required
                      type="number"
                      min={2}
                      max={24}
                      value={planPeriods}
                      onChange={(e) => setPlanPeriods(Number(e.target.value))}
                      placeholder="Jumlah Periode"
                      className="field"
                    />
                  </div>
                  <div className="flex min-w-0 flex-col">
                    <label htmlFor="kasbon-plan-start" className="text-label mb-1 block">
                      Mulai Closing
                    </label>
                    <select
                      id="kasbon-plan-start"
                      required
                      value={planStartClosingId}
                      onChange={(e) => setPlanStartClosingId(e.target.value)}
                      className="field"
                    >
                      <option value="">Mulai closing</option>
                      {openPeriods.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.year}-{String(p.month).padStart(2, '0')} C{p.closingNo}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <Button type="submit" className="min-h-[44px] w-full">
                  Buat rencana cicilan
                </Button>
              </form>
            </CardContent>
          </Card>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Ledger kasbon tiga lajur</CardTitle>
        </CardHeader>
        <CardContent>
          {kasbonQuery.isLoading ? (
            <div
              className="rounded-xl border border-line bg-paper/50 px-4 py-10 text-center text-sm text-ink-muted"
              role="status"
              aria-live="polite"
            >
              Memuat entri kasbon tiga lajur…
            </div>
          ) : kasbonQuery.isError ? (
            <div
              className="flex flex-col items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-8 text-center text-sm text-rose-700"
              role="alert"
            >
              <p>
                {kasbonQuery.error instanceof Error
                  ? kasbonQuery.error.message
                  : 'Gagal memuat entri kasbon.'}
              </p>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void kasbonQuery.refetch()}
                className="min-h-[44px]"
              >
                Coba lagi
              </Button>
            </div>
          ) : entries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line-strong bg-paper/50 p-8 text-center">
              <p className="text-sm font-semibold text-ink">Belum ada entri kasbon tercatat</p>
              <p className="mt-1 text-xs text-ink-muted">
                Ajukan kasbon baru melalui formulir di atas untuk mulai mencatat.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {entries.map((entry) => {
                const canManage = roleUpper === 'ADMIN' || roleUpper === 'OWNER';
                const isDraft = entry.status === 'DRAFT';
                const isPosted = entry.status === 'POSTED';
                return (
                  <Card key={entry.id} className="flex flex-col justify-between p-4 sm:p-5">
                    <div>
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="mb-1 flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold tabular text-ink-muted">
                              {entry.entryDate}
                            </span>
                            <Badge
                              variant={
                                entry.status === 'APPROVED' || entry.status === 'POSTED'
                                  ? 'success'
                                  : entry.status === 'DRAFT'
                                    ? 'warning'
                                    : 'danger'
                              }
                            >
                              {formatEnumLabel(KASBON_STATUS_LABEL, entry.status)}
                            </Badge>
                          </div>
                          <div className="truncate text-sm font-bold text-ink">
                            {entry.userFullName}
                          </div>
                          <div className="mt-0.5 truncate text-xs text-ink-muted">
                            {entry.targetPeriodLabel}
                          </div>
                          <div className="mt-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-soft">
                            {formatEnumLabel(KASBON_LANE_LABEL, entry.lane)}
                          </div>
                        </div>
                        <div className="sm:text-right">
                          <div className="font-mono text-base font-bold tabular text-ink">
                            {fmtRp(entry.amount)}
                          </div>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                            Nominal
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 space-y-2 border-t border-line/80 pt-3">
                        <div className="flex items-start gap-2">
                          <span className="mt-0.5 shrink-0 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                            Keterangan
                          </span>
                          <span className="text-xs font-medium leading-relaxed text-ink">
                            {formatEnumLabel(KASBON_CATEGORY_LABEL, entry.category)} · {entry.description}
                          </span>
                        </div>
                        {entry.crossMonthReason && (
                          <div className="flex items-start gap-2">
                            <span className="mt-0.5 shrink-0 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                              Lintas bulan
                            </span>
                            <span className="text-xs font-medium leading-relaxed text-ink">
                              {entry.crossMonthReason}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    {canManage && (
                      <div className="mt-4 flex flex-wrap gap-2">
                        {isDraft && (
                          <>
                            <Button
                              size="sm"
                              onClick={() => handleDecide(entry.id, 'APPROVED')}
                              className="min-h-[44px] flex-1"
                            >
                              Setujui
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => handleDecide(entry.id, 'REJECTED')}
                              className="min-h-[44px] flex-1"
                            >
                              Tolak
                            </Button>
                          </>
                        )}
                        {!isPosted && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openReviseSheet(entry)}
                            className="min-h-[44px] flex-1"
                          >
                            Revisi
                          </Button>
                        )}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <OfficeSheet
        open={reviseRow !== null}
        onClose={() => {
          setReviseRow(null);
          setReviseError(null);
        }}
        title="Revisi Nominal Kasbon"
      >
        {reviseRow && (
          <form onSubmit={handleReviseSubmit} className="space-y-4">
            <div className="rounded-xl border border-line bg-paper/60 p-3 text-xs text-ink-muted">
              <div className="font-semibold text-ink">{reviseRow.userFullName}</div>
              <div className="mt-0.5">
                {formatEnumLabel(KASBON_LANE_LABEL, reviseRow.lane)} · Nominal awal{' '}
                {fmtRp(reviseRow.amount)}
              </div>
            </div>

            {reviseError && (
              <div
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
                role="alert"
              >
                {reviseError}
              </div>
            )}

            <div className="flex flex-col">
              <label htmlFor="kasbon-revise-amount" className="text-label mb-1 block">
                Nominal Baru (Rp)
              </label>
              <CurrencyInput
                id="kasbon-revise-amount"
                value={reviseAmount}
                onChange={setReviseAmount}
                placeholder="Nominal baru"
              />
            </div>

            <div className="flex flex-col">
              <label htmlFor="kasbon-revise-reason" className="text-label mb-1 block">
                Alasan Revisi
              </label>
              <textarea
                id="kasbon-revise-reason"
                required
                rows={3}
                value={reviseReason}
                onChange={(e) => setReviseReason(e.target.value)}
                placeholder="Jelaskan alasan revisi (min. 5 karakter)"
                className="field min-h-[96px]"
              />
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setReviseRow(null)}
                className="min-h-[44px]"
              >
                Batal
              </Button>
              <Button type="submit" disabled={isRevising} className="min-h-[44px]">
                {isRevising ? 'Menyimpan…' : 'Simpan Revisi'}
              </Button>
            </div>
          </form>
        )}
      </OfficeSheet>
    </div>
  );
}
