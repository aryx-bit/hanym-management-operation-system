'use client';

import React, { useCallback, useMemo, useState } from 'react';
import { useHanymStore } from '@/store/hanym-store';
import type { SalesOrder } from '@/types/hanym';
import { fmtRp } from '@/lib/api-client';
import { formatEnumLabel, INSTALLMENT_STATUS_LABEL } from '@/lib/labels';
import { Button, Card, CardContent, CardHeader, CardTitle, CurrencyInput } from '@hanyym/ui';
import { OfficeSheet } from '@/components/hanym/office/office-sheet';
import { OfficeListItem } from '@/components/hanym/office/office-list-item';
import { OfficeBadge } from '@/components/hanym/office/office-badge';
import {
  AlertCircle,
  ChevronRight,
  CreditCard,
  DollarSign,
  Edit2,
  Lock,
  MapPin,
  RotateCcw,
  Send,
} from 'lucide-react';

const PJT_DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
const TENOR_MONTHS = 10;

type Tab = 'Active' | 'Overdue';

function dayOfIsoDate(iso: string): number {
  return Number(iso.split('-')[2] ?? 0);
}

function toIntegerRupiah(s: string): number {
  const digits = String(s ?? '').replace(/[^\d]/g, '');
  return digits ? Number(digits) : 0;
}

export default function PenagihanPage() {
  const {
    scopedActiveSalesOrders,
    currentUser,
    updateSalesOrder,
    recordInstallmentPayment,
    markDefaulted,
    applyMinref,
    processReturn,
  } = useHanymStore();
  const [pjtADay, setPjtADay] = useState<string>('');
  const [tab, setTab] = useState<Tab>('Active');
  const [openOrder, setOpenOrder] = useState<SalesOrder | null>(null);
  const [recordingMonth, setRecordingMonth] = useState<number | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [minrefAmount, setMinrefAmount] = useState('');
  const [confirmDefault, setConfirmDefault] = useState(false);
  const [confirmReturn, setConfirmReturn] = useState<'Good' | 'Damaged' | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [editCustomerName, setEditCustomerName] = useState('');
  const [editCustomerPhone, setEditCustomerPhone] = useState('');
  const [editPjtADate, setEditPjtADate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const orders = useMemo(() => {
    let list = scopedActiveSalesOrders.filter(
      (o) => o.status === 'Active' || o.status === 'Overdue',
    );
    if (tab === 'Active') {
      list = list.filter((o) => o.status === 'Active');
    } else {
      list = list.filter((o) => o.status === 'Overdue');
    }
    if (pjtADay) {
      const d = Number(pjtADay);
      list = list.filter((o) => dayOfIsoDate(o.pjtADate) === d);
    }
    return list.sort((a, b) => a.spNumber.localeCompare(b.spNumber));
  }, [scopedActiveSalesOrders, tab, pjtADay]);

  const handleOpenOrder = useCallback((selected: SalesOrder) => {
    setError(null);
    setNotice(null);
    setOpenOrder(selected);
    setEditMode(false);
    setEditCustomerName(selected.customerName);
    setEditCustomerPhone(selected.customerPhone);
    setEditPjtADate(selected.pjtADate);
    setRecordingMonth(null);
    setPaymentAmount('');
    setMinrefAmount('');
    setConfirmDefault(false);
    setConfirmReturn(null);
  }, []);

  const handleCloseSheet = useCallback(() => {
    setOpenOrder(null);
    setEditMode(false);
    setRecordingMonth(null);
    setConfirmDefault(false);
    setConfirmReturn(null);
  }, []);

  const handleRecordPayment = useCallback(() => {
    if (!openOrder || recordingMonth === null) return;
    setError(null);
    const amount = toIntegerRupiah(paymentAmount);
    if (!amount || amount <= 0) {
      setError('Nominal setoran harus lebih besar dari Rp0.');
      return;
    }
    const res = recordInstallmentPayment({
      orderId: openOrder.id,
      monthIndex: recordingMonth,
      amountPaid: amount,
      collectorId: currentUser.id,
    });
    if (res.ok) {
      setNotice(res.message);
      setRecordingMonth(null);
      setPaymentAmount('');
      if (res.data) {
        if (res.data.status === 'Paid Off') {
          setOpenOrder(null);
        } else {
          setOpenOrder(res.data);
        }
      }
    } else {
      setError(res.message);
    }
  }, [openOrder, recordingMonth, paymentAmount, recordInstallmentPayment, currentUser.id]);

  const handleMinref = useCallback(() => {
    if (!openOrder) return;
    setError(null);
    const amount = toIntegerRupiah(minrefAmount);
    if (!amount || amount <= 0) {
      setError('Nominal MINREF harus lebih besar dari Rp0.');
      return;
    }
    const res = applyMinref({
      orderId: openOrder.id,
      amount,
    });
    if (res.ok) {
      setNotice(res.message);
      setMinrefAmount('');
      if (res.data) {
        if (res.data.status === 'Paid Off') {
          setOpenOrder(null);
        } else {
          setOpenOrder(res.data);
        }
      }
    } else {
      setError(res.message);
    }
  }, [openOrder, minrefAmount, applyMinref]);

  const handleDefault = useCallback(() => {
    if (!openOrder) return;
    setError(null);
    const res = markDefaulted(openOrder.id);
    if (res.ok) {
      setNotice(res.message);
      setOpenOrder(null);
      setConfirmDefault(false);
    } else {
      setError(res.message);
    }
  }, [openOrder, markDefaulted]);

  const handleReturn = useCallback(() => {
    if (!openOrder || !confirmReturn) return;
    setError(null);
    const res = processReturn({
      orderId: openOrder.id,
      condition: confirmReturn,
    });
    if (res.ok) {
      setNotice(res.message);
      setOpenOrder(null);
      setConfirmReturn(null);
    } else {
      setError(res.message);
    }
  }, [openOrder, confirmReturn, processReturn]);

  const handleSaveEdit = useCallback(() => {
    if (!openOrder) return;
    setError(null);
    if (!editCustomerName.trim() || !editCustomerPhone.trim() || !editPjtADate.trim()) {
      setError('Nama pelanggan, telepon, dan tanggal PJT A wajib diisi.');
      return;
    }
    const res = updateSalesOrder(openOrder.id, {
      customerName: editCustomerName.trim(),
      customerPhone: editCustomerPhone.trim(),
      pjtADate: editPjtADate.trim(),
    });
    if (res.ok && res.data) {
      setOpenOrder(res.data);
      setEditMode(false);
      setNotice(res.message);
    } else {
      setError(res.message);
    }
  }, [openOrder, editCustomerName, editCustomerPhone, editPjtADate, updateSalesOrder]);

  const order = openOrder;
  const installments = order
    ? order.installments.slice().sort((a, b) => a.monthIndex - b.monthIndex)
    : [];
  const hasUnpaid = installments.some((i) => i.status !== 'Paid');

  return (
    <div className="min-h-[calc(100vh-72px)] space-y-5 fade-in">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-heading">Penagihan</h1>
          <p className="mt-1 text-xs sm:text-sm text-ink-muted">
            Daftar pelanggan berstatus Active &amp; Overdue. Ketuk pelanggan untuk membuka detail
            angsuran.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full lg:w-auto">
          <div className="flex items-center gap-2 min-w-0">
            <label className="text-label shrink-0" htmlFor="penagihan-pjt-day">
              PJT A tgl
            </label>
            <select
              id="penagihan-pjt-day"
              value={pjtADay}
              onChange={(e) => setPjtADay(e.target.value)}
              className="field min-h-[44px] min-w-[140px] flex-1 sm:w-auto text-xs font-semibold"
            >
              <option value="">Semua tanggal</option>
              {PJT_DAYS.map((d) => (
                <option key={d} value={String(d)}>
                  Tanggal {d}
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-1.5 w-full sm:w-auto" role="tablist" aria-label="Filter status penagihan">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'Active'}
              onClick={() => setTab('Active')}
              className={`min-h-[44px] flex-1 sm:flex-none px-4 py-2 rounded-xl border text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau ${
                tab === 'Active'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'border-line-strong bg-white text-ink hover:bg-paper'
              }`}
            >
              Active
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'Overdue'}
              onClick={() => setTab('Overdue')}
              className={`min-h-[44px] flex-1 sm:flex-none px-4 py-2 rounded-xl border text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau ${
                tab === 'Overdue'
                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                  : 'border-line-strong bg-white text-ink hover:bg-paper'
              }`}
            >
              Overdue
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div
          id="penagihan-error-msg"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 font-semibold"
          role="alert"
        >
          {error}
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 font-semibold"
        >
          {notice}
        </div>
      )}

      <div className="space-y-2">
        {orders.length === 0 ? (
          <div className="rounded-2xl border border-line bg-paper/50 p-6 text-center">
            <p className="text-xs font-medium text-ink-muted">
              Tidak ada pelanggan {tab === 'Active' ? 'Active' : 'Overdue'} pada filter ini.
            </p>
          </div>
        ) : (
          orders.map((item) => (
            <OfficeListItem
              key={item.id}
              onPress={() => handleOpenOrder(item)}
              active={openOrder?.id === item.id}
              className="w-full"
            >
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-sm text-ink truncate">{item.customerName}</div>
                <div className="text-xs text-ink-muted truncate">
                  {item.spNumber} · {item.customerPhone}
                </div>
              </div>
              <div className="shrink-0 flex flex-col items-end sm:flex-row sm:items-center gap-1.5 sm:gap-2.5">
                <OfficeBadge status={item.status} />
                <span className="text-xs font-mono text-ink font-bold tabular">
                  {fmtRp(item.remainingBalance)}
                </span>
              </div>
            </OfficeListItem>
          ))
        )}
      </div>

      {order && (
        <OfficeSheet open onClose={handleCloseSheet} title={`Detail ${order.spNumber}`}>
          <div className="space-y-4">
            {/* Order info */}
            <Card className="bg-white border border-line shadow-card">
              <CardContent className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-ink truncate">{order.customerName}</div>
                    <div className="text-xs text-ink-muted">
                      {order.spNumber} · {order.customerPhone}
                    </div>
                  </div>
                  <OfficeBadge status={order.status} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-label">Alamat</span>
                    <span className="text-ink font-semibold break-words">
                      {order.customerAddress}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-label">Wilayah</span>
                    <span className="text-ink font-semibold">
                      {order.kelurahan}, {order.kecamatan}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-label">Skema</span>
                    <span className="text-ink font-semibold">{order.paymentScheme}</span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-label">PJT A</span>
                    <span className="text-ink font-mono font-semibold">{order.pjtADate}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const url = `https://maps.google.com/?q=${encodeURIComponent(order.customerAddress)}`;
                      window.open(url, '_blank', 'noopener,noreferrer');
                    }}
                    className="min-h-[44px] flex-1"
                  >
                    <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" /> Buka GMaps
                  </Button>
                  {order.status === 'Active' && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditCustomerName(order.customerName);
                        setEditCustomerPhone(order.customerPhone);
                        setEditPjtADate(order.pjtADate);
                        setEditMode((prev) => !prev);
                      }}
                      className="min-h-[44px]"
                    >
                      <Edit2 className="h-4 w-4 shrink-0" aria-hidden="true" /> Edit SP
                    </Button>
                  )}
                </div>
                {editMode && (
                  <div className="pt-3 border-t border-line space-y-3">
                    <div className="text-label">Edit data pelanggan</div>
                    <div className="grid grid-cols-1 gap-2.5">
                      <div className="space-y-1">
                        <label
                          htmlFor="penagihan-edit-customer-name"
                          className="text-xs font-medium text-ink-muted block"
                        >
                          Nama pelanggan
                        </label>
                        <input
                          id="penagihan-edit-customer-name"
                          value={editCustomerName}
                          onChange={(e) => setEditCustomerName(e.target.value)}
                          className="field"
                        />
                      </div>
                      <div className="space-y-1">
                        <label
                          htmlFor="penagihan-edit-customer-phone"
                          className="text-xs font-medium text-ink-muted block"
                        >
                          Telepon
                        </label>
                        <input
                          id="penagihan-edit-customer-phone"
                          value={editCustomerPhone}
                          onChange={(e) => setEditCustomerPhone(e.target.value)}
                          className="field"
                        />
                      </div>
                      <div className="space-y-1">
                        <label
                          htmlFor="penagihan-edit-pjt-date"
                          className="text-xs font-medium text-ink-muted block"
                        >
                          Tgl PJT A
                        </label>
                        <input
                          id="penagihan-edit-pjt-date"
                          type="date"
                          value={editPjtADate}
                          onChange={(e) => setEditPjtADate(e.target.value)}
                          className="field"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditMode(false)}
                        className="min-h-[44px]"
                      >
                        Batal
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={handleSaveEdit}
                        className="min-h-[44px]"
                      >
                        Simpan
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Installment grid */}
            <Card className="bg-white border border-line shadow-card">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Grid Cicilan (Bulan 1–10)</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 sm:p-5">
                <div className="grid grid-cols-2 gap-2">
                  {Array.from({ length: TENOR_MONTHS }, (_, i) => i + 1).map((month) => {
                    const row = installments.find((i) => i.monthIndex === month);
                    const isPaid = row?.status === 'Paid';
                    const isOverdue = row?.status === 'Overdue';
                    const clickable = Boolean(!isPaid && row);
                    return (
                      <button
                        key={month}
                        type="button"
                        onClick={() => (clickable ? setRecordingMonth(month) : null)}
                        disabled={!clickable}
                        className={`min-h-[72px] rounded-xl border px-3 py-2.5 flex flex-col justify-center text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau ${
                          isPaid
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : isOverdue
                              ? 'bg-rose-50 border-rose-200 text-rose-900'
                              : clickable
                                ? 'bg-white border-line-strong text-ink hover:bg-paper'
                                : 'bg-paper/40 border-line/60 text-ink-muted'
                        }`}
                      >
                        <div className="text-[11px] font-bold text-ink-muted uppercase tracking-wider">
                          Bulan {month}
                        </div>
                        <div className="text-xs font-mono font-bold text-ink tabular mt-0.5">
                          {row ? fmtRp(row.amountDue) : '—'}
                        </div>
                        <div className="mt-1 flex items-center gap-1">
                          <span className="text-[11px] font-medium">
                            {row ? formatEnumLabel(INSTALLMENT_STATUS_LABEL, row.status) : '—'}
                          </span>
                          {clickable && (
                            <ChevronRight className="h-3 w-3 text-ink-muted" aria-hidden="true" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
                {recordingMonth !== null && hasUnpaid && (
                  <div className="mt-4 rounded-xl border border-line bg-paper/60 p-3.5 space-y-2.5">
                    <div className="text-xs font-bold text-ink">
                      Setor Angsuran Bulan ke-{recordingMonth}
                    </div>
                    <label htmlFor="penagihan-payment-amount" className="text-label block">
                      Nominal setoran (Rp)
                    </label>
                    <CurrencyInput
                      id="penagihan-payment-amount"
                      value={paymentAmount}
                      onChange={setPaymentAmount}
                      placeholder="0"
                      className="w-full"
                    />
                    <div className="flex flex-col sm:flex-row gap-2">
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={handleRecordPayment}
                        disabled={!paymentAmount || toIntegerRupiah(paymentAmount) <= 0}
                        className="min-h-[44px] flex-1"
                      >
                        <Send className="h-4 w-4 shrink-0" aria-hidden="true" /> Setor
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setRecordingMonth(null)}
                        className="min-h-[44px] flex-1"
                      >
                        Batal
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Actions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(order.status === 'Active' || order.status === 'Overdue') && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmReturn('Good')}
                    disabled={confirmReturn !== null}
                    className="min-h-[44px] h-auto py-2.5"
                  >
                    <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="text-xs">Retur Layak Jual</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmReturn('Damaged')}
                    disabled={confirmReturn !== null}
                    className="min-h-[44px] h-auto py-2.5 border-rose-200 text-rose-800 hover:bg-rose-50"
                  >
                    <RotateCcw className="h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
                    <span className="text-xs text-rose-800">Retur Rusak</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmDefault(true)}
                    disabled={confirmDefault}
                    className="min-h-[44px] h-auto py-2.5 border-rose-200 text-rose-800 hover:bg-rose-50"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="text-xs">Tandai Defaulted</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled
                    className="min-h-[44px] h-auto py-2.5 border-line text-ink-muted bg-paper/60"
                  >
                    <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="text-xs">Auto Clawback (otomatis)</span>
                  </Button>
                </>
              )}
            </div>

            {/* MINREF section */}
            {(order.status === 'Active' || order.status === 'Overdue') && (
              <Card className="bg-amber-50 border border-amber-200 shadow-card">
                <CardContent className="p-4 sm:p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <DollarSign className="h-4 w-4 text-amber-800 shrink-0" aria-hidden="true" />
                    <span className="font-bold text-amber-900 text-xs sm:text-sm">
                      MINREF — terbelah 50:50 ke Item Advance
                    </span>
                  </div>
                  <p className="text-xs text-amber-900 leading-relaxed">
                    Sisa pokok yang ditanggung bersama Boxer &amp; Demonstrator melalui Item Advance
                    50:50.
                  </p>
                  <div className="space-y-2">
                    <label
                      htmlFor="penagihan-minref-amount"
                      className="text-xs font-semibold text-amber-900 block"
                    >
                      Nominal MINREF (Rp)
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <CurrencyInput
                        id="penagihan-minref-amount"
                        value={minrefAmount}
                        onChange={setMinrefAmount}
                        placeholder="0"
                        className="flex-1"
                      />
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={handleMinref}
                        disabled={!minrefAmount || toIntegerRupiah(minrefAmount) <= 0}
                        className="min-h-[44px]"
                      >
                        Terapkan MINREF
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Confirm Defaulted */}
            {confirmDefault && (
              <Card className="bg-rose-50 border border-rose-200 shadow-card">
                <CardContent className="p-4 sm:p-5 space-y-3">
                  <div className="text-xs font-bold text-rose-900 uppercase tracking-wider">
                    Konfirmasi Defaulted
                  </div>
                  <p className="text-xs text-rose-800 leading-relaxed">
                    Botol tidak kembali ke gudang. Sisa pokok memotong Value Kotor 1×. Menunggu
                    Owner untuk Written Off.
                  </p>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      onClick={handleDefault}
                      className="min-h-[44px] flex-1"
                    >
                      Ya, Tandai Defaulted
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setConfirmDefault(false)}
                      className="min-h-[44px] flex-1"
                    >
                      Batal
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Confirm Return */}
            {confirmReturn && (
              <Card className="bg-white border border-line shadow-card">
                <CardContent className="p-4 sm:p-5 space-y-3">
                  <div className="text-xs font-bold text-ink uppercase tracking-wider">
                    Konfirmasi Retur Tengah Tenor
                  </div>
                  <p className="text-xs text-ink-muted leading-relaxed">
                    Kondisi:{' '}
                    {confirmReturn === 'Good'
                      ? 'Layak jual kembali ke stok'
                      : 'Rusak masuk karantina'}
                    . Angsuran masuk hangus; Auto Clawback memotong Value Kotor.
                  </p>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={handleReturn}
                      className="min-h-[44px] flex-1"
                    >
                      Konfirmasi Retur
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setConfirmReturn(null)}
                      className="min-h-[44px] flex-1"
                    >
                      Batal
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </OfficeSheet>
      )}
    </div>
  );
}
