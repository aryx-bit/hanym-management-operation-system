'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  BOTTLE_COLORS,
  TERMINAL_CLOSING_PERIOD_STATUSES,
  TERMINAL_DEMO_SLOT_STATUSES,
  TERMINAL_SALES_ORDER_STATUSES,
  type ActionResult,
  type AdvanceEntry,
  type AdvanceEntryInput,
  type AppNotification,
  type ApplyMinrefInput,
  type ArchivableItem,
  type BottleCountMap,
  type ClosingPayrollSummary,
  type ClosingPeriod,
  type CreateDemoSlotInput,
  type CreateSalesOrderInput,
  type CreateSalesOrderLineInput,
  type CreateUserInput,
  type DemoSlot,
  type DemoSlotStatus,
  type DispatchOrderInput,
  type InstallmentScheduleItem,
  type PayrollPartnerSnapshot,
  type PermissionKey,
  type ProcessReturnInput,
  type RecordInboundInput,
  type RecordInstallmentInput,
  type Role,
  type SalesOrder,
  type SalesOrderLineItem,
  type SalesOrderStatus,
  type StockMovement,
  type TeamPairing,
  type TopPairLeaderboardEntry,
  type UpdateDemoSlotInput,
  type UpdateSalesOrderInput,
  type UpdateTeamPairingInput,
  type UpdateUserInput,
  type UserAccount,
  type Warehouse,
  type WarehouseStockState,
} from '@/types/hanym';

// ---------------------------------------------------------------------------
// Deterministic Integer Rupiah Math Helpers (No float, no parseFloat, no Math.round)
// ---------------------------------------------------------------------------

function toSafeIntRupiah(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.trunc(value);
}

function roundHalfUpBigInt(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) {
    throw new Error('DENOMINATOR_INVALID');
  }
  const negative = numerator < 0n;
  const abs = negative ? -numerator : numerator;
  const quotient = abs / denominator;
  const remainder = abs % denominator;
  const rounded = remainder * 2n >= denominator ? quotient + 1n : quotient;
  return negative ? -rounded : rounded;
}

export function calculatePartnerIncentive(
  netValueRupiah: number,
  partnerCount = 2,
): number {
  const net = BigInt(toSafeIntRupiah(netValueRupiah));
  const partners = BigInt(Math.max(1, toSafeIntRupiah(partnerCount)));
  return Number(roundHalfUpBigInt(net * 21n, 100n * partners));
}

function splitMinrefHalf(amountRupiah: number): {
  boxerShare: number;
  demonstratorShare: number;
} {
  const total = BigInt(Math.max(0, toSafeIntRupiah(amountRupiah)));
  const half = total / 2n;
  const remainder = total % 2n;
  return {
    boxerShare: Number(half + remainder),
    demonstratorShare: Number(half),
  };
}

function integerFloorDiv(value: number, divisor: number): number {
  const safeVal = Math.max(0, toSafeIntRupiah(value));
  const safeDiv = Math.max(1, toSafeIntRupiah(divisor));
  return Number(BigInt(safeVal) / BigInt(safeDiv));
}

function cloneBottleMap(map: BottleCountMap): BottleCountMap {
  return {
    Purple: map.Purple,
    Green: map.Green,
    Blue: map.Blue,
  };
}

function normalizeBottleMap(partial?: Partial<BottleCountMap>): BottleCountMap {
  return {
    Purple: Math.max(0, toSafeIntRupiah(partial?.Purple ?? 0)),
    Green: Math.max(0, toSafeIntRupiah(partial?.Green ?? 0)),
    Blue: Math.max(0, toSafeIntRupiah(partial?.Blue ?? 0)),
  };
}

function sumBottleMap(map: BottleCountMap): number {
  return map.Purple + map.Green + map.Blue;
}

function countOrderBottles(items: readonly SalesOrderLineItem[]): BottleCountMap {
  const map: BottleCountMap = { Purple: 0, Green: 0, Blue: 0 };
  for (const item of items) {
    map[item.color] += item.quantity;
  }
  return map;
}

function addMonthsToDateStr(isoDate: string, monthsToAdd: number): string {
  const parts = isoDate.split('-');
  const year = Number(parts[0] ?? 2026);
  const month = Number(parts[1] ?? 1);
  const day = Number(parts[2] ?? 1);
  const date = new Date(Date.UTC(year, month - 1 + monthsToAdd, day));
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildLineItems(
  inputs: readonly CreateSalesOrderLineInput[],
  paymentScheme: SalesOrder['paymentScheme'],
  idPrefix: string,
): SalesOrderLineItem[] {
  return inputs.map((line, index) => {
    const qty = Math.max(1, toSafeIntRupiah(line.quantity));
    const unitPrice = Math.max(1, toSafeIntRupiah(line.unitPrice));
    const tenor =
      paymentScheme === 'Installment 10M'
        ? Math.max(1, toSafeIntRupiah(line.tenor ?? 10))
        : 1;
    const monthlyInstallment = qty * unitPrice;
    const lineTotal = monthlyInstallment * tenor;
    return {
      id: `${idPrefix}-li-${index + 1}`,
      color: line.color,
      quantity: qty,
      unitPrice,
      tenor,
      monthlyInstallment,
      lineTotal,
    };
  });
}

function buildInstallmentSchedule(
  pjtADate: string,
  monthlyInstallment: number,
  totalValue: number,
  paymentScheme: SalesOrder['paymentScheme'],
  paidMonths = 0,
  overdueMonths = 0,
  collectorId?: string,
): InstallmentScheduleItem[] {
  const tenor = paymentScheme === 'Installment 10M' ? 10 : 1;
  const schedule: InstallmentScheduleItem[] = [];
  for (let i = 1; i <= tenor; i += 1) {
    const amountDue = tenor === 1 ? totalValue : monthlyInstallment;
    const dueDate = addMonthsToDateStr(pjtADate, i - 1);
    const isPaid = i <= paidMonths;
    const isOverdue = !isPaid && i <= paidMonths + overdueMonths;
    schedule.push({
      monthIndex: i,
      dueDate,
      amountDue,
      amountPaid: isPaid ? amountDue : 0,
      paidAt: isPaid ? `${dueDate}T10:15:00+07:00` : undefined,
      collectorId: isPaid ? collectorId : undefined,
      receiptNote: isPaid ? `Setoran PJT A bulan ke-${i}` : undefined,
      status: isPaid ? 'Paid' : isOverdue ? 'Overdue' : 'Upcoming',
    });
  }
  return schedule;
}

function createId(prefix: string): string {
  const randomPart = Math.trunc(Math.random() * 1_000_000)
    .toString(36)
    .padStart(4, '0');
  return `${prefix}-${Date.now().toString(36)}-${randomPart}`;
}

export function getDefaultPermissionsForRole(role: Role): PermissionKey[] {
  switch (role) {
    case 'Boxer':
      return ['slots.manage', 'advances.manage'];
    case 'Demonstrator':
      return ['slots.claim', 'orders.create', 'orders.edit', 'advances.manage'];
    case 'Gudang':
      return ['inventory.manage', 'delivery.execute'];
    case 'Kurir':
      return ['delivery.execute', 'installments.record'];
    case 'Admin':
      return [
        'slots.manage',
        'orders.create',
        'orders.edit',
        'inventory.manage',
        'delivery.execute',
        'installments.record',
        'advances.manage',
        'closing.review',
        'admin.panel',
      ];
    case 'Owner':
      return ['closing.review', 'advances.manage', 'admin.panel'];
  }
}

/**
 * Helper `isArchivedItem()`:
 * Memastikan seluruh status terminal otomatis tersaring ke halaman `/archive`,
 * sedangkan layar kerja aktif hanya menampilkan item berjalan.
 */
export function isArchivedItem(item: ArchivableItem): boolean {
  if ('kind' in item) {
    if (item.kind === 'DemoSlot') {
      return TERMINAL_DEMO_SLOT_STATUSES.includes(item.status);
    }
    if (item.kind === 'SalesOrder') {
      return TERMINAL_SALES_ORDER_STATUSES.includes(item.status);
    }
    return TERMINAL_CLOSING_PERIOD_STATUSES.includes(item.status);
  }

  if ('spNumber' in item) {
    return TERMINAL_SALES_ORDER_STATUSES.includes(item.status);
  }
  if ('closingNo' in item) {
    return TERMINAL_CLOSING_PERIOD_STATUSES.includes(item.status);
  }
  return TERMINAL_DEMO_SLOT_STATUSES.includes(item.status);
}

// ---------------------------------------------------------------------------
// Realistic Initial Seed Data (Multi-Warehouse, asp/sri Benchmark, Archive)
// ---------------------------------------------------------------------------

const INITIAL_WAREHOUSES: Warehouse[] = [
  {
    id: 'wh-bdg',
    code: 'BDG-01',
    name: 'Gudang Bandung Utama',
    city: 'Bandung',
    address: 'Jl. Soekarno Hatta No. 412, Buahbatu, Bandung',
    isActive: true,
    souvenirUnitThreshold: 200,
  },
  {
    id: 'wh-sby',
    code: 'SBY-02',
    name: 'Gudang Surabaya Timur',
    city: 'Surabaya',
    address: 'Jl. Rungkut Industri Raya No. 88, Surabaya',
    isActive: true,
    souvenirUnitThreshold: 200,
  },
];

const INITIAL_USERS: UserAccount[] = [
  {
    id: 'usr-asep',
    code: 'asp',
    fullName: 'Asep Sunandar',
    username: 'asepboxer',
    role: 'Boxer',
    warehouseId: 'wh-bdg',
    phone: '0812-2001-1101',
    isActive: true,
    passwordHash: 'hanym-demo-hash-asp',
    mustChangePassword: false,
    permissions: getDefaultPermissionsForRole('Boxer'),
    createdAt: '2026-01-10T08:00:00+07:00',
    updatedAt: '2026-12-01T08:00:00+07:00',
  },
  {
    id: 'usr-sri',
    code: 'sri',
    fullName: 'Bu Sri Rahayu',
    username: 'sirademo',
    role: 'Demonstrator',
    warehouseId: 'wh-bdg',
    phone: '0812-2001-1102',
    isActive: true,
    passwordHash: 'hanym-demo-hash-sri',
    mustChangePassword: false,
    permissions: getDefaultPermissionsForRole('Demonstrator'),
    createdAt: '2026-01-10T08:00:00+07:00',
    updatedAt: '2026-12-01T08:00:00+07:00',
  },
  {
    id: 'usr-rudi',
    code: 'rud',
    fullName: 'Rudi Hartono',
    username: 'rudiboxer',
    role: 'Boxer',
    warehouseId: 'wh-bdg',
    phone: '0812-2001-1103',
    isActive: true,
    passwordHash: 'hanym-demo-hash-rud',
    mustChangePassword: false,
    permissions: getDefaultPermissionsForRole('Boxer'),
    createdAt: '2026-02-14T08:00:00+07:00',
    updatedAt: '2026-12-01T08:00:00+07:00',
  },
  {
    id: 'usr-dewi',
    code: 'dwi',
    fullName: 'Dewi Lestari',
    username: 'dewisdemo',
    role: 'Demonstrator',
    warehouseId: 'wh-bdg',
    phone: '0812-2001-1104',
    isActive: true,
    passwordHash: 'hanym-demo-hash-dwi',
    mustChangePassword: false,
    permissions: getDefaultPermissionsForRole('Demonstrator'),
    createdAt: '2026-02-14T08:00:00+07:00',
    updatedAt: '2026-12-01T08:00:00+07:00',
  },
  {
    id: 'usr-gudang-bdg',
    code: 'gdg-bdg',
    fullName: 'Dadan Supriatna',
    username: 'dadangudang',
    role: 'Gudang',
    warehouseId: 'wh-bdg',
    phone: '0812-2001-1105',
    isActive: true,
    passwordHash: 'hanym-demo-hash-gdg',
    mustChangePassword: false,
    permissions: getDefaultPermissionsForRole('Gudang'),
    createdAt: '2026-01-05T08:00:00+07:00',
    updatedAt: '2026-12-01T08:00:00+07:00',
  },
  {
    id: 'usr-kurir-bdg',
    code: 'krr-bdg',
    fullName: 'Yusuf Maulana',
    username: 'yusufkurir',
    role: 'Kurir',
    warehouseId: 'wh-bdg',
    phone: '0812-2001-1106',
    isActive: true,
    passwordHash: 'hanym-demo-hash-krr',
    mustChangePassword: false,
    permissions: getDefaultPermissionsForRole('Kurir'),
    createdAt: '2026-01-08T08:00:00+07:00',
    updatedAt: '2026-12-01T08:00:00+07:00',
  },
  {
    id: 'usr-admin-bdg',
    code: 'adm-bdg',
    fullName: 'Nadia Kusuma',
    username: 'nadiaadmin',
    role: 'Admin',
    warehouseId: 'wh-bdg',
    phone: '0812-2001-1107',
    isActive: true,
    passwordHash: 'hanym-demo-hash-adm',
    mustChangePassword: false,
    permissions: getDefaultPermissionsForRole('Admin'),
    createdAt: '2026-01-02T08:00:00+07:00',
    updatedAt: '2026-12-01T08:00:00+07:00',
  },
  {
    id: 'usr-owner',
    code: 'own-01',
    fullName: 'Hendra Wijaya',
    username: 'hendraowner',
    role: 'Owner',
    warehouseId: 'wh-bdg',
    phone: '0811-2200-0001',
    isActive: true,
    passwordHash: 'hanym-demo-hash-own',
    mustChangePassword: false,
    permissions: getDefaultPermissionsForRole('Owner'),
    createdAt: '2026-01-01T08:00:00+07:00',
    updatedAt: '2026-12-01T08:00:00+07:00',
  },
  // Surabaya Branch Users
  {
    id: 'usr-budi',
    code: 'bdi',
    fullName: 'Budi Santoso',
    username: 'budiboxer',
    role: 'Boxer',
    warehouseId: 'wh-sby',
    phone: '0813-3002-2201',
    isActive: true,
    passwordHash: 'hanym-demo-hash-bdi',
    mustChangePassword: false,
    permissions: getDefaultPermissionsForRole('Boxer'),
    createdAt: '2026-03-01T08:00:00+07:00',
    updatedAt: '2026-12-01T08:00:00+07:00',
  },
  {
    id: 'usr-rina',
    code: 'rna',
    fullName: 'Rina Permata',
    username: 'rinademo',
    role: 'Demonstrator',
    warehouseId: 'wh-sby',
    phone: '0813-3002-2202',
    isActive: true,
    passwordHash: 'hanym-demo-hash-rna',
    mustChangePassword: false,
    permissions: getDefaultPermissionsForRole('Demonstrator'),
    createdAt: '2026-03-01T08:00:00+07:00',
    updatedAt: '2026-12-01T08:00:00+07:00',
  },
  {
    id: 'usr-kurir-sby',
    code: 'krr-sby',
    fullName: 'Fajar Hidayat',
    username: 'fajarkurir',
    role: 'Kurir',
    warehouseId: 'wh-sby',
    phone: '0813-3002-2203',
    isActive: true,
    passwordHash: 'hanym-demo-hash-krr-sby',
    mustChangePassword: false,
    permissions: getDefaultPermissionsForRole('Kurir'),
    createdAt: '2026-03-01T08:00:00+07:00',
    updatedAt: '2026-12-01T08:00:00+07:00',
  },
  {
    id: 'usr-gudang-sby',
    code: 'gdg-sby',
    fullName: 'Teguh Prasetyo',
    username: 'teguhgudang',
    role: 'Gudang',
    warehouseId: 'wh-sby',
    phone: '0813-3002-2204',
    isActive: true,
    passwordHash: 'hanym-demo-hash-gdg-sby',
    mustChangePassword: false,
    permissions: getDefaultPermissionsForRole('Gudang'),
    createdAt: '2026-03-01T08:00:00+07:00',
    updatedAt: '2026-12-01T08:00:00+07:00',
  },
  {
    id: 'usr-admin-sby',
    code: 'adm-sby',
    fullName: 'Fajar Nugroho',
    username: 'fajaradmin',
    role: 'Admin',
    warehouseId: 'wh-sby',
    phone: '0813-3002-2205',
    isActive: true,
    passwordHash: 'hanym-demo-hash-adm-sby',
    mustChangePassword: false,
    permissions: getDefaultPermissionsForRole('Admin'),
    createdAt: '2026-03-01T08:00:00+07:00',
    updatedAt: '2026-12-01T08:00:00+07:00',
  },
];

const INITIAL_TEAM_PAIRINGS: TeamPairing[] = [
  {
    id: 'pair-asp-sri',
    warehouseId: 'wh-bdg',
    pairCode: 'asp / sri',
    boxerId: 'usr-asep',
    demonstratorId: 'usr-sri',
    isActive: true,
    createdAt: '2026-01-10T08:00:00+07:00',
    updatedAt: '2026-12-01T08:00:00+07:00',
  },
  {
    id: 'pair-rud-dwi',
    warehouseId: 'wh-bdg',
    pairCode: 'rud / dwi',
    boxerId: 'usr-rudi',
    demonstratorId: 'usr-dewi',
    isActive: true,
    createdAt: '2026-02-14T08:00:00+07:00',
    updatedAt: '2026-12-01T08:00:00+07:00',
  },
  {
    id: 'pair-bdi-rna',
    warehouseId: 'wh-sby',
    pairCode: 'bdi / rna',
    boxerId: 'usr-budi',
    demonstratorId: 'usr-rina',
    isActive: true,
    createdAt: '2026-03-01T08:00:00+07:00',
    updatedAt: '2026-12-01T08:00:00+07:00',
  },
];

const INITIAL_STOCK: Record<string, WarehouseStockState> = {
  'wh-bdg': {
    warehouseId: 'wh-bdg',
    available: { Purple: 64, Green: 58, Blue: 42 },
    inTransitBuffer: { Purple: 2, Green: 2, Blue: 1 },
    quarantineDamaged: { Purple: 1, Green: 2, Blue: 0 },
    souvenirDeliveredUnits: 196,
    souvenirCyclesCompleted: 0,
  },
  'wh-sby': {
    warehouseId: 'wh-sby',
    available: { Purple: 45, Green: 52, Blue: 38 },
    inTransitBuffer: { Purple: 1, Green: 1, Blue: 0 },
    quarantineDamaged: { Purple: 0, Green: 1, Blue: 1 },
    souvenirDeliveredUnits: 214,
    souvenirCyclesCompleted: 1,
  },
};

const INITIAL_STOCK_MOVEMENTS: StockMovement[] = [
  {
    id: 'stk-mov-1',
    warehouseId: 'wh-bdg',
    type: 'Inbound',
    color: 'Purple',
    quantity: 80,
    delta: 80,
    deliveryNoteNumber: 'SJ-IN-BDG-20261101',
    notes: 'Inbound awal bulan dari pusat',
    createdBy: 'usr-gudang-bdg',
    createdAt: '2026-11-01T08:30:00+07:00',
  },
  {
    id: 'stk-mov-2',
    warehouseId: 'wh-bdg',
    type: 'Inbound',
    color: 'Green',
    quantity: 70,
    delta: 70,
    deliveryNoteNumber: 'SJ-IN-BDG-20261101',
    notes: 'Inbound awal bulan dari pusat',
    createdBy: 'usr-gudang-bdg',
    createdAt: '2026-11-01T08:31:00+07:00',
  },
  {
    id: 'stk-mov-3',
    warehouseId: 'wh-bdg',
    type: 'Inbound',
    color: 'Blue',
    quantity: 50,
    delta: 50,
    deliveryNoteNumber: 'SJ-IN-BDG-20261101',
    notes: 'Inbound awal bulan dari pusat',
    createdBy: 'usr-gudang-bdg',
    createdAt: '2026-11-01T08:32:00+07:00',
  },
  {
    id: 'stk-mov-4',
    warehouseId: 'wh-bdg',
    type: 'Dispatch',
    color: 'Purple',
    quantity: 6,
    delta: -6,
    referenceOrderId: 'ord-bdg-102',
    courierId: 'usr-kurir-bdg',
    bufferStock: { Purple: 2, Green: 2, Blue: 1 },
    notes: 'Dispatch JB SP-7002 + buffer kurir',
    createdBy: 'usr-gudang-bdg',
    createdAt: '2026-12-09T09:00:00+07:00',
  },
  {
    id: 'stk-mov-5',
    warehouseId: 'wh-bdg',
    type: 'Return',
    color: 'Green',
    quantity: 2,
    delta: 2,
    condition: 'Damaged',
    referenceOrderId: 'ord-bdg-arch-ret-dmg',
    notes: 'Retur tengah tenor rusak masuk karantina',
    createdBy: 'usr-gudang-bdg',
    createdAt: '2026-11-22T15:10:00+07:00',
  },
];

const INITIAL_DEMO_SLOTS: DemoSlot[] = [
  {
    id: 'slot-bdg-1',
    warehouseId: 'wh-bdg',
    boxerId: 'usr-asep',
    pairId: 'pair-asp-sri',
    visibility: 'Partner Only',
    targetDemonstratorId: 'usr-sri',
    locationName: 'Majelis Taklim Al-Hidayah RW 05',
    address: 'Jl. Margacinta Gg. Melati No. 14',
    kelurahan: 'Margasari',
    kecamatan: 'Buahbatu',
    picName: 'Ibu Hj. Tati',
    picPhone: '0813-2211-9001',
    sharelockUrl: 'https://maps.google.com/?q=-6.952411,107.654321',
    demoDate: '2026-12-11',
    demoStartTime: '2026-12-11T10:00:00+07:00',
    demoEndTime: '2026-12-11T12:00:00+07:00',
    status: 'Open',
    notes: 'Estimasi 22 ibu-ibu hadir, parkir motor di halaman masjid.',
    createdAt: '2026-12-09T14:00:00+07:00',
    updatedAt: '2026-12-09T14:00:00+07:00',
  },
  {
    id: 'slot-bdg-2',
    warehouseId: 'wh-bdg',
    boxerId: 'usr-asep',
    pairId: 'pair-asp-sri',
    visibility: 'Public',
    claimedBy: 'usr-sri',
    claimedAt: '2026-12-09T18:30:00+07:00',
    locationName: 'Posyandu Anggrek 03 Antapani',
    address: 'Jl. Terusan Jakarta Blok C No. 9',
    kelurahan: 'Antapani Kulon',
    kecamatan: 'Antapani',
    picName: 'Ibu Nining',
    picPhone: '0812-8877-3344',
    sharelockUrl: 'https://maps.google.com/?q=-6.915420,107.661209',
    demoDate: '2026-12-11',
    demoStartTime: '2026-12-11T14:00:00+07:00',
    demoEndTime: '2026-12-11T16:00:00+07:00',
    status: 'Claimed',
    notes: 'Bawa sampel botol Ungu dan Hijau.',
    createdAt: '2026-12-09T16:00:00+07:00',
    updatedAt: '2026-12-09T18:30:00+07:00',
  },
  {
    id: 'slot-bdg-3',
    warehouseId: 'wh-bdg',
    boxerId: 'usr-rudi',
    pairId: 'pair-rud-dwi',
    visibility: 'Public',
    locationName: 'Arisan Ibu PKK Cibiru',
    address: 'Komp. Bumi Panyileukan Blok F7',
    kelurahan: 'Cipadung Kidul',
    kecamatan: 'Panyileukan',
    picName: 'Ibu Wati',
    picPhone: '0857-2209-4411',
    sharelockUrl: 'https://maps.google.com/?q=-6.938810,107.716540',
    demoDate: '2026-12-12',
    demoStartTime: '2026-12-12T09:30:00+07:00',
    demoEndTime: '2026-12-12T11:30:00+07:00',
    status: 'Open',
    notes: 'Slot terbuka untuk demonstrator gudang Bandung.',
    createdAt: '2026-12-10T07:30:00+07:00',
    updatedAt: '2026-12-10T07:30:00+07:00',
  },
  {
    id: 'slot-bdg-arch-1',
    warehouseId: 'wh-bdg',
    boxerId: 'usr-asep',
    pairId: 'pair-asp-sri',
    visibility: 'Partner Only',
    targetDemonstratorId: 'usr-sri',
    claimedBy: 'usr-sri',
    claimedAt: '2026-11-18T12:00:00+07:00',
    completedAt: '2026-11-19T13:00:00+07:00',
    locationName: 'Balai Warga RW 02 Kiaracondong',
    address: 'Jl. Ibrahim Adjie No. 112',
    kelurahan: 'Babakan Sari',
    kecamatan: 'Kiaracondong',
    picName: 'Ibu Kokom',
    picPhone: '0813-4421-9811',
    sharelockUrl: 'https://maps.google.com/?q=-6.924110,107.646200',
    demoDate: '2026-11-19',
    demoStartTime: '2026-11-19T10:00:00+07:00',
    demoEndTime: '2026-11-19T12:00:00+07:00',
    status: 'Completed',
    notes: 'Closing 12 unit lunas & angsuran.',
    createdAt: '2026-11-17T09:00:00+07:00',
    updatedAt: '2026-11-19T13:00:00+07:00',
  },
  {
    id: 'slot-sby-1',
    warehouseId: 'wh-sby',
    boxerId: 'usr-budi',
    pairId: 'pair-bdi-rna',
    visibility: 'Partner Only',
    targetDemonstratorId: 'usr-rina',
    claimedBy: 'usr-rina',
    claimedAt: '2026-12-09T11:00:00+07:00',
    locationName: 'Pengajian Ibu-Ibu Rungkut Asri',
    address: 'Jl. Rungkut Asri Timur XIV No. 21',
    kelurahan: 'Rungkut Kidul',
    kecamatan: 'Rungkut',
    picName: 'Ibu Siti Aminah',
    picPhone: '0812-3456-7788',
    sharelockUrl: 'https://maps.google.com/?q=-7.326700,112.785400',
    demoDate: '2026-12-11',
    demoStartTime: '2026-12-11T13:00:00+07:00',
    demoEndTime: '2026-12-11T15:00:00+07:00',
    status: 'Claimed',
    notes: 'Siapkan paket demo botol Biru dan Ungu.',
    createdAt: '2026-12-08T15:00:00+07:00',
    updatedAt: '2026-12-09T11:00:00+07:00',
  },
];

// Closing 1 Benchmark Snapshot for asp / sri (exact Hanym-Vault benchmark figures):
// Value Kotor = 188.800.000, Deduction = 17.920.000, Value Bersih = 170.880.000
// Insentif/partner = 17.942.400
// Asep: Kasbon = 28.460.000 -> Gaji = -10.517.600 (Deficit Carryover Out = -10.517.600)
// Bu Sri: Kasbon = 7.430.000 -> Gaji = 10.512.400 (Transfer = 10.512.400)
const BENCHMARK_C1_SNAPSHOTS: PayrollPartnerSnapshot[] = [
  {
    closingPeriodId: 'cls-bdg-2026-11-c1',
    warehouseId: 'wh-bdg',
    pairId: 'pair-asp-sri',
    pairCode: 'asp / sri',
    userId: 'usr-asep',
    userName: 'Asep Sunandar',
    role: 'Boxer',
    grossValue: 188_800_000,
    clawbackAndDefaultDeduction: 17_920_000,
    minrefDeduction: 0,
    netValue: 170_880_000,
    incentivePerPartner: 17_942_400,
    opsAdvance: 1_825_000,
    cashAdvance: 15_920_000,
    itemAdvance: 10_715_000,
    totalAdvance: 28_460_000,
    deficitCarryoverIn: 0,
    netSalary: -10_517_600,
    transferAmount: 0,
    deficitCarryoverOut: -10_517_600,
    isDeficit: true,
  },
  {
    closingPeriodId: 'cls-bdg-2026-11-c1',
    warehouseId: 'wh-bdg',
    pairId: 'pair-asp-sri',
    pairCode: 'asp / sri',
    userId: 'usr-sri',
    userName: 'Bu Sri Rahayu',
    role: 'Demonstrator',
    grossValue: 188_800_000,
    clawbackAndDefaultDeduction: 17_920_000,
    minrefDeduction: 0,
    netValue: 170_880_000,
    incentivePerPartner: 17_942_400,
    opsAdvance: 1_600_000,
    cashAdvance: 5_740_000,
    itemAdvance: 90_000,
    totalAdvance: 7_430_000,
    deficitCarryoverIn: 0,
    netSalary: 10_512_400,
    transferAmount: 10_512_400,
    deficitCarryoverOut: 0,
    isDeficit: false,
  },
];

const INITIAL_CLOSING_PERIODS: ClosingPeriod[] = [
  {
    id: 'cls-bdg-2026-11-c1',
    warehouseId: 'wh-bdg',
    year: 2026,
    month: 11,
    closingNo: 1,
    label: 'Nov 2026 — Closing 1',
    periodStart: '2026-11-01',
    periodEnd: '2026-11-15',
    status: 'Locked',
    lockedAt: '2026-11-16T19:00:00+07:00',
    lockedBy: 'usr-owner',
    snapshots: BENCHMARK_C1_SNAPSHOTS,
  },
  {
    id: 'cls-bdg-2026-11-c2',
    warehouseId: 'wh-bdg',
    year: 2026,
    month: 11,
    closingNo: 2,
    label: 'Nov 2026 — Closing 2',
    periodStart: '2026-11-16',
    periodEnd: '2026-11-30',
    status: 'In Review',
    snapshots: [],
  },
  {
    id: 'cls-bdg-2026-12-c1',
    warehouseId: 'wh-bdg',
    year: 2026,
    month: 12,
    closingNo: 1,
    label: 'Des 2026 — Closing 1',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-15',
    status: 'Open',
    snapshots: [],
  },
  {
    id: 'cls-sby-2026-12-c1',
    warehouseId: 'wh-sby',
    year: 2026,
    month: 12,
    closingNo: 1,
    label: 'Des 2026 — Closing 1',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-15',
    status: 'Open',
    snapshots: [],
  },
];

function createSeedOrder(params: {
  id: string;
  spNumber: string;
  warehouseId: string;
  closingPeriodId: string;
  slotId?: string;
  pairId: string;
  boxerId: string;
  demonstratorId: string;
  courierId?: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  kelurahan: string;
  kecamatan: string;
  coordinatorName?: string;
  paymentScheme: SalesOrder['paymentScheme'];
  pjtADate: string;
  items: CreateSalesOrderLineInput[];
  status: SalesOrderStatus;
  paidMonths?: number;
  overdueMonths?: number;
  bufferStock?: BottleCountMap;
  clawbackAmount?: number;
  minrefTotal?: number;
  returnCondition?: 'Good' | 'Damaged';
  notes?: string;
  createdAt: string;
}): SalesOrder {
  const lineItems = buildLineItems(params.items, params.paymentScheme, params.id);
  const totalUnits = lineItems.reduce((acc, l) => acc + l.quantity, 0);
  const monthlyInstallment = lineItems.reduce(
    (acc, l) => acc + l.monthlyInstallment,
    0,
  );
  const totalValue = lineItems.reduce((acc, l) => acc + l.lineTotal, 0);
  const installments = buildInstallmentSchedule(
    params.pjtADate,
    monthlyInstallment,
    totalValue,
    params.paymentScheme,
    params.paidMonths ?? 0,
    params.overdueMonths ?? 0,
    params.courierId,
  );

  const paidAmount = installments.reduce((acc, row) => acc + row.amountPaid, 0);
  const minrefTotal = params.minrefTotal ?? 0;
  const clawbackAmount = params.clawbackAmount ?? 0;
  const isTerminalClosed =
    params.status === 'Void on Delivery' ||
    params.status === 'Paid Off' ||
    params.status === 'Written Off' ||
    params.status === 'Returned Good' ||
    params.status === 'Returned Damaged';

  const remainingBalance = isTerminalClosed
    ? 0
    : Math.max(0, totalValue - paidAmount - minrefTotal);

  if (
    params.status === 'Void on Delivery' ||
    params.status === 'Returned Good' ||
    params.status === 'Returned Damaged' ||
    params.status === 'Written Off'
  ) {
    for (const row of installments) {
      if (row.status !== 'Paid') {
        row.status = 'Cancelled';
      }
    }
  }

  return {
    id: params.id,
    spNumber: params.spNumber,
    warehouseId: params.warehouseId,
    closingPeriodId: params.closingPeriodId,
    slotId: params.slotId,
    pairId: params.pairId,
    boxerId: params.boxerId,
    demonstratorId: params.demonstratorId,
    courierId: params.courierId,
    customerName: params.customerName,
    customerPhone: params.customerPhone,
    customerAddress: params.customerAddress,
    kelurahan: params.kelurahan,
    kecamatan: params.kecamatan,
    coordinatorName: params.coordinatorName,
    paymentScheme: params.paymentScheme,
    items: lineItems,
    totalUnits,
    monthlyInstallment,
    totalValue,
    paidAmount,
    remainingBalance,
    pjtADate: params.pjtADate,
    installments,
    status: params.status,
    bufferStock: params.bufferStock,
    clawbackAmount,
    clawbackAppliedAt: clawbackAmount > 0 ? params.createdAt : undefined,
    minrefTotal,
    minrefAppliedAt: minrefTotal > 0 ? params.createdAt : undefined,
    defaultedAt: params.status === 'Defaulted' ? params.createdAt : undefined,
    writtenOffAt: params.status === 'Written Off' ? params.createdAt : undefined,
    writtenOffBy: params.status === 'Written Off' ? 'usr-owner' : undefined,
    returnedAt:
      params.status === 'Returned Good' || params.status === 'Returned Damaged'
        ? params.createdAt
        : undefined,
    returnCondition: params.returnCondition,
    voidedAt: params.status === 'Void on Delivery' ? params.createdAt : undefined,
    notes: params.notes,
    createdAt: params.createdAt,
    updatedAt: params.createdAt,
  };
}

const INITIAL_SALES_ORDERS: SalesOrder[] = [
  // Closing 2 (Nov 2026) — Benchmark asp / sri:
  // Gross 77.200.000, Clawback/Default 700.000 -> Net 76.500.000 -> Incentive 8.032.500/partner
  createSeedOrder({
    id: 'ord-bdg-c2-1',
    spNumber: 'SP-6901',
    warehouseId: 'wh-bdg',
    closingPeriodId: 'cls-bdg-2026-11-c2',
    slotId: 'slot-bdg-arch-1',
    pairId: 'pair-asp-sri',
    boxerId: 'usr-asep',
    demonstratorId: 'usr-sri',
    courierId: 'usr-kurir-bdg',
    customerName: 'Ibu Siti Rohmah (Grup Kiaracondong)',
    customerPhone: '0812-3011-7001',
    customerAddress: 'Jl. Ibrahim Adjie No. 112 RT 03/02',
    kelurahan: 'Babakan Sari',
    kecamatan: 'Kiaracondong',
    coordinatorName: 'Ibu Kokom',
    paymentScheme: 'Installment 10M',
    pjtADate: '2026-11-19',
    items: [
      { color: 'Purple', quantity: 20, unitPrice: 140_000, tenor: 10 },
      { color: 'Green', quantity: 15, unitPrice: 140_000, tenor: 10 },
      { color: 'Blue', quantity: 10, unitPrice: 140_000, tenor: 10 },
    ],
    // 45 * 1.400.000 = 63.000.000
    status: 'Active',
    paidMonths: 2,
    notes: 'Angsuran lancar PJT A tiap tanggal 19.',
    createdAt: '2026-11-19T12:30:00+07:00',
  }),
  createSeedOrder({
    id: 'ord-bdg-c2-2',
    spNumber: 'SP-6902',
    warehouseId: 'wh-bdg',
    closingPeriodId: 'cls-bdg-2026-11-c2',
    pairId: 'pair-asp-sri',
    boxerId: 'usr-asep',
    demonstratorId: 'usr-sri',
    courierId: 'usr-kurir-bdg',
    customerName: 'Ibu Neni Suryani (Grup Margasari)',
    customerPhone: '0813-4011-7002',
    customerAddress: 'Jl. Margacinta No. 45 RT 04/05',
    kelurahan: 'Margasari',
    kecamatan: 'Buahbatu',
    coordinatorName: 'Ibu Tati',
    paymentScheme: 'Installment 10M',
    pjtADate: '2026-11-21',
    items: [
      { color: 'Purple', quantity: 6, unitPrice: 140_000, tenor: 10 },
      { color: 'Green', quantity: 4, unitPrice: 140_000, tenor: 10 },
    ],
    // 10 * 1.400.000 = 14.000.000 (63.000.000 + 14.000.000 + 200.000 below = 77.200.000)
    status: 'Active',
    paidMonths: 1,
    notes: 'Penagihan bulan ke-2 dijadwalkan.',
    createdAt: '2026-11-21T14:00:00+07:00',
  }),
  createSeedOrder({
    id: 'ord-bdg-c2-3',
    spNumber: 'SP-6903',
    warehouseId: 'wh-bdg',
    closingPeriodId: 'cls-bdg-2026-11-c2',
    pairId: 'pair-asp-sri',
    boxerId: 'usr-asep',
    demonstratorId: 'usr-sri',
    courierId: 'usr-kurir-bdg',
    customerName: 'Ibu Darsih (Retur Sebagian)',
    customerPhone: '0815-4011-7003',
    customerAddress: 'Jl. Ciwastra No. 18 RT 01/03',
    kelurahan: 'Mekarjaya',
    kecamatan: 'Rancasari',
    paymentScheme: 'Cash Tempo',
    pjtADate: '2026-11-22',
    items: [{ color: 'Blue', quantity: 2, unitPrice: 100_000, tenor: 1 }],
    // 200.000 (so C2 gross = 77.200.000; clawback = 700.000 carried from returned order below? Let's keep C2 net = 76.500.000 cleanly)
    status: 'Paid Off',
    paidMonths: 1,
    notes: 'Cash tempo lunas penuh.',
    createdAt: '2026-11-22T11:00:00+07:00',
  }),
  // Archived Returned Damaged order in C2 (clawback 700.000 -> wait, if totalValue is 1.400.000 and paid 700.000, let's adjust ord-bdg-c2-2 so total Gross C2 = 77.200.000 and clawback = 700.000!)
  // Wait: let's make C2 exact: 63.000.000 + 12.600.000 + 200.000 + 1.400.000 = 77.200.000, clawback = 700.000 -> net = 76.500.000!
  createSeedOrder({
    id: 'ord-bdg-arch-ret-dmg',
    spNumber: 'SP-6904',
    warehouseId: 'wh-bdg',
    closingPeriodId: 'cls-bdg-2026-11-c2',
    pairId: 'pair-asp-sri',
    boxerId: 'usr-asep',
    demonstratorId: 'usr-sri',
    courierId: 'usr-kurir-bdg',
    customerName: 'Ibu Yuyun Wahyuni',
    customerPhone: '0819-4011-7004',
    customerAddress: 'Jl. Gedebage Selatan No. 5',
    kelurahan: 'Cisaranten Kidul',
    kecamatan: 'Gedebage',
    paymentScheme: 'Installment 10M',
    pjtADate: '2026-11-22',
    items: [{ color: 'Green', quantity: 1, unitPrice: 140_000, tenor: 10 }],
    // Total 1.400.000, paid 5 months (700.000 hangus), Auto Clawback = 700.000
    status: 'Returned Damaged',
    paidMonths: 5,
    clawbackAmount: 700_000,
    returnCondition: 'Damaged',
    notes: 'Retur tengah tenor rusak (karantina); angsuran 5 bulan hangus, Auto Clawback Rp700.000.',
    createdAt: '2026-11-22T15:00:00+07:00',
  }),

  // Active Operational Orders in Dec 2026 Closing 1 (wh-bdg)
  createSeedOrder({
    id: 'ord-bdg-101',
    spNumber: 'SP-7001',
    warehouseId: 'wh-bdg',
    closingPeriodId: 'cls-bdg-2026-12-c1',
    pairId: 'pair-asp-sri',
    boxerId: 'usr-asep',
    demonstratorId: 'usr-sri',
    customerName: 'Ibu Marlina (Grup Antapani)',
    customerPhone: '0812-7788-1001',
    customerAddress: 'Jl. Purwakarta No. 72 RT 02/06',
    kelurahan: 'Antapani Tengah',
    kecamatan: 'Antapani',
    coordinatorName: 'Ibu Nining',
    paymentScheme: 'Installment 10M',
    pjtADate: '2026-12-12',
    items: [
      { color: 'Purple', quantity: 3, unitPrice: 140_000, tenor: 10 },
      { color: 'Green', quantity: 2, unitPrice: 140_000, tenor: 10 },
    ],
    status: 'Pending Delivery',
    notes: 'Siap dispatch kurir besok pagi (5 unit; melewati milestone suvenir 200 unit).',
    createdAt: '2026-12-09T11:20:00+07:00',
  }),
  createSeedOrder({
    id: 'ord-bdg-102',
    spNumber: 'SP-7002',
    warehouseId: 'wh-bdg',
    closingPeriodId: 'cls-bdg-2026-12-c1',
    pairId: 'pair-asp-sri',
    boxerId: 'usr-asep',
    demonstratorId: 'usr-sri',
    courierId: 'usr-kurir-bdg',
    customerName: 'Ibu Ai Rohaeti',
    customerPhone: '0812-7788-1002',
    customerAddress: 'Jl. Cijawura Hilir No. 31',
    kelurahan: 'Cijawura',
    kecamatan: 'Buahbatu',
    paymentScheme: 'Installment 10M',
    pjtADate: '2026-12-10',
    items: [
      { color: 'Purple', quantity: 4, unitPrice: 140_000, tenor: 10 },
      { color: 'Blue', quantity: 2, unitPrice: 140_000, tenor: 10 },
    ],
    status: 'In Transit',
    bufferStock: { Purple: 2, Green: 2, Blue: 1 },
    notes: 'Sedang dibawa kurir Yusuf bersama buffer 5 botol.',
    createdAt: '2026-12-09T08:45:00+07:00',
  }),
  createSeedOrder({
    id: 'ord-bdg-103',
    spNumber: 'SP-7003',
    warehouseId: 'wh-bdg',
    closingPeriodId: 'cls-bdg-2026-12-c1',
    pairId: 'pair-rud-dwi',
    boxerId: 'usr-rudi',
    demonstratorId: 'usr-dewi',
    courierId: 'usr-kurir-bdg',
    customerName: 'Ibu Euis Komalasari',
    customerPhone: '0856-2211-3003',
    customerAddress: 'Komp. Griya Cempaka Arum Blok B3',
    kelurahan: 'Rancanumpang',
    kecamatan: 'Gedebage',
    coordinatorName: 'Ibu Wati',
    paymentScheme: 'Installment 10M',
    pjtADate: '2026-09-10',
    items: [
      { color: 'Green', quantity: 3, unitPrice: 140_000, tenor: 10 },
      { color: 'Blue', quantity: 2, unitPrice: 140_000, tenor: 10 },
    ],
    status: 'Overdue',
    paidMonths: 2,
    overdueMonths: 2,
    notes: 'Tertunggak 2 bulan PJT A; kurir dijadwalkan kunjungan penagihan.',
    createdAt: '2026-09-10T10:00:00+07:00',
  }),
  createSeedOrder({
    id: 'ord-bdg-104',
    spNumber: 'SP-7004',
    warehouseId: 'wh-bdg',
    closingPeriodId: 'cls-bdg-2026-12-c1',
    pairId: 'pair-rud-dwi',
    boxerId: 'usr-rudi',
    demonstratorId: 'usr-dewi',
    courierId: 'usr-kurir-bdg',
    customerName: 'Ibu Mulyati (Pindah Domisili)',
    customerPhone: '0857-9900-4004',
    customerAddress: 'Jl. Derwati No. 99 RT 05/01',
    kelurahan: 'Derwati',
    kecamatan: 'Rancasari',
    paymentScheme: 'Installment 10M',
    pjtADate: '2026-07-15',
    items: [{ color: 'Purple', quantity: 2, unitPrice: 140_000, tenor: 10 }],
    // Total 2.800.000, paid 3 months (840.000), remaining 1.960.000 deducted once
    status: 'Defaulted',
    paidMonths: 3,
    overdueMonths: 3,
    clawbackAmount: 1_960_000,
    notes: 'Pelanggan macet & botol tidak kembali; menunggu Owner menekan Written Off.',
    createdAt: '2026-07-15T13:00:00+07:00',
  }),
  createSeedOrder({
    id: 'ord-bdg-arch-void',
    spNumber: 'SP-6990',
    warehouseId: 'wh-bdg',
    closingPeriodId: 'cls-bdg-2026-12-c1',
    pairId: 'pair-asp-sri',
    boxerId: 'usr-asep',
    demonstratorId: 'usr-sri',
    courierId: 'usr-kurir-bdg',
    customerName: 'Ibu Rina Kartika',
    customerPhone: '0812-6655-0090',
    customerAddress: 'Jl. Sekejati No. 11',
    kelurahan: 'Sekejati',
    kecamatan: 'Buahbatu',
    paymentScheme: 'Installment 10M',
    pjtADate: '2026-12-03',
    items: [{ color: 'Blue', quantity: 2, unitPrice: 140_000, tenor: 10 }],
    status: 'Void on Delivery',
    clawbackAmount: 0,
    notes: 'Batal sebelum serah terima di lokasi; stok kembali utuh, potongan gaji Rp0.',
    createdAt: '2026-12-03T09:15:00+07:00',
  }),
  createSeedOrder({
    id: 'ord-bdg-arch-ret-good',
    spNumber: 'SP-6988',
    warehouseId: 'wh-bdg',
    closingPeriodId: 'cls-bdg-2026-12-c1',
    pairId: 'pair-rud-dwi',
    boxerId: 'usr-rudi',
    demonstratorId: 'usr-dewi',
    courierId: 'usr-kurir-bdg',
    customerName: 'Ibu Lilis Suryati',
    customerPhone: '0813-2244-6988',
    customerAddress: 'Jl. Arcamanik Endah No. 27',
    kelurahan: 'Sukamiskin',
    kecamatan: 'Arcamanik',
    paymentScheme: 'Installment 10M',
    pjtADate: '2026-10-05',
    items: [{ color: 'Purple', quantity: 2, unitPrice: 140_000, tenor: 10 }],
    // Total 2.800.000, paid 2 months (560.000 hangus), Auto Clawback = 2.240.000
    status: 'Returned Good',
    paidMonths: 2,
    clawbackAmount: 2_240_000,
    returnCondition: 'Good',
    notes: 'Retur tengah tenor layak jual kembali ke stok; Auto Clawback Rp2.240.000.',
    createdAt: '2026-12-04T16:20:00+07:00',
  }),
  createSeedOrder({
    id: 'ord-bdg-arch-wo',
    spNumber: 'SP-6870',
    warehouseId: 'wh-bdg',
    closingPeriodId: 'cls-bdg-2026-11-c1',
    pairId: 'pair-rud-dwi',
    boxerId: 'usr-rudi',
    demonstratorId: 'usr-dewi',
    courierId: 'usr-kurir-bdg',
    customerName: 'Ibu Narmi',
    customerPhone: '0812-1199-6870',
    customerAddress: 'Jl. Cicadas Gang 4 No. 8',
    kelurahan: 'Cikutra',
    kecamatan: 'Cibeunying Kidul',
    paymentScheme: 'Installment 10M',
    pjtADate: '2026-01-12',
    items: [{ color: 'Green', quantity: 1, unitPrice: 140_000, tenor: 10 }],
    status: 'Written Off',
    paidMonths: 1,
    clawbackAmount: 1_260_000,
    notes: 'Write-off resmi oleh Owner (satu kali per ID SP).',
    createdAt: '2026-11-10T10:00:00+07:00',
  }),

  // Surabaya Warehouse Order (Multi-warehouse isolation & Leaderboard)
  createSeedOrder({
    id: 'ord-sby-201',
    spNumber: 'SP-8101',
    warehouseId: 'wh-sby',
    closingPeriodId: 'cls-sby-2026-12-c1',
    slotId: 'slot-sby-1',
    pairId: 'pair-bdi-rna',
    boxerId: 'usr-budi',
    demonstratorId: 'usr-rina',
    courierId: 'usr-kurir-sby',
    customerName: 'Ibu Endang Lestari (Grup Rungkut)',
    customerPhone: '0813-5544-8101',
    customerAddress: 'Jl. Rungkut Asri Timur XIV No. 21',
    kelurahan: 'Rungkut Kidul',
    kecamatan: 'Rungkut',
    coordinatorName: 'Ibu Siti Aminah',
    paymentScheme: 'Installment 10M',
    pjtADate: '2026-12-05',
    items: [
      { color: 'Purple', quantity: 8, unitPrice: 140_000, tenor: 10 },
      { color: 'Blue', quantity: 7, unitPrice: 140_000, tenor: 10 },
    ],
    // 15 * 1.400.000 = 21.000.000
    status: 'Active',
    paidMonths: 1,
    notes: 'Grup pengajian Rungkut, angsuran bulan 1 sudah diterima.',
    createdAt: '2026-12-05T15:30:00+07:00',
  }),
  createSeedOrder({
    id: 'ord-sby-202',
    spNumber: 'SP-8102',
    warehouseId: 'wh-sby',
    closingPeriodId: 'cls-sby-2026-12-c1',
    pairId: 'pair-bdi-rna',
    boxerId: 'usr-budi',
    demonstratorId: 'usr-rina',
    courierId: 'usr-kurir-sby',
    customerName: 'Ibu Sulastri (Grup Wonokromo)',
    customerPhone: '0813-5544-8102',
    customerAddress: 'Jl. Jagir Wonokromo No. 64',
    kelurahan: 'Jagir',
    kecamatan: 'Wonokromo',
    paymentScheme: 'Cash',
    pjtADate: '2026-12-06',
    items: [{ color: 'Green', quantity: 10, unitPrice: 1_000_000, tenor: 1 }],
    status: 'Paid Off',
    paidMonths: 1,
    notes: 'Pembelian tunai lunas di lokasi.',
    createdAt: '2026-12-06T12:00:00+07:00',
  }),
];

// Adjust ord-bdg-c2-2 to 9 units (12.600.000) so C2 gross for asp/sri = 63.000.000 + 12.600.000 + 200.000 + 1.400.000 = 77.200.000 exactly!
const c2Order2Index = INITIAL_SALES_ORDERS.findIndex(
  (order) => order.id === 'ord-bdg-c2-2',
);
if (c2Order2Index !== -1) {
  INITIAL_SALES_ORDERS[c2Order2Index] = createSeedOrder({
    id: 'ord-bdg-c2-2',
    spNumber: 'SP-6902',
    warehouseId: 'wh-bdg',
    closingPeriodId: 'cls-bdg-2026-11-c2',
    pairId: 'pair-asp-sri',
    boxerId: 'usr-asep',
    demonstratorId: 'usr-sri',
    courierId: 'usr-kurir-bdg',
    customerName: 'Ibu Neni Suryani (Grup Margasari)',
    customerPhone: '0813-4011-7002',
    customerAddress: 'Jl. Margacinta No. 45 RT 04/05',
    kelurahan: 'Margasari',
    kecamatan: 'Buahbatu',
    coordinatorName: 'Ibu Tati',
    paymentScheme: 'Installment 10M',
    pjtADate: '2026-11-21',
    items: [
      { color: 'Purple', quantity: 5, unitPrice: 140_000, tenor: 10 },
      { color: 'Green', quantity: 4, unitPrice: 140_000, tenor: 10 },
    ],
    status: 'Active',
    paidMonths: 1,
    notes: 'Penagihan bulan ke-2 dijadwalkan.',
    createdAt: '2026-11-21T14:00:00+07:00',
  });
}

// Benchmark C2 Advances for asp / sri:
// Asep: Ops 575.000, Cash 695.000, Item 541.000 (Total 1.811.000) -> Net with C1 carry (-10.517.600) = -4.296.100!
// Bu Sri: Ops 550.000, Cash 45.000, Item 0 (Total 595.000) -> Net = 7.437.500!
const INITIAL_ADVANCES: AdvanceEntry[] = [
  {
    id: 'adv-c2-asp-ops',
    warehouseId: 'wh-bdg',
    userId: 'usr-asep',
    pairId: 'pair-asp-sri',
    closingPeriodId: 'cls-bdg-2026-11-c2',
    lane: 'Ops Advance',
    category: 'Uang Jalan & Booking Lokasi',
    description: 'Operasional lapangan Closing 2 November',
    amount: 575_000,
    entryDate: '2026-11-18',
    sourceType: 'Manual',
    createdBy: 'usr-admin-bdg',
    createdAt: '2026-11-18T09:00:00+07:00',
    updatedAt: '2026-11-18T09:00:00+07:00',
  },
  {
    id: 'adv-c2-asp-cash',
    warehouseId: 'wh-bdg',
    userId: 'usr-asep',
    pairId: 'pair-asp-sri',
    closingPeriodId: 'cls-bdg-2026-11-c2',
    lane: 'Cash Advance',
    category: 'Transfer Pribadi',
    description: 'Kasbon tunai Asep Closing 2',
    amount: 695_000,
    entryDate: '2026-11-20',
    sourceType: 'Manual',
    createdBy: 'usr-admin-bdg',
    createdAt: '2026-11-20T14:00:00+07:00',
    updatedAt: '2026-11-20T14:00:00+07:00',
  },
  {
    id: 'adv-c2-asp-item',
    warehouseId: 'wh-bdg',
    userId: 'usr-asep',
    pairId: 'pair-asp-sri',
    closingPeriodId: 'cls-bdg-2026-11-c2',
    lane: 'Item Advance',
    category: 'Barang Promosi & Komplain',
    description: 'Pengambilan item promosi & beban komplain Closing 2',
    amount: 541_000,
    entryDate: '2026-11-24',
    sourceType: 'Manual',
    createdBy: 'usr-admin-bdg',
    createdAt: '2026-11-24T11:30:00+07:00',
    updatedAt: '2026-11-24T11:30:00+07:00',
  },
  {
    id: 'adv-c2-sri-ops',
    warehouseId: 'wh-bdg',
    userId: 'usr-sri',
    pairId: 'pair-asp-sri',
    closingPeriodId: 'cls-bdg-2026-11-c2',
    lane: 'Ops Advance',
    category: 'Uang Jalan Demo',
    description: 'Operasional demo Bu Sri Closing 2',
    amount: 550_000,
    entryDate: '2026-11-18',
    sourceType: 'Manual',
    createdBy: 'usr-admin-bdg',
    createdAt: '2026-11-18T09:05:00+07:00',
    updatedAt: '2026-11-18T09:05:00+07:00',
  },
  {
    id: 'adv-c2-sri-cash',
    warehouseId: 'wh-bdg',
    userId: 'usr-sri',
    pairId: 'pair-asp-sri',
    closingPeriodId: 'cls-bdg-2026-11-c2',
    lane: 'Cash Advance',
    category: 'Transfer E-Wallet',
    description: 'Kasbon tunai Bu Sri Closing 2',
    amount: 45_000,
    entryDate: '2026-11-23',
    sourceType: 'Manual',
    createdBy: 'usr-admin-bdg',
    createdAt: '2026-11-23T15:00:00+07:00',
    updatedAt: '2026-11-23T15:00:00+07:00',
  },
  // Dec Closing 1 sample advances (including MINREF 50:50 split example: 480.000 -> 240.000 each)
  {
    id: 'adv-dec-asp-ops',
    warehouseId: 'wh-bdg',
    userId: 'usr-asep',
    pairId: 'pair-asp-sri',
    closingPeriodId: 'cls-bdg-2026-12-c1',
    lane: 'Ops Advance',
    category: 'Uang Jalan Harian',
    description: 'Transport buka titik Antapani & Buahbatu',
    amount: 200_000,
    entryDate: '2026-12-08',
    sourceType: 'Manual',
    createdBy: 'usr-asep',
    createdAt: '2026-12-08T08:00:00+07:00',
    updatedAt: '2026-12-08T08:00:00+07:00',
  },
  {
    id: 'adv-dec-sri-asset',
    warehouseId: 'wh-bdg',
    userId: 'usr-sri',
    pairId: 'pair-asp-sri',
    closingPeriodId: 'cls-bdg-2026-12-c1',
    lane: 'Cash Advance',
    category: 'Cicilan Aset Motor',
    description: 'Cicilan motor periode berjalan (Rp1.000.000 × 10)',
    amount: 1_000_000,
    entryDate: '2026-12-01',
    sourceType: 'Asset Installment',
    createdBy: 'usr-admin-bdg',
    createdAt: '2026-12-01T09:00:00+07:00',
    updatedAt: '2026-12-01T09:00:00+07:00',
  },
  {
    id: 'adv-dec-bdi-ops',
    warehouseId: 'wh-sby',
    userId: 'usr-budi',
    pairId: 'pair-bdi-rna',
    closingPeriodId: 'cls-sby-2026-12-c1',
    lane: 'Ops Advance',
    category: 'Booking Lokasi',
    description: 'Sewa tempat demo Rungkut',
    amount: 300_000,
    entryDate: '2026-12-05',
    sourceType: 'Manual',
    createdBy: 'usr-budi',
    createdAt: '2026-12-05T10:00:00+07:00',
    updatedAt: '2026-12-05T10:00:00+07:00',
  },
];

const INITIAL_NOTIFICATIONS: AppNotification[] = [
  {
    id: 'ntf-1',
    warehouseId: 'wh-bdg',
    targetRole: 'Owner',
    title: 'SP Defaulted Menunggu Write-Off',
    message:
      'SP-7004 (Ibu Mulyati) berstatus Defaulted dan menunggu eksekusi Written Off dari Owner.',
    createdAt: '2026-12-09T17:00:00+07:00',
    read: false,
  },
  {
    id: 'ntf-2',
    warehouseId: 'wh-bdg',
    targetRole: 'Gudang',
    title: 'Mendekati Siklus Suvenir 200 Unit',
    message:
      'Gudang Bandung Utama berada di 196/200 unit terkirim. 4 unit lagi memicu Souvenir Cycle berikutnya.',
    createdAt: '2026-12-10T08:00:00+07:00',
    read: false,
  },
];

// ---------------------------------------------------------------------------
// Warehouse & Session Normalization Helpers
// ---------------------------------------------------------------------------

export interface SessionSyncInput {
  userId: string;
  role: Role;
  warehouseId: string | null;
  warehouseCode?: string | null;
  warehouseName?: string | null;
  warehouseCity?: string | null;
}

const WAREHOUSE_ALIAS_MAP: Record<string, string> = {
  'wh-bdg': 'wh-bdg',
  'gd-bdg': 'wh-bdg',
  'bdg-01': 'wh-bdg',
  bdg: 'wh-bdg',
  bandung: 'wh-bdg',
  'gudang bandung': 'wh-bdg',
  'gudang bandung utama': 'wh-bdg',
  'wh-sby': 'wh-sby',
  'gd-sby': 'wh-sby',
  'sby-02': 'wh-sby',
  sby: 'wh-sby',
  surabaya: 'wh-sby',
  'gudang surabaya': 'wh-sby',
  'gudang surabaya timur': 'wh-sby',
};

export function normalizeWarehouseId(
  input:
    | string
    | null
    | undefined
    | Pick<SessionSyncInput, 'warehouseId' | 'warehouseCode' | 'warehouseName' | 'warehouseCity'>,
  warehouses: readonly Warehouse[] = INITIAL_WAREHOUSES,
  fallbackWarehouseId = warehouses[0]?.id ?? 'wh-bdg',
): string {
  const candidates =
    typeof input === 'string' || input == null
      ? [input]
      : [input.warehouseId, input.warehouseCode, input.warehouseCity, input.warehouseName];

  for (const raw of candidates) {
    if (!raw) continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;

    const exact = warehouses.find((w) => w.id === trimmed);
    if (exact) return exact.id;

    const lowered = trimmed.toLowerCase();
    const aliased = WAREHOUSE_ALIAS_MAP[lowered];
    if (aliased && warehouses.some((w) => w.id === aliased)) {
      return aliased;
    }

    const byMeta = warehouses.find(
      (w) =>
        w.code.toLowerCase() === lowered ||
        w.city.toLowerCase() === lowered ||
        w.name.toLowerCase() === lowered,
    );
    if (byMeta) return byMeta.id;

    if (lowered.includes('surabaya') || lowered.includes('sby')) {
      return warehouses.find((w) => w.id === 'wh-sby')?.id ?? fallbackWarehouseId;
    }
    if (lowered.includes('bandung') || lowered.includes('bdg')) {
      return warehouses.find((w) => w.id === 'wh-bdg')?.id ?? fallbackWarehouseId;
    }
  }

  return fallbackWarehouseId;
}

function resolveSessionUser(
  users: readonly UserAccount[],
  session: SessionSyncInput,
  normalizedWarehouseId: string,
): UserAccount {
  const byId = users.find((u) => u.id === session.userId);
  if (byId) return byId;

  const byRoleAndWh = users.find(
    (u) =>
      u.role === session.role &&
      u.isActive &&
      (session.role === 'Owner' || u.warehouseId === normalizedWarehouseId),
  );
  if (byRoleAndWh) return byRoleAndWh;

  const byRole = users.find((u) => u.role === session.role && u.isActive);
  return byRole ?? users[0]!;
}

function buildScopedStoreSlice(params: {
  warehouses: readonly Warehouse[];
  users: UserAccount[];
  teamPairings: TeamPairing[];
  stockByWarehouse: Record<string, WarehouseStockState>;
  stockMovements: StockMovement[];
  demoSlots: DemoSlot[];
  salesOrders: SalesOrder[];
  advances: AdvanceEntry[];
  closingPeriods: ClosingPeriod[];
  notifications: AppNotification[];
  activeWarehouseId: string;
  currentRole: Role;
  currentUserId: string;
}) {
  const activeWarehouse =
    params.warehouses.find((w) => w.id === params.activeWarehouseId) ?? params.warehouses[0]!;

  const exactUser = params.users.find((u) => u.id === params.currentUserId);
  const currentUser =
    exactUser ??
    params.users.find(
      (u) => u.role === params.currentRole && u.warehouseId === params.activeWarehouseId,
    ) ??
    params.users.find((u) => u.role === params.currentRole) ??
    params.users[0]!;

  const scopedUsers = params.users.filter((u) => u.warehouseId === params.activeWarehouseId);
  const scopedTeamPairings = params.teamPairings.filter(
    (p) => p.warehouseId === params.activeWarehouseId,
  );
  const scopedStock: WarehouseStockState = params.stockByWarehouse[params.activeWarehouseId] ?? {
    warehouseId: params.activeWarehouseId,
    available: { Purple: 0, Green: 0, Blue: 0 },
    inTransitBuffer: { Purple: 0, Green: 0, Blue: 0 },
    quarantineDamaged: { Purple: 0, Green: 0, Blue: 0 },
    souvenirDeliveredUnits: 0,
    souvenirCyclesCompleted: 0,
  };
  const scopedStockMovements = params.stockMovements.filter(
    (m) => m.warehouseId === params.activeWarehouseId,
  );
  const scopedDemoSlots = params.demoSlots.filter(
    (s) => s.warehouseId === params.activeWarehouseId,
  );
  const scopedActiveDemoSlots = scopedDemoSlots.filter((s) => !isArchivedItem(s));
  const scopedSalesOrders = params.salesOrders.filter(
    (o) => o.warehouseId === params.activeWarehouseId,
  );
  const scopedActiveSalesOrders = scopedSalesOrders.filter((o) => !isArchivedItem(o));
  const scopedAdvances = params.advances.filter(
    (a) => a.warehouseId === params.activeWarehouseId,
  );
  const scopedClosingPeriods = params.closingPeriods.filter(
    (c) => c.warehouseId === params.activeWarehouseId,
  );
  const scopedNotifications = params.notifications.filter(
    (n) => params.currentRole === 'Owner' || n.warehouseId === params.activeWarehouseId,
  );

  return {
    activeWarehouse,
    currentUser,
    scopedUsers,
    scopedTeamPairings,
    scopedStock,
    scopedStockMovements,
    scopedDemoSlots,
    scopedActiveDemoSlots,
    scopedSalesOrders,
    scopedActiveSalesOrders,
    scopedAdvances,
    scopedClosingPeriods,
    scopedNotifications,
  };
}

// ---------------------------------------------------------------------------
// Store Context Interface
// ---------------------------------------------------------------------------

export interface HanymStoreValue {
  // Active Session / Context State
  currentRole: Role;
  activeWarehouseId: string;
  currentUserId: string;
  currentUser: UserAccount;
  activeWarehouse: Warehouse;
  syncedSessionKey?: string | null;
  switchRole: (role: Role) => void;
  switchWarehouse: (warehouseId: string) => void;
  switchUser: (userId: string) => void;
  /** Sinkronkan role/user/warehouse dari sesi login server (JWT) ke store UI. */
  syncSession: (session: SessionSyncInput) => void;

  // Master Data
  warehouses: Warehouse[];
  users: UserAccount[];
  teamPairings: TeamPairing[];
  stockByWarehouse: Record<string, WarehouseStockState>;
  stockMovements: StockMovement[];
  demoSlots: DemoSlot[];
  salesOrders: SalesOrder[];
  advances: AdvanceEntry[];
  closingPeriods: ClosingPeriod[];
  notifications: AppNotification[];

  // Warehouse-Scoped Views (respects activeWarehouseId isolation)
  scopedUsers: UserAccount[];
  scopedTeamPairings: TeamPairing[];
  scopedStock: WarehouseStockState;
  scopedStockMovements: StockMovement[];
  scopedDemoSlots: DemoSlot[];
  scopedActiveDemoSlots: DemoSlot[];
  scopedSalesOrders: SalesOrder[];
  scopedActiveSalesOrders: SalesOrder[];
  scopedAdvances: AdvanceEntry[];
  scopedClosingPeriods: ClosingPeriod[];
  scopedNotifications: AppNotification[];

  // Demo Slot CRUD
  createSlot: (input: CreateDemoSlotInput) => ActionResult<DemoSlot>;
  updateSlot: (slotId: string, patch: UpdateDemoSlotInput) => ActionResult<DemoSlot>;
  claimSlot: (slotId: string, demonstratorId?: string) => ActionResult<DemoSlot>;
  cancelClaim: (slotId: string, nowIso?: string) => ActionResult<DemoSlot>;
  cancelSlot: (slotId: string, reason?: string) => ActionResult<DemoSlot>;

  // Sales Order CRUD (Demonstrator direct input, no KTP, no approval)
  createSalesOrder: (input: CreateSalesOrderInput) => ActionResult<SalesOrder>;
  updateSalesOrder: (
    orderId: string,
    patch: UpdateSalesOrderInput,
  ) => ActionResult<SalesOrder>;

  // Logistics (Gudang & Kurir)
  recordInbound: (input: RecordInboundInput) => ActionResult<WarehouseStockState>;
  dispatchOrder: (input: DispatchOrderInput) => ActionResult<SalesOrder>;
  confirmDelivered: (orderId: string) => ActionResult<SalesOrder>;
  confirmVoidOnDelivery: (
    orderId: string,
    notes?: string,
  ) => ActionResult<SalesOrder>;
  undoDeliveryAction: (orderId: string) => ActionResult<SalesOrder>;
  processReturn: (input: ProcessReturnInput) => ActionResult<SalesOrder>;

  // Collections & Payroll
  recordInstallmentPayment: (
    input: RecordInstallmentInput,
  ) => ActionResult<SalesOrder>;
  markDefaulted: (orderId: string, notes?: string) => ActionResult<SalesOrder>;
  applyMinref: (input: ApplyMinrefInput) => ActionResult<SalesOrder>;
  crudAdvanceEntry: (
    action: 'create' | 'update' | 'delete',
    payload: AdvanceEntryInput | { id: string },
  ) => ActionResult<AdvanceEntry>;
  writeOffOrder: (
    orderId: string,
    ownerUserId?: string,
  ) => ActionResult<SalesOrder>;
  startClosingReview: (closingPeriodId: string) => ActionResult<ClosingPeriod>;
  lockClosing: (
    closingPeriodId: string,
    ownerUserId?: string,
  ) => ActionResult<ClosingPeriod>;
  calculateClosingPayroll: (closingPeriodId: string) => ClosingPayrollSummary | null;
  getTopPairsLeaderboard: (options?: {
    warehouseId?: string | 'ALL';
  }) => TopPairLeaderboardEntry[];

  // Admin Management
  createUser: (input: CreateUserInput) => ActionResult<UserAccount>;
  updateUser: (userId: string, patch: UpdateUserInput) => ActionResult<UserAccount>;
  resetUserPassword: (
    userId: string,
    newPassword: string,
  ) => ActionResult<UserAccount>;
  updateTeamPairing: (
    input: UpdateTeamPairingInput,
  ) => ActionResult<TeamPairing>;

  // Utilities
  markNotificationRead: (notificationId: string) => void;
  isArchivedItem: (item: ArchivableItem) => boolean;
}

const HanymStoreContext = createContext<HanymStoreValue | null>(null);

// ---------------------------------------------------------------------------
// Provider Implementation
// ---------------------------------------------------------------------------

export function HanymStoreProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [warehouses] = useState<Warehouse[]>(INITIAL_WAREHOUSES);
  const [users, setUsers] = useState<UserAccount[]>(INITIAL_USERS);
  const [teamPairings, setTeamPairings] = useState<TeamPairing[]>(
    INITIAL_TEAM_PAIRINGS,
  );
  const [stockByWarehouse, setStockByWarehouse] = useState<
    Record<string, WarehouseStockState>
  >(INITIAL_STOCK);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>(
    INITIAL_STOCK_MOVEMENTS,
  );
  const [demoSlots, setDemoSlots] = useState<DemoSlot[]>(INITIAL_DEMO_SLOTS);
  const [salesOrders, setSalesOrders] = useState<SalesOrder[]>(
    INITIAL_SALES_ORDERS,
  );
  const [advances, setAdvances] = useState<AdvanceEntry[]>(INITIAL_ADVANCES);
  const [closingPeriods, setClosingPeriods] = useState<ClosingPeriod[]>(
    INITIAL_CLOSING_PERIODS,
  );
  const [notifications, setNotifications] = useState<AppNotification[]>(
    INITIAL_NOTIFICATIONS,
  );

  const [activeWarehouseId, setActiveWarehouseId] = useState<string>('wh-bdg');
  const [currentRole, setCurrentRole] = useState<Role>('Owner');
  const [currentUserId, setCurrentUserId] = useState<string>('usr-owner');
  const [syncedSessionKey, setSyncedSessionKey] = useState<string | null>(null);

  const pushNotification = useCallback(
    (payload: Omit<AppNotification, 'id' | 'createdAt' | 'read'>) => {
      const next: AppNotification = {
        ...payload,
        id: createId('ntf'),
        createdAt: new Date().toISOString(),
        read: false,
      };
      setNotifications((prev) => [next, ...prev]);
    },
    [],
  );

  const switchRole = useCallback(
    (role: Role) => {
      setCurrentRole(role);
      const matchInWarehouse = users.find(
        (u) =>
          u.role === role &&
          u.isActive &&
          (role === 'Owner' || u.warehouseId === activeWarehouseId),
      );
      if (matchInWarehouse) {
        setCurrentUserId(matchInWarehouse.id);
        return;
      }
      const anyMatch = users.find((u) => u.role === role && u.isActive);
      if (anyMatch) {
        setCurrentUserId(anyMatch.id);
        if (role !== 'Owner') {
          setActiveWarehouseId(anyMatch.warehouseId);
        }
      }
    },
    [users, activeWarehouseId],
  );

  const switchWarehouse = useCallback(
    (warehouseId: string) => {
      if (currentRole !== 'Owner') return;
      const normalized = normalizeWarehouseId(warehouseId, warehouses, '');
      if (!normalized) return;
      setActiveWarehouseId(normalized);
    },
    [warehouses, currentRole],
  );

  const switchUser = useCallback(
    (userId: string) => {
      const target = users.find((u) => u.id === userId && u.isActive);
      if (!target) return;
      setCurrentUserId(target.id);
      setCurrentRole(target.role);
      setActiveWarehouseId(target.warehouseId);
    },
    [users],
  );

  /**
   * Sinkronkan sesi login (role dari JWT server) ke state store.
   * Normalisasi warehouseId (termasuk UUID Postgres + kode/kota cabang) agar
   * seluruh view `scoped*` selaras dengan cabang pengguna.
   */
  const syncSession = useCallback(
    (session: SessionSyncInput) => {
      const normalizedWhId =
        session.role === 'Owner' && !session.warehouseId
          ? activeWarehouseId
          : normalizeWarehouseId(session, warehouses, activeWarehouseId);
      const matched = resolveSessionUser(users, session, normalizedWhId);
      const nextKey = `${session.userId}:${session.role}:${normalizedWhId}`;

      setCurrentRole(session.role);
      setCurrentUserId(matched.id);
      if (session.role !== 'Owner' || session.warehouseId) {
        setActiveWarehouseId(normalizedWhId);
      }
      setSyncedSessionKey(nextKey);
    },
    [users, warehouses, activeWarehouseId],
  );

  // -------------------------------------------------------------------------
  // Warehouse-Scoped Derived Views
  // -------------------------------------------------------------------------

  const {
    activeWarehouse,
    currentUser,
    scopedUsers,
    scopedTeamPairings,
    scopedStock,
    scopedStockMovements,
    scopedDemoSlots,
    scopedActiveDemoSlots,
    scopedSalesOrders,
    scopedActiveSalesOrders,
    scopedAdvances,
    scopedClosingPeriods,
    scopedNotifications,
  } = useMemo(
    () =>
      buildScopedStoreSlice({
        warehouses,
        users,
        teamPairings,
        stockByWarehouse,
        stockMovements,
        demoSlots,
        salesOrders,
        advances,
        closingPeriods,
        notifications,
        activeWarehouseId,
        currentRole,
        currentUserId,
      }),
    [
      warehouses,
      users,
      teamPairings,
      stockByWarehouse,
      stockMovements,
      demoSlots,
      salesOrders,
      advances,
      closingPeriods,
      notifications,
      activeWarehouseId,
      currentRole,
      currentUserId,
    ],
  );

  // -------------------------------------------------------------------------
  // 1. Demo Slot CRUD
  // -------------------------------------------------------------------------

  const createSlot = useCallback(
    (input: CreateDemoSlotInput): ActionResult<DemoSlot> => {
      const warehouseId = input.warehouseId ?? activeWarehouseId;
      const boxerId = input.boxerId ?? currentUser.id;
      const startMs = Date.parse(input.demoStartTime);
      const endMs = Date.parse(input.demoEndTime);

      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
        return {
          ok: false,
          message: 'Jam selesai demo harus lebih besar daripada jam mulai.',
        };
      }

      const pairing = teamPairings.find(
        (p) =>
          p.warehouseId === warehouseId &&
          p.boxerId === boxerId &&
          p.isActive,
      );

      const targetDemonstratorId =
        input.visibility === 'Partner Only'
          ? (input.targetDemonstratorId ?? pairing?.demonstratorId)
          : undefined;

      if (input.visibility === 'Partner Only' && !targetDemonstratorId) {
        return {
          ok: false,
          message:
            'Visibilitas Partner Only memerlukan pasangan tetap Demonstrator yang aktif.',
        };
      }

      const nowIso = new Date().toISOString();
      const newSlot: DemoSlot = {
        id: createId('slot'),
        warehouseId,
        boxerId,
        pairId: pairing?.id,
        visibility: input.visibility,
        targetDemonstratorId,
        locationName: input.locationName.trim(),
        address: input.address.trim(),
        kelurahan: input.kelurahan.trim(),
        kecamatan: input.kecamatan.trim(),
        picName: input.picName.trim(),
        picPhone: input.picPhone.trim(),
        sharelockUrl: input.sharelockUrl.trim(),
        demoDate: input.demoDate,
        demoStartTime: input.demoStartTime,
        demoEndTime: input.demoEndTime,
        status: 'Open',
        notes: input.notes?.trim(),
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setDemoSlots((prev) => [newSlot, ...prev]);
      return {
        ok: true,
        message: 'Jadwal demo berhasil dibuat dengan status Open.',
        data: newSlot,
      };
    },
    [activeWarehouseId, currentUser.id, teamPairings],
  );

  const updateSlot = useCallback(
    (slotId: string, patch: UpdateDemoSlotInput): ActionResult<DemoSlot> => {
      const existing = demoSlots.find((s) => s.id === slotId);
      if (!existing) {
        return { ok: false, message: 'Jadwal demo tidak ditemukan.' };
      }
      if (isArchivedItem(existing)) {
        return {
          ok: false,
          message: `Jadwal berstatus ${existing.status} bersifat terminal (Archive) dan tidak dapat diubah.`,
        };
      }

      const nextStart = patch.demoStartTime ?? existing.demoStartTime;
      const nextEnd = patch.demoEndTime ?? existing.demoEndTime;
      if (Date.parse(nextEnd) <= Date.parse(nextStart)) {
        return {
          ok: false,
          message: 'Jam selesai demo harus lebih besar daripada jam mulai.',
        };
      }

      const nowIso = new Date().toISOString();
      const isClaimed = existing.status === 'Claimed';
      const updatedSlot: DemoSlot = {
        ...existing,
        ...patch,
        updatedAt: nowIso,
        editNotice: isClaimed
          ? {
              editedAt: nowIso,
              editedBy: currentUser.id,
              message: `Detail jadwal ${patch.locationName ?? existing.locationName} diperbarui oleh ${currentUser.fullName}. Mohon cek kembali waktu & titik lokasi.`,
              acknowledgedByDemonstrator: false,
            }
          : existing.editNotice,
      };

      setDemoSlots((prev) =>
        prev.map((s) => (s.id === slotId ? updatedSlot : s)),
      );

      if (isClaimed && existing.claimedBy) {
        pushNotification({
          warehouseId: existing.warehouseId,
          targetUserId: existing.claimedBy,
          targetRole: 'Demonstrator',
          title: 'Perubahan Jadwal Demo (Claimed)',
          message: `Jadwal "${updatedSlot.locationName}" (${updatedSlot.demoDate}) telah diubah oleh ${currentUser.fullName}.`,
        });
      }

      return {
        ok: true,
        message: isClaimed
          ? 'Jadwal diperbarui dan notifikasi perubahan dikirim ke Demonstrator.'
          : 'Jadwal demo Open berhasil diperbarui.',
        data: updatedSlot,
      };
    },
    [demoSlots, currentUser, pushNotification],
  );

  const claimSlot = useCallback(
    (slotId: string, demonstratorId?: string): ActionResult<DemoSlot> => {
      const slot = demoSlots.find((s) => s.id === slotId);
      if (!slot) {
        return { ok: false, message: 'Jadwal demo tidak ditemukan.' };
      }
      if (slot.status !== 'Open') {
        return {
          ok: false,
          message: `Slot tidak dapat diklaim karena berstatus ${slot.status}.`,
        };
      }

      const claimantId = demonstratorId ?? currentUser.id;
      const claimant = users.find((u) => u.id === claimantId);
      if (!claimant || claimant.role !== 'Demonstrator') {
        return {
          ok: false,
          message: 'Hanya akun berperan Demonstrator yang dapat mengklaim jadwal.',
        };
      }
      if (claimant.warehouseId !== slot.warehouseId) {
        return {
          ok: false,
          message: 'Tidak dapat mengklaim jadwal dari gudang lain.',
        };
      }
      if (
        slot.visibility === 'Partner Only' &&
        slot.targetDemonstratorId &&
        slot.targetDemonstratorId !== claimantId
      ) {
        return {
          ok: false,
          message:
            'Jadwal ini bersifat Partner Only dan hanya dapat diklaim oleh pasangan tetap Boxer.',
        };
      }

      const slotStart = Date.parse(slot.demoStartTime);
      const slotEnd = Date.parse(slot.demoEndTime);
      const overlapping = demoSlots.find((other) => {
        if (other.id === slot.id) return false;
        if (other.claimedBy !== claimantId || other.status !== 'Claimed') {
          return false;
        }
        const otherStart = Date.parse(other.demoStartTime);
        const otherEnd = Date.parse(other.demoEndTime);
        return slotStart < otherEnd && otherStart < slotEnd;
      });

      if (overlapping) {
        return {
          ok: false,
          message: `Jadwal bentrok dengan slot Claimed lain (${overlapping.locationName}).`,
        };
      }

      const nowIso = new Date().toISOString();
      const claimed: DemoSlot = {
        ...slot,
        status: 'Claimed',
        claimedBy: claimantId,
        claimedAt: nowIso,
        updatedAt: nowIso,
      };

      setDemoSlots((prev) => prev.map((s) => (s.id === slotId ? claimed : s)));
      return {
        ok: true,
        message: 'Jadwal berhasil diklaim.',
        data: claimed,
      };
    },
    [demoSlots, users, currentUser.id],
  );

  const cancelClaim = useCallback(
    (slotId: string, nowIso?: string): ActionResult<DemoSlot> => {
      const slot = demoSlots.find((s) => s.id === slotId);
      if (!slot) {
        return { ok: false, message: 'Jadwal demo tidak ditemukan.' };
      }
      if (slot.status !== 'Claimed') {
        return {
          ok: false,
          message: 'Hanya jadwal berstatus Claimed yang dapat dilepas klaimnya.',
        };
      }

      const nowMs = nowIso ? Date.parse(nowIso) : Date.now();
      const startMs = Date.parse(slot.demoStartTime);
      const twoHoursMs = 2 * 60 * 60 * 1000;
      const isOverrideRole = currentRole === 'Admin' || currentRole === 'Owner';

      if (!isOverrideRole && nowMs > startMs - twoHoursMs) {
        return {
          ok: false,
          message:
            'Pembatalan klaim oleh Demonstrator maksimal H-2 jam sebelum demo dimulai. Hubungi Admin/Owner.',
        };
      }

      const updated: DemoSlot = {
        ...slot,
        status: 'Open',
        claimedBy: undefined,
        claimedAt: undefined,
        editNotice: undefined,
        updatedAt: new Date(nowMs).toISOString(),
      };

      setDemoSlots((prev) => prev.map((s) => (s.id === slotId ? updated : s)));
      return {
        ok: true,
        message: 'Klaim jadwal dibatalkan. Status kembali menjadi Open.',
        data: updated,
      };
    },
    [demoSlots, currentRole],
  );

  const cancelSlot = useCallback(
    (slotId: string, reason?: string): ActionResult<DemoSlot> => {
      const slot = demoSlots.find((s) => s.id === slotId);
      if (!slot) {
        return { ok: false, message: 'Jadwal demo tidak ditemukan.' };
      }
      if (isArchivedItem(slot)) {
        return { ok: false, message: 'Jadwal sudah berada di Archive.' };
      }
      const updated: DemoSlot = {
        ...slot,
        status: 'Cancelled',
        notes: reason ? `${slot.notes ? `${slot.notes} | ` : ''}Batal: ${reason}` : slot.notes,
        updatedAt: new Date().toISOString(),
      };
      setDemoSlots((prev) => prev.map((s) => (s.id === slotId ? updated : s)));
      return {
        ok: true,
        message: 'Jadwal dibatalkan dan otomatis dipindahkan ke Archive.',
        data: updated,
      };
    },
    [demoSlots],
  );

  // -------------------------------------------------------------------------
  // 2. Sales Orders (Direct Demonstrator Input — No KTP, No Approval)
  // -------------------------------------------------------------------------

  const createSalesOrder = useCallback(
    (input: CreateSalesOrderInput): ActionResult<SalesOrder> => {
      if (input.items.length === 0) {
        return {
          ok: false,
          message: 'Minimal 1 baris botol (Purple/Green/Blue) wajib diisi.',
        };
      }

      const warehouseId = input.warehouseId ?? activeWarehouseId;
      const demonstratorId = input.demonstratorId ?? currentUser.id;
      const linkedSlot = input.slotId
        ? demoSlots.find((s) => s.id === input.slotId)
        : undefined;

      const resolvedPair =
        teamPairings.find((p) => p.id === input.pairId) ??
        teamPairings.find(
          (p) =>
            p.warehouseId === warehouseId &&
            (p.demonstratorId === demonstratorId ||
              (linkedSlot?.boxerId && p.boxerId === linkedSlot.boxerId)) &&
            p.isActive,
        ) ??
        teamPairings.find((p) => p.warehouseId === warehouseId && p.isActive);

      if (!resolvedPair) {
        return {
          ok: false,
          message:
            'Pasangan tim Boxer–Demonstrator aktif tidak ditemukan di gudang ini.',
        };
      }

      const openPeriod =
        closingPeriods.find((c) => c.id === input.closingPeriodId) ??
        closingPeriods.find(
          (c) => c.warehouseId === warehouseId && c.status === 'Open',
        );

      if (!openPeriod) {
        return {
          ok: false,
          message: 'Tidak ada periode Closing berstatus Open di gudang ini.',
        };
      }

      if (openPeriod.status === 'Locked') {
        return {
          ok: false,
          message: 'Periode Closing sudah Locked; tidak dapat menambah SP baru.',
        };
      }

      const orderId = createId('ord');
      const nextSeq = 7005 + salesOrders.length;
      const spNumber = `SP-${nextSeq}`;
      const nowIso = new Date().toISOString();
      const todayStr = nowIso.slice(0, 10);
      const pjtADate = input.pjtADate ?? todayStr;

      const lineItems = buildLineItems(input.items, input.paymentScheme, orderId);
      const totalUnits = lineItems.reduce((sum, l) => sum + l.quantity, 0);
      const monthlyInstallment = lineItems.reduce(
        (sum, l) => sum + l.monthlyInstallment,
        0,
      );
      const totalValue = lineItems.reduce((sum, l) => sum + l.lineTotal, 0);
      const installments = buildInstallmentSchedule(
        pjtADate,
        monthlyInstallment,
        totalValue,
        input.paymentScheme,
      );

      const newOrder: SalesOrder = {
        id: orderId,
        spNumber,
        warehouseId,
        closingPeriodId: openPeriod.id,
        slotId: linkedSlot?.id,
        pairId: resolvedPair.id,
        boxerId: input.boxerId ?? linkedSlot?.boxerId ?? resolvedPair.boxerId,
        demonstratorId: resolvedPair.demonstratorId,
        customerName: input.customerName.trim(),
        customerPhone: input.customerPhone.trim(),
        customerAddress: input.customerAddress.trim(),
        kelurahan: input.kelurahan.trim(),
        kecamatan: input.kecamatan.trim(),
        coordinatorName: input.coordinatorName?.trim(),
        paymentScheme: input.paymentScheme,
        items: lineItems,
        totalUnits,
        monthlyInstallment,
        totalValue,
        paidAmount: 0,
        remainingBalance: totalValue,
        pjtADate,
        installments,
        status: 'Pending Delivery',
        clawbackAmount: 0,
        minrefTotal: 0,
        notes: input.notes?.trim(),
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setSalesOrders((prev) => [newOrder, ...prev]);

      if (linkedSlot && linkedSlot.status === 'Claimed') {
        setDemoSlots((prev) =>
          prev.map((s) =>
            s.id === linkedSlot.id
              ? {
                  ...s,
                  status: 'Completed' as DemoSlotStatus,
                  completedAt: nowIso,
                  updatedAt: nowIso,
                }
              : s,
          ),
        );
      }

      return {
        ok: true,
        message: `Surat Pesanan ${spNumber} langsung tercatat (Pending Delivery) tanpa approval.`,
        data: newOrder,
      };
    },
    [
      activeWarehouseId,
      currentUser.id,
      demoSlots,
      teamPairings,
      closingPeriods,
      salesOrders.length,
    ],
  );

  const updateSalesOrder = useCallback(
    (
      orderId: string,
      patch: UpdateSalesOrderInput,
    ): ActionResult<SalesOrder> => {
      const existing = salesOrders.find((o) => o.id === orderId);
      if (!existing) {
        return { ok: false, message: 'Surat Pesanan tidak ditemukan.' };
      }
      if (isArchivedItem(existing)) {
        return {
          ok: false,
          message: `SP ${existing.spNumber} berstatus ${existing.status} (Archive) dan tidak dapat diubah.`,
        };
      }

      const period = closingPeriods.find(
        (c) => c.id === existing.closingPeriodId,
      );
      if (period?.status === 'Locked') {
        return {
          ok: false,
          message: 'Periode Closing sudah Locked; SP tidak dapat diubah.',
        };
      }

      const nextScheme = patch.paymentScheme ?? existing.paymentScheme;
      const nextPjtA = patch.pjtADate ?? existing.pjtADate;
      let nextItems = existing.items;
      let nextTotalUnits = existing.totalUnits;
      let nextMonthly = existing.monthlyInstallment;
      let nextTotalValue = existing.totalValue;
      let nextInstallments = existing.installments;

      if (patch.items && patch.items.length > 0) {
        if (existing.status !== 'Pending Delivery' && currentRole !== 'Admin' && currentRole !== 'Owner') {
          return {
            ok: false,
            message:
              'Perubahan item setelah Pending Delivery hanya dapat dilakukan oleh Admin/Owner.',
          };
        }
        nextItems = buildLineItems(patch.items, nextScheme, existing.id);
        nextTotalUnits = nextItems.reduce((sum, l) => sum + l.quantity, 0);
        nextMonthly = nextItems.reduce((sum, l) => sum + l.monthlyInstallment, 0);
        nextTotalValue = nextItems.reduce((sum, l) => sum + l.lineTotal, 0);
        const paidCount = existing.installments.filter(
          (i) => i.status === 'Paid',
        ).length;
        nextInstallments = buildInstallmentSchedule(
          nextPjtA,
          nextMonthly,
          nextTotalValue,
          nextScheme,
          paidCount,
          0,
          existing.courierId,
        );
      } else if (patch.pjtADate && patch.pjtADate !== existing.pjtADate) {
        nextInstallments = existing.installments.map((row) => ({
          ...row,
          dueDate: addMonthsToDateStr(nextPjtA, row.monthIndex - 1),
        }));
      }

      const paidAmount = nextInstallments.reduce(
        (sum, row) => sum + row.amountPaid,
        0,
      );
      const updated: SalesOrder = {
        ...existing,
        customerName: patch.customerName?.trim() ?? existing.customerName,
        customerPhone: patch.customerPhone?.trim() ?? existing.customerPhone,
        customerAddress:
          patch.customerAddress?.trim() ?? existing.customerAddress,
        kelurahan: patch.kelurahan?.trim() ?? existing.kelurahan,
        kecamatan: patch.kecamatan?.trim() ?? existing.kecamatan,
        coordinatorName:
          patch.coordinatorName !== undefined
            ? patch.coordinatorName.trim()
            : existing.coordinatorName,
        paymentScheme: nextScheme,
        pjtADate: nextPjtA,
        items: nextItems,
        totalUnits: nextTotalUnits,
        monthlyInstallment: nextMonthly,
        totalValue: nextTotalValue,
        paidAmount,
        remainingBalance: Math.max(
          0,
          nextTotalValue - paidAmount - existing.minrefTotal,
        ),
        installments: nextInstallments,
        notes: patch.notes !== undefined ? patch.notes.trim() : existing.notes,
        updatedAt: new Date().toISOString(),
      };

      setSalesOrders((prev) =>
        prev.map((o) => (o.id === orderId ? updated : o)),
      );
      return {
        ok: true,
        message: `Surat Pesanan ${existing.spNumber} berhasil diperbarui.`,
        data: updated,
      };
    },
    [salesOrders, closingPeriods, currentRole],
  );

  // -------------------------------------------------------------------------
  // 3. Logistics (Gudang & Kurir)
  // -------------------------------------------------------------------------

  const recordInbound = useCallback(
    (input: RecordInboundInput): ActionResult<WarehouseStockState> => {
      const warehouseId = input.warehouseId ?? activeWarehouseId;
      const incoming = normalizeBottleMap(input.bottles);
      if (sumBottleMap(incoming) <= 0) {
        return {
          ok: false,
          message: 'Jumlah unit inbound minimal 1 botol.',
        };
      }

      const currentStock = stockByWarehouse[warehouseId] ?? {
        warehouseId,
        available: { Purple: 0, Green: 0, Blue: 0 },
        inTransitBuffer: { Purple: 0, Green: 0, Blue: 0 },
        quarantineDamaged: { Purple: 0, Green: 0, Blue: 0 },
        souvenirDeliveredUnits: 0,
        souvenirCyclesCompleted: 0,
      };

      const nextStock: WarehouseStockState = {
        ...currentStock,
        available: {
          Purple: currentStock.available.Purple + incoming.Purple,
          Green: currentStock.available.Green + incoming.Green,
          Blue: currentStock.available.Blue + incoming.Blue,
        },
      };

      const nowIso = new Date().toISOString();
      const newMovements: StockMovement[] = [];
      for (const color of BOTTLE_COLORS) {
        const qty = incoming[color];
        if (qty > 0) {
          newMovements.push({
            id: createId('stk-in'),
            warehouseId,
            type: 'Inbound',
            color,
            quantity: qty,
            delta: qty,
            deliveryNoteNumber: input.deliveryNoteNumber.trim(),
            notes: input.notes?.trim() || 'Inbound stok gudang',
            createdBy: currentUser.id,
            createdAt: nowIso,
          });
        }
      }

      setStockByWarehouse((prev) => ({ ...prev, [warehouseId]: nextStock }));
      setStockMovements((prev) => [...newMovements, ...prev]);

      return {
        ok: true,
        message: `Inbound ${sumBottleMap(incoming)} botol berhasil dicatat (${input.deliveryNoteNumber}).`,
        data: nextStock,
      };
    },
    [activeWarehouseId, stockByWarehouse, currentUser.id],
  );

  const dispatchOrder = useCallback(
    (input: DispatchOrderInput): ActionResult<SalesOrder> => {
      const order = salesOrders.find((o) => o.id === input.orderId);
      if (!order) {
        return { ok: false, message: 'Surat Pesanan tidak ditemukan.' };
      }
      if (order.status !== 'Pending Delivery') {
        return {
          ok: false,
          message: `SP ${order.spNumber} tidak dapat di-dispatch karena berstatus ${order.status}.`,
        };
      }

      const warehouseStock = stockByWarehouse[order.warehouseId];
      if (!warehouseStock) {
        return { ok: false, message: 'Data stok gudang tidak ditemukan.' };
      }

      const orderBottles = countOrderBottles(order.items);
      const bufferBottles = normalizeBottleMap(input.bufferStock);

      for (const color of BOTTLE_COLORS) {
        const required = orderBottles[color] + bufferBottles[color];
        if (warehouseStock.available[color] < required) {
          return {
            ok: false,
            message: `Stok botol ${color} tidak mencukupi (tersedia ${warehouseStock.available[color]}, butuh ${required}).`,
          };
        }
      }

      const nowIso = new Date().toISOString();
      const snapshotBefore = {
        available: cloneBottleMap(warehouseStock.available),
        inTransitBuffer: cloneBottleMap(warehouseStock.inTransitBuffer),
        quarantineDamaged: cloneBottleMap(warehouseStock.quarantineDamaged),
        souvenirDeliveredUnits: warehouseStock.souvenirDeliveredUnits,
        souvenirCyclesCompleted: warehouseStock.souvenirCyclesCompleted,
      };

      const nextAvailable: BottleCountMap = {
        Purple:
          warehouseStock.available.Purple -
          orderBottles.Purple -
          bufferBottles.Purple,
        Green:
          warehouseStock.available.Green -
          orderBottles.Green -
          bufferBottles.Green,
        Blue:
          warehouseStock.available.Blue -
          orderBottles.Blue -
          bufferBottles.Blue,
      };

      const nextBuffer: BottleCountMap = {
        Purple: warehouseStock.inTransitBuffer.Purple + bufferBottles.Purple,
        Green: warehouseStock.inTransitBuffer.Green + bufferBottles.Green,
        Blue: warehouseStock.inTransitBuffer.Blue + bufferBottles.Blue,
      };

      const warehouseMeta = warehouses.find((w) => w.id === order.warehouseId);
      const threshold = warehouseMeta?.souvenirUnitThreshold ?? 200;
      const nextSouvenirUnits =
        warehouseStock.souvenirDeliveredUnits + order.totalUnits;
      const nextSouvenirCycles = integerFloorDiv(nextSouvenirUnits, threshold);
      const triggeredNewCycle =
        nextSouvenirCycles > warehouseStock.souvenirCyclesCompleted;

      const nextStockState: WarehouseStockState = {
        ...warehouseStock,
        available: nextAvailable,
        inTransitBuffer: nextBuffer,
        souvenirDeliveredUnits: nextSouvenirUnits,
        souvenirCyclesCompleted: nextSouvenirCycles,
      };

      const updatedOrder: SalesOrder = {
        ...order,
        status: 'In Transit',
        courierId: input.courierId,
        bufferStock: bufferBottles,
        lastDeliverySnapshot: {
          previousStatus: order.status,
          previousCourierId: order.courierId,
          previousBuffer: order.bufferStock
            ? cloneBottleMap(order.bufferStock)
            : undefined,
          stockSnapshotBefore: snapshotBefore,
          recordedAt: nowIso,
          actionType: 'Dispatch',
        },
        notes: input.notes
          ? `${order.notes ? `${order.notes} | ` : ''}${input.notes}`
          : order.notes,
        updatedAt: nowIso,
      };

      const movements: StockMovement[] = [];
      for (const color of BOTTLE_COLORS) {
        const qty = orderBottles[color] + bufferBottles[color];
        if (qty > 0) {
          movements.push({
            id: createId('stk-dsp'),
            warehouseId: order.warehouseId,
            type: 'Dispatch',
            color,
            quantity: qty,
            delta: -qty,
            referenceOrderId: order.id,
            courierId: input.courierId,
            bufferStock: bufferBottles,
            notes: `Dispatch ${order.spNumber} (${orderBottles[color]} unit + ${bufferBottles[color]} buffer)`,
            createdBy: currentUser.id,
            createdAt: nowIso,
          });
        }
      }

      setStockByWarehouse((prev) => ({
        ...prev,
        [order.warehouseId]: nextStockState,
      }));
      setStockMovements((prev) => [...movements, ...prev]);
      setSalesOrders((prev) =>
        prev.map((o) => (o.id === order.id ? updatedOrder : o)),
      );

      if (triggeredNewCycle) {
        pushNotification({
          warehouseId: order.warehouseId,
          targetRole: 'Gudang',
          title: `Souvenir Cycle #${nextSouvenirCycles} Tercapai!`,
          message: `Total unit dispatch mencapai ${nextSouvenirUnits} unit (kelipatan ${threshold}). Siapkan paket suvenir gudang.`,
        });
      }

      return {
        ok: true,
        message: triggeredNewCycle
          ? `SP ${order.spNumber} masuk In Transit. Siklus Suvenir ke-${nextSouvenirCycles} tercapai!`
          : `SP ${order.spNumber} berhasil di-dispatch (In Transit).`,
        data: updatedOrder,
      };
    },
    [salesOrders, stockByWarehouse, warehouses, currentUser.id, pushNotification],
  );

  const confirmDelivered = useCallback(
    (orderId: string): ActionResult<SalesOrder> => {
      const order = salesOrders.find((o) => o.id === orderId);
      if (!order) {
        return { ok: false, message: 'Surat Pesanan tidak ditemukan.' };
      }
      if (order.status !== 'In Transit') {
        return {
          ok: false,
          message: `Hanya SP berstatus In Transit yang dapat dikonfirmasi terkirim (saat ini: ${order.status}).`,
        };
      }

      const warehouseStock = stockByWarehouse[order.warehouseId];
      if (!warehouseStock) {
        return { ok: false, message: 'Data stok gudang tidak ditemukan.' };
      }

      const nowIso = new Date().toISOString();
      const snapshotBefore = {
        available: cloneBottleMap(warehouseStock.available),
        inTransitBuffer: cloneBottleMap(warehouseStock.inTransitBuffer),
        quarantineDamaged: cloneBottleMap(warehouseStock.quarantineDamaged),
        souvenirDeliveredUnits: warehouseStock.souvenirDeliveredUnits,
        souvenirCyclesCompleted: warehouseStock.souvenirCyclesCompleted,
      };

      const buffer = normalizeBottleMap(order.bufferStock);
      const nextStockState: WarehouseStockState = {
        ...warehouseStock,
        available: {
          Purple: warehouseStock.available.Purple + buffer.Purple,
          Green: warehouseStock.available.Green + buffer.Green,
          Blue: warehouseStock.available.Blue + buffer.Blue,
        },
        inTransitBuffer: {
          Purple: Math.max(0, warehouseStock.inTransitBuffer.Purple - buffer.Purple),
          Green: Math.max(0, warehouseStock.inTransitBuffer.Green - buffer.Green),
          Blue: Math.max(0, warehouseStock.inTransitBuffer.Blue - buffer.Blue),
        },
      };

      const updatedOrder: SalesOrder = {
        ...order,
        status: 'Active',
        bufferStock: undefined,
        lastDeliverySnapshot: {
          previousStatus: order.status,
          previousCourierId: order.courierId,
          previousBuffer: cloneBottleMap(buffer),
          stockSnapshotBefore: snapshotBefore,
          recordedAt: nowIso,
          actionType: 'ConfirmDelivered',
        },
        updatedAt: nowIso,
      };

      setStockByWarehouse((prev) => ({
        ...prev,
        [order.warehouseId]: nextStockState,
      }));
      setSalesOrders((prev) =>
        prev.map((o) => (o.id === order.id ? updatedOrder : o)),
      );

      return {
        ok: true,
        message: `SP ${order.spNumber} dikonfirmasi Active. Buffer kurir kembali ke stok gudang.`,
        data: updatedOrder,
      };
    },
    [salesOrders, stockByWarehouse],
  );

  const confirmVoidOnDelivery = useCallback(
    (orderId: string, notes?: string): ActionResult<SalesOrder> => {
      const order = salesOrders.find((o) => o.id === orderId);
      if (!order) {
        return { ok: false, message: 'Surat Pesanan tidak ditemukan.' };
      }
      if (order.status !== 'Pending Delivery' && order.status !== 'In Transit') {
        return {
          ok: false,
          message:
            'Void on Delivery hanya berlaku sebelum serah terima (Pending Delivery / In Transit).',
        };
      }

      const warehouseStock = stockByWarehouse[order.warehouseId];
      if (!warehouseStock) {
        return { ok: false, message: 'Data stok gudang tidak ditemukan.' };
      }

      const nowIso = new Date().toISOString();
      const snapshotBefore = {
        available: cloneBottleMap(warehouseStock.available),
        inTransitBuffer: cloneBottleMap(warehouseStock.inTransitBuffer),
        quarantineDamaged: cloneBottleMap(warehouseStock.quarantineDamaged),
        souvenirDeliveredUnits: warehouseStock.souvenirDeliveredUnits,
        souvenirCyclesCompleted: warehouseStock.souvenirCyclesCompleted,
      };

      const orderBottles = countOrderBottles(order.items);
      const buffer = normalizeBottleMap(order.bufferStock);
      let nextStockState = warehouseStock;
      const movements: StockMovement[] = [];

      if (order.status === 'In Transit') {
        const warehouseMeta = warehouses.find((w) => w.id === order.warehouseId);
        const threshold = warehouseMeta?.souvenirUnitThreshold ?? 200;
        const revertedSouvenirUnits = Math.max(
          0,
          warehouseStock.souvenirDeliveredUnits - order.totalUnits,
        );
        nextStockState = {
          ...warehouseStock,
          available: {
            Purple:
              warehouseStock.available.Purple +
              orderBottles.Purple +
              buffer.Purple,
            Green:
              warehouseStock.available.Green +
              orderBottles.Green +
              buffer.Green,
            Blue:
              warehouseStock.available.Blue + orderBottles.Blue + buffer.Blue,
          },
          inTransitBuffer: {
            Purple: Math.max(
              0,
              warehouseStock.inTransitBuffer.Purple - buffer.Purple,
            ),
            Green: Math.max(
              0,
              warehouseStock.inTransitBuffer.Green - buffer.Green,
            ),
            Blue: Math.max(0, warehouseStock.inTransitBuffer.Blue - buffer.Blue),
          },
          souvenirDeliveredUnits: revertedSouvenirUnits,
          souvenirCyclesCompleted: integerFloorDiv(
            revertedSouvenirUnits,
            threshold,
          ),
        };

        for (const color of BOTTLE_COLORS) {
          const restored = orderBottles[color] + buffer[color];
          if (restored > 0) {
            movements.push({
              id: createId('stk-void'),
              warehouseId: order.warehouseId,
              type: 'Return',
              color,
              quantity: restored,
              delta: restored,
              condition: 'Good',
              referenceOrderId: order.id,
              courierId: order.courierId,
              notes: `Void on Delivery ${order.spNumber} — stok kembali utuh`,
              createdBy: currentUser.id,
              createdAt: nowIso,
            });
          }
        }
      }

      const updatedOrder: SalesOrder = {
        ...order,
        status: 'Void on Delivery',
        remainingBalance: 0,
        clawbackAmount: 0,
        bufferStock: undefined,
        voidedAt: nowIso,
        installments: order.installments.map((row) => ({
          ...row,
          status: 'Cancelled',
        })),
        lastDeliverySnapshot: {
          previousStatus: order.status,
          previousCourierId: order.courierId,
          previousBuffer: order.bufferStock
            ? cloneBottleMap(order.bufferStock)
            : undefined,
          stockSnapshotBefore: snapshotBefore,
          recordedAt: nowIso,
          actionType: 'VoidOnDelivery',
        },
        notes: notes
          ? `${order.notes ? `${order.notes} | ` : ''}Void: ${notes}`
          : order.notes,
        updatedAt: nowIso,
      };

      setStockByWarehouse((prev) => ({
        ...prev,
        [order.warehouseId]: nextStockState,
      }));
      if (movements.length > 0) {
        setStockMovements((prev) => [...movements, ...prev]);
      }
      setSalesOrders((prev) =>
        prev.map((o) => (o.id === order.id ? updatedOrder : o)),
      );

      return {
        ok: true,
        message: `SP ${order.spNumber} tercatat Void on Delivery (stok kembali, potongan gaji Rp0, pindah ke Archive).`,
        data: updatedOrder,
      };
    },
    [salesOrders, stockByWarehouse, warehouses, currentUser.id],
  );

  const undoDeliveryAction = useCallback(
    (orderId: string): ActionResult<SalesOrder> => {
      const order = salesOrders.find((o) => o.id === orderId);
      if (!order) {
        return { ok: false, message: 'Surat Pesanan tidak ditemukan.' };
      }
      const snap = order.lastDeliverySnapshot;
      if (!snap) {
        return {
          ok: false,
          message: 'Tidak ada aksi pengiriman terakhir yang dapat dibatalkan (Undo).',
        };
      }

      const nowIso = new Date().toISOString();
      const restoredInstallments = order.installments.map((row) =>
        row.status === 'Cancelled' && row.amountPaid === 0
          ? { ...row, status: 'Upcoming' as const }
          : row,
      );

      const restoredOrder: SalesOrder = {
        ...order,
        status: snap.previousStatus,
        courierId: snap.previousCourierId,
        bufferStock: snap.previousBuffer
          ? cloneBottleMap(snap.previousBuffer)
          : undefined,
        remainingBalance: Math.max(
          0,
          order.totalValue - order.paidAmount - order.minrefTotal,
        ),
        voidedAt: undefined,
        installments: restoredInstallments,
        lastDeliverySnapshot: undefined,
        updatedAt: nowIso,
      };

      const restoredStock: WarehouseStockState = {
        warehouseId: order.warehouseId,
        available: cloneBottleMap(snap.stockSnapshotBefore.available),
        inTransitBuffer: cloneBottleMap(
          snap.stockSnapshotBefore.inTransitBuffer,
        ),
        quarantineDamaged: cloneBottleMap(
          snap.stockSnapshotBefore.quarantineDamaged,
        ),
        souvenirDeliveredUnits: snap.stockSnapshotBefore.souvenirDeliveredUnits,
        souvenirCyclesCompleted:
          snap.stockSnapshotBefore.souvenirCyclesCompleted,
      };

      setStockByWarehouse((prev) => ({
        ...prev,
        [order.warehouseId]: restoredStock,
      }));
      setSalesOrders((prev) =>
        prev.map((o) => (o.id === order.id ? restoredOrder : o)),
      );

      return {
        ok: true,
        message: `Undo aksi ${snap.actionType} berhasil. SP ${order.spNumber} kembali ke ${snap.previousStatus}.`,
        data: restoredOrder,
      };
    },
    [salesOrders],
  );

  const processReturn = useCallback(
    (input: ProcessReturnInput): ActionResult<SalesOrder> => {
      const order = salesOrders.find((o) => o.id === input.orderId);
      if (!order) {
        return { ok: false, message: 'Surat Pesanan tidak ditemukan.' };
      }
      if (order.status !== 'Active' && order.status !== 'Overdue') {
        return {
          ok: false,
          message:
            'Retur tengah tenor hanya berlaku untuk SP berstatus Active atau Overdue.',
        };
      }

      const warehouseStock = stockByWarehouse[order.warehouseId];
      if (!warehouseStock) {
        return { ok: false, message: 'Data stok gudang tidak ditemukan.' };
      }

      const nowIso = new Date().toISOString();
      const orderBottles = countOrderBottles(order.items);
      const nextStatus: SalesOrderStatus =
        input.condition === 'Good' ? 'Returned Good' : 'Returned Damaged';

      // Auto Clawback = Total Value - Angsuran Masuk (uang angsuran hangus, tidak dikembalikan ke pelanggan)
      const autoClawback = Math.max(0, order.totalValue - order.paidAmount);

      const nextStockState: WarehouseStockState =
        input.condition === 'Good'
          ? {
              ...warehouseStock,
              available: {
                Purple: warehouseStock.available.Purple + orderBottles.Purple,
                Green: warehouseStock.available.Green + orderBottles.Green,
                Blue: warehouseStock.available.Blue + orderBottles.Blue,
              },
            }
          : {
              ...warehouseStock,
              quarantineDamaged: {
                Purple:
                  warehouseStock.quarantineDamaged.Purple + orderBottles.Purple,
                Green:
                  warehouseStock.quarantineDamaged.Green + orderBottles.Green,
                Blue: warehouseStock.quarantineDamaged.Blue + orderBottles.Blue,
              },
            };

      const movements: StockMovement[] = [];
      for (const color of BOTTLE_COLORS) {
        const qty = orderBottles[color];
        if (qty > 0) {
          movements.push({
            id: createId('stk-ret'),
            warehouseId: order.warehouseId,
            type: 'Return',
            color,
            quantity: qty,
            delta: qty,
            condition: input.condition,
            referenceOrderId: order.id,
            notes: `Retur tengah tenor (${nextStatus}) ${order.spNumber} — Auto Clawback Rp${autoClawback.toLocaleString('id-ID')}`,
            createdBy: currentUser.id,
            createdAt: nowIso,
          });
        }
      }

      const updatedOrder: SalesOrder = {
        ...order,
        status: nextStatus,
        remainingBalance: 0,
        clawbackAmount: autoClawback,
        clawbackAppliedAt: nowIso,
        returnedAt: nowIso,
        returnCondition: input.condition,
        installments: order.installments.map((row) =>
          row.status === 'Paid' ? row : { ...row, status: 'Cancelled' },
        ),
        notes: input.notes
          ? `${order.notes ? `${order.notes} | ` : ''}Retur: ${input.notes}`
          : order.notes,
        updatedAt: nowIso,
      };

      setStockByWarehouse((prev) => ({
        ...prev,
        [order.warehouseId]: nextStockState,
      }));
      setStockMovements((prev) => [...movements, ...prev]);
      setSalesOrders((prev) =>
        prev.map((o) => (o.id === order.id ? updatedOrder : o)),
      );

      return {
        ok: true,
        message: `SP ${order.spNumber} diproses ${nextStatus}. Angsuran masuk hangus; Auto Clawback Rp${autoClawback.toLocaleString('id-ID')} memotong Value Kotor.`,
        data: updatedOrder,
      };
    },
    [salesOrders, stockByWarehouse, currentUser.id],
  );

  // -------------------------------------------------------------------------
  // 4. Collections, MINREF, Advances, Write-Off, & Payroll
  // -------------------------------------------------------------------------

  const recordInstallmentPayment = useCallback(
    (input: RecordInstallmentInput): ActionResult<SalesOrder> => {
      const order = salesOrders.find((o) => o.id === input.orderId);
      if (!order) {
        return { ok: false, message: 'Surat Pesanan tidak ditemukan.' };
      }
      if (order.status !== 'Active' && order.status !== 'Overdue') {
        return {
          ok: false,
          message: `Setoran angsuran hanya berlaku untuk SP Active atau Overdue (saat ini: ${order.status}).`,
        };
      }

      const targetRow = order.installments.find(
        (r) => r.monthIndex === input.monthIndex,
      );
      if (!targetRow) {
        return {
          ok: false,
          message: `Bulan angsuran ke-${input.monthIndex} tidak ditemukan.`,
        };
      }
      if (targetRow.status === 'Paid') {
        return {
          ok: false,
          message: `Angsuran bulan ke-${input.monthIndex} sudah lunas.`,
        };
      }

      const payment = Math.max(0, toSafeIntRupiah(input.amountPaid));
      if (payment <= 0) {
        return { ok: false, message: 'Nominal setoran harus lebih besar dari Rp0.' };
      }

      const maxPayable = Math.min(
        targetRow.amountDue - targetRow.amountPaid,
        order.remainingBalance,
      );
      if (payment > maxPayable) {
        return {
          ok: false,
          message: `Nominal setoran melebihi sisa tagihan (maks Rp${maxPayable.toLocaleString('id-ID')}).`,
        };
      }

      const nowIso = input.paidAt ?? new Date().toISOString();
      const nextInstallments = order.installments.map((row) => {
        if (row.monthIndex !== input.monthIndex) return row;
        const newPaid = row.amountPaid + payment;
        const fullyPaid = newPaid >= row.amountDue;
        return {
          ...row,
          amountPaid: newPaid,
          paidAt: nowIso,
          collectorId: input.collectorId ?? currentUser.id,
          receiptNote: input.receiptNote ?? row.receiptNote,
          status: fullyPaid ? ('Paid' as const) : row.status,
        };
      });

      const totalPaid = nextInstallments.reduce(
        (sum, row) => sum + row.amountPaid,
        0,
      );
      const nextRemaining = Math.max(
        0,
        order.totalValue - totalPaid - order.minrefTotal,
      );
      const allPaid =
        nextRemaining === 0 ||
        nextInstallments.every((row) => row.status === 'Paid');
      const hasOverdueLeft = nextInstallments.some(
        (row) => row.status === 'Overdue',
      );

      const nextStatus: SalesOrderStatus = allPaid
        ? 'Paid Off'
        : hasOverdueLeft
          ? 'Overdue'
          : 'Active';

      const updatedOrder: SalesOrder = {
        ...order,
        paidAmount: totalPaid,
        remainingBalance: nextRemaining,
        installments: nextInstallments,
        status: nextStatus,
        updatedAt: nowIso,
      };

      setSalesOrders((prev) =>
        prev.map((o) => (o.id === order.id ? updatedOrder : o)),
      );

      return {
        ok: true,
        message:
          nextStatus === 'Paid Off'
            ? `Angsuran bulan ke-${input.monthIndex} lunas! SP ${order.spNumber} otomatis menjadi Paid Off (Archive).`
            : `Setoran bulan ke-${input.monthIndex} sebesar Rp${payment.toLocaleString('id-ID')} berhasil dicatat.`,
        data: updatedOrder,
      };
    },
    [salesOrders, currentUser.id],
  );

  const markDefaulted = useCallback(
    (orderId: string, notes?: string): ActionResult<SalesOrder> => {
      const order = salesOrders.find((o) => o.id === orderId);
      if (!order) {
        return { ok: false, message: 'Surat Pesanan tidak ditemukan.' };
      }
      if (order.status !== 'Overdue' && order.status !== 'Active') {
        return {
          ok: false,
          message: `Hanya SP Overdue/Active yang dapat ditandai Defaulted (saat ini: ${order.status}).`,
        };
      }

      // Single deduction per ID SP (anti-duplication rule)
      const deductionAmount =
        order.clawbackAmount > 0
          ? order.clawbackAmount
          : Math.max(0, order.remainingBalance);
      const nowIso = new Date().toISOString();

      // Bottles do NOT return — warehouse stock stays unchanged!
      const updatedOrder: SalesOrder = {
        ...order,
        status: 'Defaulted',
        clawbackAmount: deductionAmount,
        clawbackAppliedAt: order.clawbackAppliedAt ?? nowIso,
        defaultedAt: nowIso,
        notes: notes
          ? `${order.notes ? `${order.notes} | ` : ''}Defaulted: ${notes}`
          : order.notes,
        updatedAt: nowIso,
      };

      setSalesOrders((prev) =>
        prev.map((o) => (o.id === order.id ? updatedOrder : o)),
      );

      pushNotification({
        warehouseId: order.warehouseId,
        targetRole: 'Owner',
        title: `SP ${order.spNumber} Ditandai Defaulted`,
        message: `Sisa pokok Rp${deductionAmount.toLocaleString('id-ID')} memotong Value Kotor 1×. Menunggu konfirmasi Written Off dari Owner.`,
      });

      return {
        ok: true,
        message: `SP ${order.spNumber} ditandai Defaulted. Botol tidak kembali; sisa pokok Rp${deductionAmount.toLocaleString('id-ID')} memotong Value Kotor satu kali.`,
        data: updatedOrder,
      };
    },
    [salesOrders, pushNotification],
  );

  const applyMinref = useCallback(
    (input: ApplyMinrefInput): ActionResult<SalesOrder> => {
      const order = salesOrders.find((o) => o.id === input.orderId);
      if (!order) {
        return { ok: false, message: 'Surat Pesanan tidak ditemukan.' };
      }
      if (order.status !== 'Active' && order.status !== 'Overdue') {
        return {
          ok: false,
          message: `MINREF hanya dapat diterapkan pada SP Active atau Overdue.`,
        };
      }

      const amount = toSafeIntRupiah(input.amount);
      if (amount <= 0) {
        return { ok: false, message: 'Nominal MINREF harus lebih besar dari Rp0.' };
      }
      if (amount > order.remainingBalance) {
        return {
          ok: false,
          message: `Nominal MINREF melebihi sisa pokok Rp${order.remainingBalance.toLocaleString('id-ID')}.`,
        };
      }

      const targetClosingId =
        input.closingPeriodId ??
        closingPeriods.find(
          (c) => c.warehouseId === order.warehouseId && c.status !== 'Locked',
        )?.id ??
        order.closingPeriodId;

      const targetClosing = closingPeriods.find((c) => c.id === targetClosingId);
      if (targetClosing?.status === 'Locked') {
        return {
          ok: false,
          message: 'Periode Closing tujuan sudah Locked; MINREF ditolak.',
        };
      }

      const { boxerShare, demonstratorShare } = splitMinrefHalf(amount);
      const nowIso = new Date().toISOString();
      const todayStr = nowIso.slice(0, 10);

      const newAdvanceEntries: AdvanceEntry[] = [
        {
          id: createId('adv-minref-bxr'),
          warehouseId: order.warehouseId,
          userId: order.boxerId,
          pairId: order.pairId,
          closingPeriodId: targetClosingId,
          lane: 'Item Advance',
          category: 'MINREF Split 50:50',
          description: `Porsi 50% MINREF ${order.spNumber} (${order.customerName})${input.notes ? ` — ${input.notes}` : ''}`,
          amount: boxerShare,
          entryDate: todayStr,
          sourceType: 'Minref Split',
          referenceOrderId: order.id,
          createdBy: currentUser.id,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        {
          id: createId('adv-minref-dmo'),
          warehouseId: order.warehouseId,
          userId: order.demonstratorId,
          pairId: order.pairId,
          closingPeriodId: targetClosingId,
          lane: 'Item Advance',
          category: 'MINREF Split 50:50',
          description: `Porsi 50% MINREF ${order.spNumber} (${order.customerName})${input.notes ? ` — ${input.notes}` : ''}`,
          amount: demonstratorShare,
          entryDate: todayStr,
          sourceType: 'Minref Split',
          referenceOrderId: order.id,
          createdBy: currentUser.id,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      ];

      const nextMinrefTotal = order.minrefTotal + amount;
      const nextRemaining = Math.max(
        0,
        order.totalValue - order.paidAmount - nextMinrefTotal,
      );
      const nextStatus: SalesOrderStatus =
        nextRemaining === 0 ? 'Paid Off' : order.status;

      const updatedOrder: SalesOrder = {
        ...order,
        minrefTotal: nextMinrefTotal,
        minrefAppliedAt: nowIso,
        remainingBalance: nextRemaining,
        status: nextStatus,
        updatedAt: nowIso,
      };

      setAdvances((prev) => [...newAdvanceEntries, ...prev]);
      setSalesOrders((prev) =>
        prev.map((o) => (o.id === order.id ? updatedOrder : o)),
      );

      return {
        ok: true,
        message: `MINREF Rp${amount.toLocaleString('id-ID')} otomatis dibelah 50:50 (Boxer Rp${boxerShare.toLocaleString('id-ID')} / Demonstrator Rp${demonstratorShare.toLocaleString('id-ID')}) ke Item Advance.`,
        data: updatedOrder,
      };
    },
    [salesOrders, closingPeriods, currentUser.id],
  );

  const crudAdvanceEntry = useCallback(
    (
      action: 'create' | 'update' | 'delete',
      payload: AdvanceEntryInput | { id: string },
    ): ActionResult<AdvanceEntry> => {
      if (action === 'delete') {
        const existing = advances.find((a) => a.id === payload.id);
        if (!existing) {
          return { ok: false, message: 'Entri advance tidak ditemukan.' };
        }
        const period = closingPeriods.find(
          (c) => c.id === existing.closingPeriodId,
        );
        if (period?.status === 'Locked') {
          return {
            ok: false,
            message: 'Periode Closing sudah Locked; entri advance tidak dapat dihapus.',
          };
        }
        if (existing.sourceType === 'Minref Split') {
          return {
            ok: false,
            message: 'Entri otomatis hasil MINREF Split 50:50 tidak dapat dihapus manual.',
          };
        }
        setAdvances((prev) => prev.filter((a) => a.id !== existing.id));
        return {
          ok: true,
          message: 'Entri advance berhasil dihapus.',
          data: existing,
        };
      }

      const data = payload as AdvanceEntryInput;
      const amount = toSafeIntRupiah(data.amount);
      if (amount <= 0) {
        return { ok: false, message: 'Nominal advance harus lebih besar dari Rp0.' };
      }

      const period = closingPeriods.find((c) => c.id === data.closingPeriodId);
      if (!period) {
        return { ok: false, message: 'Periode Closing tujuan tidak ditemukan.' };
      }
      if (period.status === 'Locked') {
        return {
          ok: false,
          message: 'Periode Closing tujuan sudah Locked.',
        };
      }

      const nowIso = new Date().toISOString();

      if (action === 'create') {
        const warehouseId = data.warehouseId ?? period.warehouseId;
        const pair = teamPairings.find(
          (p) =>
            p.warehouseId === warehouseId &&
            (p.boxerId === data.userId || p.demonstratorId === data.userId),
        );
        const created: AdvanceEntry = {
          id: createId('adv'),
          warehouseId,
          userId: data.userId,
          pairId: data.pairId ?? pair?.id,
          closingPeriodId: data.closingPeriodId,
          lane: data.lane,
          category: data.category.trim(),
          description: data.description.trim(),
          amount,
          entryDate: data.entryDate ?? nowIso.slice(0, 10),
          sourceType: 'Manual',
          receiptRef: data.receiptRef?.trim(),
          createdBy: currentUser.id,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        setAdvances((prev) => [created, ...prev]);
        return {
          ok: true,
          message: `Entri ${created.lane} sebesar Rp${amount.toLocaleString('id-ID')} berhasil ditambahkan.`,
          data: created,
        };
      }

      const existing = advances.find((a) => a.id === data.id);
      if (!existing) {
        return { ok: false, message: 'Entri advance tidak ditemukan.' };
      }
      const updated: AdvanceEntry = {
        ...existing,
        userId: data.userId,
        closingPeriodId: data.closingPeriodId,
        lane: data.lane,
        category: data.category.trim(),
        description: data.description.trim(),
        amount,
        entryDate: data.entryDate ?? existing.entryDate,
        receiptRef: data.receiptRef?.trim() ?? existing.receiptRef,
        updatedAt: nowIso,
      };
      setAdvances((prev) =>
        prev.map((a) => (a.id === existing.id ? updated : a)),
      );
      return {
        ok: true,
        message: `Entri ${updated.lane} berhasil diperbarui.`,
        data: updated,
      };
    },
    [advances, closingPeriods, teamPairings, currentUser.id],
  );

  const writeOffOrder = useCallback(
    (orderId: string, ownerUserId?: string): ActionResult<SalesOrder> => {
      const actorId = ownerUserId ?? currentUser.id;
      const actor = users.find((u) => u.id === actorId);
      if (actor?.role !== 'Owner' && currentRole !== 'Owner') {
        return {
          ok: false,
          message: 'Hanya Owner yang berwenang menekan Written Off.',
        };
      }

      const order = salesOrders.find((o) => o.id === orderId);
      if (!order) {
        return { ok: false, message: 'Surat Pesanan tidak ditemukan.' };
      }
      if (order.status !== 'Defaulted') {
        return {
          ok: false,
          message: `Written Off hanya dapat dijalankan pada SP berstatus Defaulted (saat ini: ${order.status}).`,
        };
      }

      const nowIso = new Date().toISOString();
      // Single deduction per ID SP: keep existing clawbackAmount if already deducted on Defaulted
      const deduction =
        order.clawbackAmount > 0
          ? order.clawbackAmount
          : Math.max(0, order.remainingBalance);

      const updatedOrder: SalesOrder = {
        ...order,
        status: 'Written Off',
        remainingBalance: 0,
        clawbackAmount: deduction,
        clawbackAppliedAt: order.clawbackAppliedAt ?? nowIso,
        writtenOffAt: nowIso,
        writtenOffBy: actorId,
        installments: order.installments.map((row) =>
          row.status === 'Paid' ? row : { ...row, status: 'Cancelled' },
        ),
        updatedAt: nowIso,
      };

      setSalesOrders((prev) =>
        prev.map((o) => (o.id === order.id ? updatedOrder : o)),
      );

      return {
        ok: true,
        message: `SP ${order.spNumber} resmi Written Off oleh Owner dan otomatis dipindahkan ke Archive.`,
        data: updatedOrder,
      };
    },
    [salesOrders, users, currentUser.id, currentRole],
  );

  // Deterministic Payroll Calculator per ClosingPeriod
  const calculateClosingPayroll = useCallback(
    (closingPeriodId: string): ClosingPayrollSummary | null => {
      const period = closingPeriods.find((c) => c.id === closingPeriodId);
      if (!period) return null;

      // Locked periods are immutable — always return persisted snapshots
      if (period.status === 'Locked' && period.snapshots.length > 0) {
        const seenPairs = new Set<string>();
        let totalGrossValue = 0;
        let totalClawbackAndDefault = 0;
        let totalMinref = 0;
        let totalNetValue = 0;

        for (const snap of period.snapshots) {
          if (!seenPairs.has(snap.pairId)) {
            seenPairs.add(snap.pairId);
            totalGrossValue += snap.grossValue;
            totalClawbackAndDefault += snap.clawbackAndDefaultDeduction;
            totalMinref += snap.minrefDeduction;
            totalNetValue += snap.netValue;
          }
        }

        return {
          closingPeriodId: period.id,
          warehouseId: period.warehouseId,
          label: period.label,
          status: period.status,
          totalGrossValue,
          totalClawbackAndDefault,
          totalMinref,
          totalNetValue,
          partnerSnapshots: period.snapshots,
        };
      }

      // Find immediately preceding locked closing period in the same warehouse for Deficit Carryover
      const previousLockedPeriods = closingPeriods
        .filter(
          (c) =>
            c.warehouseId === period.warehouseId &&
            c.status === 'Locked' &&
            c.periodEnd < period.periodStart,
        )
        .sort((a, b) => (a.periodEnd < b.periodEnd ? 1 : -1));
      const previousLocked = previousLockedPeriods[0];

      const warehousePairs = teamPairings.filter(
        (p) => p.warehouseId === period.warehouseId,
      );

      const periodOrders = salesOrders.filter(
        (o) =>
          o.warehouseId === period.warehouseId &&
          o.closingPeriodId === period.id &&
          o.status !== 'Pending Delivery' &&
          o.status !== 'In Transit' &&
          o.status !== 'Void on Delivery',
      );

      const periodAdvances = advances.filter(
        (a) =>
          a.warehouseId === period.warehouseId &&
          a.closingPeriodId === period.id,
      );

      const partnerSnapshots: PayrollPartnerSnapshot[] = [];
      let totalGrossValue = 0;
      let totalClawbackAndDefault = 0;
      let totalMinref = 0;
      let totalNetValue = 0;

      for (const pair of warehousePairs) {
        const pairOrders = periodOrders.filter((o) => o.pairId === pair.id);

        // Deduplicate clawback/default deduction strictly once per spNumber (ID SP)
        const seenSpDeductions = new Set<string>();
        let grossValue = 0;
        let clawbackAndDefaultDeduction = 0;
        let minrefDeduction = 0;

        for (const order of pairOrders) {
          grossValue += order.totalValue;
          if (order.clawbackAmount > 0 && !seenSpDeductions.has(order.spNumber)) {
            seenSpDeductions.add(order.spNumber);
            clawbackAndDefaultDeduction += order.clawbackAmount;
          }
          minrefDeduction += order.minrefTotal;
        }

        const netValue =
          grossValue - clawbackAndDefaultDeduction - minrefDeduction;
        const incentivePerPartner = calculatePartnerIncentive(netValue, 2);

        totalGrossValue += grossValue;
        totalClawbackAndDefault += clawbackAndDefaultDeduction;
        totalMinref += minrefDeduction;
        totalNetValue += netValue;

        const members: Array<{ userId: string; role: 'Boxer' | 'Demonstrator' }> =
          [
            { userId: pair.boxerId, role: 'Boxer' },
            { userId: pair.demonstratorId, role: 'Demonstrator' },
          ];

        for (const member of members) {
          const user = users.find((u) => u.id === member.userId);
          const userAdvances = periodAdvances.filter(
            (a) => a.userId === member.userId,
          );

          let opsAdvance = 0;
          let cashAdvance = 0;
          let itemAdvance = 0;
          for (const entry of userAdvances) {
            if (entry.lane === 'Ops Advance') opsAdvance += entry.amount;
            else if (entry.lane === 'Cash Advance') cashAdvance += entry.amount;
            else if (entry.lane === 'Item Advance') itemAdvance += entry.amount;
          }

          const totalAdvance = opsAdvance + cashAdvance + itemAdvance;
          const prevSnap = previousLocked?.snapshots.find(
            (s) => s.userId === member.userId,
          );
          const deficitCarryoverIn = prevSnap?.deficitCarryoverOut ?? 0;

          const netSalary =
            incentivePerPartner + deficitCarryoverIn - totalAdvance;
          const transferAmount = netSalary > 0 ? netSalary : 0;
          const deficitCarryoverOut = netSalary < 0 ? netSalary : 0;

          partnerSnapshots.push({
            closingPeriodId: period.id,
            warehouseId: period.warehouseId,
            pairId: pair.id,
            pairCode: pair.pairCode,
            userId: member.userId,
            userName: user?.fullName ?? member.userId,
            role: member.role,
            grossValue,
            clawbackAndDefaultDeduction,
            minrefDeduction,
            netValue,
            incentivePerPartner,
            opsAdvance,
            cashAdvance,
            itemAdvance,
            totalAdvance,
            deficitCarryoverIn,
            netSalary,
            transferAmount,
            deficitCarryoverOut,
            isDeficit: netSalary < 0,
          });
        }
      }

      return {
        closingPeriodId: period.id,
        warehouseId: period.warehouseId,
        label: period.label,
        status: period.status,
        totalGrossValue,
        totalClawbackAndDefault,
        totalMinref,
        totalNetValue,
        partnerSnapshots,
      };
    },
    [closingPeriods, teamPairings, salesOrders, advances, users],
  );

  const startClosingReview = useCallback(
    (closingPeriodId: string): ActionResult<ClosingPeriod> => {
      const period = closingPeriods.find((c) => c.id === closingPeriodId);
      if (!period) {
        return { ok: false, message: 'Periode Closing tidak ditemukan.' };
      }
      if (period.status !== 'Open') {
        return {
          ok: false,
          message: `Hanya periode Open yang dapat masuk In Review (saat ini: ${period.status}).`,
        };
      }

      const updated: ClosingPeriod = {
        ...period,
        status: 'In Review',
      };
      setClosingPeriods((prev) =>
        prev.map((c) => (c.id === closingPeriodId ? updated : c)),
      );
      return {
        ok: true,
        message: `${period.label} masuk tahap In Review.`,
        data: updated,
      };
    },
    [closingPeriods],
  );

  const lockClosing = useCallback(
    (
      closingPeriodId: string,
      ownerUserId?: string,
    ): ActionResult<ClosingPeriod> => {
      const actorId = ownerUserId ?? currentUser.id;
      const actor = users.find((u) => u.id === actorId);
      if (actor?.role !== 'Owner' && currentRole !== 'Owner') {
        return {
          ok: false,
          message: 'Hanya Owner yang berwenang mengunci periode (Lock Closing).',
        };
      }

      const period = closingPeriods.find((c) => c.id === closingPeriodId);
      if (!period) {
        return { ok: false, message: 'Periode Closing tidak ditemukan.' };
      }
      if (period.status === 'Locked') {
        return {
          ok: true,
          message: `${period.label} sudah Locked (idempoten).`,
          data: period,
        };
      }
      if (period.status !== 'In Review') {
        return {
          ok: false,
          message:
            'Periode harus berstatus In Review sebelum dapat di-Lock oleh Owner.',
        };
      }

      const summary = calculateClosingPayroll(closingPeriodId);
      if (!summary) {
        return { ok: false, message: 'Gagal menghitung snapshot payroll.' };
      }

      const nowIso = new Date().toISOString();
      const lockedPeriod: ClosingPeriod = {
        ...period,
        status: 'Locked',
        lockedAt: nowIso,
        lockedBy: actorId,
        snapshots: summary.partnerSnapshots,
      };

      setClosingPeriods((prev) =>
        prev.map((c) => (c.id === closingPeriodId ? lockedPeriod : c)),
      );

      const deficitCount = summary.partnerSnapshots.filter(
        (s) => s.isDeficit,
      ).length;

      return {
        ok: true,
        message: `${period.label} berhasil di-Lock (Archive). ${deficitCount > 0 ? `${deficitCount} partner membawa Deficit Carryover ke periode berikutnya.` : 'Seluruh partner surplus.'}`,
        data: lockedPeriod,
      };
    },
    [
      closingPeriods,
      users,
      currentUser.id,
      currentRole,
      calculateClosingPayroll,
    ],
  );

  const getTopPairsLeaderboard = useCallback(
    (options?: {
      warehouseId?: string | 'ALL';
    }): TopPairLeaderboardEntry[] => {
      const filterWh = options?.warehouseId ?? 'ALL';
      const targetPairs = teamPairings.filter(
        (p) =>
          p.isActive && (filterWh === 'ALL' || p.warehouseId === filterWh),
      );

      const rawEntries: Omit<TopPairLeaderboardEntry, 'rank'>[] =
        targetPairs.map((pair) => {
          const wh = warehouses.find((w) => w.id === pair.warehouseId);
          const boxer = users.find((u) => u.id === pair.boxerId);
          const demo = users.find((u) => u.id === pair.demonstratorId);

          const recognizedOrders = salesOrders.filter(
            (o) =>
              o.pairId === pair.id &&
              o.status !== 'Pending Delivery' &&
              o.status !== 'In Transit' &&
              o.status !== 'Void on Delivery',
          );

          let grossValue = 0;
          let clawbackTotal = 0;
          let minrefTotal = 0;
          let totalPaid = 0;
          let totalUnitsSold = 0;
          let activeOrderCount = 0;
          let paidOffOrderCount = 0;
          const seenSp = new Set<string>();

          for (const order of recognizedOrders) {
            grossValue += order.totalValue;
            totalPaid += order.paidAmount;
            totalUnitsSold += order.totalUnits;
            minrefTotal += order.minrefTotal;
            if (order.clawbackAmount > 0 && !seenSp.has(order.spNumber)) {
              seenSp.add(order.spNumber);
              clawbackTotal += order.clawbackAmount;
            }
            if (order.status === 'Active' || order.status === 'Overdue') {
              activeOrderCount += 1;
            }
            if (order.status === 'Paid Off') {
              paidOffOrderCount += 1;
            }
          }

          const netValue = grossValue - clawbackTotal - minrefTotal;
          const estimatedPartnerIncentive = calculatePartnerIncentive(
            netValue,
            2,
          );
          const collectionRatePercent =
            grossValue > 0
              ? Number(
                  roundHalfUpBigInt(
                    BigInt(totalPaid) * 100n,
                    BigInt(grossValue),
                  ),
                )
              : 0;

          return {
            pairId: pair.id,
            pairCode: pair.pairCode,
            warehouseId: pair.warehouseId,
            warehouseName: wh?.name ?? pair.warehouseId,
            boxerId: pair.boxerId,
            boxerName: boxer?.fullName ?? pair.boxerId,
            demonstratorId: pair.demonstratorId,
            demonstratorName: demo?.fullName ?? pair.demonstratorId,
            activeOrderCount,
            paidOffOrderCount,
            totalUnitsSold,
            grossValue,
            netValue,
            estimatedPartnerIncentive,
            collectionRatePercent,
          };
        });

      return rawEntries
        .sort((a, b) => b.netValue - a.netValue || b.grossValue - a.grossValue)
        .map((entry, idx) => ({
          ...entry,
          rank: idx + 1,
        }));
    },
    [teamPairings, warehouses, users, salesOrders],
  );

  // -------------------------------------------------------------------------
  // 5. Admin Management
  // -------------------------------------------------------------------------

  const createUser = useCallback(
    (input: CreateUserInput): ActionResult<UserAccount> => {
      if (currentRole !== 'Owner' && currentRole !== 'Admin') {
        return {
          ok: false,
          message: 'Hanya Owner atau Admin yang dapat menambah akun.',
        };
      }
      if (currentRole === 'Admin') {
        if (input.role === 'Owner') {
          return {
            ok: false,
            message: 'Admin tidak diizinkan membuat akun Owner.',
          };
        }
        if (input.warehouseId !== activeWarehouseId) {
          return {
            ok: false,
            message: 'Admin hanya dapat menambah akun pada cabang gudang aktif.',
          };
        }
      }

      const normalizedUsername = input.username.trim().toLowerCase();
      if (users.some((u) => u.username.toLowerCase() === normalizedUsername)) {
        return {
          ok: false,
          message: `Username "${normalizedUsername}" sudah terdaftar.`,
        };
      }
      if (!warehouses.some((w) => w.id === input.warehouseId)) {
        return { ok: false, message: 'Cabang gudang tidak valid.' };
      }

      const nowIso = new Date().toISOString();
      const newUser: UserAccount = {
        id: createId('usr'),
        code: input.code.trim().toLowerCase(),
        fullName: input.fullName.trim(),
        username: normalizedUsername,
        role: input.role,
        warehouseId: input.warehouseId,
        phone: input.phone.trim(),
        isActive: true,
        passwordHash: `hanym-local-hash-${input.initialPassword.length}-${nowIso.slice(0, 10)}`,
        mustChangePassword: true,
        permissions:
          input.permissions ?? getDefaultPermissionsForRole(input.role),
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setUsers((prev) => [...prev, newUser]);
      return {
        ok: true,
        message: `Akun ${newUser.fullName} (${newUser.role}) berhasil ditambahkan.`,
        data: newUser,
      };
    },
    [users, warehouses, currentRole, activeWarehouseId],
  );

  const updateUser = useCallback(
    (userId: string, patch: UpdateUserInput): ActionResult<UserAccount> => {
      if (currentRole !== 'Owner' && currentRole !== 'Admin') {
        return {
          ok: false,
          message: 'Hanya Owner atau Admin yang dapat memperbarui akun.',
        };
      }
      const existing = users.find((u) => u.id === userId);
      if (!existing) {
        return { ok: false, message: 'Akun pengguna tidak ditemukan.' };
      }
      if (currentRole === 'Admin') {
        if (existing.role === 'Owner' || patch.role === 'Owner') {
          return {
            ok: false,
            message: 'Admin tidak diizinkan mengubah atau menaikkan peran menjadi Owner.',
          };
        }
        if (
          existing.warehouseId !== activeWarehouseId ||
          (patch.warehouseId && patch.warehouseId !== activeWarehouseId)
        ) {
          return {
            ok: false,
            message: 'Admin hanya dapat mengelola akun pada cabang gudang aktif.',
          };
        }
      }
      if (patch.warehouseId && !warehouses.some((w) => w.id === patch.warehouseId)) {
        return { ok: false, message: 'Cabang gudang tujuan tidak valid.' };
      }

      const nextRole = patch.role ?? existing.role;
      const updated: UserAccount = {
        ...existing,
        fullName: patch.fullName?.trim() ?? existing.fullName,
        role: nextRole,
        warehouseId: patch.warehouseId ?? existing.warehouseId,
        phone: patch.phone?.trim() ?? existing.phone,
        isActive: patch.isActive ?? existing.isActive,
        permissions:
          patch.permissions ??
          (patch.role && patch.role !== existing.role
            ? getDefaultPermissionsForRole(patch.role)
            : existing.permissions),
        updatedAt: new Date().toISOString(),
      };

      setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
      return {
        ok: true,
        message:
          patch.isActive === false
            ? `Akun ${updated.fullName} di-nonaktifkan (soft-disable).`
            : `Profil & hak akses ${updated.fullName} berhasil diperbarui.`,
        data: updated,
      };
    },
    [users, warehouses, currentRole, activeWarehouseId],
  );

  const resetUserPassword = useCallback(
    (userId: string, newPassword: string): ActionResult<UserAccount> => {
      if (currentRole !== 'Owner' && currentRole !== 'Admin') {
        return {
          ok: false,
          message: 'Hanya Owner atau Admin yang dapat mereset password akun.',
        };
      }
      const existing = users.find((u) => u.id === userId);
      if (!existing) {
        return { ok: false, message: 'Akun pengguna tidak ditemukan.' };
      }
      if (currentRole === 'Admin') {
        if (existing.role === 'Owner') {
          return {
            ok: false,
            message: 'Admin tidak diizinkan mereset password akun Owner.',
          };
        }
        if (existing.warehouseId !== activeWarehouseId) {
          return {
            ok: false,
            message: 'Admin hanya dapat mereset password akun pada cabang gudang aktif.',
          };
        }
      }
      if (newPassword.trim().length < 6) {
        return {
          ok: false,
          message: 'Password baru minimal 6 karakter.',
        };
      }

      const nowIso = new Date().toISOString();
      const updated: UserAccount = {
        ...existing,
        passwordHash: `hanym-reset-hash-${newPassword.trim().length}-${Date.now().toString(36)}`,
        passwordLastResetAt: nowIso,
        mustChangePassword: true,
        updatedAt: nowIso,
      };

      setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
      return {
        ok: true,
        message: `Password untuk ${updated.fullName} berhasil direset.`,
        data: updated,
      };
    },
    [users, currentRole, activeWarehouseId],
  );

  const updateTeamPairing = useCallback(
    (input: UpdateTeamPairingInput): ActionResult<TeamPairing> => {
      if (currentRole !== 'Owner' && currentRole !== 'Admin') {
        return {
          ok: false,
          message: 'Hanya Owner atau Admin yang dapat mengelola Team Pairing.',
        };
      }
      if (currentRole === 'Admin' && input.warehouseId !== activeWarehouseId) {
        return {
          ok: false,
          message: 'Admin hanya dapat mengelola Team Pairing pada cabang gudang aktif.',
        };
      }

      const boxer = users.find((u) => u.id === input.boxerId);
      const demo = users.find((u) => u.id === input.demonstratorId);

      if (!boxer || boxer.role !== 'Boxer') {
        return { ok: false, message: 'Akun Boxer tidak valid.' };
      }
      if (!demo || demo.role !== 'Demonstrator') {
        return { ok: false, message: 'Akun Demonstrator tidak valid.' };
      }
      if (
        boxer.warehouseId !== input.warehouseId ||
        demo.warehouseId !== input.warehouseId
      ) {
        return {
          ok: false,
          message: 'Boxer dan Demonstrator wajib berasal dari cabang gudang yang sama.',
        };
      }

      const nowIso = new Date().toISOString();
      if (input.id) {
        const existing = teamPairings.find((p) => p.id === input.id);
        if (!existing) {
          return { ok: false, message: 'Data Team Pairing tidak ditemukan.' };
        }
        if (currentRole === 'Admin' && existing.warehouseId !== activeWarehouseId) {
          return {
            ok: false,
            message: 'Admin hanya dapat memperbarui Team Pairing pada cabang gudang aktif.',
          };
        }
        const updated: TeamPairing = {
          ...existing,
          warehouseId: input.warehouseId,
          pairCode: input.pairCode.trim(),
          boxerId: input.boxerId,
          demonstratorId: input.demonstratorId,
          isActive: input.isActive ?? existing.isActive,
          updatedAt: nowIso,
        };
        setTeamPairings((prev) =>
          prev.map((p) => (p.id === existing.id ? updated : p)),
        );
        return {
          ok: true,
          message: `Team Pairing "${updated.pairCode}" berhasil diperbarui.`,
          data: updated,
        };
      }

      const created: TeamPairing = {
        id: createId('pair'),
        warehouseId: input.warehouseId,
        pairCode: input.pairCode.trim(),
        boxerId: input.boxerId,
        demonstratorId: input.demonstratorId,
        isActive: input.isActive ?? true,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setTeamPairings((prev) => [...prev, created]);
      return {
        ok: true,
        message: `Team Pairing baru "${created.pairCode}" berhasil dibuat.`,
        data: created,
      };
    },
    [users, teamPairings, currentRole, activeWarehouseId],
  );

  const markNotificationRead = useCallback((notificationId: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, read: true } : n)),
    );
  }, []);

  const value = useMemo<HanymStoreValue>(
    () => ({
      currentRole,
      activeWarehouseId,
      currentUserId,
      currentUser,
      activeWarehouse,
      syncedSessionKey,
      switchRole,
      switchWarehouse,
      switchUser,
      syncSession,
      warehouses,
      users,
      teamPairings,
      stockByWarehouse,
      stockMovements,
      demoSlots,
      salesOrders,
      advances,
      closingPeriods,
      notifications,
      scopedUsers,
      scopedTeamPairings,
      scopedStock,
      scopedStockMovements,
      scopedDemoSlots,
      scopedActiveDemoSlots,
      scopedSalesOrders,
      scopedActiveSalesOrders,
      scopedAdvances,
      scopedClosingPeriods,
      scopedNotifications,
      createSlot,
      updateSlot,
      claimSlot,
      cancelClaim,
      cancelSlot,
      createSalesOrder,
      updateSalesOrder,
      recordInbound,
      dispatchOrder,
      confirmDelivered,
      confirmVoidOnDelivery,
      undoDeliveryAction,
      processReturn,
      recordInstallmentPayment,
      markDefaulted,
      applyMinref,
      crudAdvanceEntry,
      writeOffOrder,
      startClosingReview,
      lockClosing,
      calculateClosingPayroll,
      getTopPairsLeaderboard,
      createUser,
      updateUser,
      resetUserPassword,
      updateTeamPairing,
      markNotificationRead,
      isArchivedItem,
    }),
    [
      currentRole,
      activeWarehouseId,
      currentUserId,
      currentUser,
      activeWarehouse,
      syncedSessionKey,
      switchRole,
      switchWarehouse,
      switchUser,
      syncSession,
      warehouses,
      users,
      teamPairings,
      stockByWarehouse,
      stockMovements,
      demoSlots,
      salesOrders,
      advances,
      closingPeriods,
      notifications,
      scopedUsers,
      scopedTeamPairings,
      scopedStock,
      scopedStockMovements,
      scopedDemoSlots,
      scopedActiveDemoSlots,
      scopedSalesOrders,
      scopedActiveSalesOrders,
      scopedAdvances,
      scopedClosingPeriods,
      scopedNotifications,
      createSlot,
      updateSlot,
      claimSlot,
      cancelClaim,
      cancelSlot,
      createSalesOrder,
      updateSalesOrder,
      recordInbound,
      dispatchOrder,
      confirmDelivered,
      confirmVoidOnDelivery,
      undoDeliveryAction,
      processReturn,
      recordInstallmentPayment,
      markDefaulted,
      applyMinref,
      crudAdvanceEntry,
      writeOffOrder,
      startClosingReview,
      lockClosing,
      calculateClosingPayroll,
      getTopPairsLeaderboard,
      createUser,
      updateUser,
      resetUserPassword,
      updateTeamPairing,
      markNotificationRead,
    ],
  );

  return (
    <HanymStoreContext.Provider value={value}>
      {children}
    </HanymStoreContext.Provider>
  );
}

export function HanymSessionBoundary({
  session,
  children,
}: {
  session: SessionSyncInput;
  children: React.ReactNode;
}) {
  const parentStore = useHanymStore();

  const normalizedWarehouseId = useMemo(
    () =>
      session.role === 'Owner' && !session.warehouseId
        ? parentStore.activeWarehouseId
        : normalizeWarehouseId(session, parentStore.warehouses, parentStore.activeWarehouseId),
    [session, parentStore.warehouses, parentStore.activeWarehouseId],
  );

  const sessionKey = `${session.userId}:${session.role}:${normalizedWarehouseId}`;

  useEffect(() => {
    if (parentStore.syncedSessionKey !== sessionKey) {
      parentStore.syncSession(session);
    }
  }, [parentStore, session, sessionKey]);

  const effectiveStore = useMemo<HanymStoreValue>(() => {
    if (parentStore.syncedSessionKey === sessionKey) {
      return parentStore;
    }
    const matchedUser = resolveSessionUser(parentStore.users, session, normalizedWarehouseId);
    const derived = buildScopedStoreSlice({
      warehouses: parentStore.warehouses,
      users: parentStore.users,
      teamPairings: parentStore.teamPairings,
      stockByWarehouse: parentStore.stockByWarehouse,
      stockMovements: parentStore.stockMovements,
      demoSlots: parentStore.demoSlots,
      salesOrders: parentStore.salesOrders,
      advances: parentStore.advances,
      closingPeriods: parentStore.closingPeriods,
      notifications: parentStore.notifications,
      activeWarehouseId: normalizedWarehouseId,
      currentRole: session.role,
      currentUserId: matchedUser.id,
    });
    return {
      ...parentStore,
      currentRole: session.role,
      activeWarehouseId: normalizedWarehouseId,
      currentUserId: matchedUser.id,
      ...derived,
    };
  }, [parentStore, session, sessionKey, normalizedWarehouseId]);

  return (
    <HanymStoreContext.Provider value={effectiveStore}>
      {children}
    </HanymStoreContext.Provider>
  );
}

export function useHanymStore(): HanymStoreValue {
  const ctx = useContext(HanymStoreContext);
  if (!ctx) {
    throw new Error('useHanymStore must be used inside a HanymStoreProvider');
  }
  return ctx;
}
