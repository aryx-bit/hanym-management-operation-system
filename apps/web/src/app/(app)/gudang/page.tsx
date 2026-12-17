'use client';

import React, { useCallback, useMemo, useState } from 'react';
import { useHanymStore } from '@/store/hanym-store';
import {
  BOTTLE_COLORS,
  type BottleColor,
  type DispatchOrderInput,
  type ProcessReturnInput,
  type RecordInboundInput,
  type SalesOrder,
  type SalesOrderStatus,
} from '@/types/hanym';
import { z } from 'zod';
import { Badge, Button, Card, CardContent, cn } from '@hanyym/ui';
import {
  ClipboardList,
  Lock,
  MapPin,
  Minus,
  Package,
  Plus,
  RefreshCw,
  RotateCw,
  Truck,
} from 'lucide-react';
import { FieldBottomSheet } from '@/components/hanym/field/bottom-sheet';
import { formatRupiah } from '@/components/hanym/field/currency';

const inboundSchema = z.object({
  bottles: z.record(z.string(), z.coerce.number().int().min(0)),
  deliveryNoteNumber: z.string().min(1, 'Nomor Surat Jalan wajib diisi'),
  notes: z.string().optional(),
});

const opnameSchema = z.object({
  deliveryNoteNumber: z.string().min(1, 'Referensi opname wajib diisi'),
});

function bottleDot(color: BottleColor) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'h-2.5 w-2.5 rounded-full shrink-0',
        {
          Purple: 'bg-bottle-ungu',
          Green: 'bg-bottle-hijau',
          Blue: 'bg-bottle-biru',
        }[color],
      )}
    />
  );
}

function bottleLabel(color: BottleColor) {
  return { Purple: 'Ungu', Green: 'Hijau', Blue: 'Biru' }[color];
}

function orderStatusBadge(status: SalesOrderStatus) {
  return (
    <Badge
      variant={
        status === 'Pending Delivery'
          ? 'warning'
          : status === 'In Transit'
            ? 'blue'
            : 'default'
      }
    >
      {status}
    </Badge>
  );
}

type TabId = 'inbound' | 'dispatch' | 'return' | 'opname';

const TABS: readonly { id: TabId; label: string; icon: React.ElementType }[] = [
  { id: 'inbound', label: 'Inbound', icon: Truck },
  { id: 'dispatch', label: 'Dispatch', icon: Package },
  { id: 'return', label: 'Retur & Void', icon: RotateCw },
  { id: 'opname', label: 'Opname', icon: ClipboardList },
];

export default function GudangPage() {
  const {
    currentRole,
    activeWarehouse,
    activeWarehouseId,
    scopedStock,
    scopedActiveSalesOrders,
    scopedUsers,
    recordInbound,
    dispatchOrder,
    confirmVoidOnDelivery,
    processReturn,
    undoDeliveryAction,
  } = useHanymStore();

  const isOwner = currentRole === 'Owner';

  const couriers = useMemo(
    () => scopedUsers.filter((u) => u.role === 'Kurir' && u.isActive),
    [scopedUsers],
  );

  const [activeTab, setActiveTab] = useState<TabId>('inbound');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Inbound form
  const [inboundQuantities, setInboundQuantities] = useState<Record<BottleColor, number>>({
    Purple: 0,
    Green: 0,
    Blue: 0,
  });
  const [deliveryNote, setDeliveryNote] = useState('');
  const [inboundNotes, setInboundNotes] = useState('');

  // Dispatch form (per order, opened in drawer)
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerOrder, setDrawerOrder] = useState<SalesOrder | null>(null);
  const [bufferQuantities, setBufferQuantities] = useState<Record<BottleColor, number>>({
    Purple: 0,
    Green: 0,
    Blue: 0,
  });
  const [dispatchCourierId, setDispatchCourierId] = useState('');
  const [dispatchNotes, setDispatchNotes] = useState('');

  // Return & Void
  const [returnOrderId, setReturnOrderId] = useState<string | null>(null);
  const [returnCondition, setReturnCondition] = useState<'Good' | 'Damaged'>('Good');
  const [voidOrderId, setVoidOrderId] = useState<string | null>(null);
  const [voidNotes, setVoidNotes] = useState('');

  // Stock Opname
  const [opnameAdjustments, setOpnameAdjustments] = useState<Record<BottleColor, number>>({
    Purple: 0,
    Green: 0,
    Blue: 0,
  });
  const [opnameRef, setOpnameRef] = useState('');

  const pendingDeliveryOrders = useMemo(
    () => scopedActiveSalesOrders.filter((o) => o.status === 'Pending Delivery'),
    [scopedActiveSalesOrders],
  );

  const returnableOrders = useMemo(
    () =>
      scopedActiveSalesOrders.filter(
        (o) => o.status === 'Active' || o.status === 'Overdue',
      ),
    [scopedActiveSalesOrders],
  );

  const voidableOrders = useMemo(
    () =>
      scopedActiveSalesOrders.filter(
        (o) => o.status === 'Pending Delivery' || o.status === 'In Transit',
      ),
    [scopedActiveSalesOrders],
  );

  const undoableOrders = useMemo(
    () => scopedActiveSalesOrders.filter((o) => o.lastDeliverySnapshot),
    [scopedActiveSalesOrders],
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

  const souvenirPct = useMemo(() => {
    const threshold = activeWarehouse?.souvenirUnitThreshold ?? 200;
    if (threshold <= 0) return 0;
    return Math.min(100, Math.round((scopedStock.souvenirDeliveredUnits / threshold) * 100));
  }, [scopedStock, activeWarehouse]);

  const totalBuffer = useMemo(
    () => BOTTLE_COLORS.reduce((sum, c) => sum + scopedStock.inTransitBuffer[c], 0),
    [scopedStock],
  );

  const totalAvailable = useMemo(
    () => BOTTLE_COLORS.reduce((sum, c) => sum + scopedStock.available[c], 0),
    [scopedStock],
  );

  // --- Inbound ---
  const handleInboundChange = useCallback((color: BottleColor, value: number) => {
    setInboundQuantities((prev) => ({ ...prev, [color]: value }));
  }, []);

  const handleInboundSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      setNotice(null);
      const parsed = inboundSchema.safeParse({
        bottles: inboundQuantities,
        deliveryNoteNumber: deliveryNote,
        notes: inboundNotes,
      });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? 'Input inbound tidak valid.');
        return;
      }
      const { bottles, deliveryNoteNumber, notes } = parsed.data;
      const input: RecordInboundInput = {
        warehouseId: activeWarehouseId,
        bottles: {
          Purple: Math.max(0, bottles.Purple ?? 0),
          Green: Math.max(0, bottles.Green ?? 0),
          Blue: Math.max(0, bottles.Blue ?? 0),
        },
        deliveryNoteNumber: deliveryNoteNumber.trim(),
        notes: notes?.trim() || undefined,
      };
      const result = recordInbound(input);
      if (result.ok) {
        setNotice(result.message);
        setInboundQuantities({ Purple: 0, Green: 0, Blue: 0 });
        setDeliveryNote('');
        setInboundNotes('');
      } else {
        setError(result.message);
      }
    },
    [inboundQuantities, deliveryNote, inboundNotes, activeWarehouseId, recordInbound],
  );

  // --- Dispatch ---
  const openDispatchDrawer = useCallback(
    (order: SalesOrder) => {
      setError(null);
      setNotice(null);
      setDrawerOrder(order);
      setBufferQuantities({ Purple: 0, Green: 0, Blue: 0 });
      setDispatchCourierId(couriers[0]?.id ?? '');
      setDispatchNotes('');
      setDrawerOpen(true);
    },
    [couriers],
  );

  const handleDispatchSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      setNotice(null);
      if (!drawerOrder) return;
      const input: DispatchOrderInput = {
        orderId: drawerOrder.id,
        courierId: dispatchCourierId,
        bufferStock: {
          Purple: Math.max(0, bufferQuantities.Purple ?? 0),
          Green: Math.max(0, bufferQuantities.Green ?? 0),
          Blue: Math.max(0, bufferQuantities.Blue ?? 0),
        },
        notes: dispatchNotes.trim() || undefined,
      };
      const result = dispatchOrder(input);
      if (result.ok) {
        setNotice(result.message);
        setDrawerOpen(false);
        setDrawerOrder(null);
      } else {
        setError(result.message);
      }
    },
    [drawerOrder, dispatchCourierId, bufferQuantities, dispatchNotes, dispatchOrder],
  );

  // --- Return ---
  const openReturn = useCallback((orderId: string, condition: 'Good' | 'Damaged' = 'Good') => {
    setError(null);
    setNotice(null);
    setReturnOrderId(orderId);
    setReturnCondition(condition);
  }, []);

  const handleReturnSubmit = useCallback(
    (orderId: string) => {
      setError(null);
      setNotice(null);
      const input: ProcessReturnInput = {
        orderId,
        condition: returnCondition,
        notes: `Retur ${orderId}`,
      };
      const result = processReturn(input);
      if (result.ok) {
        setNotice(result.message);
        setReturnOrderId(null);
      } else {
        setError(result.message);
      }
    },
    [returnCondition, processReturn],
  );

  // --- Void ---
  const openVoid = useCallback((orderId: string) => {
    setError(null);
    setNotice(null);
    setVoidOrderId(orderId);
    setVoidNotes('');
  }, []);

  const handleVoidSubmit = useCallback(
    (orderId: string) => {
      setError(null);
      setNotice(null);
      const result = confirmVoidOnDelivery(orderId, voidNotes.trim() || undefined);
      if (result.ok) {
        setNotice(result.message);
        setVoidOrderId(null);
      } else {
        setError(result.message);
      }
    },
    [voidNotes, confirmVoidOnDelivery],
  );

  // --- Stock Opname ---
  const handleOpnameChange = useCallback((color: BottleColor, value: number) => {
    setOpnameAdjustments((prev) => ({ ...prev, [color]: value }));
  }, []);

  const handleOpnameSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      setNotice(null);
      const parsed = opnameSchema.safeParse({ deliveryNoteNumber: opnameRef });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? 'Referensi opname wajib diisi.');
        return;
      }
      const adjustments = opnameAdjustments;
      const hasAny = BOTTLE_COLORS.some((c) => (adjustments[c] ?? 0) > 0);
      if (!hasAny) {
        setError('Masukkan minimal 1 unit penyesuaian stok.');
        return;
      }
      const bottles: Partial<Record<BottleColor, number>> = {};
      for (const color of BOTTLE_COLORS) {
        const v = Math.max(0, adjustments[color] ?? 0);
        if (v > 0) bottles[color] = v;
      }
      const input: RecordInboundInput = {
        warehouseId: activeWarehouseId,
        bottles: bottles as Record<BottleColor, number>,
        deliveryNoteNumber: parsed.data.deliveryNoteNumber.trim(),
        notes: 'Penyesuaian stok opname',
      };
      const result = recordInbound(input);
      if (result.ok) {
        setNotice(result.message);
        setOpnameAdjustments({ Purple: 0, Green: 0, Blue: 0 });
        setOpnameRef('');
      } else {
        setError(result.message);
      }
    },
    [opnameRef, opnameAdjustments, activeWarehouseId, recordInbound],
  );

  const tabContent = (
    <>
      {/* 1. Inbound */}
      {activeTab === 'inbound' && (
        <section
          id="gudang-panel-inbound"
          role="tabpanel"
          aria-labelledby="gudang-tab-inbound"
          className="space-y-4"
        >
          <div className="flex items-center gap-2">
            <Truck className="h-4 w-4 text-ink shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-bold text-ink">Inbound Stok</h2>
          </div>
          <p className="text-xs text-ink-muted">
            Catat masuknya botol dari pusat dengan nomor Surat Jalan.
          </p>
          <form onSubmit={handleInboundSubmit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              {BOTTLE_COLORS.map((color) => (
                <div key={color} className="space-y-1.5">
                  <label
                    htmlFor={`gudang-inbound-qty-${color}`}
                    className="flex items-center gap-1.5 text-label"
                  >
                    {bottleDot(color)}
                    <span>{bottleLabel(color)}</span>
                  </label>
                  <input
                    id={`gudang-inbound-qty-${color}`}
                    type="number"
                    min="0"
                    value={inboundQuantities[color]}
                    onChange={(e) =>
                      handleInboundChange(color, Number(e.target.value) || 0)
                    }
                    className="field"
                  />
                </div>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="gudang-delivery-note" className="text-label block">
                  Nomor Surat Jalan
                </label>
                <input
                  id="gudang-delivery-note"
                  required
                  value={deliveryNote}
                  onChange={(e) => setDeliveryNote(e.target.value)}
                  placeholder="SJ-IN-..."
                  className="field"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="gudang-inbound-notes" className="text-label block">
                  Catatan (opsional)
                </label>
                <input
                  id="gudang-inbound-notes"
                  value={inboundNotes}
                  onChange={(e) => setInboundNotes(e.target.value)}
                  placeholder="Keterangan inbound"
                  className="field"
                />
              </div>
            </div>
            <Button type="submit" className="min-h-[44px] w-full">
              <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Catat Inbound</span>
            </Button>
            <div className="text-xs text-ink-muted">
              Total tersedia saat ini: <strong className="text-ink">{totalAvailable} unit</strong>{' '}
              · Buffer transit: <strong className="text-ink">{totalBuffer} unit</strong>
            </div>
          </form>
        </section>
      )}

      {/* 2. Dispatch & Buffer Stock */}
      {activeTab === 'dispatch' && (
        <section
          id="gudang-panel-dispatch"
          role="tabpanel"
          aria-labelledby="gudang-tab-dispatch"
          className="space-y-4"
        >
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-ink shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-bold text-ink">Dispatch &amp; Buffer Stok</h2>
          </div>
          <p className="text-xs text-ink-muted">
            Pilih SP yang menunggu pengiriman, atur buffer kurir, lalu dispatch.
          </p>
          {pendingDeliveryOrders.length === 0 ? (
            <div className="rounded-2xl border border-line bg-paper/60 p-6 text-center text-sm font-medium text-ink-muted">
              Tidak ada SP yang menunggu dispatch (Pending Delivery).
            </div>
          ) : (
            <div className="space-y-3">
              {pendingDeliveryOrders.map((order) => (
                <button
                  type="button"
                  key={order.id}
                  onClick={() => openDispatchDrawer(order)}
                  className="w-full text-left min-h-[44px] rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau"
                >
                  <Card className="w-full bg-white border border-line shadow-card">
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs mb-1">
                            <span className="font-mono text-xs font-bold text-ink">
                              {order.spNumber}
                            </span>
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
                      <div className="mt-3 pt-2 border-t border-line/70 text-xs">
                        {order.courierId ? (
                          <span className="text-emerald-800 font-semibold">Kurir ditugaskan</span>
                        ) : (
                          <span className="text-rose-700 font-semibold">Belum ada kurir</span>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </button>
              ))}
            </div>
          )}
          {drawerOpen && drawerOrder && (
            <FieldBottomSheet
              open={drawerOpen}
              onClose={() => setDrawerOpen(false)}
              title={`Dispatch: ${drawerOrder.spNumber}`}
            >
              <form onSubmit={handleDispatchSubmit} className="space-y-4">
                <div className="bg-paper/60 rounded-xl p-3 space-y-1 text-xs">
                  <div className="font-semibold text-ink">
                    Pelanggan: {drawerOrder.customerName}
                  </div>
                  <div className="text-ink-muted">
                    Item: {drawerOrder.totalUnits} unit · {drawerOrder.paymentScheme}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="gudang-dispatch-courier" className="text-label block">
                    Kurir Pengantar
                  </label>
                  <select
                    id="gudang-dispatch-courier"
                    required
                    value={dispatchCourierId}
                    onChange={(e) => setDispatchCourierId(e.target.value)}
                    className="field"
                  >
                    <option value="">Pilih kurir</option>
                    {couriers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName} (@{c.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <span className="text-label block">Buffer Stok Kurir (per warna)</span>
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    {BOTTLE_COLORS.map((color) => (
                      <div key={color} className="space-y-1">
                        <label
                          htmlFor={`gudang-dispatch-buffer-${color}`}
                          className="flex items-center gap-1.5 text-label"
                        >
                          {bottleDot(color)}
                          <span>{bottleLabel(color)}</span>
                        </label>
                        <input
                          id={`gudang-dispatch-buffer-${color}`}
                          type="number"
                          min="0"
                          value={bufferQuantities[color]}
                          onChange={(e) =>
                            setBufferQuantities((prev) => ({
                              ...prev,
                              [color]: Number(e.target.value) || 0,
                            }))
                          }
                          className="field text-center"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="gudang-dispatch-notes" className="text-label block">
                    Catatan (opsional)
                  </label>
                  <input
                    id="gudang-dispatch-notes"
                    value={dispatchNotes}
                    onChange={(e) => setDispatchNotes(e.target.value)}
                    className="field"
                  />
                </div>

                <div className="pt-2 flex items-end gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setDrawerOpen(false)}
                    className="min-h-[44px] flex-1"
                  >
                    Batal
                  </Button>
                  <Button type="submit" className="min-h-[44px] flex-1">
                    <Truck className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Dispatch</span>
                  </Button>
                </div>
              </form>
            </FieldBottomSheet>
          )}
        </section>
      )}

      {/* 3. Return & Void */}
      {activeTab === 'return' && (
        <section
          id="gudang-panel-return"
          role="tabpanel"
          aria-labelledby="gudang-tab-return"
          className="space-y-5"
        >
          <div className="flex items-center gap-2">
            <RotateCw className="h-4 w-4 text-ink shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-bold text-ink">Retur &amp; Void on Delivery</h2>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-label">Retur Tengah Tenor (Active / Overdue)</h3>
            <p className="text-xs text-ink-muted">
              Kondisi layak jual kembali ke stok, atau rusak masuk karantina. Angsuran masuk
              hangus; Auto Clawback memotong Value Kotor.
            </p>
            {returnableOrders.length === 0 ? (
              <div className="rounded-2xl border border-line bg-paper/60 p-6 text-center text-sm font-medium text-ink-muted">
                Tidak ada SP yang dapat diretur.
              </div>
            ) : (
              <div className="space-y-2.5">
                {returnableOrders.map((order) => {
                  const autoClawback = Math.max(0, order.totalValue - order.paidAmount);
                  return (
                    <Card key={order.id} className="bg-white border border-line shadow-card">
                      <CardContent className="p-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 text-xs mb-1">
                              <span className="font-mono font-bold text-ink">
                                {order.spNumber}
                              </span>
                              {orderStatusBadge(order.status)}
                            </div>
                            <div className="text-sm font-bold text-ink truncate">
                              {order.customerName}
                            </div>
                            <div className="mt-1 text-xs text-ink-muted">
                              {order.totalUnits} unit · {order.paymentScheme}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-xs font-mono font-bold text-rose-700 tabular">
                              Clawback {formatRupiah(autoClawback)}
                            </div>
                          </div>
                        </div>
                        <div className="mt-3 grid gap-2 sm:grid-cols-2">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => openReturn(order.id, 'Good')}
                            className="min-h-[44px] w-full border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                          >
                            <RotateCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Retur Good</span>
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => openReturn(order.id, 'Damaged')}
                            className="min-h-[44px] w-full border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100"
                          >
                            <span>Retur Damaged</span>
                          </Button>
                        </div>
                        {returnOrderId === order.id && (
                          <div className="mt-3 pt-3 border-t border-line space-y-2.5">
                            <div className="space-y-1.5">
                              <span className="text-label block">Kondisi Retur</span>
                              <div className="flex flex-col sm:flex-row gap-2 sm:gap-4">
                                <label className="min-h-[44px] inline-flex items-center gap-2 cursor-pointer">
                                  <input
                                    type="radio"
                                    name={`retcond-${order.id}`}
                                    value="Good"
                                    checked={returnCondition === 'Good'}
                                    onChange={() => setReturnCondition('Good')}
                                    className="h-4 w-4 accent-bottle-hijau shrink-0"
                                  />
                                  <span className="text-sm text-ink font-medium">
                                    Good (kembali ke stok)
                                  </span>
                                </label>
                                <label className="min-h-[44px] inline-flex items-center gap-2 cursor-pointer">
                                  <input
                                    type="radio"
                                    name={`retcond-${order.id}`}
                                    value="Damaged"
                                    checked={returnCondition === 'Damaged'}
                                    onChange={() => setReturnCondition('Damaged')}
                                    className="h-4 w-4 accent-bottle-hijau shrink-0"
                                  />
                                  <span className="text-sm text-ink font-medium">
                                    Damaged (karantina)
                                  </span>
                                </label>
                              </div>
                            </div>
                            <div className="flex items-end gap-2">
                              <Button
                                type="button"
                                variant="secondary"
                                onClick={() => setReturnOrderId(null)}
                                className="min-h-[44px] flex-1"
                              >
                                Batal
                              </Button>
                              <Button
                                type="button"
                                onClick={() => handleReturnSubmit(order.id)}
                                className="min-h-[44px] flex-1"
                              >
                                Proses Retur
                              </Button>
                            </div>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-2.5 pt-2 border-t border-line">
            <h3 className="text-label">Void on Delivery (Sebelum Serah Terima)</h3>
            <p className="text-xs text-ink-muted">
              Batal pengiriman sebelum serah terima. Stok kembali utuh, potongan gaji Rp0.
            </p>
            {voidableOrders.length === 0 ? (
              <div className="rounded-2xl border border-line bg-paper/60 p-6 text-center text-sm font-medium text-ink-muted">
                Tidak ada SP yang dapat di-void.
              </div>
            ) : (
              <div className="space-y-2.5">
                {voidableOrders.map((order) => (
                  <Card key={order.id} className="bg-white border border-line shadow-card">
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs mb-1">
                            <span className="font-mono font-bold text-ink">
                              {order.spNumber}
                            </span>
                            {orderStatusBadge(order.status)}
                          </div>
                          <div className="text-sm font-bold text-ink truncate">
                            {order.customerName}
                          </div>
                          <div className="mt-1 text-xs text-ink-muted">
                            {order.totalUnits} unit
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-mono font-bold text-ink tabular">
                            {formatRupiah(order.totalValue)}
                          </div>
                        </div>
                      </div>
                      <div className="mt-3">
                        {voidOrderId === order.id ? (
                          <div className="flex flex-col gap-2.5 w-full">
                            <div className="space-y-1">
                              <label
                                htmlFor={`gudang-void-notes-${order.id}`}
                                className="text-label block"
                              >
                                Alasan Void
                              </label>
                              <input
                                id={`gudang-void-notes-${order.id}`}
                                value={voidNotes}
                                onChange={(e) => setVoidNotes(e.target.value)}
                                placeholder="Alasan pembatalan"
                                className="field"
                              />
                            </div>
                            <div className="flex items-end gap-2">
                              <Button
                                type="button"
                                variant="secondary"
                                onClick={() => setVoidOrderId(null)}
                                className="min-h-[44px] flex-1"
                              >
                                Batal
                              </Button>
                              <Button
                                type="button"
                                onClick={() => handleVoidSubmit(order.id)}
                                className="min-h-[44px] flex-1"
                                variant="danger"
                              >
                                Void on Delivery
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => openVoid(order.id)}
                            className="min-h-[44px] w-full border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100"
                          >
                            <span>Void on Delivery</span>
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2.5 pt-2 border-t border-line">
            <h3 className="text-label">Undo Aksi Pengiriman Terakhir</h3>
            <p className="text-xs text-ink-muted">
              Batalkan aksi terakhir (Dispatch / ConfirmDelivered / VoidOnDelivery) dan kembalikan
              stok serta status SP seperti sebelumnya.
            </p>
            {undoableOrders.length === 0 ? (
              <div className="rounded-2xl border border-line bg-paper/60 p-6 text-center text-sm font-medium text-ink-muted">
                Tidak ada aksi pengiriman terakhir yang dapat dibatalkan.
              </div>
            ) : (
              <div className="space-y-2.5">
                {undoableOrders.map((order) => {
                  const snap = order.lastDeliverySnapshot!;
                  return (
                    <Card key={order.id} className="bg-white border border-line shadow-card">
                      <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs mb-1">
                            <span className="font-mono font-bold text-ink">
                              {order.spNumber}
                            </span>
                            {orderStatusBadge(order.status)}
                          </div>
                          <div className="text-sm font-bold text-ink truncate">
                            {order.customerName}
                          </div>
                          <div className="mt-1 text-xs text-ink-muted">
                            Aksi: {snap.actionType} · Disimpan{' '}
                            {new Date(snap.recordedAt).toLocaleString('id-ID', {
                              day: 'numeric',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => handleUndo(order.id)}
                          className="min-h-[44px] w-full sm:w-auto shrink-0"
                        >
                          <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Undo {snap.actionType}</span>
                        </Button>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 4. Stock Opname */}
      {activeTab === 'opname' && (
        <section
          id="gudang-panel-opname"
          role="tabpanel"
          aria-labelledby="gudang-tab-opname"
          className="space-y-4"
        >
          <div className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-ink shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-bold text-ink">Stock Opname</h2>
          </div>
          <p className="text-xs text-ink-muted">
            Sesuaikan stok fisik per warna dengan stepper, lalu catat penyesuaian sebagai inbound
            opname.
          </p>
          <form onSubmit={handleOpnameSubmit} className="space-y-4">
            <div className="space-y-3">
              {BOTTLE_COLORS.map((color) => (
                <div
                  key={color}
                  className="bg-paper/50 rounded-xl p-3.5 border border-line"
                >
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-2">
                      {bottleDot(color)}
                      <span className="font-bold text-ink">{bottleLabel(color)}</span>
                    </div>
                    <span className="text-xs font-mono font-semibold text-ink-muted tabular">
                      Tersedia: {scopedStock.available[color]}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() =>
                        handleOpnameChange(
                          color,
                          Math.max(0, (opnameAdjustments[color] ?? 0) - 1),
                        )
                      }
                      className="min-h-[44px] min-w-[44px] px-0"
                      aria-label={`Kurangi ${bottleLabel(color)}`}
                    >
                      <Minus className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <span className="w-16 text-center font-mono text-sm font-bold text-ink tabular border-b border-line-strong pb-0.5">
                      +{opnameAdjustments[color] ?? 0}
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() =>
                        handleOpnameChange(color, (opnameAdjustments[color] ?? 0) + 1)
                      }
                      className="min-h-[44px] min-w-[44px] px-0"
                      aria-label={`Tambah ${bottleLabel(color)}`}
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
            <div className="space-y-1.5">
              <label htmlFor="gudang-opname-ref" className="text-label block">
                Referensi Opname (mis. OPNAME-20261210)
              </label>
              <input
                id="gudang-opname-ref"
                required
                value={opnameRef}
                onChange={(e) => setOpnameRef(e.target.value)}
                placeholder="OPNAME-..."
                className="field"
              />
            </div>
            <Button type="submit" className="min-h-[44px] w-full">
              <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Simpan Penyesuaian Stok</span>
            </Button>
          </form>
        </section>
      )}
    </>
  );

  return (
    <div className="min-h-[calc(100vh-72px)] space-y-5 fade-in">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-heading">Gudang &amp; Stok</h1>
          <p className="mt-1 max-w-2xl text-xs sm:text-sm text-ink-muted">
            Stok real-time tiga warna, siklus suvenir 200 unit, dan alur logistik gudang (inbound /
            dispatch / retur / opname).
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

      {/* 3 kartu stok real-time */}
      <div className="grid gap-3 grid-cols-1 sm:grid-cols-3">
        {BOTTLE_COLORS.map((color) => (
          <Card
            key={color}
            className="bg-white border border-line shadow-card flex flex-col items-center justify-center gap-1.5 p-4 min-h-[96px]"
          >
            <div className="flex items-center gap-2">
              {bottleDot(color)}
              <span className="font-bold text-ink">{bottleLabel(color)}</span>
            </div>
            <div className="font-bold text-2xl tabular text-ink">
              {scopedStock.available[color]}
            </div>
            <div className="text-xs text-ink-muted">unit tersedia</div>
            {scopedStock.inTransitBuffer[color] > 0 && (
              <div className="mt-1 text-xs text-amber-800 font-semibold">
                Buffer dalam transit: {scopedStock.inTransitBuffer[color]}
              </div>
            )}
            {scopedStock.quarantineDamaged[color] > 0 && (
              <div className="mt-0.5 text-xs text-rose-700 font-semibold">
                Karantina rusak: {scopedStock.quarantineDamaged[color]}
              </div>
            )}
          </Card>
        ))}
      </div>

      {/* Progress bar Souvenir Cycle (200 unit) */}
      <Card className="bg-white border border-line shadow-card">
        <CardContent className="p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div>
              <div className="text-label">Siklus Suvenir</div>
              <div className="text-sm font-bold text-ink mt-0.5">
                {scopedStock.souvenirDeliveredUnits} /{' '}
                {activeWarehouse?.souvenirUnitThreshold ?? 200} unit terkirim
              </div>
            </div>
            <Badge variant="default">Siklus ke-{scopedStock.souvenirCyclesCompleted}</Badge>
          </div>
          <div className="w-full bg-paper-deep rounded-full h-3 overflow-hidden border border-line">
            <div
              className="h-full bg-bottle-hijau rounded-full transition-all duration-500"
              style={{ width: `${souvenirPct}%` }}
            />
          </div>
          <div className="mt-1.5 flex justify-between text-xs text-ink-muted font-medium">
            <span>Progress siklus</span>
            <span className="tabular">{souvenirPct}%</span>
          </div>
          {souvenirPct >= 100 && (
            <div className="mt-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
              Siklus suvenir tercapai — siapkan paket suvenir gudang.
            </div>
          )}
        </CardContent>
      </Card>

      {/* Stok hanya dapat diubah oleh Gudang. Owner melihat stok view only di atas. */}
      {isOwner ? (
        <div className="rounded-2xl border border-line bg-paper/60 p-6 text-center">
          <Lock className="h-5 w-5 text-ink-muted mx-auto mb-2" aria-hidden="true" />
          <p className="text-sm font-bold text-ink">Stok Gudang — View Only (Owner)</p>
          <p className="mt-1 text-xs text-ink-muted">
            Owner tidak dapat inbound, dispatch, retur, atau opname stok.
          </p>
        </div>
      ) : (
        <div className="border border-line rounded-2xl bg-white shadow-card overflow-hidden">
          <div
            role="tablist"
            aria-label="Operasi logistik gudang"
            className="grid grid-cols-2 sm:grid-cols-4 border-b border-line bg-paper/40"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`gudang-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={`gudang-panel-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    'flex flex-col items-center justify-center gap-1 px-2 py-3 text-xs font-semibold transition min-h-[52px] border-b-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-bottle-hijau',
                    active
                      ? 'text-bottle-hijau border-b-bottle-hijau bg-emerald-50/70'
                      : 'text-ink-muted border-b-transparent hover:text-ink hover:bg-paper',
                  )}
                >
                  <Icon
                    className={cn('h-4 w-4 shrink-0', active ? 'text-bottle-hijau' : 'text-ink-muted')}
                    aria-hidden="true"
                  />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="p-4 sm:p-5 space-y-4">{tabContent}</div>
        </div>
      )}
    </div>
  );
}
