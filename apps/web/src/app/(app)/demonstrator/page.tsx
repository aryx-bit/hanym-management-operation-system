'use client';

import React, { useCallback, useMemo, useState } from 'react';
import { useHanymStore } from '@/store/hanym-store';
import {
  BOTTLE_COLORS,
  type BottleColor,
  type CreateSalesOrderInput,
  type CreateSalesOrderLineInput,
  type DemoSlot,
  type PaymentScheme,
} from '@/types/hanym';
import { z } from 'zod';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, cn } from '@hanyym/ui';
import { Calendar, CreditCard, Lock, MapPin, Minus, Plus, Share2, X } from 'lucide-react';
import { FieldBottomSheet } from '@/components/hanym/field/bottom-sheet';
import { formatRupiah, formatTime } from '@/components/hanym/field/currency';

const orderSchema = z.object({
  customerName: z.string().min(1, 'Nama pelanggan wajib diisi'),
  customerPhone: z.string().min(1, 'Telepon pelanggan wajib diisi'),
  customerAddress: z.string().min(1, 'Alamat pelanggan wajib diisi'),
  kelurahan: z.string().min(1, 'Kelurahan wajib diisi'),
  kecamatan: z.string().min(1, 'Kecamatan wajib diisi'),
  coordinatorName: z.string().optional(),
  paymentScheme: z.enum(['Cash', 'Cash Tempo', 'Installment 10M']),
  ro: z.boolean().default(false),
  kordFee: z.coerce.number().int().min(0, 'Fee Kord harus angka bulat >= 0'),
  notes: z.string().optional(),
});

function slotStatusBadge(status: string) {
  return (
    <Badge
      variant={status === 'Open' ? 'success' : status === 'Claimed' ? 'warning' : 'default'}
    >
      {status}
    </Badge>
  );
}

function parseCoords(sharelockUrl: string): { lat: number; lng: number } | null {
  try {
    const m = sharelockUrl.match(/[?&]q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    if (!m) return null;
    return { lat: Number(m[1]), lng: Number(m[2]) };
  } catch {
    return null;
  }
}

export default function DemonstratorPage() {
  const {
    currentUser,
    currentRole,
    activeWarehouseId,
    scopedActiveDemoSlots,
    claimSlot,
    cancelClaim,
    createSalesOrder,
  } = useHanymStore();

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [mapSelectedSlotId, setMapSelectedSlotId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerSlot, setDrawerSlot] = useState<DemoSlot | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const allCoords = useMemo(
    () =>
      scopedActiveDemoSlots
        .map((s) => parseCoords(s.sharelockUrl))
        .filter((c): c is { lat: number; lng: number } => c !== null),
    [scopedActiveDemoSlots],
  );

  const bounds = useMemo(() => {
    if (allCoords.length === 0) return null;
    const lats = allCoords.map((c) => c.lat);
    const lngs = allCoords.map((c) => c.lng);
    const padLat = (Math.max(...lats) - Math.min(...lats)) * 0.15 + 0.005;
    const padLng = (Math.max(...lngs) - Math.min(...lngs)) * 0.15 + 0.005;
    return {
      minLat: Math.min(...lats) - padLat,
      maxLat: Math.max(...lats) + padLat,
      minLng: Math.min(...lngs) - padLng,
      maxLng: Math.max(...lngs) + padLng,
    };
  }, [allCoords]);

  const pinPosition = useCallback(
    (slot: DemoSlot): { x: number; y: number } | null => {
      const c = parseCoords(slot.sharelockUrl);
      if (!c || !bounds) return null;
      const x = ((c.lng - bounds.minLng) / (bounds.maxLng - bounds.minLng)) * 100;
      const y = ((bounds.maxLat - c.lat) / (bounds.maxLat - bounds.minLat)) * 100;
      return { x, y };
    },
    [bounds],
  );

  const openCountByDate = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of scopedActiveDemoSlots) {
      counts.set(s.demoDate, (counts.get(s.demoDate) ?? 0) + 1);
    }
    return counts;
  }, [scopedActiveDemoSlots]);

  const dates = useMemo(() => {
    const set = new Set(scopedActiveDemoSlots.map((s) => s.demoDate));
    return [...set].sort();
  }, [scopedActiveDemoSlots]);

  const filteredSlots = useMemo(() => {
    return scopedActiveDemoSlots.filter((s) => {
      if (selectedDate && s.demoDate !== selectedDate) return false;
      if (mapSelectedSlotId && s.id !== mapSelectedSlotId) return false;
      return true;
    });
  }, [scopedActiveDemoSlots, selectedDate, mapSelectedSlotId]);

  const [orderOpen, setOrderOpen] = useState(false);
  const [orderSlot, setOrderSlot] = useState<DemoSlot | null>(null);

  const [form, setForm] = useState<z.infer<typeof orderSchema>>({
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    kelurahan: '',
    kecamatan: '',
    coordinatorName: '',
    paymentScheme: 'Cash',
    ro: false,
    kordFee: 0,
    notes: '',
  });

  const [items, setItems] = useState<{ color: BottleColor; quantity: number; unitPrice: number }[]>(
    [{ color: 'Purple', quantity: 1, unitPrice: 140_000 }],
  );

  const colorLabel: Record<BottleColor, string> = {
    Purple: 'Ungu',
    Green: 'Hijau',
    Blue: 'Biru',
  };

  const openOrderDrawer = useCallback((slot: DemoSlot) => {
    setError(null);
    setNotice(null);
    setOrderSlot(slot);
    setOrderOpen(true);
  }, []);

  const closeOrderDrawer = useCallback(() => {
    setOrderOpen(false);
    setOrderSlot(null);
  }, []);

  const addLine = useCallback(() => {
    setItems((prev) => [...prev, { color: 'Purple', quantity: 1, unitPrice: 140_000 }]);
  }, []);

  const removeLine = useCallback(
    (index: number) => {
      if (items.length <= 1) return;
      setItems((prev) => prev.filter((_, i) => i !== index));
    },
    [items.length],
  );

  const updateLine = useCallback(
    (
      index: number,
      field: keyof { color: BottleColor; quantity: number; unitPrice: number },
      value: BottleColor | number,
    ) => {
      setItems((prev) => {
        const next = [...prev];
        next[index] = {
          ...next[index],
          [field]: value,
        } as { color: BottleColor; quantity: number; unitPrice: number };
        return next;
      });
    },
    [],
  );

  const handleOrderSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      setNotice(null);

      const parsed = orderSchema.safeParse(form);
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? 'Input pesanan tidak valid.');
        return;
      }

      if (!orderSlot) {
        setError('Slot demo tidak ditemukan.');
        return;
      }

      const values = parsed.data;
      const lineInputs: CreateSalesOrderLineInput[] = items.map((it) => ({
        color: it.color,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
      }));

      const orderNotes =
        [
          values.notes?.trim(),
          values.ro ? 'RO: ya' : undefined,
          values.kordFee > 0 ? `Fee Kord: ${formatRupiah(values.kordFee)}` : undefined,
        ]
          .filter(Boolean)
          .join(' | ') || undefined;

      const input: CreateSalesOrderInput = {
        warehouseId: activeWarehouseId,
        slotId: orderSlot.id,
        boxerId: orderSlot.boxerId,
        demonstratorId: currentUser.id,
        customerName: values.customerName.trim(),
        customerPhone: values.customerPhone.trim(),
        customerAddress: values.customerAddress.trim(),
        kelurahan: values.kelurahan.trim(),
        kecamatan: values.kecamatan.trim(),
        coordinatorName: values.coordinatorName?.trim() || undefined,
        paymentScheme: values.paymentScheme,
        pjtADate: orderSlot.demoDate,
        items: lineInputs,
        notes: orderNotes,
      };

      const result = createSalesOrder(input);
      if (result.ok) {
        setNotice(result.message);
        closeOrderDrawer();
        setDrawerOpen(false);
      } else {
        setError(result.message);
      }
    },
    [
      form,
      items,
      orderSlot,
      activeWarehouseId,
      currentUser.id,
      createSalesOrder,
      closeOrderDrawer,
    ],
  );

  const handleClaim = useCallback(
    (slotId: string) => {
      setError(null);
      setNotice(null);
      const result = claimSlot(slotId);
      if (result.ok) {
        setNotice(result.message);
        setDrawerOpen(false);
      } else {
        setError(result.message);
      }
    },
    [claimSlot],
  );

  const handleCancelClaim = useCallback(
    (slotId: string) => {
      setError(null);
      setNotice(null);
      const result = cancelClaim(slotId);
      if (result.ok) {
        setNotice(result.message);
        setDrawerOpen(false);
      } else {
        setError(result.message);
      }
    },
    [cancelClaim],
  );

  return (
    <div className="min-h-[calc(100vh-72px)] space-y-5 fade-in">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-heading">Demo &amp; Pemesanan</h1>
          <p className="mt-1 max-w-2xl text-xs sm:text-sm text-ink-muted">
            Pilih tanggal dari kalender atau pin di peta. Klaim slot demo, lalu buat surat pesanan
            pembeli tanpa KTP dan tanpa approval.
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
          id="demonstrator-error-msg"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800"
          role="alert"
        >
          {error}
        </div>
      )}

      {/* 1. Grid tanggal kalender */}
      <Card className="bg-white border border-line shadow-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Calendar className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Kalender Tanggal (Slot Open)</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4">
          <div className="flex gap-2.5 overflow-x-auto pb-1">
            {dates.map((date) => {
              const openCount = openCountByDate.get(date) ?? 0;
              const active = selectedDate === date;
              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => setSelectedDate(active ? null : date)}
                  aria-pressed={active}
                  className={cn(
                    'shrink-0 min-h-[44px] flex flex-col items-center gap-1 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition min-w-[96px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau',
                    active
                      ? 'border-bottle-hijau bg-emerald-50 text-emerald-900 shadow-sm'
                      : 'border-line bg-white text-ink hover:bg-paper',
                  )}
                >
                  <div className="font-bold text-ink">
                    {new Date(`${date}T00:00:00`).toLocaleDateString('id-ID', {
                      weekday: 'short',
                      day: 'numeric',
                    })}
                  </div>
                  <Badge variant="success">{openCount} Open</Badge>
                </button>
              );
            })}
            {dates.length === 0 && (
              <span className="text-xs font-medium text-ink-muted">
                Tidak ada jadwal demo aktif.
              </span>
            )}
          </div>
          <p className="mt-2.5 text-xs text-ink-muted">
            Klik tanggal untuk menyaring daftar slot. Tombol X di peta mengembalikan semua kartu.
          </p>
        </CardContent>
      </Card>

      {/* 2. Peta interaktif */}
      <Card className="bg-white border border-line shadow-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Peta Lokasi Demo</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-3 sm:p-4 space-y-2.5">
          <div className="relative w-full aspect-[4/3] rounded-xl border border-line bg-paper/70 overflow-hidden">
            {scopedActiveDemoSlots.map((slot) => {
              const pos = pinPosition(slot);
              const c = parseCoords(slot.sharelockUrl);
              if (!pos || !c) return null;
              const isClaimed = slot.status === 'Claimed';
              const activePin = mapSelectedSlotId === slot.id;
              return (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => {
                    setMapSelectedSlotId(slot.id);
                    setSelectedDate(slot.demoDate);
                  }}
                  style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                  className={cn(
                    'absolute -translate-x-1/2 -translate-y-1/2',
                    'flex items-center justify-center min-h-[44px] min-w-[44px] rounded-full',
                    'pointer-events-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau',
                    activePin ? 'z-20' : 'z-10',
                  )}
                  title={`${slot.locationName} — ${slot.status}`}
                  aria-label={`Pin ${slot.locationName} (${slot.status})`}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'block h-4 w-4 rounded-full border-2 border-white shadow-md transition-transform',
                      activePin ? 'scale-125' : 'scale-100',
                      isClaimed
                        ? 'bg-amber-400 border-amber-700 opacity-80'
                        : 'bg-emerald-500 border-emerald-800',
                    )}
                  />
                </button>
              );
            })}
            {mapSelectedSlotId && (
              <button
                type="button"
                onClick={() => setMapSelectedSlotId(null)}
                className="absolute top-3 right-3 z-30 min-h-[44px] min-w-[44px] rounded-full border border-line-strong bg-white text-ink flex items-center justify-center shadow-card hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau"
                aria-label="Kembalikan semua kartu"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </div>
          {bounds && scopedActiveDemoSlots.length > 0 && (
            <p className="text-xs text-ink-muted text-center">
              {scopedActiveDemoSlots.filter((s) => parseCoords(s.sharelockUrl)).length} pin lokasi ·{' '}
              <span className={mapSelectedSlotId ? 'text-emerald-800 font-semibold' : 'text-ink-muted'}>
                {mapSelectedSlotId ? '1 pin dipilih' : 'Pin hijau = Open · Pin kuning = Claimed'}
              </span>
            </p>
          )}
        </CardContent>
      </Card>

      {/* 3. Daftar kartu slot */}
      <div className="space-y-3">
        {filteredSlots.length === 0 ? (
          <div className="rounded-2xl border border-line bg-paper/60 p-8 text-center text-sm font-medium text-ink-muted">
            Tidak ada slot demo aktif yang cocok dengan filter.
          </div>
        ) : (
          filteredSlots.map((slot) => (
            <button
              type="button"
              key={slot.id}
              onClick={() => {
                setDrawerSlot(slot);
                setDrawerOpen(true);
              }}
              className="w-full text-left min-h-[44px] rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau"
            >
              <Card
                className={cn(
                  'w-full border shadow-card',
                  slot.status === 'Claimed'
                    ? 'bg-amber-50/40 border-amber-200'
                    : 'bg-white border-line',
                )}
              >
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 text-xs text-ink-muted mb-1">
                        <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="font-bold text-ink leading-none tabular">
                          {formatTime(slot.demoStartTime)} – {formatTime(slot.demoEndTime)}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-ink truncate">{slot.locationName}</div>
                      <div className="mt-1 text-xs text-ink-muted truncate">{slot.address}</div>
                      <div className="mt-1.5 text-xs text-ink-muted">
                        PIC: <span className="font-medium text-ink">{slot.picName}</span>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      {slotStatusBadge(slot.status)}
                      <Badge
                        variant={slot.visibility === 'Public' ? 'blue' : 'purple'}
                        className="whitespace-nowrap"
                      >
                        {slot.visibility}
                      </Badge>
                    </div>
                  </div>
                  <div className="mt-3 pt-2 border-t border-line/70 flex items-center gap-1.5 text-xs text-ink-muted">
                    <Share2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate text-[11px]">
                      {slot.sharelockUrl.replace('https://maps.google.com/?q=', '')}
                    </span>
                  </div>
                </CardContent>
              </Card>
            </button>
          ))
        )}
      </div>

      {/* Detail drawer */}
      <FieldBottomSheet
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={drawerSlot ? `Detail: ${drawerSlot.locationName}` : 'Detail Slot'}
      >
        {drawerSlot && (
          <div className="space-y-4">
            <div className="grid gap-2.5 sm:grid-cols-2 text-sm">
              <div className="bg-paper/60 rounded-xl p-3">
                <div className="text-label">Tanggal</div>
                <div className="mt-0.5 font-semibold text-ink">{drawerSlot.demoDate}</div>
              </div>
              <div className="bg-paper/60 rounded-xl p-3">
                <div className="text-label">Waktu</div>
                <div className="mt-0.5 font-semibold text-ink">
                  {formatTime(drawerSlot.demoStartTime)} – {formatTime(drawerSlot.demoEndTime)}
                </div>
              </div>
              <div className="bg-paper/60 rounded-xl p-3">
                <div className="text-label mb-1">Status</div>
                {slotStatusBadge(drawerSlot.status)}
              </div>
              <div className="bg-paper/60 rounded-xl p-3">
                <div className="text-label">Visibilitas</div>
                <span className="mt-0.5 block font-semibold text-ink">
                  {drawerSlot.visibility}
                </span>
              </div>
            </div>

            <div className="bg-paper/60 rounded-xl p-3 space-y-1">
              <div className="text-label">Alamat &amp; PIC</div>
              <div className="text-sm font-medium text-ink">{drawerSlot.address}</div>
              <div className="text-xs text-ink-muted">
                PIC: {drawerSlot.picName} · {drawerSlot.picPhone}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink">
                Sharelock:{' '}
                <a
                  href={drawerSlot.sharelockUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-bottle-hijau underline underline-offset-2"
                >
                  Buka di Google Maps
                </a>
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  window.open(drawerSlot.sharelockUrl, '_blank', 'noopener,noreferrer');
                }}
                className="min-h-[44px]"
              >
                <Share2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Buka GMaps</span>
              </Button>
            </div>

            {currentRole === 'Demonstrator' && (
              <div className="space-y-2 border-t border-line pt-3">
                <p className="text-label block">Klaim Slot</p>
                {drawerSlot.status === 'Open' && !drawerSlot.claimedBy && (
                  <Button
                    type="button"
                    onClick={() => handleClaim(drawerSlot.id)}
                    variant="secondary"
                    className="min-h-[44px] w-full"
                  >
                    <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Klaim Slot</span>
                  </Button>
                )}
                {drawerSlot.status === 'Claimed' && drawerSlot.claimedBy === currentUser.id && (
                  <Button
                    type="button"
                    onClick={() => handleCancelClaim(drawerSlot.id)}
                    variant="secondary"
                    className="min-h-[44px] w-full"
                  >
                    <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Batal Klaim (maks H-2 jam sebelum demo)</span>
                  </Button>
                )}
                <p className="text-xs text-ink-muted">
                  Pembatalan klaim dibatasi maksimal 2 jam sebelum demo dimulai.
                </p>
              </div>
            )}

            {/* Formulir pesanan pembeli */}
            <div className="space-y-2 border-t border-line pt-3">
              <p className="text-label block">Pesan Botol (Surat Pesanan)</p>
              <Button
                type="button"
                onClick={() => openOrderDrawer(drawerSlot)}
                variant="primary"
                className="min-h-[44px] w-full text-sm"
              >
                <CreditCard className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Buat Surat Pesanan</span>
              </Button>
            </div>
          </div>
        )}
      </FieldBottomSheet>

      {/* Sales order form drawer */}
      <FieldBottomSheet
        open={orderOpen}
        onClose={closeOrderDrawer}
        title="Buat Surat Pesanan"
      >
        {orderSlot && (
          <form onSubmit={handleOrderSubmit} className="space-y-4">
            <div className="text-xs font-semibold text-ink-muted">
              Slot: {orderSlot.locationName} ({formatTime(orderSlot.demoStartTime)} –{' '}
              {formatTime(orderSlot.demoEndTime)})
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="demo-customer-name" className="text-label block">
                  Nama Pelanggan
                </label>
                <input
                  id="demo-customer-name"
                  required
                  value={form.customerName}
                  onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'demonstrator-error-msg' : undefined}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="demo-customer-phone" className="text-label block">
                  Telepon Pelanggan
                </label>
                <input
                  id="demo-customer-phone"
                  required
                  type="tel"
                  value={form.customerPhone}
                  onChange={(e) => setForm({ ...form, customerPhone: e.target.value })}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'demonstrator-error-msg' : undefined}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="demo-customer-address" className="text-label block">
                Alamat Pelanggan
              </label>
              <input
                id="demo-customer-address"
                required
                value={form.customerAddress}
                onChange={(e) => setForm({ ...form, customerAddress: e.target.value })}
                className="field"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'demonstrator-error-msg' : undefined}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="demo-kelurahan" className="text-label block">
                  Kelurahan
                </label>
                <input
                  id="demo-kelurahan"
                  required
                  value={form.kelurahan}
                  onChange={(e) => setForm({ ...form, kelurahan: e.target.value })}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'demonstrator-error-msg' : undefined}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="demo-kecamatan" className="text-label block">
                  Kecamatan
                </label>
                <input
                  id="demo-kecamatan"
                  required
                  value={form.kecamatan}
                  onChange={(e) => setForm({ ...form, kecamatan: e.target.value })}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'demonstrator-error-msg' : undefined}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="demo-coordinator-name" className="text-label block">
                Koordinator (opsional)
              </label>
              <input
                id="demo-coordinator-name"
                value={form.coordinatorName}
                onChange={(e) => setForm({ ...form, coordinatorName: e.target.value })}
                className="field"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="demo-payment-scheme" className="text-label block">
                Skema Pembayaran
              </label>
              <select
                id="demo-payment-scheme"
                value={form.paymentScheme}
                onChange={(e) =>
                  setForm({ ...form, paymentScheme: e.target.value as PaymentScheme })
                }
                className="field"
              >
                <option value="Cash">Cash</option>
                <option value="Cash Tempo">Cash Tempo</option>
                <option value="Installment 10M">Installment 10M</option>
              </select>
            </div>

            <div className="space-y-2">
              <span className="text-label block">Baris Botol</span>
              <div className="space-y-2.5">
                {items.map((it, index) => (
                  <div
                    key={index}
                    className="grid grid-cols-1 sm:grid-cols-[1fr_76px_110px_44px] gap-2 items-center bg-paper/60 rounded-xl p-2.5 border border-line"
                  >
                    <div>
                      <label htmlFor={`demo-line-color-${index}`} className="sr-only">
                        Varian botol baris {index + 1}
                      </label>
                      <select
                        id={`demo-line-color-${index}`}
                        value={it.color}
                        onChange={(e) =>
                          updateLine(index, 'color', e.target.value as BottleColor)
                        }
                        className="field w-full min-h-[44px]"
                        aria-invalid={error ? true : undefined}
                        aria-describedby={error ? 'demonstrator-error-msg' : undefined}
                      >
                        {BOTTLE_COLORS.map((c) => (
                          <option key={c} value={c}>
                            {colorLabel[c]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor={`demo-line-qty-${index}`} className="sr-only">
                        Jumlah baris {index + 1}
                      </label>
                      <input
                        id={`demo-line-qty-${index}`}
                        type="number"
                        min="1"
                        value={it.quantity}
                        onChange={(e) =>
                          updateLine(index, 'quantity', Number(e.target.value) || 1)
                        }
                        className="field w-full min-h-[44px] text-center"
                        aria-invalid={error ? true : undefined}
                        aria-describedby={error ? 'demonstrator-error-msg' : undefined}
                      />
                    </div>
                    <div>
                      <label htmlFor={`demo-line-price-${index}`} className="sr-only">
                        Harga satuan baris {index + 1}
                      </label>
                      <input
                        id={`demo-line-price-${index}`}
                        type="number"
                        min="1"
                        value={it.unitPrice}
                        onChange={(e) =>
                          updateLine(index, 'unitPrice', Number(e.target.value) || 1)
                        }
                        className="field w-full min-h-[44px] text-right tabular"
                        placeholder="Harga satuan"
                        aria-invalid={error ? true : undefined}
                        aria-describedby={error ? 'demonstrator-error-msg' : undefined}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeLine(index)}
                      disabled={items.length <= 1}
                      className="min-h-[44px] min-w-[44px] w-full sm:w-[44px] rounded-xl border border-line-strong bg-white text-ink-muted flex items-center justify-center hover:bg-paper disabled:opacity-50"
                      aria-label={`Hapus baris botol ${index + 1}`}
                    >
                      <Minus className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={addLine}
                  className="min-h-[44px] w-full flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong bg-white text-sm font-semibold text-ink hover:bg-emerald-50/50 transition"
                >
                  <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Tambah baris botol</span>
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 items-end">
              <div className="space-y-1.5">
                <span className="text-label block">RO (Return on Delivery)</span>
                <label className="min-h-[44px] inline-flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.ro}
                    onChange={(e) => setForm({ ...form, ro: e.target.checked })}
                    className="h-5 w-5 accent-ink rounded border border-line-strong shrink-0"
                  />
                  <span className="text-sm text-ink font-semibold">Aktifkan opsi RO</span>
                </label>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="demo-kord-fee" className="text-label block">
                  Fee Kord (Rp)
                </label>
                <input
                  id="demo-kord-fee"
                  type="number"
                  min="0"
                  value={form.kordFee}
                  onChange={(e) => setForm({ ...form, kordFee: Number(e.target.value) || 0 })}
                  className="field text-right tabular"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'demonstrator-error-msg' : undefined}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="demo-notes" className="text-label block">
                Catatan
              </label>
              <textarea
                id="demo-notes"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                rows={2}
                className="field"
              />
            </div>

            <div className="pt-2 flex items-end gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={closeOrderDrawer}
                className="min-h-[44px] flex-1"
              >
                Batal
              </Button>
              <Button type="submit" className="min-h-[44px] flex-1">
                <CreditCard className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Buat Surat Pesanan</span>
              </Button>
            </div>
          </form>
        )}
      </FieldBottomSheet>
    </div>
  );
}
