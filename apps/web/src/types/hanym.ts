/**
 * Hanym Management Operation System — Core Frontend-First Domain Types
 *
 * Rules locked per Hanym-Vault (DEC-003, DEC-006, DEC-009, DEC-010):
 * - All monetary values are integer Rupiah (never floating-point decimals).
 * - All status enums use English strings without underscores.
 * - Multi-warehouse isolation via warehouseId on every operational entity.
 * - Zero KTP upload fields, zero manual CN form/entity, zero AI runtime types.
 */

export type Role =
  | 'Boxer'
  | 'Demonstrator'
  | 'Gudang'
  | 'Kurir'
  | 'Admin'
  | 'Owner';

export const ALL_ROLES: readonly Role[] = [
  'Boxer',
  'Demonstrator',
  'Gudang',
  'Kurir',
  'Admin',
  'Owner',
] as const;

export type BottleColor = 'Purple' | 'Green' | 'Blue';

export const BOTTLE_COLORS: readonly BottleColor[] = [
  'Purple',
  'Green',
  'Blue',
] as const;

export type BottleCountMap = Record<BottleColor, number>;

export type DemoSlotStatus = 'Open' | 'Claimed' | 'Completed' | 'Cancelled';

export type DemoSlotVisibility = 'Partner Only' | 'Public';

export type SalesOrderStatus =
  | 'Pending Delivery'
  | 'In Transit'
  | 'Active'
  | 'Overdue'
  | 'Void on Delivery'
  | 'Paid Off'
  | 'Written Off'
  | 'Returned Good'
  | 'Returned Damaged'
  | 'Defaulted';

export type ClosingPeriodStatus = 'Open' | 'In Review' | 'Locked';

export type PaymentScheme = 'Cash' | 'Cash Tempo' | 'Installment 10M';

export type AdvanceLane = 'Ops Advance' | 'Cash Advance' | 'Item Advance';

export const ADVANCE_LANES: readonly AdvanceLane[] = [
  'Ops Advance',
  'Cash Advance',
  'Item Advance',
] as const;

export type StockMovementType = 'Inbound' | 'Dispatch' | 'Return';

export type ReturnCondition = 'Good' | 'Damaged';

export type InstallmentStatus = 'Upcoming' | 'Paid' | 'Overdue' | 'Cancelled';

export type PermissionKey =
  | 'slots.manage'
  | 'slots.claim'
  | 'orders.create'
  | 'orders.edit'
  | 'inventory.manage'
  | 'delivery.execute'
  | 'installments.record'
  | 'advances.manage'
  | 'closing.review'
  | 'closing.lock'
  | 'orders.writeoff'
  | 'admin.panel';

export const TERMINAL_DEMO_SLOT_STATUSES: readonly DemoSlotStatus[] = [
  'Completed',
  'Cancelled',
] as const;

export const TERMINAL_SALES_ORDER_STATUSES: readonly SalesOrderStatus[] = [
  'Void on Delivery',
  'Paid Off',
  'Written Off',
  'Returned Good',
  'Returned Damaged',
] as const;

export const TERMINAL_CLOSING_PERIOD_STATUSES: readonly ClosingPeriodStatus[] = [
  'Locked',
] as const;

export interface Warehouse {
  id: string;
  code: string;
  name: string;
  city: string;
  address: string;
  isActive: boolean;
  souvenirUnitThreshold: number;
}

export interface UserAccount {
  id: string;
  code: string;
  fullName: string;
  username: string;
  role: Role;
  warehouseId: string;
  phone: string;
  isActive: boolean;
  passwordHash: string;
  passwordLastResetAt?: string;
  mustChangePassword: boolean;
  permissions: PermissionKey[];
  createdAt: string;
  updatedAt: string;
}

export interface TeamPairing {
  id: string;
  warehouseId: string;
  pairCode: string;
  boxerId: string;
  demonstratorId: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DemoSlotEditNotice {
  editedAt: string;
  editedBy: string;
  message: string;
  acknowledgedByDemonstrator: boolean;
}

export interface DemoSlot {
  id: string;
  warehouseId: string;
  boxerId: string;
  pairId?: string;
  visibility: DemoSlotVisibility;
  targetDemonstratorId?: string;
  claimedBy?: string;
  claimedAt?: string;
  completedAt?: string;
  locationName: string;
  address: string;
  kelurahan: string;
  kecamatan: string;
  picName: string;
  picPhone: string;
  sharelockUrl: string;
  demoDate: string;
  demoStartTime: string;
  demoEndTime: string;
  status: DemoSlotStatus;
  notes?: string;
  editNotice?: DemoSlotEditNotice;
  createdAt: string;
  updatedAt: string;
}

export interface SalesOrderLineItem {
  id: string;
  color: BottleColor;
  quantity: number;
  unitPrice: number;
  tenor: number;
  monthlyInstallment: number;
  lineTotal: number;
}

export interface InstallmentScheduleItem {
  monthIndex: number;
  dueDate: string;
  amountDue: number;
  amountPaid: number;
  paidAt?: string;
  collectorId?: string;
  receiptNote?: string;
  status: InstallmentStatus;
}

export interface BufferStockAllocation {
  orderId: string;
  courierId: string;
  warehouseId: string;
  bottles: BottleCountMap;
  dispatchedAt: string;
  reconciledAt?: string;
  status: 'Active' | 'Delivered' | 'Returned';
}

export interface DeliveryActionSnapshot {
  previousStatus: SalesOrderStatus;
  previousCourierId?: string;
  previousBuffer?: BottleCountMap;
  stockSnapshotBefore: {
    available: BottleCountMap;
    inTransitBuffer: BottleCountMap;
    quarantineDamaged: BottleCountMap;
    souvenirDeliveredUnits: number;
    souvenirCyclesCompleted: number;
  };
  recordedAt: string;
  actionType: 'Dispatch' | 'ConfirmDelivered' | 'VoidOnDelivery';
}

export interface SalesOrder {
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
  paymentScheme: PaymentScheme;
  items: SalesOrderLineItem[];
  totalUnits: number;
  monthlyInstallment: number;
  totalValue: number;
  paidAmount: number;
  remainingBalance: number;
  pjtADate: string;
  installments: InstallmentScheduleItem[];
  status: SalesOrderStatus;
  bufferStock?: BottleCountMap;
  clawbackAmount: number;
  clawbackAppliedAt?: string;
  minrefTotal: number;
  minrefAppliedAt?: string;
  defaultedAt?: string;
  writtenOffAt?: string;
  writtenOffBy?: string;
  returnedAt?: string;
  returnCondition?: ReturnCondition;
  voidedAt?: string;
  lastDeliverySnapshot?: DeliveryActionSnapshot;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WarehouseStockState {
  warehouseId: string;
  available: BottleCountMap;
  inTransitBuffer: BottleCountMap;
  quarantineDamaged: BottleCountMap;
  souvenirDeliveredUnits: number;
  souvenirCyclesCompleted: number;
}

export interface StockMovement {
  id: string;
  warehouseId: string;
  type: StockMovementType;
  color: BottleColor;
  quantity: number;
  delta: number;
  condition?: ReturnCondition;
  referenceOrderId?: string;
  courierId?: string;
  bufferStock?: BottleCountMap;
  deliveryNoteNumber?: string;
  notes: string;
  createdBy: string;
  createdAt: string;
}

export interface AdvanceEntry {
  id: string;
  warehouseId: string;
  userId: string;
  pairId?: string;
  closingPeriodId: string;
  lane: AdvanceLane;
  category: string;
  description: string;
  amount: number;
  entryDate: string;
  sourceType: 'Manual' | 'Minref Split' | 'Asset Installment';
  referenceOrderId?: string;
  receiptRef?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface PayrollPartnerSnapshot {
  closingPeriodId: string;
  warehouseId: string;
  pairId: string;
  pairCode: string;
  userId: string;
  userName: string;
  role: 'Boxer' | 'Demonstrator';
  grossValue: number;
  clawbackAndDefaultDeduction: number;
  minrefDeduction: number;
  netValue: number;
  incentivePerPartner: number;
  opsAdvance: number;
  cashAdvance: number;
  itemAdvance: number;
  totalAdvance: number;
  deficitCarryoverIn: number;
  netSalary: number;
  transferAmount: number;
  deficitCarryoverOut: number;
  isDeficit: boolean;
}

export interface ClosingPeriod {
  id: string;
  warehouseId: string;
  year: number;
  month: number;
  closingNo: 1 | 2;
  label: string;
  periodStart: string;
  periodEnd: string;
  status: ClosingPeriodStatus;
  lockedAt?: string;
  lockedBy?: string;
  snapshots: PayrollPartnerSnapshot[];
}

export interface ClosingPayrollSummary {
  closingPeriodId: string;
  warehouseId: string;
  label: string;
  status: ClosingPeriodStatus;
  totalGrossValue: number;
  totalClawbackAndDefault: number;
  totalMinref: number;
  totalNetValue: number;
  partnerSnapshots: PayrollPartnerSnapshot[];
}

export interface TopPairLeaderboardEntry {
  rank: number;
  pairId: string;
  pairCode: string;
  warehouseId: string;
  warehouseName: string;
  boxerId: string;
  boxerName: string;
  demonstratorId: string;
  demonstratorName: string;
  activeOrderCount: number;
  paidOffOrderCount: number;
  totalUnitsSold: number;
  grossValue: number;
  netValue: number;
  estimatedPartnerIncentive: number;
  collectionRatePercent: number;
}

export interface AppNotification {
  id: string;
  warehouseId: string;
  targetUserId?: string;
  targetRole?: Role;
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
}

export interface ActionResult<T = undefined> {
  ok: boolean;
  message: string;
  data?: T;
}

export type ArchivableItem =
  | { kind: 'DemoSlot'; status: DemoSlotStatus }
  | { kind: 'SalesOrder'; status: SalesOrderStatus }
  | { kind: 'ClosingPeriod'; status: ClosingPeriodStatus }
  | DemoSlot
  | SalesOrder
  | ClosingPeriod;

// Mutation payload interfaces

export interface CreateDemoSlotInput {
  warehouseId?: string;
  boxerId?: string;
  visibility: DemoSlotVisibility;
  targetDemonstratorId?: string;
  locationName: string;
  address: string;
  kelurahan: string;
  kecamatan: string;
  picName: string;
  picPhone: string;
  sharelockUrl: string;
  demoDate: string;
  demoStartTime: string;
  demoEndTime: string;
  notes?: string;
}

export interface UpdateDemoSlotInput {
  visibility?: DemoSlotVisibility;
  targetDemonstratorId?: string;
  locationName?: string;
  address?: string;
  kelurahan?: string;
  kecamatan?: string;
  picName?: string;
  picPhone?: string;
  sharelockUrl?: string;
  demoDate?: string;
  demoStartTime?: string;
  demoEndTime?: string;
  notes?: string;
}

export interface CreateSalesOrderLineInput {
  color: BottleColor;
  quantity: number;
  unitPrice: number;
  tenor?: number;
}

export interface CreateSalesOrderInput {
  warehouseId?: string;
  closingPeriodId?: string;
  slotId?: string;
  pairId?: string;
  boxerId?: string;
  demonstratorId?: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  kelurahan: string;
  kecamatan: string;
  coordinatorName?: string;
  paymentScheme: PaymentScheme;
  pjtADate?: string;
  items: CreateSalesOrderLineInput[];
  notes?: string;
}

export interface UpdateSalesOrderInput {
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  kelurahan?: string;
  kecamatan?: string;
  coordinatorName?: string;
  pjtADate?: string;
  paymentScheme?: PaymentScheme;
  items?: CreateSalesOrderLineInput[];
  notes?: string;
}

export interface RecordInboundInput {
  warehouseId?: string;
  bottles: Partial<BottleCountMap>;
  deliveryNoteNumber: string;
  notes?: string;
}

export interface DispatchOrderInput {
  orderId: string;
  courierId: string;
  bufferStock?: Partial<BottleCountMap>;
  notes?: string;
}

export interface ProcessReturnInput {
  orderId: string;
  condition: ReturnCondition;
  notes?: string;
}

export interface RecordInstallmentInput {
  orderId: string;
  monthIndex: number;
  amountPaid: number;
  paidAt?: string;
  collectorId?: string;
  receiptNote?: string;
}

export interface ApplyMinrefInput {
  orderId: string;
  amount: number;
  closingPeriodId?: string;
  notes?: string;
}

export interface AdvanceEntryInput {
  id?: string;
  warehouseId?: string;
  userId: string;
  pairId?: string;
  closingPeriodId: string;
  lane: AdvanceLane;
  category: string;
  description: string;
  amount: number;
  entryDate?: string;
  receiptRef?: string;
}

export interface CreateUserInput {
  code: string;
  fullName: string;
  username: string;
  role: Role;
  warehouseId: string;
  phone: string;
  initialPassword: string;
  permissions?: PermissionKey[];
}

export interface UpdateUserInput {
  fullName?: string;
  role?: Role;
  warehouseId?: string;
  phone?: string;
  isActive?: boolean;
  permissions?: PermissionKey[];
}

export interface UpdateTeamPairingInput {
  id?: string;
  warehouseId: string;
  pairCode: string;
  boxerId: string;
  demonstratorId: string;
  isActive?: boolean;
}
