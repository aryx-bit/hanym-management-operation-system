'use client';

import type { BottleVariant, PriceTier, Role, SpType } from '@hanyym/domain';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, CurrencyInput } from '@hanyym/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import React, { useState } from 'react';
import { OfficeSheet } from '@/components/hanym/office/office-sheet';
import { apiFetch, fmtRp, uploadFileToArchive } from '@/lib/api-client';
import {
  BOTTLE_COLOR_LABEL,
  PRICE_TIER_LABEL,
  SP_STATUS_LABEL,
  SP_TYPE_LABEL,
  formatEnumLabel,
} from '@/lib/labels';

interface SpRow {
  id: string;
  spNumber: string;
  warehouseId: string;
  customerName: string;
  customerAddress: string;
  kelurahan: string;
  kecamatan: string;
  spType: SpType;
  tenor: number;
  monthlyInstallment: string;
  totalValue: string;
  status: string;
  orderDate: string;
  pjtDate: string;
  scheduledJbDate: string | null;
}

type SpSheetState =
  | { kind: 'RESCHEDULE'; sp: SpRow }
  | { kind: 'CONVERT_CASH'; sp: SpRow }
  | { kind: 'CANCEL_GAJADI'; sp: SpRow }
  | { kind: 'ACTIVATE_JB_REF'; sp: SpRow }
  | null;

export default function SalesOrdersPage() {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [sheetState, setSheetState] = useState<SpSheetState>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [isSubmittingSheet, setIsSubmittingSheet] = useState(false);

  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleReason, setRescheduleReason] = useState('Penjadwalan ulang pengiriman');
  const [convertDiscount, setConvertDiscount] = useState('0');
  const [cancelReason, setCancelReason] = useState('');
  const [manualSjRef, setManualSjRef] = useState('');

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => apiFetch<{ user: { role: Role; warehouseId: string | null } }>('/api/auth/me'),
  });

  const masterQuery = useQuery({
    queryKey: ['master'],
    queryFn: () =>
      apiFetch<{
        warehouses: Array<{ id: string; code: string; name: string }>;
        partnerTeams: Array<{ id: string; warehouseId: string; label: string }>;
        users: Array<{ id: string; fullName: string; role: Role }>;
      }>('/api/master'),
  });

  const spQuery = useQuery({
    queryKey: ['sp-list'],
    queryFn: () => apiFetch<{ orders: SpRow[] }>('/api/sp'),
  });

  const today = new Date().toISOString().slice(0, 10);
  const [warehouseId, setWarehouseId] = useState('');
  const [partnerTeamId, setPartnerTeamId] = useState('');
  const [parentSpId, setParentSpId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [kelurahan, setKelurahan] = useState('');
  const [kecamatan, setKecamatan] = useState('');
  const [coordinatorId, setCoordinatorId] = useState('');
  const [spType, setSpType] = useState<SpType>('CREDIT');
  const [orderDate, setOrderDate] = useState(today);
  const [pjtDate, setPjtDate] = useState(today);
  const [scheduledJbDate, setScheduledJbDate] = useState(today);

  const [lines, setLines] = useState<
    Array<{ variant: BottleVariant; qtyUnit: number; priceTier: PriceTier; priceNote: string }>
  >([{ variant: 'UNGU', qtyUnit: 1, priceTier: 'STANDARD_140K', priceNote: '' }]);

  const [feeName, setFeeName] = useState('');
  const [feeAmount, setFeeAmount] = useState('0');

  const role = meQuery.data?.user.role;
  const roleUpper: string = String(role ?? '').toUpperCase();
  const isBoxer = role === 'BOXER';
  const canCreate =
    roleUpper === 'DEMONSTRATOR' || roleUpper === 'ADMIN' || roleUpper === 'OWNER';

  function closeSheet() {
    setSheetState(null);
    setSheetError(null);
    setIsSubmittingSheet(false);
  }

  function openRescheduleSheet(sp: SpRow) {
    setSheetError(null);
    setRescheduleDate(sp.scheduledJbDate ?? today);
    setRescheduleReason('Penjadwalan ulang pengiriman');
    setSheetState({ kind: 'RESCHEDULE', sp });
  }

  function openConvertCashSheet(sp: SpRow) {
    setSheetError(null);
    setConvertDiscount('0');
    setSheetState({ kind: 'CONVERT_CASH', sp });
  }

  function openCancelGajadiSheet(sp: SpRow) {
    setSheetError(null);
    setCancelReason('');
    setSheetState({ kind: 'CANCEL_GAJADI', sp });
  }

  function openActivateJbRefSheet(sp: SpRow) {
    setSheetError(null);
    setManualSjRef('');
    setSheetState({ kind: 'ACTIVATE_JB_REF', sp });
  }

  async function handleCreateSp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const tenor = spType === 'CREDIT' ? 10 : 1;
      const fees =
        feeName.trim() && BigInt(feeAmount || '0') > 0n
          ? [
              {
                stakeholderType: 'FIELD' as const,
                stakeholderName: feeName.trim(),
                amount: feeAmount,
              },
            ]
          : undefined;

      await apiFetch('/api/sp', {
        method: 'POST',
        idempotent: true,
        body: JSON.stringify({
          warehouseId: roleUpper === 'OWNER' ? warehouseId : undefined,
          partnerTeamId,
          parentSpId: parentSpId || null,
          customerName,
          customerPhone: customerPhone || null,
          customerAddress,
          kelurahan,
          kecamatan,
          coordinatorId: coordinatorId || null,
          spType,
          tenor,
          orderDate,
          pjtDate,
          scheduledJbDate,
          lines: lines.map((l) => ({
            variant: l.variant,
            qtyUnit: Number(l.qtyUnit),
            priceTier: l.priceTier,
            priceNote: l.priceNote || null,
          })),
          stakeholderFees: fees,
        }),
      });

      setCustomerName('');
      setCustomerPhone('');
      setCustomerAddress('');
      setKelurahan('');
      setKecamatan('');
      setParentSpId('');
      setFeeName('');
      setFeeAmount('0');
      setLines([{ variant: 'UNGU', qtyUnit: 1, priceTier: 'STANDARD_140K', priceNote: '' }]);
      setNotice('Surat pesanan baru berhasil disimpan.');
      await qc.invalidateQueries({ queryKey: ['sp-list'] });
      await qc.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan SP');
    }
  }

  async function handlePrepareDispatch(spId: string) {
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/sp', {
        method: 'PATCH',
        body: JSON.stringify({ spId, action: 'PREPARE_DISPATCH' }),
      });
      setNotice('Status SP diperbarui menjadi Siap kirim.');
      await qc.invalidateQueries({ queryKey: ['sp-list'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyiapkan unit');
    }
  }

  async function handleActivateJbWithFile(sp: SpRow, file: File) {
    setError(null);
    setNotice(null);
    try {
      const [yyyy, mm, dd] = sp.orderDate.split('-');
      const uploaded = await uploadFileToArchive({
        file,
        warehouseId: sp.warehouseId,
        spId: sp.id,
        year: Number(yyyy),
        month: Number(mm),
        closingNo: Number(dd) <= 15 ? 1 : 2,
        category: 'SP_BUKTI_KIRIM',
      });

      await apiFetch('/api/sp', {
        method: 'PATCH',
        body: JSON.stringify({ spId: sp.id, action: 'ACTIVATE_JB', suratJalanUrl: uploaded.storageKey }),
      });
      setNotice(`JB SP ${sp.spNumber} terkirim: status Aktif, stok berkurang, dan jadwal angsuran terbentuk.`);
      await qc.invalidateQueries({ queryKey: ['sp-list'] });
      await qc.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengaktifkan JB');
    }
  }

  async function handleSheetSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!sheetState) return;
    setSheetError(null);
    setError(null);
    setNotice(null);

    try {
      setIsSubmittingSheet(true);
      if (sheetState.kind === 'ACTIVATE_JB_REF') {
        const ref = manualSjRef.trim();
        if (!ref) {
          setSheetError('Referensi atau tautan bukti Surat Jalan wajib diisi.');
          setIsSubmittingSheet(false);
          return;
        }
        await apiFetch('/api/sp', {
          method: 'PATCH',
          body: JSON.stringify({
            spId: sheetState.sp.id,
            action: 'ACTIVATE_JB',
            suratJalanUrl: ref,
          }),
        });
        setNotice(`JB SP ${sheetState.sp.spNumber} terkirim: status Aktif, stok berkurang, dan jadwal angsuran terbentuk.`);
        await qc.invalidateQueries({ queryKey: ['sp-list'] });
        await qc.invalidateQueries({ queryKey: ['dashboard'] });
        closeSheet();
        return;
      }

      if (sheetState.kind === 'RESCHEDULE') {
        if (!rescheduleDate.trim()) {
          setSheetError('Tanggal jadwal JB baru wajib dipilih.');
          setIsSubmittingSheet(false);
          return;
        }
        if (rescheduleReason.trim().length < 3) {
          setSheetError('Alasan penjadwalan ulang minimal 3 karakter.');
          setIsSubmittingSheet(false);
          return;
        }
        await apiFetch('/api/sp', {
          method: 'PATCH',
          body: JSON.stringify({
            spId: sheetState.sp.id,
            action: 'RESCHEDULE_JB',
            newScheduledJbDate: rescheduleDate,
            reason: rescheduleReason.trim(),
          }),
        });
        setNotice(`Jadwal JB untuk ${sheetState.sp.spNumber} berhasil diperbarui.`);
        await qc.invalidateQueries({ queryKey: ['sp-list'] });
        closeSheet();
        return;
      }

      if (sheetState.kind === 'CONVERT_CASH') {
        const cleanDiscount = convertDiscount.replace(/[^\d]/g, '') || '0';
        await apiFetch('/api/sp', {
          method: 'PATCH',
          body: JSON.stringify({
            spId: sheetState.sp.id,
            action: 'CONVERT_TO_CASH',
            discountAmount: cleanDiscount,
            targetSpType: 'CASH_TEMPO',
          }),
        });
        setNotice(`Skema SP ${sheetState.sp.spNumber} berhasil dikonversi ke Cash tempo.`);
        await qc.invalidateQueries({ queryKey: ['sp-list'] });
        closeSheet();
        return;
      }

      if (sheetState.kind === 'CANCEL_GAJADI') {
        if (cancelReason.trim().length < 5) {
          setSheetError('Alasan pembatalan wajib diisi minimal 5 karakter.');
          setIsSubmittingSheet(false);
          return;
        }
        await apiFetch('/api/sp', {
          method: 'PATCH',
          body: JSON.stringify({
            spId: sheetState.sp.id,
            action: 'CANCEL_GAJADI',
            reason: cancelReason.trim(),
          }),
        });
        setNotice(`SP ${sheetState.sp.spNumber} ditandai dibatalkan (tidak masuk omzet).`);
        await qc.invalidateQueries({ queryKey: ['sp-list'] });
        closeSheet();
      }
    } catch (err) {
      setSheetError(err instanceof Error ? err.message : 'Gagal memproses perubahan SP');
      setIsSubmittingSheet(false);
    }
  }

  const orders = spQuery.data?.orders ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-heading">Surat pesanan</h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-muted">
          Catat pesanan pembeli, susun baris varian botol, lalu pantau status pengiriman sampai omzet terakui.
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
          id="sp-error-msg"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
          role="alert"
        >
          {error}
        </div>
      )}

      {canCreate && (
        <Card>
          <CardHeader>
            <CardTitle>Surat pesanan baru</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateSp} className="space-y-4">
              <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {roleUpper === 'OWNER' && (
                  <div className="flex min-w-0 flex-col">
                    <label
                      htmlFor="sp-warehouse"
                      className="text-label mb-1 block"
                    >
                      Gudang
                    </label>
                    <select
                      id="sp-warehouse"
                      required
                      value={warehouseId}
                      onChange={(e) => setWarehouseId(e.target.value)}
                      className="field"
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? 'sp-error-msg' : undefined}
                    >
                      <option value="">Pilih gudang</option>
                      {(masterQuery.data?.warehouses ?? []).map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({w.code})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="flex min-w-0 flex-col sm:col-span-2 lg:col-span-2">
                  <label
                    htmlFor="sp-partner-team"
                    className="text-label mb-1 block"
                  >
                    Pasangan Boxer &amp; Demonstrator
                  </label>
                  <select
                    id="sp-partner-team"
                    required
                    value={partnerTeamId}
                    onChange={(e) => setPartnerTeamId(e.target.value)}
                    className="field"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'sp-error-msg' : undefined}
                  >
                    <option value="">Pilih pasangan tim</option>
                    {(masterQuery.data?.partnerTeams ?? []).map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex min-w-0 flex-col">
                  <label
                    htmlFor="sp-customer-name"
                    className="text-label mb-1 block"
                  >
                    Nama Pembeli
                  </label>
                  <input
                    id="sp-customer-name"
                    required
                    placeholder="Nama Pembeli"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="field"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'sp-error-msg' : undefined}
                  />
                </div>
                <div className="flex min-w-0 flex-col">
                  <label
                    htmlFor="sp-customer-phone"
                    className="text-label mb-1 block"
                  >
                    No. HP
                  </label>
                  <input
                    id="sp-customer-phone"
                    placeholder="No. HP (opsional)"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="field"
                  />
                </div>
                <div className="flex min-w-0 flex-col sm:col-span-2">
                  <label
                    htmlFor="sp-customer-address"
                    className="text-label mb-1 block"
                  >
                    Alamat Lengkap
                  </label>
                  <input
                    id="sp-customer-address"
                    required
                    placeholder="Alamat Lengkap"
                    value={customerAddress}
                    onChange={(e) => setCustomerAddress(e.target.value)}
                    className="field"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'sp-error-msg' : undefined}
                  />
                </div>
                <div className="flex min-w-0 flex-col">
                  <label
                    htmlFor="sp-kelurahan"
                    className="text-label mb-1 block"
                  >
                    Kelurahan
                  </label>
                  <input
                    id="sp-kelurahan"
                    required
                    placeholder="Kelurahan"
                    value={kelurahan}
                    onChange={(e) => setKelurahan(e.target.value)}
                    className="field"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'sp-error-msg' : undefined}
                  />
                </div>
                <div className="flex min-w-0 flex-col">
                  <label
                    htmlFor="sp-kecamatan"
                    className="text-label mb-1 block"
                  >
                    Kecamatan
                  </label>
                  <input
                    id="sp-kecamatan"
                    required
                    placeholder="Kecamatan"
                    value={kecamatan}
                    onChange={(e) => setKecamatan(e.target.value)}
                    className="field"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'sp-error-msg' : undefined}
                  />
                </div>

                <div className="flex min-w-0 flex-col">
                  <label
                    htmlFor="sp-type"
                    className="text-label mb-1 block"
                  >
                    Skema Pembayaran
                  </label>
                  <select
                    id="sp-type"
                    value={spType}
                    onChange={(e) => setSpType(e.target.value as SpType)}
                    className="field"
                  >
                    <option value="CREDIT">{SP_TYPE_LABEL.CREDIT} (10 Bulan)</option>
                    <option value="CASH">{SP_TYPE_LABEL.CASH} Lunas</option>
                    <option value="CASH_TEMPO">{SP_TYPE_LABEL.CASH_TEMPO}</option>
                  </select>
                </div>

                <div className="flex min-w-0 flex-col">
                  <label
                    htmlFor="sp-order-date"
                    className="text-label mb-1 block"
                  >
                    Tgl Order
                  </label>
                  <input
                    id="sp-order-date"
                    required
                    type="date"
                    value={orderDate}
                    onChange={(e) => setOrderDate(e.target.value)}
                    className="field"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'sp-error-msg' : undefined}
                  />
                </div>
                <div className="flex min-w-0 flex-col">
                  <label
                    htmlFor="sp-pjt-date"
                    className="text-label mb-1 block"
                  >
                    Tgl PJT A
                  </label>
                  <input
                    id="sp-pjt-date"
                    required
                    type="date"
                    value={pjtDate}
                    onChange={(e) => setPjtDate(e.target.value)}
                    className="field"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'sp-error-msg' : undefined}
                  />
                </div>
                <div className="flex min-w-0 flex-col">
                  <label
                    htmlFor="sp-scheduled-jb"
                    className="text-label mb-1 block"
                  >
                    Jadwal Kirim JB
                  </label>
                  <input
                    id="sp-scheduled-jb"
                    required
                    type="date"
                    value={scheduledJbDate}
                    onChange={(e) => setScheduledJbDate(e.target.value)}
                    className="field"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'sp-error-msg' : undefined}
                  />
                </div>

                <div className="flex min-w-0 flex-col sm:col-span-2 lg:col-span-2">
                  <label
                    htmlFor="sp-coordinator"
                    className="text-label mb-1 block"
                  >
                    Koordinator
                  </label>
                  <select
                    id="sp-coordinator"
                    value={coordinatorId}
                    onChange={(e) => setCoordinatorId(e.target.value)}
                    className="field"
                  >
                    <option value="">Tanpa koordinator</option>
                    {(masterQuery.data?.users ?? [])
                      .filter((u) => String(u.role).toUpperCase() === 'COORDINATOR')
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.fullName}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-line bg-paper/60 p-3.5 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-label">Baris varian botol</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setLines([
                        ...lines,
                        { variant: 'HIJAU', qtyUnit: 1, priceTier: 'STANDARD_140K', priceNote: '' },
                      ])
                    }
                    className="min-h-[44px]"
                  >
                    + Tambah Varian
                  </Button>
                </div>

                {lines.map((line, idx) => (
                  <div
                    key={idx}
                    className="grid min-w-0 gap-2.5 rounded-xl border border-line/80 bg-white p-3 sm:grid-cols-2 lg:grid-cols-4"
                  >
                    <div className="flex min-w-0 flex-col">
                      <label
                        htmlFor={`sp-line-variant-${idx}`}
                        className="text-label mb-1 block"
                      >
                        Varian
                      </label>
                      <select
                        id={`sp-line-variant-${idx}`}
                        value={line.variant}
                        onChange={(e) => {
                          const next = [...lines];
                          next[idx] = { ...line, variant: e.target.value as BottleVariant };
                          setLines(next);
                        }}
                        className="field"
                      >
                        <option value="UNGU">Botol {BOTTLE_COLOR_LABEL.UNGU}</option>
                        <option value="HIJAU">Botol {BOTTLE_COLOR_LABEL.HIJAU}</option>
                        <option value="BIRU">Botol {BOTTLE_COLOR_LABEL.BIRU}</option>
                      </select>
                    </div>

                    <div className="flex min-w-0 flex-col">
                      <label
                        htmlFor={`sp-line-qty-${idx}`}
                        className="text-label mb-1 block"
                      >
                        Jumlah
                      </label>
                      <input
                        id={`sp-line-qty-${idx}`}
                        required
                        type="number"
                        min={1}
                        placeholder="Jumlah"
                        value={line.qtyUnit}
                        onChange={(e) => {
                          const next = [...lines];
                          next[idx] = { ...line, qtyUnit: Number(e.target.value) };
                          setLines(next);
                        }}
                        className="field"
                        aria-invalid={error ? true : undefined}
                        aria-describedby={error ? 'sp-error-msg' : undefined}
                      />
                    </div>

                    <div className="flex min-w-0 flex-col">
                      <label
                        htmlFor={`sp-line-price-tier-${idx}`}
                        className="text-label mb-1 block"
                      >
                        Tier Harga
                      </label>
                      <select
                        id={`sp-line-price-tier-${idx}`}
                        value={line.priceTier}
                        onChange={(e) => {
                          const next = [...lines];
                          next[idx] = { ...line, priceTier: e.target.value as PriceTier };
                          setLines(next);
                        }}
                        className="field"
                      >
                        <option value="STANDARD_140K">{PRICE_TIER_LABEL.STANDARD_140K}</option>
                        <option value="UMUM_100K">{PRICE_TIER_LABEL.UMUM_100K}</option>
                        <option value="KHUSUS_80K">Khusus (Rp80.000 · Catatan)</option>
                      </select>
                    </div>

                    <div className="flex min-w-0 flex-col">
                      <label
                        htmlFor={`sp-line-price-note-${idx}`}
                        className="text-label mb-1 block"
                      >
                        Catatan Harga
                      </label>
                      <input
                        id={`sp-line-price-note-${idx}`}
                        placeholder={
                          line.priceTier === 'KHUSUS_80K'
                            ? 'Alasan diskon wajib >= 10 karakter'
                            : 'Catatan harga (opsional)'
                        }
                        value={line.priceNote}
                        onChange={(e) => {
                          const next = [...lines];
                          next[idx] = { ...line, priceNote: e.target.value };
                          setLines(next);
                        }}
                        className="field"
                      />
                    </div>

                    {!isBoxer && lines.length > 1 && (
                      <div className="flex items-end sm:col-span-2 lg:col-span-4 lg:justify-end">
                        <Button
                          type="button"
                          size="sm"
                          variant="danger"
                          onClick={() => {
                            const next = [...lines];
                            next.splice(idx, 1);
                            setLines(next);
                          }}
                          className="min-h-[44px] w-full sm:w-auto"
                        >
                          Hapus Baris
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="grid min-w-0 gap-3 sm:grid-cols-3">
                <div className="flex min-w-0 flex-col">
                  <label
                    htmlFor="sp-fee-name"
                    className="text-label mb-1 block"
                  >
                    Nama Stakeholder Fee Lapangan
                  </label>
                  <input
                    id="sp-fee-name"
                    placeholder="Nama stakeholder (opsional)"
                    value={feeName}
                    onChange={(e) => setFeeName(e.target.value)}
                    className="field"
                  />
                </div>
                <div className="flex min-w-0 flex-col">
                  <label
                    htmlFor="sp-fee-amount"
                    className="text-label mb-1 block"
                  >
                    Nominal Fee (Rp)
                  </label>
                  <CurrencyInput
                    id="sp-fee-amount"
                    value={feeAmount}
                    onChange={setFeeAmount}
                    placeholder="Nominal Fee (opsional)"
                  />
                </div>
                <div className="flex min-w-0 flex-col">
                  <label
                    htmlFor="sp-parent-sp"
                    className="text-label mb-1 block"
                  >
                    Parent SP (Repeat Order)
                  </label>
                  <select
                    id="sp-parent-sp"
                    value={parentSpId}
                    onChange={(e) => setParentSpId(e.target.value)}
                    className="field"
                  >
                    <option value="">Bukan repeat order</option>
                    {orders.map((s) => (
                      <option key={s.id} value={s.id}>
                        RO dari {s.spNumber} ({s.customerName})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <Button type="submit">Simpan surat pesanan</Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Daftar surat pesanan</CardTitle>
        </CardHeader>
        <CardContent>
          {spQuery.isLoading ? (
            <div
              className="rounded-xl border border-line bg-paper/50 px-4 py-10 text-center text-sm text-ink-muted"
              role="status"
              aria-live="polite"
            >
              Memuat daftar surat pesanan…
            </div>
          ) : spQuery.isError ? (
            <div
              className="flex flex-col items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-8 text-center text-sm text-rose-700"
              role="alert"
            >
              <p>
                {spQuery.error instanceof Error
                  ? spQuery.error.message
                  : 'Gagal memuat daftar surat pesanan.'}
              </p>
              <Button size="sm" variant="secondary" onClick={() => void spQuery.refetch()} className="min-h-[44px]">
                Coba lagi
              </Button>
            </div>
          ) : orders.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line-strong bg-paper/50 p-8 text-center">
              <p className="text-sm font-semibold text-ink">Belum ada Surat Pesanan tercatat</p>
              <p className="mt-1 text-xs text-ink-muted">
                {canCreate
                  ? 'Gunakan formulir di atas untuk mencatat surat pesanan baru.'
                  : 'Pesanan baru akan tampil di sini setelah dicatat oleh admin atau demonstrator.'}
              </p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {orders.map((sp) => {
                const statusUpper = String(sp.status).toUpperCase();
                const isActive = statusUpper === 'ACTIVE' || statusUpper === 'PAID_OFF';
                const variant = isActive ? 'success' : statusUpper === 'GAJADI' || statusUpper === 'CN_CANCELLED' ? 'danger' : 'warning';
                const canDispatch = roleUpper === 'ADMIN' || roleUpper === 'OWNER';
                const canActivateJb =
                  roleUpper === 'ADMIN' || roleUpper === 'DELIVERY' || roleUpper === 'OWNER';
                const canConvert = roleUpper === 'ADMIN' || roleUpper === 'OWNER';
                const isCredit = sp.spType === 'CREDIT';

                return (
                  <Card key={sp.id} className="flex flex-col justify-between p-4 sm:p-5">
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link
                          href={`/sp/${sp.id}/installments`}
                          className="font-mono text-xs font-bold tabular text-ink hover:text-bottle-hijau"
                        >
                          {sp.spNumber}
                        </Link>
                        <Badge variant={variant} className="shrink-0 whitespace-nowrap">
                          {formatEnumLabel(SP_STATUS_LABEL, sp.status)}
                        </Badge>
                      </div>

                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-ink">{sp.customerName}</div>
                        <div className="mt-0.5 truncate text-xs text-ink-muted">
                          {sp.kelurahan}, {sp.kecamatan}
                        </div>
                        <div className="mt-1 font-mono text-[11px] tabular text-ink-faint">
                          Order: {sp.orderDate}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 rounded-xl border border-line/80 bg-paper/50 p-3 xl:grid-cols-2 xl:gap-3">
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                            {isCredit ? 'Angsuran/bln' : 'Cicilan'}
                          </div>
                          <div className="mt-0.5 font-mono text-xs font-bold tabular text-ink sm:text-sm">
                            {isCredit ? fmtRp(sp.monthlyInstallment) : 'Lunas 1x'}
                          </div>
                        </div>
                        <div className="min-w-0 xl:text-right">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                            Total nilai
                          </div>
                          <div className="mt-0.5 font-mono text-xs font-bold tabular text-ink sm:text-sm">
                            {fmtRp(sp.totalValue)}
                          </div>
                        </div>
                      </div>

                      <div className="grid gap-1.5 border-t border-line/80 pt-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                            Skema
                          </span>
                          <span className="font-semibold text-ink">
                            {formatEnumLabel(SP_TYPE_LABEL, sp.spType)}
                            {isCredit ? ` · ${sp.tenor} bulan` : ''}
                          </span>
                        </div>
                        {sp.scheduledJbDate && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                              Jadwal JB
                            </span>
                            <span className="font-mono font-semibold tabular text-ink">
                              {sp.scheduledJbDate}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2">
                      <Link
                        href={`/sp/${sp.id}/installments`}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-line-strong bg-white px-3.5 py-2 text-xs font-semibold text-ink transition hover:bg-paper"
                      >
                        {isCredit ? 'Matriks Angsuran' : 'Detail SP'}
                      </Link>
                      {sp.status === 'PENDING_SP' && canDispatch && (
                        <>
                          <Button
                            size="sm"
                            onClick={() => handlePrepareDispatch(sp.id)}
                            className="min-h-[44px]"
                          >
                            Siapkan JB
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openRescheduleSheet(sp)}
                            className="min-h-[44px]"
                          >
                            Ubah Tanggal JB
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => openCancelGajadiSheet(sp)}
                            className="min-h-[44px]"
                          >
                            Batalkan SP
                          </Button>
                        </>
                      )}
                      {sp.status === 'READY_DISPATCH' && canActivateJb && (
                        <>
                          <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700">
                            Upload SJ &amp; Aktivasi JB
                            <input
                              type="file"
                              accept="image/*,application/pdf"
                              className="sr-only"
                              onChange={(e) => {
                                const f = e.target.files?.[0] ?? null;
                                if (f) void handleActivateJbWithFile(sp, f);
                                e.currentTarget.value = '';
                              }}
                            />
                          </label>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openActivateJbRefSheet(sp)}
                            className="min-h-[44px]"
                          >
                            Input Referensi SJ
                          </Button>
                        </>
                      )}
                      {sp.status === 'ACTIVE' && isCredit && canConvert && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => openConvertCashSheet(sp)}
                          className="min-h-[44px]"
                        >
                          Konversi Cash Tempo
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
        open={sheetState !== null}
        onClose={closeSheet}
        title={
          sheetState?.kind === 'RESCHEDULE'
            ? `Ubah Jadwal JB · ${sheetState.sp.spNumber}`
            : sheetState?.kind === 'CONVERT_CASH'
              ? `Konversi ke Cash Tempo · ${sheetState.sp.spNumber}`
              : sheetState?.kind === 'CANCEL_GAJADI'
                ? `Batalkan SP · ${sheetState.sp.spNumber}`
                : sheetState?.kind === 'ACTIVATE_JB_REF'
                  ? `Aktivasi JB · ${sheetState.sp.spNumber}`
                  : 'Detail aksi'
        }
      >
        {sheetState && (
          <form onSubmit={handleSheetSubmit} className="space-y-4">
            <div className="rounded-xl border border-line bg-paper/60 p-3 text-xs text-ink-muted">
              <div className="font-semibold text-ink">{sheetState.sp.customerName}</div>
              <div className="mt-0.5">
                {sheetState.sp.spNumber} · Total {fmtRp(sheetState.sp.totalValue)}
              </div>
            </div>

            {sheetError && (
              <div
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
                role="alert"
              >
                {sheetError}
              </div>
            )}

            {sheetState.kind === 'ACTIVATE_JB_REF' && (
              <div className="flex flex-col">
                <label htmlFor="sheet-sj-ref" className="text-label mb-1 block">
                  Referensi / URL Bukti Surat Jalan
                </label>
                <input
                  id="sheet-sj-ref"
                  required
                  value={manualSjRef}
                  onChange={(e) => setManualSjRef(e.target.value)}
                  placeholder="Contoh: SJ-BDG-2026-0012"
                  className="field"
                />
              </div>
            )}

            {sheetState.kind === 'RESCHEDULE' && (
              <>
                <div className="flex flex-col">
                  <label htmlFor="sheet-jb-date" className="text-label mb-1 block">
                    Tanggal Jadwal JB Baru
                  </label>
                  <input
                    id="sheet-jb-date"
                    required
                    type="date"
                    value={rescheduleDate}
                    onChange={(e) => setRescheduleDate(e.target.value)}
                    className="field"
                  />
                </div>
                <div className="flex flex-col">
                  <label htmlFor="sheet-jb-reason" className="text-label mb-1 block">
                    Alasan Penjadwalan Ulang
                  </label>
                  <input
                    id="sheet-jb-reason"
                    required
                    value={rescheduleReason}
                    onChange={(e) => setRescheduleReason(e.target.value)}
                    placeholder="Contoh: Pembeli meminta pengiriman besok pagi"
                    className="field"
                  />
                </div>
              </>
            )}

            {sheetState.kind === 'CONVERT_CASH' && (
              <div className="flex flex-col">
                <label htmlFor="sheet-convert-discount" className="text-label mb-1 block">
                  Potongan Konversi (Rp)
                </label>
                <CurrencyInput
                  id="sheet-convert-discount"
                  value={convertDiscount}
                  onChange={setConvertDiscount}
                  placeholder="Contoh: 400000"
                />
                <p className="mt-1 text-xs text-ink-muted">
                  Masukkan potongan dalam rupiah penuh (integer), misalnya 400000.
                </p>
              </div>
            )}

            {sheetState.kind === 'CANCEL_GAJADI' && (
              <div className="flex flex-col">
                <label htmlFor="sheet-cancel-reason" className="text-label mb-1 block">
                  Alasan Pembatalan SP
                </label>
                <textarea
                  id="sheet-cancel-reason"
                  required
                  rows={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Jelaskan alasan pembatalan (min. 5 karakter)"
                  className="field min-h-[96px]"
                />
              </div>
            )}

            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="secondary"
                onClick={closeSheet}
                className="min-h-[44px]"
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant={sheetState.kind === 'CANCEL_GAJADI' ? 'danger' : 'primary'}
                disabled={isSubmittingSheet}
                className="min-h-[44px]"
              >
                {isSubmittingSheet ? 'Menyimpan…' : 'Konfirmasi'}
              </Button>
            </div>
          </form>
        )}
      </OfficeSheet>
    </div>
  );
}
