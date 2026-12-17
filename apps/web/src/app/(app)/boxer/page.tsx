'use client';

import React, { useCallback, useMemo, useState } from 'react';
import { useHanymStore } from '@/store/hanym-store';
import type {
  CreateDemoSlotInput,
  DemoSlot,
  DemoSlotStatus,
  DemoSlotVisibility,
  UpdateDemoSlotInput,
} from '@/types/hanym';
import { z } from 'zod';
import { Badge, Button, Card, CardContent, cn } from '@hanyym/ui';
import {
  Calendar,
  ChevronRight,
  Lock,
  LockOpen,
  MapPin,
  Plus,
  Share2,
} from 'lucide-react';
import { FieldBottomSheet } from '@/components/hanym/field/bottom-sheet';
import { formatTime } from '@/components/hanym/field/currency';

const demoSlotSchema = z.object({
  locationName: z.string().min(1, 'Nama lokasi wajib diisi'),
  address: z.string().min(1, 'Alamat wajib diisi'),
  kelurahan: z.string().min(1, 'Kelurahan wajib diisi'),
  kecamatan: z.string().min(1, 'Kecamatan wajib diisi'),
  picName: z.string().min(1, 'Nama PIC wajib diisi'),
  picPhone: z.string().min(1, 'Telepon PIC wajib diisi'),
  sharelockUrl: z.string().url('URL Sharelock Google Maps tidak valid'),
  visibility: z.enum(['Partner Only', 'Public']),
  targetDemonstratorId: z.string().optional(),
  demoDate: z.string().min(1, 'Tanggal demo wajib diisi'),
  demoStartTime: z.string().min(1, 'Jam mulai wajib diisi'),
  demoEndTime: z.string().min(1, 'Jam selesai wajib diisi'),
  notes: z.string().optional(),
});

type DemoSlotFormValues = z.infer<typeof demoSlotSchema>;

function statusBadge(status: DemoSlotStatus) {
  return (
    <Badge
      variant={
        status === 'Open'
          ? 'success'
          : status === 'Claimed'
            ? 'warning'
            : 'default'
      }
    >
      {status}
    </Badge>
  );
}

function visibilityBadge(visibility: DemoSlotVisibility) {
  return (
    <Badge
      variant={visibility === 'Public' ? 'blue' : 'purple'}
      className="whitespace-nowrap"
    >
      {visibility}
    </Badge>
  );
}

export default function BoxerPage() {
  const {
    currentUser,
    currentRole,
    activeWarehouseId,
    scopedActiveDemoSlots,
    scopedUsers,
    createSlot,
    updateSlot,
    claimSlot,
    cancelClaim,
  } = useHanymStore();

  const isOwner = currentRole === 'Owner';

  const demonstrators = useMemo(
    () => scopedUsers.filter((u) => u.role === 'Demonstrator' && u.isActive),
    [scopedUsers],
  );

  const slotsByDate = useMemo(() => {
    const grouped = new Map<string, DemoSlot[]>();
    for (const slot of scopedActiveDemoSlots) {
      const list = grouped.get(slot.demoDate) ?? [];
      list.push(slot);
      grouped.set(slot.demoDate, list);
    }
    return [...grouped.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [scopedActiveDemoSlots]);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<'create' | 'edit'>('create');
  const [drawerSlot, setDrawerSlot] = useState<DemoSlot | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState<DemoSlotFormValues>({
    locationName: '',
    address: '',
    kelurahan: '',
    kecamatan: '',
    picName: '',
    picPhone: '',
    sharelockUrl: 'https://maps.google.com/',
    visibility: 'Partner Only',
    targetDemonstratorId: '',
    demoDate: new Date().toISOString().slice(0, 10),
    demoStartTime: '09:00',
    demoEndTime: '11:00',
    notes: '',
  });

  const openCreate = useCallback(() => {
    setError(null);
    setNotice(null);
    setDrawerMode('create');
    setDrawerSlot(null);
    setForm((prev) => ({
      ...prev,
      demoDate: new Date().toISOString().slice(0, 10),
      demoStartTime: '09:00',
      demoEndTime: '11:00',
    }));
    setDrawerOpen(true);
  }, []);

  const openEdit = useCallback((slot: DemoSlot) => {
    setError(null);
    setNotice(null);
    setDrawerMode('edit');
    setDrawerSlot(slot);
    setForm({
      locationName: slot.locationName,
      address: slot.address,
      kelurahan: slot.kelurahan,
      kecamatan: slot.kecamatan,
      picName: slot.picName,
      picPhone: slot.picPhone,
      sharelockUrl: slot.sharelockUrl,
      visibility: slot.visibility,
      targetDemonstratorId: slot.targetDemonstratorId ?? '',
      demoDate: slot.demoDate,
      demoStartTime: slot.demoStartTime.slice(11, 16),
      demoEndTime: slot.demoEndTime.slice(11, 16),
      notes: slot.notes ?? '',
    });
    setDrawerOpen(true);
  }, []);

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      setNotice(null);

      const parsed = demoSlotSchema.safeParse(form);
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? 'Input tidak valid.');
        return;
      }

      const values = parsed.data;
      const startTime = `${values.demoDate}T${values.demoStartTime}:00+07:00`;
      const endTime = `${values.demoDate}T${values.demoEndTime}:00+07:00`;

      const visibility: DemoSlotVisibility = values.visibility;
      const targetDemonstratorId =
        visibility === 'Partner Only'
          ? values.targetDemonstratorId || undefined
          : undefined;

      if (visibility === 'Partner Only' && !targetDemonstratorId) {
        setError('Visibilitas Partner Only memerlukan demonstrator pasangan yang dipilih.');
        return;
      }

      const input: CreateDemoSlotInput = {
        warehouseId: activeWarehouseId,
        boxerId: currentUser.id,
        visibility,
        targetDemonstratorId,
        locationName: values.locationName.trim(),
        address: values.address.trim(),
        kelurahan: values.kelurahan.trim(),
        kecamatan: values.kecamatan.trim(),
        picName: values.picName.trim(),
        picPhone: values.picPhone.trim(),
        sharelockUrl: values.sharelockUrl.trim(),
        demoDate: values.demoDate,
        demoStartTime: startTime,
        demoEndTime: endTime,
        notes: values.notes?.trim() || undefined,
      };

      if (drawerMode === 'create') {
        const result = createSlot(input);
        if (result.ok) {
          setNotice(result.message);
          setDrawerOpen(false);
          setForm((prev) => ({
            ...prev,
            demoDate: new Date().toISOString().slice(0, 10),
          }));
        } else {
          setError(result.message);
        }
      } else if (drawerMode === 'edit' && drawerSlot) {
        const patch: UpdateDemoSlotInput = {
          visibility,
          targetDemonstratorId,
          locationName: values.locationName.trim(),
          address: values.address.trim(),
          kelurahan: values.kelurahan.trim(),
          kecamatan: values.kecamatan.trim(),
          picName: values.picName.trim(),
          picPhone: values.picPhone.trim(),
          sharelockUrl: values.sharelockUrl.trim(),
          demoDate: values.demoDate,
          demoStartTime: startTime,
          demoEndTime: endTime,
          notes: values.notes?.trim() || undefined,
        };
        const result = updateSlot(drawerSlot.id, patch);
        if (result.ok) {
          setNotice(result.message);
          setDrawerOpen(false);
        } else {
          setError(result.message);
        }
      }
    },
    [drawerMode, drawerSlot, createSlot, updateSlot, currentUser.id, activeWarehouseId, form],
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

  const isEditClaimed = drawerMode === 'edit' && drawerSlot?.status === 'Claimed';

  return (
    <div className="min-h-[calc(100vh-72px)] space-y-5 fade-in">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-heading">Jadwal Demo</h1>
          <p className="mt-1 max-w-2xl text-xs sm:text-sm text-ink-muted">
            Boxer menerbitkan jadwal demo (Open). Slot berstatus terminal (Completed / Cancelled)
            otomatis masuk ke Archive.
          </p>
        </div>
        {!isOwner && (
          <Button type="button" onClick={openCreate} className="min-h-[44px] w-full sm:w-auto">
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Tambah Jadwal</span>
          </Button>
        )}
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
          id="boxer-error-msg"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800"
          role="alert"
        >
          {error}
        </div>
      )}

      <div className="space-y-5">
        {slotsByDate.length === 0 ? (
          <div className="rounded-2xl border border-line bg-paper/60 p-8 text-center text-sm font-medium text-ink-muted">
            Belum ada jadwal demo aktif di gudang ini.
          </div>
        ) : (
          slotsByDate.map(([date, slots]) => (
            <section key={date} className="space-y-2.5">
              <div className="flex items-center gap-2 px-1">
                <Calendar className="h-4 w-4 text-ink shrink-0" aria-hidden="true" />
                <h2 className="text-xs font-bold text-ink uppercase tracking-wider">
                  {new Date(`${date}T00:00:00`).toLocaleDateString('id-ID', {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                  })}
                </h2>
              </div>
              <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
                {slots.map((slot) => (
                  <button
                    type="button"
                    key={slot.id}
                    onClick={() => openEdit(slot)}
                    className="w-full text-left min-h-[44px] rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau"
                  >
                    <Card
                      className={cn(
                        'w-full h-full border shadow-card',
                        slot.status === 'Claimed'
                          ? 'border-amber-200 bg-amber-50/40'
                          : 'border-line bg-white',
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
                            <div className="text-sm font-bold text-ink truncate">
                              {slot.locationName}
                            </div>
                            <div className="mt-1 text-xs text-ink-muted truncate">
                              {slot.address}
                            </div>
                            <div className="mt-1.5 text-xs text-ink-muted truncate">
                              PIC: <span className="font-medium text-ink">{slot.picName}</span>
                            </div>
                          </div>
                          <div className="flex flex-col items-end gap-1.5 shrink-0">
                            {statusBadge(slot.status)}
                            {visibilityBadge(slot.visibility)}
                          </div>
                        </div>
                        <div className="mt-3 pt-2.5 border-t border-line/70 flex items-center justify-between gap-2 text-xs text-ink-muted">
                          <span className="flex items-center gap-1.5 min-w-0">
                            <Share2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="truncate text-[11px]">
                              {slot.sharelockUrl.replace('https://maps.google.com/?q=', '')}
                            </span>
                          </span>
                          <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                        </div>
                      </CardContent>
                    </Card>
                  </button>
                ))}
              </div>
            </section>
          ))
        )}
      </div>

      {!isOwner && (
        <FieldBottomSheet
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          title={drawerMode === 'create' ? 'Tambah Jadwal Demo' : 'Edit Jadwal Demo'}
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="boxer-location-name" className="text-label block">
                  Nama Lokasi
                </label>
                <input
                  id="boxer-location-name"
                  required
                  value={form.locationName}
                  onChange={(e) => setForm({ ...form, locationName: e.target.value })}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'boxer-error-msg' : undefined}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="boxer-demo-date" className="text-label block">
                  Tanggal Demo
                </label>
                <input
                  id="boxer-demo-date"
                  required
                  type="date"
                  value={form.demoDate}
                  onChange={(e) => setForm({ ...form, demoDate: e.target.value })}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'boxer-error-msg' : undefined}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="boxer-demo-start-time" className="text-label block">
                  Jam Mulai
                </label>
                <input
                  id="boxer-demo-start-time"
                  required
                  type="time"
                  value={form.demoStartTime}
                  onChange={(e) => setForm({ ...form, demoStartTime: e.target.value })}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'boxer-error-msg' : undefined}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="boxer-demo-end-time" className="text-label block">
                  Jam Selesai
                </label>
                <input
                  id="boxer-demo-end-time"
                  required
                  type="time"
                  value={form.demoEndTime}
                  onChange={(e) => setForm({ ...form, demoEndTime: e.target.value })}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'boxer-error-msg' : undefined}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="boxer-address" className="text-label block">
                Alamat
              </label>
              <input
                id="boxer-address"
                required
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="field"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'boxer-error-msg' : undefined}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="boxer-kelurahan" className="text-label block">
                  Kelurahan
                </label>
                <input
                  id="boxer-kelurahan"
                  required
                  value={form.kelurahan}
                  onChange={(e) => setForm({ ...form, kelurahan: e.target.value })}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'boxer-error-msg' : undefined}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="boxer-kecamatan" className="text-label block">
                  Kecamatan
                </label>
                <input
                  id="boxer-kecamatan"
                  required
                  value={form.kecamatan}
                  onChange={(e) => setForm({ ...form, kecamatan: e.target.value })}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'boxer-error-msg' : undefined}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="boxer-pic-name" className="text-label block">
                  Nama PIC
                </label>
                <input
                  id="boxer-pic-name"
                  required
                  value={form.picName}
                  onChange={(e) => setForm({ ...form, picName: e.target.value })}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'boxer-error-msg' : undefined}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="boxer-pic-phone" className="text-label block">
                  Telepon PIC
                </label>
                <input
                  id="boxer-pic-phone"
                  required
                  type="tel"
                  value={form.picPhone}
                  onChange={(e) => setForm({ ...form, picPhone: e.target.value })}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'boxer-error-msg' : undefined}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="boxer-sharelock-url" className="text-label block">
                Sharelock Google Maps (URL)
              </label>
              <input
                id="boxer-sharelock-url"
                required
                type="url"
                value={form.sharelockUrl}
                onChange={(e) => setForm({ ...form, sharelockUrl: e.target.value })}
                className="field"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'boxer-error-msg' : undefined}
              />
              <p className="text-xs text-ink-muted">
                Salin URL berbagi lokasi dari Google Maps.
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="boxer-visibility" className="text-label block">
                Visibilitas
              </label>
              <select
                id="boxer-visibility"
                value={form.visibility}
                onChange={(e) =>
                  setForm({ ...form, visibility: e.target.value as DemoSlotVisibility })
                }
                className="field"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'boxer-error-msg' : undefined}
              >
                <option value="Partner Only">Partner Only</option>
                <option value="Public">Public</option>
              </select>
            </div>

            {form.visibility === 'Partner Only' && (
              <div className="space-y-1.5">
                <label htmlFor="boxer-target-demonstrator" className="text-label block">
                  Demonstrator Pasangan (Target)
                </label>
                <select
                  id="boxer-target-demonstrator"
                  value={form.targetDemonstratorId}
                  onChange={(e) =>
                    setForm({ ...form, targetDemonstratorId: e.target.value })
                  }
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'boxer-error-msg' : undefined}
                >
                  <option value="">Pilih demonstrator pasangan</option>
                  {demonstrators.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName} (@{u.code})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="boxer-notes" className="text-label block">
                Catatan
              </label>
              <textarea
                id="boxer-notes"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                rows={2}
                className="field"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'boxer-error-msg' : undefined}
              />
            </div>

            {isEditClaimed && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
                Slot berstatus <strong>Claimed</strong>. Perubahan detail akan memberitahukan
                Demonstrator yang mengklaim secara otomatis.
              </div>
            )}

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
                {drawerMode === 'create' ? (
                  <>
                    <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Terbitkan Open</span>
                  </>
                ) : (
                  <>
                    <LockOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Simpan Perubahan</span>
                  </>
                )}
              </Button>
            </div>
          </form>

          {drawerMode === 'edit' && drawerSlot && currentRole === 'Demonstrator' && (
            <div className="mt-4 pt-4 border-t border-line space-y-2">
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
              {drawerSlot.sharelockUrl && (
                <a
                  href={drawerSlot.sharelockUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] w-full flex items-center justify-center gap-2 rounded-xl border border-line-strong bg-white text-sm font-semibold text-ink transition hover:bg-paper"
                >
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                  <span>Buka di Google Maps</span>
                </a>
              )}
            </div>
          )}
        </FieldBottomSheet>
      )}
    </div>
  );
}
