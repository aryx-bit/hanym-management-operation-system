'use client';

import React, { useMemo, useState } from 'react';
import { useHanymStore } from '@/store/hanym-store';
import { fmtRp } from '@/lib/api-client';
import { BOTTLE_COLOR_LABEL, formatEnumLabel } from '@/lib/labels';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@hanyym/ui';
import { OfficeListItem } from '@/components/hanym/office/office-list-item';
import { OfficeBadge } from '@/components/hanym/office/office-badge';
import { Archive, Building2 } from 'lucide-react';

type Scope = 'ALL' | 'WH';

function sumBottles(states: { available: { Purple: number; Green: number; Blue: number } }[]) {
  return states.reduce(
    (acc, s) => ({
      Purple: acc.Purple + s.available.Purple,
      Green: acc.Green + s.available.Green,
      Blue: acc.Blue + s.available.Blue,
    }),
    { Purple: 0, Green: 0, Blue: 0 },
  );
}

const BOTTLE_DOT_CLASS: Record<'Purple' | 'Green' | 'Blue', string> = {
  Purple: 'bg-bottle-ungu',
  Green: 'bg-bottle-hijau',
  Blue: 'bg-bottle-biru',
};

export default function OwnerPage() {
  const {
    warehouses,
    activeWarehouseId,
    activeWarehouse,
    switchWarehouse,
    salesOrders,
    scopedActiveSalesOrders,
    scopedStock,
    stockByWarehouse,
    closingPeriods,
    currentRole,
    demoSlots,
    users,
  } = useHanymStore();

  const [scope, setScope] = useState<Scope>('WH');

  const warehouseCodeById = useMemo(
    () => new Map(warehouses.map((w) => [w.id, `${w.code} · ${w.city}`])),
    [warehouses],
  );

  const orders = useMemo(() => {
    const base = scope === 'ALL' ? salesOrders : scopedActiveSalesOrders;
    return base.filter((o) => o.status === 'Active' || o.status === 'Overdue');
  }, [scope, salesOrders, scopedActiveSalesOrders]);

  const overdueOrders = orders.filter((o) => o.status === 'Overdue');
  const scopedClosing = useMemo(
    () =>
      scope === 'ALL'
        ? closingPeriods
        : closingPeriods.filter((p) => p.warehouseId === activeWarehouseId),
    [scope, closingPeriods, activeWarehouseId],
  );
  const reviewPeriods = useMemo(
    () => scopedClosing.filter((p) => p.status === 'In Review'),
    [scopedClosing],
  );
  const lockedPeriods = useMemo(
    () => scopedClosing.filter((p) => p.status === 'Locked'),
    [scopedClosing],
  );

  const stockStates = useMemo(() => {
    if (scope === 'ALL') {
      return Object.values(stockByWarehouse);
    }
    return scopedStock ? [scopedStock] : [];
  }, [scope, stockByWarehouse, scopedStock]);

  const aggregatedStock = useMemo(() => sumBottles(stockStates), [stockStates]);

  const totalOutstanding = useMemo(
    () => orders.reduce((acc, o) => acc + o.remainingBalance, 0),
    [orders],
  );

  const paidOffCount = useMemo(
    () =>
      (scope === 'ALL'
        ? salesOrders
        : salesOrders.filter((o) => o.warehouseId === activeWarehouseId)
      ).filter((o) => o.status === 'Paid Off').length,
    [scope, salesOrders, activeWarehouseId],
  );

  const returnedCount = useMemo(
    () =>
      (scope === 'ALL'
        ? salesOrders
        : salesOrders.filter((o) => o.warehouseId === activeWarehouseId)
      ).filter((o) => o.status === 'Returned Good' || o.status === 'Returned Damaged').length,
    [scope, salesOrders, activeWarehouseId],
  );

  const demonstrators = useMemo(
    () =>
      users.filter(
        (u) =>
          u.role === 'Demonstrator' &&
          u.isActive &&
          (scope === 'ALL' || u.warehouseId === activeWarehouseId),
      ),
    [users, scope, activeWarehouseId],
  );

  const openSlots = useMemo(
    () =>
      demoSlots.filter(
        (s) =>
          (scope === 'ALL' || s.warehouseId === activeWarehouseId) && s.status === 'Open',
      ),
    [demoSlots, scope, activeWarehouseId],
  );

  const isOwner = currentRole === 'Owner';

  return (
    <div className="min-h-[calc(100vh-72px)] space-y-5 fade-in">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-heading">Owner Monitoring</h1>
          <p className="mt-1 text-xs sm:text-sm text-ink-muted">
            Tampilan pantau saja (view only). Pembayaran pelanggan, stok 3 warna, demonstrator,
            konsumen, return, arsip, dan closing tanpa aksi tulis.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 shrink-0">
          <label className="text-label" htmlFor="owner-warehouse-filter">
            Filter Gudang
          </label>
          <select
            id="owner-warehouse-filter"
            value={scope === 'ALL' ? 'ALL' : activeWarehouseId}
            onChange={(e) => {
              const val = e.target.value;
              if (val === 'ALL') {
                setScope('ALL');
              } else {
                setScope('WH');
                switchWarehouse(val);
              }
            }}
            className="field min-h-[44px] w-full sm:w-auto text-xs font-semibold"
          >
            <option value="ALL">Semua Gudang</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.code} · {w.city}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="bg-white border border-line shadow-card">
          <CardContent className="p-3 sm:p-4">
            <div className="text-label">Order Aktif</div>
            <div className="mt-1.5 text-base sm:text-xl font-bold text-ink tabular-nums">
              {orders.length}
            </div>
          </CardContent>
        </Card>
        <Card className="bg-white border border-line shadow-card">
          <CardContent className="p-3 sm:p-4">
            <div className="text-label">Sisa Tagihan</div>
            <div className="mt-1.5 text-base sm:text-xl font-bold text-ink tabular-nums">
              {fmtRp(totalOutstanding)}
            </div>
          </CardContent>
        </Card>
        <Card className="bg-white border border-line shadow-card">
          <CardContent className="p-3 sm:p-4">
            <div className="text-label">Overdue</div>
            <div className="mt-1.5 text-base sm:text-xl font-bold text-rose-700 tabular-nums">
              {overdueOrders.length}
            </div>
          </CardContent>
        </Card>
        <Card className="bg-white border border-line shadow-card">
          <CardContent className="p-3 sm:p-4">
            <div className="text-label">Retur Gagal Beli</div>
            <div className="mt-1.5 text-base sm:text-xl font-bold text-ink tabular-nums">
              {returnedCount}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Stok 3 warna (view only) */}
      <Card className="bg-white border border-line shadow-card">
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-4 w-4 shrink-0 text-ink" aria-hidden="true" />
            <span>Stok 3 Warna (View Only)</span>
          </CardTitle>
          <span className="text-xs text-ink-muted font-semibold">
            {scope === 'ALL' ? 'Seluruh gudang' : activeWarehouse.name}
          </span>
        </CardHeader>
        <CardContent className="p-4 sm:p-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-center">
            {(['Purple', 'Green', 'Blue'] as const).map((color) => (
              <div key={color} className="rounded-xl border border-line bg-paper/40 p-3.5">
                <div className="flex items-center justify-center gap-2 mb-1.5">
                  <span
                    className={`h-2.5 w-2.5 rounded-full shrink-0 ${BOTTLE_DOT_CLASS[color]}`}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-bold text-ink">
                    {formatEnumLabel(BOTTLE_COLOR_LABEL, color)}
                  </span>
                </div>
                <div className="text-xl font-mono font-bold text-ink tabular">
                  {aggregatedStock[color] ?? 0}
                </div>
                <div className="text-[11px] text-ink-muted font-medium">unit tersedia</div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-ink-muted text-center">
            Stok hanya dapat dilihat. Tambah atau kurangi stok dilakukan oleh Gudang melalui menu
            Gudang &amp; Stok.
          </p>
        </CardContent>
      </Card>

      {/* Pembayaran pelanggan (view only) */}
      <section className="border-t border-line pt-4 space-y-3">
        <div>
          <h2 className="font-display text-base font-semibold text-ink tracking-tight">
            Pembayaran Pelanggan (View Only)
          </h2>
          <p className="text-xs text-ink-muted">
            Daftar pelanggan berstatus Active &amp; Overdue beserta sisa tagihan.
          </p>
        </div>
        {orders.length === 0 ? (
          <div className="rounded-2xl border border-line bg-paper/50 p-4 text-center">
            <p className="text-xs font-medium text-ink-muted">
              Tidak ada pelanggan aktif atau overdue.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {orders.map((order) => (
              <OfficeListItem key={order.id} className="w-full">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-sm text-ink truncate">
                    {order.customerName}
                  </div>
                  <div className="text-xs text-ink-muted truncate">
                    {order.spNumber} · {order.paymentScheme}
                  </div>
                </div>
                <div className="shrink-0 flex flex-col items-end sm:flex-row sm:items-center gap-1.5 sm:gap-2.5">
                  <OfficeBadge status={order.status} />
                  <span className="text-xs font-mono text-ink font-bold tabular">
                    {fmtRp(order.remainingBalance)}
                  </span>
                </div>
              </OfficeListItem>
            ))}
          </div>
        )}
      </section>

      {/* Daftar demonstrator (view only) */}
      <section className="border-t border-line pt-4 space-y-3">
        <div>
          <h2 className="font-display text-base font-semibold text-ink tracking-tight">
            Daftar Demonstrator (View Only)
          </h2>
          <p className="text-xs text-ink-muted">
            Demonstrator aktif pada cakupan gudang yang dipilih.
          </p>
        </div>
        {demonstrators.length === 0 ? (
          <div className="rounded-2xl border border-line bg-paper/50 p-4 text-center">
            <p className="text-xs font-medium text-ink-muted">Tidak ada demonstrator aktif.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {demonstrators.map((user) => (
              <OfficeListItem key={user.id} className="w-full">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-sm text-ink truncate">{user.fullName}</div>
                  <div className="text-xs text-ink-muted truncate">
                    @{user.code} · {warehouseCodeById.get(user.warehouseId) ?? user.warehouseId}
                  </div>
                </div>
                <div className="shrink-0 flex items-center gap-2">
                  <Badge variant="success">Aktif</Badge>
                </div>
              </OfficeListItem>
            ))}
          </div>
        )}
      </section>

      {/* Status real-time: konsumen & return */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="bg-white border border-line shadow-card">
          <CardContent className="p-3.5 sm:p-4">
            <div className="text-label">Konsumen Lunas</div>
            <div className="mt-1.5 text-lg font-mono font-bold text-ink tabular">
              {paidOffCount}
            </div>
          </CardContent>
        </Card>
        <Card className="bg-white border border-line shadow-card">
          <CardContent className="p-3.5 sm:p-4">
            <div className="text-label">Retur Gagal Beli</div>
            <div className="mt-1.5 text-lg font-mono font-bold text-rose-700 tabular">
              {returnedCount}
            </div>
          </CardContent>
        </Card>
        <Card className="bg-white border border-line shadow-card">
          <CardContent className="p-3.5 sm:p-4">
            <div className="text-label">Slot Demo Open</div>
            <div className="mt-1.5 text-lg font-mono font-bold text-ink tabular">
              {openSlots.length}
            </div>
          </CardContent>
        </Card>
        <Card className="bg-white border border-line shadow-card">
          <CardContent className="p-3.5 sm:p-4">
            <div className="text-label">Closing Terkunci</div>
            <div className="mt-1.5 text-lg font-mono font-bold text-ink tabular">
              {lockedPeriods.length}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Arsip & Closing (view only) */}
      <section className="border-t border-line pt-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-ink tracking-tight">
              Arsip &amp; Closing (View Only)
            </h2>
            <p className="text-xs text-ink-muted">
              Riwayat status terminal dan periode closing. Tanpa tombol Lock Closing.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Archive className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            <Badge variant="default">{reviewPeriods.length + lockedPeriods.length} periode</Badge>
          </div>
        </div>

        <div className="space-y-2">
          {reviewPeriods.map((period) => (
            <OfficeListItem key={period.id} className="w-full">
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-sm text-ink truncate">{period.label}</div>
                <div className="text-xs text-ink-muted truncate">
                  {period.periodStart} → {period.periodEnd}
                </div>
              </div>
              <div className="shrink-0 flex items-center gap-2">
                <OfficeBadge status={period.status} />
              </div>
            </OfficeListItem>
          ))}
          {lockedPeriods.map((period) => (
            <OfficeListItem key={period.id} className="w-full">
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-sm text-ink truncate">{period.label}</div>
                <div className="text-xs text-ink-muted truncate">
                  {period.periodStart} → {period.periodEnd}
                </div>
              </div>
              <div className="shrink-0 flex items-center gap-2">
                <OfficeBadge status={period.status} />
              </div>
            </OfficeListItem>
          ))}
          {reviewPeriods.length === 0 && lockedPeriods.length === 0 && (
            <div className="rounded-2xl border border-line bg-paper/50 p-4 text-center">
              <p className="text-xs font-medium text-ink-muted">
                Tidak ada periode closing untuk ditinjau atau dikunci.
              </p>
            </div>
          )}
        </div>
      </section>

      {isOwner && (
        <p className="text-xs text-ink-muted text-center">
          Owner memiliki akses monitoring-only. Semua aksi tulis dilakukan oleh role operasional
          terkait.
        </p>
      )}
    </div>
  );
}
