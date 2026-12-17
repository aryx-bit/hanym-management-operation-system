'use client';

import React, { useCallback, useMemo, useState } from 'react';
import { useHanymStore } from '@/store/hanym-store';
import type { BottleColor, SalesOrder, SalesOrderStatus } from '@/types/hanym';
import { Badge, Button, Card, CardContent } from '@hanyym/ui';
import { MapPin, Package, RefreshCw, Truck, Undo2, Wallet } from 'lucide-react';
import { formatRupiah } from '@/components/hanym/field/currency';

function orderStatusBadge(status: SalesOrderStatus) {
  return (
    <Badge
      variant={
        status === 'In Transit' ? 'blue' : status === 'Pending Delivery' ? 'warning' : 'default'
      }
    >
      {status}
    </Badge>
  );
}

function cnColor(color: BottleColor): string {
  return {
    Purple: 'bg-bottle-ungu',
    Green: 'bg-bottle-hijau',
    Blue: 'bg-bottle-biru',
  }[color];
}

function bottleDot(color: BottleColor) {
  return (
    <span aria-hidden="true" className={`${cnColor(color)} h-2.5 w-2.5 rounded-full shrink-0`} />
  );
}

function bottleLabel(color: BottleColor) {
  return { Purple: 'Ungu', Green: 'Hijau', Blue: 'Biru' }[color];
}

export default function KurirPage() {
  const {
    currentUser,
    scopedStock,
    scopedActiveSalesOrders,
    dispatchOrder,
    confirmDelivered,
    confirmVoidOnDelivery,
    undoDeliveryAction,
  } = useHanymStore();

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pendingDispatchOrders = useMemo(
    () => scopedActiveSalesOrders.filter((o) => o.status === 'Pending Delivery'),
    [scopedActiveSalesOrders],
  );

  const inTransitOrders = useMemo(
    () => scopedActiveSalesOrders.filter((o) => o.status === 'In Transit'),
    [scopedActiveSalesOrders],
  );

  const totalBuffer = useMemo(
    () =>
      (['Purple', 'Green', 'Blue'] as const).reduce(
        (sum, c) => sum + scopedStock.inTransitBuffer[c],
        0,
      ),
    [scopedStock],
  );

  const totalInTransitUnits = useMemo(
    () => inTransitOrders.reduce((sum, o) => sum + o.totalUnits, 0),
    [inTransitOrders],
  );

  const totalInTransitValue = useMemo(
    () => inTransitOrders.reduce((sum, o) => sum + o.totalValue, 0),
    [inTransitOrders],
  );

  const handleDispatch = useCallback(
    (order: SalesOrder) => {
      setError(null);
      setNotice(null);
      const input = {
        orderId: order.id,
        courierId: currentUser.id,
        bufferStock: order.items.reduce<Partial<Record<BottleColor, number>>>((acc, item) => {
          acc[item.color] = (acc[item.color] ?? 0) + item.quantity;
          return acc;
        }, {}),
        notes: `Dispatch oleh ${currentUser.fullName}`,
      };
      const result = dispatchOrder(input);
      if (result.ok) {
        setNotice(result.message);
      } else {
        setError(result.message);
      }
    },
    [currentUser.id, currentUser.fullName, dispatchOrder],
  );

  const handleDelivered = useCallback(
    (orderId: string) => {
      setError(null);
      setNotice(null);
      const result = confirmDelivered(orderId);
      if (result.ok) {
        setNotice(result.message);
      } else {
        setError(result.message);
      }
    },
    [confirmDelivered],
  );

  const handleVoid = useCallback(
    (orderId: string) => {
      setError(null);
      setNotice(null);
      const result = confirmVoidOnDelivery(orderId, 'Void oleh kurir di lokasi');
      if (result.ok) {
        setNotice(result.message);
      } else {
        setError(result.message);
      }
    },
    [confirmVoidOnDelivery],
  );

  const handleUndo = useCallback(
    (orderId: string) => {
      setError(null);
      setNotice(null);
      const result = undoDeliveryAction(orderId);
      if (result.ok) {
        setNotice(result.message);
      } else {
        setError(result.message);
      }
    },
    [undoDeliveryAction],
  );

  return (
    <div className="min-h-[calc(100vh-72px)] space-y-5 fade-in">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-heading">Rute Pengiriman</h1>
          <p className="mt-1 max-w-2xl text-xs sm:text-sm text-ink-muted">
            Ringkasan unit pengiriman, buffer stock hari ini, dan aksi rute per pelanggan
            (Terkirim / Void / Undo).
          </p>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800"
        >
          {notice}
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800"
        >
          {error}
        </div>
      )}

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Card className="bg-white border border-line shadow-card">
          <CardContent className="p-3.5 sm:p-4 flex flex-col justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              <Truck className="h-4 w-4 text-ink shrink-0" aria-hidden="true" />
              <span className="text-label">Dalam Transit</span>
            </div>
            <div className="font-bold text-2xl tabular text-ink">{inTransitOrders.length}</div>
            <div className="text-xs text-ink-muted">{totalInTransitUnits} unit rute aktif</div>
          </CardContent>
        </Card>
        <Card className="bg-white border border-line shadow-card">
          <CardContent className="p-3.5 sm:p-4 flex flex-col justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              <Wallet className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
              <span className="text-label">Buffer Hari Ini</span>
            </div>
            <div className="font-bold text-2xl tabular text-ink">{totalBuffer}</div>
            <div className="text-xs text-ink-muted">unit dalam transit kurir</div>
          </CardContent>
        </Card>
        <Card className="bg-white border border-line shadow-card">
          <CardContent className="p-3.5 sm:p-4 flex flex-col justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              <Package className="h-4 w-4 text-ink shrink-0" aria-hidden="true" />
              <span className="text-label">Nilai Transit</span>
            </div>
            <div className="font-bold text-base sm:text-lg tabular text-ink break-words">
              {formatRupiah(totalInTransitValue)}
            </div>
            <div className="text-xs text-ink-muted">nilai kotor rute aktif</div>
          </CardContent>
        </Card>
        <Card className="bg-white border border-line shadow-card">
          <CardContent className="p-3.5 sm:p-4 flex flex-col justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              <RefreshCw className="h-4 w-4 text-ink shrink-0" aria-hidden="true" />
              <span className="text-label">Kurir Anda</span>
            </div>
            <div className="text-sm font-bold text-ink truncate">{currentUser.fullName}</div>
            <div className="text-xs text-ink-muted">@{currentUser.code}</div>
          </CardContent>
        </Card>
      </div>

      {/* Antrian Dispatch (Pending Delivery) */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Package className="h-4 w-4 text-ink shrink-0" aria-hidden="true" />
          <h2 className="text-base font-display font-semibold text-ink">Antrian Dispatch</h2>
        </div>
        <p className="text-xs text-ink-muted">
          SP yang menunggu diambil dan dibawa ke pelanggan. Anda akan ditetapkan sebagai kurir.
        </p>
        {pendingDispatchOrders.length === 0 ? (
          <div className="rounded-2xl border border-line bg-paper/60 p-6 text-center text-sm font-medium text-ink-muted">
            Tidak ada antrian dispatch untuk Anda saat ini.
          </div>
        ) : (
          <div className="space-y-3">
            {pendingDispatchOrders.map((order) => (
              <Card key={order.id} className="bg-white border border-line shadow-card">
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs mb-1">
                        <span className="font-mono font-bold text-ink">{order.spNumber}</span>
                        {orderStatusBadge(order.status)}
                      </div>
                      <div className="text-sm font-bold text-ink truncate">
                        {order.customerName}
                      </div>
                      <div className="mt-1 text-xs text-ink-muted truncate">
                        {order.customerAddress}
                      </div>
                      <div className="mt-1.5 flex gap-1 text-xs text-ink-muted">
                        <span>{order.totalUnits} unit</span>
                        <span>·</span>
                        <span>{order.paymentScheme}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-mono font-bold text-ink tabular">
                        {formatRupiah(order.totalValue)}
                      </div>
                    </div>
                  </div>
                  <div className="mt-3">
                    <Button
                      type="button"
                      onClick={() => handleDispatch(order)}
                      className="min-h-[44px] w-full"
                    >
                      <Truck className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Ambil &amp; Dispatch</span>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Rute Aktif (In Transit) */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-ink shrink-0" aria-hidden="true" />
          <h2 className="text-base font-display font-semibold text-ink">Rute Aktif Hari Ini</h2>
        </div>
        <p className="text-xs text-ink-muted">
          Setiap kartu adalah satu rute pelanggan. Konfirmasi terkirim, void, atau batalkan aksi
          terakhir (Undo).
        </p>
        {inTransitOrders.length === 0 ? (
          <div className="rounded-2xl border border-line bg-paper/60 p-6 text-center text-sm font-medium text-ink-muted">
            Tidak ada rute aktif saat ini.
          </div>
        ) : (
          <div className="space-y-3">
            {inTransitOrders.map((order) => (
              <Card key={order.id} className="bg-white border border-line shadow-card">
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs mb-1">
                        <span className="font-mono font-bold text-ink">{order.spNumber}</span>
                        {orderStatusBadge(order.status)}
                      </div>
                      <div className="text-sm font-bold text-ink truncate">
                        {order.customerName}
                      </div>
                      <div className="mt-1 text-xs text-ink-muted truncate">
                        {order.customerAddress}
                      </div>
                      <div className="mt-1.5 flex gap-1 text-xs text-ink-muted">
                        <span>{order.totalUnits} unit</span>
                        <span>·</span>
                        <span>{order.paymentScheme}</span>
                      </div>
                      {order.bufferStock && (
                        <div className="mt-2.5 flex flex-wrap gap-2">
                          {(['Purple', 'Green', 'Blue'] as const).map((color) => {
                            const qty = order.bufferStock?.[color] ?? 0;
                            if (qty <= 0) return null;
                            return (
                              <span
                                key={color}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-paper/60 px-2.5 py-1 text-xs font-semibold text-ink"
                              >
                                {bottleDot(color)}
                                <span>
                                  {bottleLabel(color)} {qty}
                                </span>
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-mono font-bold text-ink tabular">
                        {formatRupiah(order.totalValue)}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 grid gap-2 sm:grid-cols-3">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleDelivered(order.id)}
                      className="min-h-[44px] border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                    >
                      <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Active (Terkirim)</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleVoid(order.id)}
                      className="min-h-[44px] border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100"
                    >
                      <span>Void on Delivery</span>
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => handleUndo(order.id)}
                      disabled={!order.lastDeliverySnapshot}
                      className="min-h-[44px]"
                    >
                      <Undo2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Undo</span>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Setor sisa buffer ke Gudang */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <RefreshCw className="h-4 w-4 text-ink shrink-0" aria-hidden="true" />
          <h2 className="text-base font-display font-semibold text-ink">
            Setor Sisa Buffer ke Gudang
          </h2>
        </div>
        <p className="text-xs text-ink-muted">
          Konfirmasi terkirim akan mengembalikan buffer kurir ke stok gudang dan menandai SP sebagai
          Active.
        </p>
        <div className="rounded-2xl border border-line bg-paper/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <span className="text-sm font-bold text-ink">Buffer dalam transit saat ini</span>
            <span className="text-sm font-mono font-bold tabular text-ink">
              {totalBuffer} unit
            </span>
          </div>
          <div className="space-y-2.5">
            {inTransitOrders.length === 0 ? (
              <p className="text-xs font-medium text-ink-muted text-center py-2">
                Tidak ada buffer yang perlu disetor.
              </p>
            ) : (
              inTransitOrders.map((order) => (
                <div
                  key={order.id}
                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-line bg-white p-3"
                >
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-mono font-bold text-ink">{order.spNumber}</div>
                    <div className="text-xs text-ink-muted truncate">
                      {order.customerName} · {order.totalUnits} unit
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5">
                    <div className="text-xs font-semibold text-ink tabular">
                      Buffer {Object.values(order.bufferStock ?? {}).reduce((a, b) => a + b, 0)}{' '}
                      unit
                    </div>
                    <Button
                      type="button"
                      onClick={() => handleDelivered(order.id)}
                      size="sm"
                      className="min-h-[44px] w-full sm:w-auto"
                    >
                      <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Setor &amp; Terkirim</span>
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
