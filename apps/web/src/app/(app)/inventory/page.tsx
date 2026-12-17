'use client';

import type { BottleVariant, Role } from '@hanyym/domain';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@hanyym/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import Link from 'next/link';
import React, { useState } from 'react';
import { OfficeSheet } from '@/components/hanym/office/office-sheet';
import { apiFetch, uploadFileToArchive } from '@/lib/api-client';
import {
  BOTTLE_COLOR_LABEL,
  BUFFER_STATUS_LABEL,
  INVENTORY_MOVEMENT_LABEL,
  SOUVENIR_STATUS_LABEL,
  SOUVENIR_TYPE_LABEL,
  SP_STATUS_LABEL,
  formatEnumLabel,
} from '@/lib/labels';

interface DispatchBatchRow {
  id: string;
  routeDate: string;
  variant: BottleVariant;
  bufferOut: number;
  bufferUsed: number;
  bufferReturn: number;
  status: string;
}

interface InventoryResponse {
  products: Array<{ id: string; sku: string; variant: BottleVariant; name: string }>;
  stockLevels: Array<{
    warehouseId: string;
    productId: string;
    qtyOnHand: number;
    qtyQuarantine: number;
  }>;
  movements: Array<{
    id: string;
    productId: string;
    movementType: string;
    qty: number;
    referenceType: string;
    photoUrl: string | null;
    movementDate: string;
    notes: string | null;
  }>;
  dispatchBatches: DispatchBatchRow[];
  souvenirAllocations: Array<{
    id: string;
    triggerIndex: number;
    unitsTriggered: number;
    souvenirType: string;
    status: string;
    allocatedAt: string;
  }>;
}

function FileUploadField({
  id,
  label,
  file,
  onSelect,
  required,
  hasError,
  errorId,
}: {
  id: string;
  label: string;
  file: File | null;
  onSelect: (file: File | null) => void;
  required?: boolean;
  hasError?: boolean;
  errorId?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col">
      <span className="text-label mb-1 block">{label}</span>
      <label
        htmlFor={id}
        className="flex min-h-[44px] w-full cursor-pointer items-center gap-2 rounded-xl border border-line-strong bg-white px-3 py-2 text-xs text-ink transition hover:border-bottle-hijau hover:bg-paper/60 focus-within:ring-2 focus-within:ring-bottle-hijau/30"
      >
        <Upload className="h-4 w-4 shrink-0 text-bottle-hijau" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate font-medium">
          {file ? file.name : 'Pilih foto atau PDF…'}
        </span>
        <span className="shrink-0 rounded-lg bg-paper-deep px-2 py-0.5 text-[11px] font-semibold text-ink-soft">
          Unggah
        </span>
        <input
          id={id}
          required={required}
          type="file"
          accept="image/*,application/pdf"
          onChange={(e) => onSelect(e.target.files?.[0] ?? null)}
          className="sr-only"
          aria-invalid={hasError ? true : undefined}
          aria-describedby={hasError ? errorId : undefined}
        />
      </label>
    </div>
  );
}

export default function InventoryPage() {
  const qc = useQueryClient();
  const [selectedWh, setSelectedWh] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [reconcileBatch, setReconcileBatch] = useState<DispatchBatchRow | null>(null);
  const [reconcileUsed, setReconcileUsed] = useState(0);
  const [reconcileReturn, setReconcileReturn] = useState(0);
  const [reconcileError, setReconcileError] = useState<string | null>(null);
  const [isReconciling, setIsReconciling] = useState(false);

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => apiFetch<{ user: { role: Role; warehouseId: string | null } }>('/api/auth/me'),
  });

  const masterQuery = useQuery({
    queryKey: ['master'],
    queryFn: () =>
      apiFetch<{
        warehouses: Array<{ id: string; code: string; name: string }>;
        users: Array<{ id: string; fullName: string; role: Role }>;
      }>('/api/master'),
  });

  const invQuery = useQuery({
    queryKey: ['inventory', selectedWh],
    queryFn: () =>
      apiFetch<InventoryResponse>(
        selectedWh ? `/api/inventory?warehouseId=${selectedWh}` : '/api/inventory',
      ),
  });

  const spQuery = useQuery({
    queryKey: ['sp-list-inventory'],
    queryFn: () =>
      apiFetch<{
        orders: Array<{
          id: string;
          spNumber: string;
          customerName: string;
          status: string;
          warehouseId: string;
        }>;
      }>('/api/sp'),
  });

  const today = new Date().toISOString().slice(0, 10);
  const [inVariant, setInVariant] = useState<BottleVariant>('UNGU');
  const [plannedQty, setPlannedQty] = useState(100);
  const [actualQty, setActualQty] = useState(100);
  const [varianceReason, setVarianceReason] = useState('');
  const [sjFile, setSjFile] = useState<File | null>(null);

  const [opVariant, setOpVariant] = useState<BottleVariant>('UNGU');
  const [physicalQty, setPhysicalQty] = useState(0);
  const [opNotes, setOpNotes] = useState('');
  const [baFile, setBaFile] = useState<File | null>(null);

  const [retVariant, setRetVariant] = useState<BottleVariant>('UNGU');
  const [retType, setRetType] = useState<'RETURN_SELLABLE' | 'RETURN_DAMAGED'>('RETURN_SELLABLE');
  const [retQty, setRetQty] = useState(1);
  const [retNotes, setRetNotes] = useState('');
  const [retFile, setRetFile] = useState<File | null>(null);

  const [courierId, setCourierId] = useState('');
  const [bufVariant, setBufVariant] = useState<BottleVariant>('UNGU');
  const [bufferOut, setBufferOut] = useState(5);

  const role = meQuery.data?.user.role;
  const roleUpper = String(role ?? '').toUpperCase();
  const activeWhId = roleUpper === 'OWNER' ? selectedWh : (meQuery.data?.user.warehouseId ?? '');

  async function refreshInv() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['inventory'] }),
      qc.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
  }

  async function handleInbound(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      if (!sjFile) {
        throw new Error('Wajib mengunggah foto Surat Jalan inbound');
      }
      const now = new Date();
      const uploaded = await uploadFileToArchive({
        file: sjFile,
        warehouseId: activeWhId || undefined,
        year: now.getFullYear(),
        month: now.getMonth() + 1,
        closingNo: now.getDate() <= 15 ? 1 : 2,
        category: 'SURAT_JALAN_INBOUND',
      });

      await apiFetch('/api/inventory', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'INBOUND',
          warehouseId: roleUpper === 'OWNER' ? activeWhId : undefined,
          variant: inVariant,
          plannedQty: Number(plannedQty),
          actualQty: Number(actualQty),
          varianceReason: varianceReason || undefined,
          suratJalanPhotoUrl: uploaded.storageKey,
          shipmentDate: today,
        }),
      });
      setSjFile(null);
      setVarianceReason('');
      setNotice('Barang masuk & foto Surat Jalan berhasil dicatat.');
      await refreshInv();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencatat barang masuk');
    }
  }

  async function handleOpname(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      if (!baFile) {
        throw new Error('Stock opname wajib melampirkan file Berita Acara');
      }
      const now = new Date();
      const uploaded = await uploadFileToArchive({
        file: baFile,
        warehouseId: activeWhId || undefined,
        year: now.getFullYear(),
        month: now.getMonth() + 1,
        closingNo: now.getDate() <= 15 ? 1 : 2,
        category: 'OPNAME',
      });

      await apiFetch('/api/inventory', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'OPNAME',
          warehouseId: roleUpper === 'OWNER' ? activeWhId : undefined,
          variant: opVariant,
          physicalQty: Number(physicalQty),
          beritaAcaraUrl: uploaded.storageKey,
          notes: opNotes,
        }),
      });
      setBaFile(null);
      setOpNotes('');
      setNotice('Penyesuaian Stock Opname beserta Berita Acara berhasil dicatat.');
      await refreshInv();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencatat opname');
    }
  }

  async function handleReturn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      if (!retFile) {
        throw new Error('Retur wajib melampirkan foto kondisi / berita acara');
      }
      const now = new Date();
      const uploaded = await uploadFileToArchive({
        file: retFile,
        warehouseId: activeWhId || undefined,
        year: now.getFullYear(),
        month: now.getMonth() + 1,
        closingNo: now.getDate() <= 15 ? 1 : 2,
        category: 'LAINNYA',
      });

      await apiFetch('/api/inventory', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'RETURN',
          warehouseId: roleUpper === 'OWNER' ? activeWhId : undefined,
          variant: retVariant,
          returnType: retType,
          qty: Number(retQty),
          photoUrl: uploaded.storageKey,
          notes: retNotes,
        }),
      });
      setRetFile(null);
      setRetNotes('');
      setNotice('Retur unit berhasil diproses.');
      await refreshInv();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencatat retur');
    }
  }

  async function handleBufferOut(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/inventory', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'BUFFER_OUT',
          warehouseId: roleUpper === 'OWNER' ? activeWhId : undefined,
          courierId,
          routeDate: today,
          variant: bufVariant,
          bufferOut: Number(bufferOut),
        }),
      });
      setNotice('Buffer kurir keluar tercatat.');
      await refreshInv();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencatat buffer');
    }
  }

  function openReconcileSheet(batch: DispatchBatchRow) {
    setReconcileError(null);
    setReconcileBatch(batch);
    setReconcileUsed(0);
    setReconcileReturn(batch.bufferOut);
  }

  async function handleReconcileSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!reconcileBatch) return;
    setReconcileError(null);
    setError(null);
    setNotice(null);

    if (reconcileUsed < 0 || reconcileReturn < 0) {
      setReconcileError('Jumlah unit tidak boleh bernilai negatif.');
      return;
    }
    if (reconcileUsed + reconcileReturn !== reconcileBatch.bufferOut) {
      setReconcileError(
        `Total terpakai + kembali harus sama dengan ${reconcileBatch.bufferOut} unit keluar.`,
      );
      return;
    }

    try {
      setIsReconciling(true);
      await apiFetch('/api/inventory', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'BUFFER_RECONCILE',
          batchId: reconcileBatch.id,
          bufferUsed: reconcileUsed,
          bufferReturn: reconcileReturn,
        }),
      });
      setNotice('Rekonsiliasi buffer kurir selesai (selisih = 0).');
      setReconcileBatch(null);
      await refreshInv();
    } catch (err) {
      setReconcileError(err instanceof Error ? err.message : 'Rekonsiliasi buffer gagal');
    } finally {
      setIsReconciling(false);
    }
  }

  const inv = invQuery.data;
  const prodMap = new Map((inv?.products ?? []).map((p) => [p.id, p]));
  const inTransitOrders = (spQuery.data?.orders ?? []).filter(
    (o) =>
      (o.status === 'In Transit' || o.status === 'READY_DISPATCH') &&
      (!activeWhId || o.warehouseId === activeWhId),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-heading">Gudang &amp; Stok Botol 3 Warna</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-muted">
            Catat barang masuk, opname, retur, dan pergerakan stok tiap gudang.
          </p>
        </div>
        {roleUpper === 'OWNER' && (
          <div className="flex min-w-[200px] flex-col">
            <label htmlFor="inventory-warehouse" className="text-label mb-1 block">
              Gudang
            </label>
            <select
              id="inventory-warehouse"
              value={selectedWh}
              onChange={(e) => setSelectedWh(e.target.value)}
              className="field"
            >
              <option value="">Semua gudang</option>
              {(masterQuery.data?.warehouses ?? []).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} — {w.name}
                </option>
              ))}
            </select>
          </div>
        )}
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
          id="inventory-error-msg"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
          role="alert"
        >
          {error}
        </div>
      )}

      {invQuery.isLoading ? (
        <div
          className="rounded-2xl border border-line bg-white px-4 py-10 text-center text-sm text-ink-muted"
          role="status"
          aria-live="polite"
        >
          Memuat saldo dan pergerakan stok gudang…
        </div>
      ) : invQuery.isError ? (
        <div
          className="flex flex-col items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-8 text-center text-sm text-rose-700"
          role="alert"
        >
          <p>
            {invQuery.error instanceof Error
              ? invQuery.error.message
              : 'Gagal memuat data stok gudang.'}
          </p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void invQuery.refetch()}
            className="min-h-[44px]"
          >
            Coba lagi
          </Button>
        </div>
      ) : (
        <section className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-3">
          {(inv?.products ?? []).map((p) => {
            const totalOnHand = (inv?.stockLevels ?? [])
              .filter((s) => s.productId === p.id)
              .reduce((acc, s) => acc + s.qtyOnHand, 0);
            const totalQuarantine = (inv?.stockLevels ?? [])
              .filter((s) => s.productId === p.id)
              .reduce((acc, s) => acc + s.qtyQuarantine, 0);

            return (
              <div key={p.id} className="bg-white p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-medium tabular text-ink-muted">
                    {p.sku}
                  </span>
                  <Badge
                    variant={
                      p.variant === 'UNGU' ? 'purple' : p.variant === 'HIJAU' ? 'green' : 'blue'
                    }
                  >
                    {formatEnumLabel(BOTTLE_COLOR_LABEL, p.variant)}
                  </Badge>
                </div>
                <div className="mt-2 font-display text-[26px] font-semibold leading-none tracking-tight tabular text-ink">
                  {totalOnHand}{' '}
                  <span className="text-xs font-normal tracking-normal text-ink-muted">
                    unit siap jual
                  </span>
                </div>
                <div className="mt-1.5 text-xs text-rose-600">
                  Karantina / afkir: {totalQuarantine} unit
                </div>
              </div>
            );
          })}
        </section>
      )}

      {(roleUpper === 'ADMIN' || roleUpper === 'OWNER') && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Barang masuk</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleInbound} className="grid min-w-0 gap-3 sm:grid-cols-2">
                <div className="flex min-w-0 flex-col">
                  <label htmlFor="inv-inbound-variant" className="text-label mb-1 block">
                    Varian
                  </label>
                  <select
                    id="inv-inbound-variant"
                    value={inVariant}
                    onChange={(e) => setInVariant(e.target.value as BottleVariant)}
                    className="field"
                  >
                    <option value="UNGU">Botol {BOTTLE_COLOR_LABEL.UNGU}</option>
                    <option value="HIJAU">Botol {BOTTLE_COLOR_LABEL.HIJAU}</option>
                    <option value="BIRU">Botol {BOTTLE_COLOR_LABEL.BIRU}</option>
                  </select>
                </div>
                <FileUploadField
                  id="inv-inbound-sj-file"
                  label="Foto Surat Jalan"
                  file={sjFile}
                  onSelect={setSjFile}
                  required
                  hasError={Boolean(error)}
                  errorId="inventory-error-msg"
                />
                <div className="flex min-w-0 flex-col">
                  <label htmlFor="inv-inbound-planned-qty" className="text-label mb-1 block">
                    Rencana Qty
                  </label>
                  <input
                    id="inv-inbound-planned-qty"
                    required
                    type="number"
                    min={1}
                    placeholder="Rencana Qty"
                    value={plannedQty}
                    onChange={(e) => setPlannedQty(Number(e.target.value))}
                    className="field"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'inventory-error-msg' : undefined}
                  />
                </div>
                <div className="flex min-w-0 flex-col">
                  <label htmlFor="inv-inbound-actual-qty" className="text-label mb-1 block">
                    Aktual Qty
                  </label>
                  <input
                    id="inv-inbound-actual-qty"
                    required
                    type="number"
                    min={0}
                    placeholder="Aktual Qty"
                    value={actualQty}
                    onChange={(e) => setActualQty(Number(e.target.value))}
                    className="field"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'inventory-error-msg' : undefined}
                  />
                </div>
                <div className="flex min-w-0 flex-col sm:col-span-2">
                  <label htmlFor="inv-inbound-variance-reason" className="text-label mb-1 block">
                    Alasan selisih
                  </label>
                  <input
                    id="inv-inbound-variance-reason"
                    placeholder="Alasan selisih (opsional)"
                    value={varianceReason}
                    onChange={(e) => setVarianceReason(e.target.value)}
                    className="field"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'inventory-error-msg' : undefined}
                  />
                </div>
                <Button type="submit" className="min-h-[44px] sm:col-span-2">
                  Konfirmasi barang masuk
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Opname &amp; retur</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleOpname} className="grid min-w-0 gap-3 sm:grid-cols-2">
                <div className="flex min-w-0 flex-col">
                  <label htmlFor="inv-opname-variant" className="text-label mb-1 block">
                    Varian
                  </label>
                  <select
                    id="inv-opname-variant"
                    value={opVariant}
                    onChange={(e) => setOpVariant(e.target.value as BottleVariant)}
                    className="field"
                  >
                    <option value="UNGU">Opname {BOTTLE_COLOR_LABEL.UNGU}</option>
                    <option value="HIJAU">Opname {BOTTLE_COLOR_LABEL.HIJAU}</option>
                    <option value="BIRU">Opname {BOTTLE_COLOR_LABEL.BIRU}</option>
                  </select>
                </div>
                <div className="flex min-w-0 flex-col">
                  <label htmlFor="inv-opname-physical-qty" className="text-label mb-1 block">
                    Saldo Fisik
                  </label>
                  <input
                    id="inv-opname-physical-qty"
                    required
                    type="number"
                    min={0}
                    placeholder="Saldo Fisik"
                    value={physicalQty}
                    onChange={(e) => setPhysicalQty(Number(e.target.value))}
                    className="field"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'inventory-error-msg' : undefined}
                  />
                </div>
                <FileUploadField
                  id="inv-opname-ba-file"
                  label="File Berita Acara"
                  file={baFile}
                  onSelect={setBaFile}
                  required
                  hasError={Boolean(error)}
                  errorId="inventory-error-msg"
                />
                <div className="flex min-w-0 flex-col">
                  <label htmlFor="inv-opname-notes" className="text-label mb-1 block">
                    Catatan Berita Acara
                  </label>
                  <input
                    id="inv-opname-notes"
                    required
                    placeholder="Catatan berita acara"
                    value={opNotes}
                    onChange={(e) => setOpNotes(e.target.value)}
                    className="field"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'inventory-error-msg' : undefined}
                  />
                </div>
                <Button type="submit" size="sm" variant="secondary" className="min-h-[44px] sm:col-span-2">
                  Simpan opname
                </Button>
              </form>

              <hr className="border-line" />

              <form onSubmit={handleReturn} className="grid min-w-0 gap-3 sm:grid-cols-2">
                <div className="flex min-w-0 flex-col">
                  <label htmlFor="inv-return-variant" className="text-label mb-1 block">
                    Varian
                  </label>
                  <select
                    id="inv-return-variant"
                    value={retVariant}
                    onChange={(e) => setRetVariant(e.target.value as BottleVariant)}
                    className="field"
                  >
                    <option value="UNGU">Retur {BOTTLE_COLOR_LABEL.UNGU}</option>
                    <option value="HIJAU">Retur {BOTTLE_COLOR_LABEL.HIJAU}</option>
                    <option value="BIRU">Retur {BOTTLE_COLOR_LABEL.BIRU}</option>
                  </select>
                </div>
                <div className="flex min-w-0 flex-col">
                  <label htmlFor="inv-return-type" className="text-label mb-1 block">
                    Tipe Retur
                  </label>
                  <select
                    id="inv-return-type"
                    value={retType}
                    onChange={(e) =>
                      setRetType(e.target.value as 'RETURN_SELLABLE' | 'RETURN_DAMAGED')
                    }
                    className="field"
                  >
                    <option value="RETURN_SELLABLE">Layak jual</option>
                    <option value="RETURN_DAMAGED">Rusak, masuk karantina</option>
                  </select>
                </div>
                <div className="flex min-w-0 flex-col">
                  <label htmlFor="inv-return-qty" className="text-label mb-1 block">
                    Qty
                  </label>
                  <input
                    id="inv-return-qty"
                    required
                    type="number"
                    min={1}
                    value={retQty}
                    onChange={(e) => setRetQty(Number(e.target.value))}
                    className="field"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'inventory-error-msg' : undefined}
                  />
                </div>
                <FileUploadField
                  id="inv-return-file"
                  label="Foto Kondisi / Berita Acara"
                  file={retFile}
                  onSelect={setRetFile}
                  required
                  hasError={Boolean(error)}
                  errorId="inventory-error-msg"
                />
                <div className="flex min-w-0 flex-col sm:col-span-2">
                  <label htmlFor="inv-return-notes" className="text-label mb-1 block">
                    Alasan Retur
                  </label>
                  <input
                    id="inv-return-notes"
                    required
                    placeholder="Alasan retur"
                    value={retNotes}
                    onChange={(e) => setRetNotes(e.target.value)}
                    className="field"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'inventory-error-msg' : undefined}
                  />
                </div>
                <Button type="submit" size="sm" variant="secondary" className="min-h-[44px] sm:col-span-2">
                  Catat retur
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Buffer kurir &amp; rute</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {(roleUpper === 'ADMIN' || roleUpper === 'OWNER') && (
              <form
                onSubmit={handleBufferOut}
                className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_130px_96px_auto] xl:items-end"
              >
                <div className="flex min-w-0 flex-col">
                  <label htmlFor="inv-buffer-courier" className="text-label mb-1 block">
                    Kurir
                  </label>
                  <select
                    id="inv-buffer-courier"
                    required
                    value={courierId}
                    onChange={(e) => setCourierId(e.target.value)}
                    className="field"
                  >
                    <option value="">Pilih kurir</option>
                    {(masterQuery.data?.users ?? [])
                      .filter((u) => String(u.role).toUpperCase() === 'DELIVERY')
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.fullName}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="flex min-w-0 flex-col">
                  <label htmlFor="inv-buffer-variant" className="text-label mb-1 block">
                    Varian
                  </label>
                  <select
                    id="inv-buffer-variant"
                    value={bufVariant}
                    onChange={(e) => setBufVariant(e.target.value as BottleVariant)}
                    className="field"
                  >
                    <option value="UNGU">{BOTTLE_COLOR_LABEL.UNGU}</option>
                    <option value="HIJAU">{BOTTLE_COLOR_LABEL.HIJAU}</option>
                    <option value="BIRU">{BOTTLE_COLOR_LABEL.BIRU}</option>
                  </select>
                </div>
                <div className="flex min-w-0 flex-col">
                  <label htmlFor="inv-buffer-out" className="text-label mb-1 block">
                    Qty Keluar
                  </label>
                  <input
                    id="inv-buffer-out"
                    required
                    type="number"
                    min={1}
                    value={bufferOut}
                    onChange={(e) => setBufferOut(Number(e.target.value))}
                    className="field"
                  />
                </div>
                <Button type="submit" className="min-h-[44px] w-full xl:w-auto">
                  Keluarkan
                </Button>
              </form>
            )}

            {(inv?.dispatchBatches ?? []).length === 0 ? (
              <div className="rounded-xl border border-dashed border-line-strong bg-paper/50 p-5 text-center text-xs text-ink-muted">
                Belum ada pengeluaran buffer kurir tercatat.
              </div>
            ) : (
              <div className="divide-y divide-line/80 text-xs">
                {(inv?.dispatchBatches ?? []).map((b) => (
                  <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0 flex-1">
                      <span className="font-semibold text-ink">{b.routeDate}</span> ·{' '}
                      {formatEnumLabel(BOTTLE_COLOR_LABEL, b.variant)} · Keluar: {b.bufferOut},
                      Terpakai: {b.bufferUsed}, Kembali: {b.bufferReturn}
                    </div>
                    {b.status !== 'RECONCILED' ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => openReconcileSheet(b)}
                        className="min-h-[44px]"
                      >
                        Rekonsiliasi
                      </Button>
                    ) : (
                      <Badge variant="success">
                        {formatEnumLabel(BUFFER_STATUS_LABEL, b.status)}
                      </Badge>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {(roleUpper === 'DELIVERY' || roleUpper === 'ADMIN' || roleUpper === 'OWNER') && (
          <Card>
            <CardHeader>
              <CardTitle>Konfirmasi Pengiriman Kurir</CardTitle>
            </CardHeader>
            <CardContent>
              {spQuery.isLoading ? (
                <div
                  className="rounded-xl border border-line bg-paper/50 p-6 text-center text-xs text-ink-muted"
                  role="status"
                  aria-live="polite"
                >
                  Memuat daftar pengiriman…
                </div>
              ) : spQuery.isError ? (
                <div
                  className="flex flex-col items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-6 text-center text-xs text-rose-700"
                  role="alert"
                >
                  <p>Gagal memuat daftar pengiriman kurir.</p>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void spQuery.refetch()}
                    className="min-h-[44px]"
                  >
                    Coba lagi
                  </Button>
                </div>
              ) : inTransitOrders.length === 0 ? (
                <div className="rounded-xl border border-dashed border-line-strong bg-paper/50 p-6 text-center">
                  <p className="text-xs font-semibold text-ink-muted">
                    Tidak ada pengiriman yang menunggu konfirmasi aktivasi JB.
                  </p>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {inTransitOrders.map((o) => (
                    <Card key={o.id} className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="font-mono text-xs font-bold tabular text-ink">
                            {o.spNumber}
                          </div>
                          <div className="mt-1 truncate text-sm font-bold text-ink">
                            {o.customerName}
                          </div>
                        </div>
                        <Badge variant="warning" className="shrink-0">
                          {formatEnumLabel(SP_STATUS_LABEL, o.status)}
                        </Badge>
                      </div>
                      <div className="mt-3 flex justify-end">
                        <Link
                          href={`/sp/${o.id}/installments`}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-line-strong bg-white px-3.5 py-2 text-xs font-semibold text-ink transition hover:bg-paper"
                        >
                          Buka Detail &amp; Aktivasi JB
                        </Link>
                      </div>
                    </Card>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Alokasi suvenir</CardTitle>
          </CardHeader>
          <CardContent>
            {(inv?.souvenirAllocations ?? []).length === 0 ? (
              <p className="text-xs text-ink-muted">
                Belum mencapai kelipatan 200 unit keluar pengiriman JB. Sistem memicu otomatis setiap kelipatan 200 unit.
              </p>
            ) : (
              <div className="divide-y divide-line/80 text-xs">
                {inv?.souvenirAllocations.map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div>
                      <span className="font-mono font-semibold">Pemicu #{s.triggerIndex}</span> (
                      {s.unitsTriggered} unit) · {formatEnumLabel(SOUVENIR_TYPE_LABEL, s.souvenirType)}
                    </div>
                    <Badge variant="purple">
                      {formatEnumLabel(SOUVENIR_STATUS_LABEL, s.status)}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Kartu stok</CardTitle>
        </CardHeader>
        <CardContent>
          {(inv?.movements ?? []).length === 0 ? (
            <div className="rounded-xl border border-dashed border-line-strong bg-paper/50 p-6 text-center">
              <p className="text-xs font-semibold text-ink-muted">
                Belum ada pergerakan stok tercatat.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {inv?.movements.map((m) => {
                const variant = prodMap.get(m.productId)?.variant;
                return (
                  <Card key={m.id} className="p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="font-mono text-xs font-semibold tabular text-ink-muted">
                          {new Date(m.movementDate).toLocaleString('id-ID')}
                        </div>
                        <div className="mt-1 truncate text-sm font-bold text-ink">
                          {variant ? `Botol ${formatEnumLabel(BOTTLE_COLOR_LABEL, variant)}` : '—'}
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <Badge>{formatEnumLabel(INVENTORY_MOVEMENT_LABEL, m.movementType)}</Badge>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                          Qty
                        </span>
                        <div className="mt-0.5 font-mono text-base font-bold tabular text-ink">
                          {m.qty}
                        </div>
                      </div>
                    </div>
                    {m.notes && (
                      <div className="mt-3 border-t border-line/80 pt-2.5 text-xs leading-relaxed text-ink-muted">
                        {m.notes}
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
        open={reconcileBatch !== null}
        onClose={() => {
          setReconcileBatch(null);
          setReconcileError(null);
        }}
        title="Rekonsiliasi Buffer Kurir"
      >
        {reconcileBatch && (
          <form onSubmit={handleReconcileSubmit} className="space-y-4">
            <div className="rounded-xl border border-line bg-paper/60 p-3 text-xs text-ink-muted">
              <div className="font-semibold text-ink">
                {reconcileBatch.routeDate} · Botol{' '}
                {formatEnumLabel(BOTTLE_COLOR_LABEL, reconcileBatch.variant)}
              </div>
              <div className="mt-0.5">
                Total buffer keluar: <span className="font-mono font-bold text-ink">{reconcileBatch.bufferOut} unit</span>
              </div>
            </div>

            {reconcileError && (
              <div
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
                role="alert"
              >
                {reconcileError}
              </div>
            )}

            <div className="flex flex-col">
              <label htmlFor="reconcile-used" className="text-label mb-1 block">
                Unit Terpakai JB
              </label>
              <input
                id="reconcile-used"
                required
                type="number"
                min={0}
                max={reconcileBatch.bufferOut}
                value={reconcileUsed}
                onChange={(e) => {
                  const nextUsed = Number(e.target.value);
                  setReconcileUsed(nextUsed);
                  if (Number.isFinite(nextUsed) && nextUsed >= 0 && nextUsed <= reconcileBatch.bufferOut) {
                    setReconcileReturn(reconcileBatch.bufferOut - nextUsed);
                  }
                }}
                className="field"
              />
            </div>

            <div className="flex flex-col">
              <label htmlFor="reconcile-return" className="text-label mb-1 block">
                Unit Dikembalikan Fisik ke Gudang
              </label>
              <input
                id="reconcile-return"
                required
                type="number"
                min={0}
                max={reconcileBatch.bufferOut}
                value={reconcileReturn}
                onChange={(e) => setReconcileReturn(Number(e.target.value))}
                className="field"
              />
              <p className="mt-1 text-xs text-ink-muted">
                Selisih saat ini: {reconcileBatch.bufferOut - (reconcileUsed + reconcileReturn)} unit (wajib 0).
              </p>
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setReconcileBatch(null)}
                className="min-h-[44px]"
              >
                Batal
              </Button>
              <Button type="submit" disabled={isReconciling} className="min-h-[44px]">
                {isReconciling ? 'Menyimpan…' : 'Simpan Rekonsiliasi'}
              </Button>
            </div>
          </form>
        )}
      </OfficeSheet>
    </div>
  );
}
