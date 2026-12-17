'use client';

import type { Role } from '@hanyym/domain';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@hanyym/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin, Navigation2 } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { OfficeSheet } from '@/components/hanym/office/office-sheet';
import { apiFetch } from '@/lib/api-client';
import {
  buildGoogleMapsEmbedUrl,
  parseGoogleMapsCoordinates,
} from '@/lib/google-maps';
import {
  SLOT_SHARING_LABEL,
  SLOT_STATUS_LABEL,
  formatEnumLabel,
} from '@/lib/labels';

interface DemoSlotRow {
  id: string;
  warehouseId: string;
  boxerId: string;
  boxerName: string;
  locationAddress: string;
  kelurahan: string;
  kecamatan: string;
  picName: string;
  picPhone: string | null;
  mapsUrl: string | null;
  demoDate: string;
  demoStartTime: string;
  demoEndTime: string;
  targetSharing: 'WAREHOUSE_WIDE' | 'SPECIFIC_DEMONSTRATOR';
  targetDemonstratorId: string | null;
  status: 'OPEN' | 'CLAIMED' | 'COMPLETED' | 'CANCELLED';
  claimedBy: string | null;
}

function getJakartaDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export default function DemoSlotsPage() {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [cancelSlotTarget, setCancelSlotTarget] = useState<DemoSlotRow | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () =>
      apiFetch<{ user: { userId: string; role: Role; warehouseId: string | null } }>('/api/auth/me'),
  });

  const masterQuery = useQuery({
    queryKey: ['master'],
    queryFn: () =>
      apiFetch<{
        warehouses: Array<{ id: string; code: string; name: string }>;
        users: Array<{
          id: string;
          fullName: string;
          role: Role;
          warehouseId: string | null;
          isActive: boolean;
        }>;
      }>('/api/master'),
  });

  const slotsQuery = useQuery({
    queryKey: ['demo-slots'],
    queryFn: () => apiFetch<{ slots: DemoSlotRow[] }>('/api/demo-slots'),
  });

  const today = getJakartaDate();
  const [warehouseId, setWarehouseId] = useState('');
  const [boxerId, setBoxerId] = useState('');
  const [locationAddress, setLocationAddress] = useState('');
  const [kelurahan, setKelurahan] = useState('');
  const [kecamatan, setKecamatan] = useState('');
  const [picName, setPicName] = useState('');
  const [picPhone, setPicPhone] = useState('');
  const [mapsUrl, setMapsUrl] = useState('');
  const [demoDate, setDemoDate] = useState(today);
  const [startClock, setStartClock] = useState('09:00');
  const [endClock, setEndClock] = useState('11:00');
  const [targetSharing, setTargetSharing] = useState<'WAREHOUSE_WIDE' | 'SPECIFIC_DEMONSTRATOR'>(
    'WAREHOUSE_WIDE',
  );
  const [targetDemonstratorId, setTargetDemonstratorId] = useState('');

  const role = meQuery.data?.user.role;
  const roleUpper = String(role ?? '').toUpperCase();
  const canCreate = roleUpper === 'BOXER' || roleUpper === 'ADMIN' || roleUpper === 'OWNER';
  const selectedWarehouseId =
    roleUpper === 'OWNER' ? warehouseId : (meQuery.data?.user.warehouseId ?? '');
  const demonstrators = useMemo(
    () =>
      (masterQuery.data?.users ?? []).filter(
        (user) =>
          String(user.role).toUpperCase() === 'DEMONSTRATOR' &&
          user.isActive &&
          user.warehouseId === selectedWarehouseId,
      ),
    [masterQuery.data?.users, selectedWarehouseId],
  );
  const availableBoxers = useMemo(
    () =>
      (masterQuery.data?.users ?? []).filter(
        (user) =>
          String(user.role).toUpperCase() === 'BOXER' &&
          user.isActive &&
          user.warehouseId === selectedWarehouseId,
      ),
    [masterQuery.data?.users, selectedWarehouseId],
  );
  const slots = slotsQuery.data?.slots ?? [];
  const mapSlots = useMemo(
    () => slots.filter((slot) => parseGoogleMapsCoordinates(slot.mapsUrl ?? '') !== null),
    [slots],
  );
  const [selectedMapSlotId, setSelectedMapSlotId] = useState('');
  const selectedMapSlot =
    mapSlots.find((slot) => slot.id === selectedMapSlotId) ?? mapSlots[0] ?? null;
  const selectedMapCoordinates = selectedMapSlot
    ? parseGoogleMapsCoordinates(selectedMapSlot.mapsUrl ?? '')
    : null;
  const mapInputCoordinates = parseGoogleMapsCoordinates(mapsUrl);

  async function handleCreateSlot(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!mapInputCoordinates) {
      setError('Link Google Maps harus HTTPS dan memuat koordinat latitude,longitude yang valid.');
      return;
    }
    try {
      await apiFetch('/api/demo-slots', {
        method: 'POST',
        body: JSON.stringify({
          warehouseId: roleUpper === 'OWNER' ? warehouseId : undefined,
          boxerId: roleUpper === 'BOXER' ? undefined : boxerId || undefined,
          locationAddress,
          kelurahan,
          kecamatan,
          picName,
          picPhone: picPhone || undefined,
          mapsUrl,
          demoDate,
          demoStartTime: `${demoDate}T${startClock}:00+07:00`,
          demoEndTime: `${demoDate}T${endClock}:00+07:00`,
          targetSharing,
          targetDemonstratorId: targetSharing === 'SPECIFIC_DEMONSTRATOR' ? targetDemonstratorId : null,
        }),
      });
      setLocationAddress('');
      setKelurahan('');
      setKecamatan('');
      setPicName('');
      setPicPhone('');
      setMapsUrl('');
      setNotice('Jadwal slot demo Terbuka berhasil diterbitkan.');
      await qc.invalidateQueries({ queryKey: ['demo-slots'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat slot');
    }
  }

  async function handleClaim(slotId: string) {
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/demo-slots', {
        method: 'PATCH',
        body: JSON.stringify({ action: 'CLAIM', slotId }),
      });
      setNotice('Slot demo berhasil diklaim.');
      await qc.invalidateQueries({ queryKey: ['demo-slots'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengklaim slot');
    }
  }

  async function handleCancelClaim(slot: DemoSlotRow) {
    setError(null);
    setNotice(null);
    if (roleUpper === 'ADMIN' || roleUpper === 'OWNER') {
      setCancelError(null);
      setCancelReason('');
      setCancelSlotTarget(slot);
      return;
    }
    try {
      await apiFetch('/api/demo-slots', {
        method: 'PATCH',
        body: JSON.stringify({ action: 'CANCEL_CLAIM', slotId: slot.id }),
      });
      setNotice('Klaim slot dibatalkan, status kembali Terbuka.');
      await qc.invalidateQueries({ queryKey: ['demo-slots'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membatalkan klaim');
    }
  }

  async function handleAdminCancelSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelSlotTarget) return;
    setCancelError(null);
    if (cancelReason.trim().length < 5) {
      setCancelError('Alasan pembatalan klaim wajib diisi minimal 5 karakter.');
      return;
    }
    try {
      setIsCancelling(true);
      await apiFetch('/api/demo-slots', {
        method: 'PATCH',
        body: JSON.stringify({
          action: 'CANCEL_CLAIM',
          slotId: cancelSlotTarget.id,
          reason: cancelReason.trim(),
        }),
      });
      setNotice('Klaim slot dibatalkan, status kembali Terbuka.');
      setCancelSlotTarget(null);
      setCancelReason('');
      await qc.invalidateQueries({ queryKey: ['demo-slots'] });
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : 'Gagal membatalkan klaim');
    } finally {
      setIsCancelling(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-heading">Kalender &amp; Klaim Slot Demo</h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-muted">
          Boxer menerbitkan jadwal demo, Demonstrator mengklaim tanpa tumpang tindih jam (batal klaim maksimal H-2 jam).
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
          id="demo-slots-error-msg"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
          role="alert"
        >
          {error}
        </div>
      )}

      {canCreate && (
        <Card>
          <CardHeader>
            <CardTitle>Buat slot demo</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateSlot} className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {roleUpper === 'OWNER' && (
                <div className="flex min-w-0 flex-col">
                  <label htmlFor="slots-warehouse" className="text-label mb-1 block">
                    Gudang
                  </label>
                  <select
                    id="slots-warehouse"
                    required
                    value={warehouseId}
                    onChange={(e) => {
                      setWarehouseId(e.target.value);
                      setBoxerId('');
                      setTargetDemonstratorId('');
                    }}
                    className="field"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'demo-slots-error-msg' : undefined}
                  >
                    <option value="">Pilih gudang</option>
                    {(masterQuery.data?.warehouses ?? []).map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.code} — {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {roleUpper !== 'BOXER' && (
                <div className="flex min-w-0 flex-col">
                  <label htmlFor="slots-boxer" className="text-label mb-1 block">
                    Boxer Pembuat
                  </label>
                  <select
                    id="slots-boxer"
                    required
                    value={boxerId}
                    onChange={(e) => setBoxerId(e.target.value)}
                    className="field"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'demo-slots-error-msg' : undefined}
                  >
                    <option value="">Pilih boxer pembuat</option>
                    {availableBoxers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="flex min-w-0 flex-col">
                <label htmlFor="slots-location" className="text-label mb-1 block">
                  Alamat Lokasi Demo
                </label>
                <input
                  id="slots-location"
                  required
                  placeholder="Alamat lokasi demo"
                  value={locationAddress}
                  onChange={(e) => setLocationAddress(e.target.value)}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'demo-slots-error-msg' : undefined}
                />
              </div>
              <div className="flex min-w-0 flex-col">
                <label htmlFor="slots-kelurahan" className="text-label mb-1 block">
                  Kelurahan
                </label>
                <input
                  id="slots-kelurahan"
                  required
                  placeholder="Kelurahan"
                  value={kelurahan}
                  onChange={(e) => setKelurahan(e.target.value)}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'demo-slots-error-msg' : undefined}
                />
              </div>
              <div className="flex min-w-0 flex-col">
                <label htmlFor="slots-kecamatan" className="text-label mb-1 block">
                  Kecamatan
                </label>
                <input
                  id="slots-kecamatan"
                  required
                  placeholder="Kecamatan"
                  value={kecamatan}
                  onChange={(e) => setKecamatan(e.target.value)}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'demo-slots-error-msg' : undefined}
                />
              </div>
              <div className="flex min-w-0 flex-col">
                <label htmlFor="slots-pic-name" className="text-label mb-1 block">
                  Nama PIC / Koordinator
                </label>
                <input
                  id="slots-pic-name"
                  required
                  placeholder="Nama PIC atau koordinator"
                  value={picName}
                  onChange={(e) => setPicName(e.target.value)}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'demo-slots-error-msg' : undefined}
                />
              </div>
              <div className="flex min-w-0 flex-col">
                <label htmlFor="slots-pic-phone" className="text-label mb-1 block">
                  Telepon PIC
                </label>
                <input
                  id="slots-pic-phone"
                  placeholder="Telepon PIC (opsional)"
                  value={picPhone}
                  onChange={(e) => setPicPhone(e.target.value)}
                  className="field"
                />
              </div>
              <div className="flex min-w-0 flex-col">
                <label htmlFor="slots-demo-date" className="text-label mb-1 block">
                  Tanggal Demo
                </label>
                <input
                  id="slots-demo-date"
                  required
                  type="date"
                  value={demoDate}
                  onChange={(e) => setDemoDate(e.target.value)}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'demo-slots-error-msg' : undefined}
                />
              </div>
              <div className="flex min-w-0 flex-col">
                <label htmlFor="slots-start-clock" className="text-label mb-1 block">
                  Jam Mulai
                </label>
                <input
                  id="slots-start-clock"
                  required
                  type="time"
                  value={startClock}
                  onChange={(e) => setStartClock(e.target.value)}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'demo-slots-error-msg' : undefined}
                />
              </div>
              <div className="flex min-w-0 flex-col">
                <label htmlFor="slots-end-clock" className="text-label mb-1 block">
                  Jam Selesai
                </label>
                <input
                  id="slots-end-clock"
                  required
                  type="time"
                  value={endClock}
                  onChange={(e) => setEndClock(e.target.value)}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'demo-slots-error-msg' : undefined}
                />
              </div>
              <div className="flex min-w-0 flex-col sm:col-span-2">
                <label htmlFor="slots-maps-url" className="text-label mb-1 block">
                  Link Google Maps berkoordinat
                </label>
                <input
                  id="slots-maps-url"
                  required
                  type="url"
                  inputMode="url"
                  autoComplete="url"
                  placeholder="https://maps.google.com/?q=-6.200000,106.816666"
                  value={mapsUrl}
                  onChange={(e) => setMapsUrl(e.target.value)}
                  className="field"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'demo-slots-error-msg' : 'slots-map-help'}
                />
                <p id="slots-map-help" className="mt-1 text-xs text-ink-muted">
                  Tempel tautan Google Maps yang memuat titik koordinat. Link pendek tanpa koordinat belum bisa dipakai untuk menaruh pin.
                </p>
                {mapInputCoordinates && (
                  <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <MapPin className="h-3.5 w-3.5" />
                    Titik terdeteksi:{' '}
                    {mapInputCoordinates.latitude.toFixed(6)},{' '}
                    {mapInputCoordinates.longitude.toFixed(6)}
                  </p>
                )}
              </div>
              <div className="flex min-w-0 flex-col">
                <label htmlFor="slots-target-sharing" className="text-label mb-1 block">
                  Sharing
                </label>
                <select
                  id="slots-target-sharing"
                  value={targetSharing}
                  onChange={(e) =>
                    setTargetSharing(e.target.value as 'WAREHOUSE_WIDE' | 'SPECIFIC_DEMONSTRATOR')
                  }
                  className="field"
                >
                  <option value="WAREHOUSE_WIDE">{SLOT_SHARING_LABEL.WAREHOUSE_WIDE}</option>
                  <option value="SPECIFIC_DEMONSTRATOR">
                    {SLOT_SHARING_LABEL.SPECIFIC_DEMONSTRATOR}
                  </option>
                </select>
                <p className="mt-1 text-xs text-ink-muted">
                  Slot hanya tampil untuk demonstrator yang terikat pada gudang ini.
                </p>
              </div>
              {targetSharing === 'SPECIFIC_DEMONSTRATOR' && (
                <div className="flex min-w-0 flex-col">
                  <label htmlFor="slots-target-demonstrator" className="text-label mb-1 block">
                    Demonstrator
                  </label>
                  <select
                    id="slots-target-demonstrator"
                    required
                    value={targetDemonstratorId}
                    onChange={(e) => setTargetDemonstratorId(e.target.value)}
                    className="field"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'demo-slots-error-msg' : undefined}
                  >
                    <option value="">Pilih demonstrator</option>
                    {demonstrators.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="flex items-end sm:col-span-2 lg:col-span-4 lg:justify-end">
                <Button type="submit" className="min-h-[44px] w-full lg:w-auto">
                  Terbitkan Slot Terbuka
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <Card className="overflow-hidden">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-emerald-700" />
                Peta titik demo
              </CardTitle>
              <p className="mt-1 text-sm text-ink-muted">
                Pilih jadwal untuk melihat pin lokasi yang tepat. Peta hanya memuat slot yang memang terlihat oleh akun Anda.
              </p>
            </div>
            <Badge variant="blue">{mapSlots.length} titik</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {selectedMapSlot && selectedMapCoordinates ? (
            <>
              <div className="flex flex-wrap gap-2">
                {mapSlots.map((slot) => (
                  <button
                    key={slot.id}
                    type="button"
                    onClick={() => setSelectedMapSlotId(slot.id)}
                    aria-pressed={selectedMapSlot.id === slot.id}
                    className={`min-h-[44px] rounded-xl border px-3 py-1.5 text-left text-xs font-semibold transition ${
                      selectedMapSlot.id === slot.id
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                        : 'border-line bg-white text-ink-muted hover:border-line-strong'
                    }`}
                  >
                    <span className="block max-w-[220px] truncate">{slot.locationAddress}</span>
                    <span className="mt-0.5 block text-[10px] font-normal">
                      {slot.demoDate} · {formatEnumLabel(SLOT_STATUS_LABEL, slot.status)}
                    </span>
                  </button>
                ))}
              </div>
              <div className="overflow-hidden rounded-xl border border-line bg-paper">
                <iframe
                  key={selectedMapSlot.id}
                  title={`Peta titik demo ${selectedMapSlot.locationAddress}`}
                  src={buildGoogleMapsEmbedUrl(selectedMapCoordinates)}
                  className="block aspect-[4/3] w-full sm:aspect-[16/8]"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  allowFullScreen
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-paper/70 px-3.5 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">
                    {selectedMapSlot.locationAddress}
                  </p>
                  <p className="text-xs text-ink-muted">
                    Pin {selectedMapCoordinates.latitude.toFixed(6)},{' '}
                    {selectedMapCoordinates.longitude.toFixed(6)}
                  </p>
                </div>
                {selectedMapSlot.mapsUrl && (
                  <a
                    href={selectedMapSlot.mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border border-line-strong bg-white px-3.5 text-xs font-semibold text-ink transition hover:bg-paper"
                  >
                    <Navigation2 className="h-4 w-4" />
                    Buka Maps
                  </a>
                )}
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-line-strong bg-paper/50 px-4 py-10 text-center">
              <MapPin className="mx-auto h-6 w-6 text-ink-faint" />
              <p className="mt-2 text-sm font-semibold text-ink">Belum ada titik koordinat</p>
              <p className="mt-1 text-xs text-ink-muted">
                Jadwal demo akan muncul di peta setelah Boxer menyimpan link Google Maps yang berisi koordinat.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Slot demo terjadwal</CardTitle>
        </CardHeader>
        <CardContent>
          {slotsQuery.isLoading ? (
            <div
              className="rounded-xl border border-line bg-paper/50 px-4 py-10 text-center text-sm text-ink-muted"
              role="status"
              aria-live="polite"
            >
              Memuat jadwal demo…
            </div>
          ) : slotsQuery.isError ? (
            <div
              className="flex flex-col items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-8 text-center text-sm text-rose-700"
              role="alert"
            >
              <p>
                {slotsQuery.error instanceof Error
                  ? slotsQuery.error.message
                  : 'Gagal memuat jadwal slot demo.'}
              </p>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void slotsQuery.refetch()}
                className="min-h-[44px]"
              >
                Coba lagi
              </Button>
            </div>
          ) : slots.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line-strong bg-paper/50 p-8 text-center">
              <p className="text-sm font-semibold text-ink">Belum ada jadwal slot demo</p>
              <p className="mt-1 text-xs text-ink-muted">
                {canCreate
                  ? 'Terbitkan slot demo baru menggunakan formulir di atas.'
                  : 'Jadwal demo yang tersedia di gudang Anda akan tampil di sini.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {slots.map((slot) => {
                const coordinates = parseGoogleMapsCoordinates(slot.mapsUrl ?? '');
                return (
                  <Card key={slot.id} className="flex flex-col justify-between p-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-ink">
                          {slot.demoDate}
                        </span>
                        <Badge variant="blue" className="whitespace-nowrap">
                          {formatEnumLabel(SLOT_SHARING_LABEL, slot.targetSharing)}
                        </Badge>
                      </div>
                      <div className="truncate text-sm font-semibold text-ink">
                        {slot.locationAddress}
                      </div>
                      <div className="text-xs text-ink-muted">
                        Kel. {slot.kelurahan}, Kec. {slot.kecamatan}
                      </div>
                      {coordinates && (
                        <div className="flex items-center gap-1 text-xs font-medium text-emerald-700">
                          <MapPin className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">
                            {coordinates.latitude.toFixed(5)}, {coordinates.longitude.toFixed(5)}
                          </span>
                        </div>
                      )}
                      <div className="text-xs text-ink-muted">
                        <span className="font-semibold text-ink">Boxer:</span> {slot.boxerName}
                      </div>
                      <div className="text-xs text-ink-muted">
                        <span className="font-semibold text-ink">PIC:</span> {slot.picName}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line/80 pt-3">
                      <Badge
                        variant={
                          slot.status === 'OPEN'
                            ? 'success'
                            : slot.status === 'CLAIMED'
                              ? 'warning'
                              : 'default'
                        }
                      >
                        {formatEnumLabel(SLOT_STATUS_LABEL, slot.status)}
                      </Badge>
                      {slot.status === 'OPEN' && roleUpper === 'DEMONSTRATOR' && (
                        <Button
                          size="sm"
                          onClick={() => handleClaim(slot.id)}
                          className="min-h-[44px]"
                        >
                          Klaim Slot
                        </Button>
                      )}
                      {slot.status === 'CLAIMED' &&
                        (roleUpper === 'ADMIN' ||
                          roleUpper === 'OWNER' ||
                          slot.claimedBy === meQuery.data?.user.userId) && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => handleCancelClaim(slot)}
                            className="min-h-[44px]"
                          >
                            Batal Klaim
                          </Button>
                        )}
                      {coordinates && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setSelectedMapSlotId(slot.id)}
                          className="min-h-[44px]"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          Lihat pin
                        </Button>
                      )}
                      {slot.mapsUrl && (
                        <a
                          href={slot.mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-line-strong bg-white px-3 text-xs font-semibold text-ink-soft transition hover:bg-paper"
                        >
                          Buka Maps
                        </a>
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
        open={cancelSlotTarget !== null}
        onClose={() => {
          setCancelSlotTarget(null);
          setCancelError(null);
        }}
        title="Batalkan Klaim Slot Demo"
      >
        {cancelSlotTarget && (
          <form onSubmit={handleAdminCancelSubmit} className="space-y-4">
            <div className="rounded-xl border border-line bg-paper/60 p-3 text-xs text-ink-muted">
              <div className="font-semibold text-ink">{cancelSlotTarget.locationAddress}</div>
              <div className="mt-0.5">
                {cancelSlotTarget.demoDate} · Boxer {cancelSlotTarget.boxerName}
              </div>
            </div>

            {cancelError && (
              <div
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
                role="alert"
              >
                {cancelError}
              </div>
            )}

            <div className="flex flex-col">
              <label htmlFor="slot-cancel-reason" className="text-label mb-1 block">
                Alasan Pembatalan Klaim
              </label>
              <textarea
                id="slot-cancel-reason"
                required
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Masukkan alasan pembatalan klaim (min. 5 karakter)"
                className="field min-h-[96px]"
              />
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setCancelSlotTarget(null)}
                className="min-h-[44px]"
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant="danger"
                disabled={isCancelling}
                className="min-h-[44px]"
              >
                {isCancelling ? 'Memproses…' : 'Konfirmasi Batalkan'}
              </Button>
            </div>
          </form>
        )}
      </OfficeSheet>
    </div>
  );
}
