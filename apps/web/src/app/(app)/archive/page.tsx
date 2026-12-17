'use client';

import React, { useMemo, useState } from 'react';
import { isArchivedItem, useHanymStore } from '@/store/hanym-store';
import type { ClosingPeriod, DemoSlot, SalesOrder } from '@/types/hanym';
import { fmtRp } from '@/lib/api-client';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@hanyym/ui';
import { OfficeListItem } from '@/components/hanym/office/office-list-item';
import { OfficeSheet } from '@/components/hanym/office/office-sheet';
import { Archive } from 'lucide-react';

type ArchItem =
  | { kind: 'DemoSlot'; data: DemoSlot }
  | { kind: 'SalesOrder'; data: SalesOrder }
  | { kind: 'ClosingPeriod'; data: ClosingPeriod };

const STATUS_CHIPS: readonly string[] = [
  'Completed',
  'Cancelled',
  'Void on Delivery',
  'Paid Off',
  'Written Off',
  'Returned Good',
  'Returned Damaged',
  'Defaulted',
  'Locked',
];

const KIND_LABEL: Record<ArchItem['kind'], string> = {
  DemoSlot: 'Jadwal Demo',
  SalesOrder: 'Surat Pesanan',
  ClosingPeriod: 'Periode Closing',
};

function itemLabel(item: ArchItem): string {
  switch (item.kind) {
    case 'DemoSlot':
      return item.data.locationName;
    case 'SalesOrder':
      return `${item.data.spNumber} — ${item.data.customerName}`;
    case 'ClosingPeriod':
      return item.data.label;
  }
}

function itemDate(item: ArchItem): string {
  switch (item.kind) {
    case 'DemoSlot':
      return item.data.demoDate;
    case 'SalesOrder':
      return item.data.createdAt.slice(0, 10);
    case 'ClosingPeriod':
      return `${item.data.periodStart} → ${item.data.periodEnd}`;
  }
}

function statusVariant(
  status: string,
): 'success' | 'warning' | 'danger' | 'default' | 'purple' | 'blue' | 'green' {
  switch (status) {
    case 'Paid Off':
      return 'success';
    case 'Cancelled':
    case 'Void on Delivery':
    case 'Written Off':
    case 'Defaulted':
      return 'danger';
    case 'Returned Good':
    case 'Returned Damaged':
      return 'warning';
    case 'Locked':
      return 'purple';
    case 'Completed':
      return 'green';
    case 'Open':
      return 'blue';
    default:
      return 'default';
  }
}

export default function ArchivePage() {
  const { demoSlots, salesOrders, closingPeriods, users, activeWarehouseId } = useHanymStore();

  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [selectedItem, setSelectedItem] = useState<ArchItem | null>(null);

  const userNameById = useMemo(
    () => new Map(users.map((u) => [u.id, u.fullName])),
    [users],
  );

  const warehouseArchived = useMemo<ArchItem[]>(() => {
    const items: ArchItem[] = [];
    for (const s of demoSlots) {
      if (isArchivedItem(s)) items.push({ kind: 'DemoSlot', data: s });
    }
    for (const o of salesOrders) {
      if (isArchivedItem(o)) items.push({ kind: 'SalesOrder', data: o });
    }
    for (const c of closingPeriods) {
      if (isArchivedItem(c)) items.push({ kind: 'ClosingPeriod', data: c });
    }
    const getSortKey = (item: ArchItem): string =>
      item.kind === 'ClosingPeriod'
        ? (item.data.lockedAt ?? item.data.periodEnd)
        : item.data.updatedAt;
    return items
      .filter((i) => i.data.warehouseId === activeWarehouseId)
      .sort((a, b) => getSortKey(b).localeCompare(getSortKey(a)));
  }, [demoSlots, salesOrders, closingPeriods, activeWarehouseId]);

  const archived = useMemo<ArchItem[]>(
    () =>
      warehouseArchived.filter(
        (i) => statusFilter === 'ALL' || i.data.status === statusFilter,
      ),
    [warehouseArchived, statusFilter],
  );

  return (
    <div className="min-h-[calc(100vh-72px)] space-y-5 fade-in">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-heading">Auto-Archive</h1>
          <p className="mt-1 text-xs sm:text-sm text-ink-muted">
            Item berstatus terminal otomatis tersimpan di sini secara read-only.
          </p>
        </div>
        <div className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-semibold text-ink">
          <Archive className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
          <span>{archived.length} item tersimpan</span>
        </div>
      </div>

      {/* Filter status dropdown */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <label
          htmlFor="archive-status-filter"
          className="text-label shrink-0"
        >
          Filter status
        </label>
        <select
          id="archive-status-filter"
          aria-label="Filter status arsip"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="field min-h-[44px] w-full sm:w-auto sm:min-w-[240px] text-sm"
        >
          <option value="ALL">Semua status ({warehouseArchived.length})</option>
          {STATUS_CHIPS.map((status) => {
            const count = warehouseArchived.filter((i) => i.data.status === status).length;
            return (
              <option key={status} value={status}>
                {status} ({count})
              </option>
            );
          })}
        </select>
      </div>

      {archived.length === 0 ? (
        <div className="rounded-2xl border border-line bg-paper/50 p-6 text-center">
          <p className="text-sm font-medium text-ink-muted">
            Belum ada item yang di-archive pada filter ini.
          </p>
        </div>
      ) : (
        <>
          {/* Mobile List-Detail */}
          <div className="space-y-2 md:hidden">
            {archived.map((item) => {
              const status = item.data.status as string;
              return (
                <OfficeListItem
                  key={`${item.kind}-${item.data.id}`}
                  onPress={() => setSelectedItem(item)}
                  active={selectedItem?.data.id === item.data.id}
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-sm text-ink truncate">
                      {itemLabel(item)}
                    </div>
                    <div className="text-xs text-ink-muted truncate">
                      {KIND_LABEL[item.kind]} · {itemDate(item)}
                    </div>
                  </div>
                  <Badge variant={statusVariant(status)} className="shrink-0">
                    {status}
                  </Badge>
                </OfficeListItem>
              );
            })}
          </div>

          {/* Tablet / Desktop Card Grid */}
          <div className="hidden md:grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {archived.map((item) => {
              const status = item.data.status as string;
              return (
                <button
                  key={`${item.kind}-${item.data.id}`}
                  type="button"
                  onClick={() => setSelectedItem(item)}
                  className="text-left w-full rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau"
                >
                  <Card className="w-full h-full border border-line bg-white shadow-card">
                    <CardHeader className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider">
                          {KIND_LABEL[item.kind]}
                        </div>
                        <CardTitle className="mt-0.5 truncate">{itemLabel(item)}</CardTitle>
                      </div>
                      <Badge variant={statusVariant(status)} className="shrink-0">
                        {status}
                      </Badge>
                    </CardHeader>
                    <CardContent className="space-y-2 text-xs text-ink-muted">
                      <div>Tanggal: {itemDate(item)}</div>
                      {item.kind === 'DemoSlot' && (
                        <div className="space-y-1">
                          <div className="truncate">
                            Boxer:{' '}
                            <span className="font-semibold text-ink">
                              {userNameById.get(item.data.boxerId) ?? item.data.boxerId}
                            </span>
                          </div>
                          <div className="truncate">
                            PIC: <span className="font-semibold text-ink">{item.data.picName}</span>
                          </div>
                        </div>
                      )}
                      {item.kind === 'SalesOrder' && (
                        <div>
                          Nilai:{' '}
                          <span className="font-bold text-ink tabular">
                            {fmtRp(item.data.totalValue)}
                          </span>
                        </div>
                      )}
                      {item.kind === 'ClosingPeriod' && (
                        <div className="truncate">
                          Periode: <span className="font-semibold text-ink">{item.data.label}</span>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </button>
              );
            })}
          </div>
        </>
      )}

      {selectedItem && (
        <OfficeSheet
          open
          onClose={() => setSelectedItem(null)}
          title={itemLabel(selectedItem)}
        >
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-label">{KIND_LABEL[selectedItem.kind]}</span>
              <Badge variant={statusVariant(selectedItem.data.status)}>
                {selectedItem.data.status}
              </Badge>
            </div>
            <div className="rounded-xl border border-line bg-paper/50 p-3 space-y-2 text-xs">
              <div>
                <span className="text-ink-muted">Tanggal:</span>{' '}
                <span className="font-semibold text-ink">{itemDate(selectedItem)}</span>
              </div>
              {selectedItem.kind === 'DemoSlot' && (
                <>
                  <div>
                    <span className="text-ink-muted">Boxer:</span>{' '}
                    <span className="font-semibold text-ink">
                      {userNameById.get(selectedItem.data.boxerId) ?? selectedItem.data.boxerId}
                    </span>
                  </div>
                  <div>
                    <span className="text-ink-muted">Alamat:</span>{' '}
                    <span className="font-semibold text-ink">{selectedItem.data.address}</span>
                  </div>
                  <div>
                    <span className="text-ink-muted">PIC:</span>{' '}
                    <span className="font-semibold text-ink">
                      {selectedItem.data.picName} ({selectedItem.data.picPhone})
                    </span>
                  </div>
                </>
              )}
              {selectedItem.kind === 'SalesOrder' && (
                <>
                  <div>
                    <span className="text-ink-muted">Pelanggan:</span>{' '}
                    <span className="font-semibold text-ink">
                      {selectedItem.data.customerName}
                    </span>
                  </div>
                  <div>
                    <span className="text-ink-muted">Skema:</span>{' '}
                    <span className="font-semibold text-ink">
                      {selectedItem.data.paymentScheme}
                    </span>
                  </div>
                  <div>
                    <span className="text-ink-muted">Nilai Bruto:</span>{' '}
                    <span className="font-bold text-ink tabular">
                      {fmtRp(selectedItem.data.totalValue)}
                    </span>
                  </div>
                </>
              )}
              {selectedItem.kind === 'ClosingPeriod' && (
                <div>
                  <span className="text-ink-muted">Periode:</span>{' '}
                  <span className="font-semibold text-ink">{selectedItem.data.label}</span>
                </div>
              )}
            </div>
          </div>
        </OfficeSheet>
      )}
    </div>
  );
}
