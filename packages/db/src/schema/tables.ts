import {
  type AnyPgColumn,
  bigint,
  bigserial,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { citext, rupiahNumeric } from './custom-types.js';
import {
  archiveCategoryEnum,
  bottleVariantEnum,
  closingStatusEnum,
  followupMethodEnum,
  installmentStatusEnum,
  kasbonLaneEnum,
  kasbonStatusEnum,
  ledgerEntryEnum,
  movementTypeEnum,
  payrollStatusEnum,
  priceTierEnum,
  slotShareEnum,
  slotStatusEnum,
  spStatusEnum,
  spTypeEnum,
  userRoleEnum,
} from './enums.js';

export const warehouses = pgTable('warehouses', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  city: text('city').notNull(),
  address: text('address'),
  opnameInProgress: boolean('opname_in_progress').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: citext('email').notNull().unique(),
    fullName: text('full_name').notNull(),
    role: userRoleEnum('role').notNull(),
    warehouseId: uuid('warehouse_id').references(() => warehouses.id),
    partnerTeamId: uuid('partner_team_id'),
    passwordHash: text('password_hash').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_users_warehouse').on(t.warehouseId),
    index('idx_users_role').on(t.role),
  ],
);

export const partnerTeams = pgTable(
  'partner_teams',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    label: text('label').notNull(),
    boxerUserId: uuid('boxer_user_id')
      .notNull()
      .references(() => users.id),
    demonstratorUserId: uuid('demonstrator_user_id')
      .notNull()
      .references(() => users.id),
    shareBasis: integer('share_basis').notNull().default(50),
    isActive: boolean('is_active').notNull().default(true),
    effectiveFrom: date('effective_from').notNull().defaultNow(),
    effectiveTo: date('effective_to'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('uq_active_team').on(
      t.warehouseId,
      t.boxerUserId,
      t.demonstratorUserId,
      t.effectiveFrom,
    ),
  ],
);

export const products = pgTable('products', {
  id: uuid('id').primaryKey().defaultRandom(),
  sku: text('sku').notNull().unique(),
  variant: bottleVariantEnum('variant').notNull(),
  name: text('name').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const demoSlots = pgTable(
  'demo_slots',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    boxerId: uuid('boxer_id')
      .notNull()
      .references(() => users.id),
    locationAddress: text('location_address').notNull(),
    kelurahan: text('kelurahan').notNull(),
    kecamatan: text('kecamatan').notNull(),
    picName: text('pic_name').notNull(),
    picPhone: text('pic_phone'),
    mapsUrl: text('maps_url'),
    demoDate: date('demo_date').notNull(),
    demoStartTime: timestamp('demo_start_time', { withTimezone: true }).notNull(),
    demoEndTime: timestamp('demo_end_time', { withTimezone: true }).notNull(),
    targetSharing: slotShareEnum('target_sharing').notNull(),
    targetDemonstratorId: uuid('target_demonstrator_id').references(() => users.id),
    status: slotStatusEnum('status').notNull().default('OPEN'),
    claimedBy: uuid('claimed_by').references(() => users.id),
    claimedAt: timestamp('claimed_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_slots_warehouse_date').on(t.warehouseId, t.demoDate),
    index('idx_slots_status').on(t.status),
    index('idx_slots_claimed_by').on(t.claimedBy),
  ],
);

export const salesOrders = pgTable(
  'sales_orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    spNumber: text('sp_number').notNull().unique(),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    demoSlotId: uuid('demo_slot_id').references(() => demoSlots.id),
    boxerId: uuid('boxer_id')
      .notNull()
      .references(() => users.id),
    demonstratorId: uuid('demonstrator_id')
      .notNull()
      .references(() => users.id),
    partnerTeamId: uuid('partner_team_id')
      .notNull()
      .references(() => partnerTeams.id),
    parentSpId: uuid('parent_sp_id').references((): AnyPgColumn => salesOrders.id),
    customerName: text('customer_name').notNull(),
    customerPhone: text('customer_phone'),
    customerAddress: text('customer_address').notNull(),
    kelurahan: text('kelurahan').notNull(),
    kecamatan: text('kecamatan').notNull(),
    coordinatorId: uuid('coordinator_id').references(() => users.id),
    collectorId: uuid('collector_id').references(() => users.id),
    spType: spTypeEnum('sp_type').notNull(),
    tenor: integer('tenor').notNull().default(10),
    monthlyInstallment: rupiahNumeric('monthly_installment').notNull(),
    totalValue: rupiahNumeric('total_value').notNull(),
    status: spStatusEnum('status').notNull().default('PENDING_SP'),
    orderDate: date('order_date').notNull(),
    pjtDate: date('pjt_date').notNull(),
    scheduledJbDate: date('scheduled_jb_date'),
    activatedAt: timestamp('activated_at', { withTimezone: true }),
    notes: text('notes'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    index('idx_sp_warehouse_date').on(t.warehouseId, t.orderDate),
    index('idx_sp_status').on(t.status),
    index('idx_sp_customer').on(t.warehouseId, t.customerName),
    index('idx_sp_parent').on(t.parentSpId),
    index('idx_sp_demo').on(t.demoSlotId),
  ],
);

export const spLineItems = pgTable(
  'sp_line_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    spId: uuid('sp_id')
      .notNull()
      .references(() => salesOrders.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
    variant: bottleVariantEnum('variant').notNull(),
    qtyUnit: integer('qty_unit').notNull(),
    unitPrice: rupiahNumeric('unit_price').notNull(),
    priceTier: priceTierEnum('price_tier').notNull(),
    priceNote: text('price_note'),
    lineMonthly: rupiahNumeric('line_monthly').notNull(),
    lineTotal: rupiahNumeric('line_total').notNull(),
    isPending: boolean('is_pending').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_line_sp').on(t.spId),
    index('idx_line_pending').on(t.isPending),
  ],
);

export const spStakeholderFees = pgTable(
  'sp_stakeholder_fees',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    spId: uuid('sp_id')
      .notNull()
      .references(() => salesOrders.id, { onDelete: 'cascade' }),
    stakeholderType: text('stakeholder_type').notNull(),
    stakeholderName: text('stakeholder_name').notNull(),
    stakeholderId: uuid('stakeholder_id').references(() => users.id),
    amount: rupiahNumeric('amount').notNull(),
    notes: text('notes'),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_fee_sp').on(t.spId),
    index('idx_fee_unpaid').on(t.paidAt),
  ],
);

export const warehouseStockMovements = pgTable(
  'warehouse_stock_movements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
    movementType: movementTypeEnum('movement_type').notNull(),
    qty: integer('qty').notNull(),
    referenceType: text('reference_type').notNull(),
    referenceId: uuid('reference_id'),
    photoUrl: text('photo_url'),
    movementDate: timestamp('movement_date', { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    notes: text('notes'),
  },
  (t) => [
    index('idx_mov_wh_prod_date').on(t.warehouseId, t.productId, t.movementDate),
    index('idx_mov_ref').on(t.referenceType, t.referenceId),
  ],
);

export const stockLevels = pgTable(
  'stock_levels',
  {
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id),
    qtyOnHand: integer('qty_on_hand').notNull().default(0),
    qtyQuarantine: integer('qty_quarantine').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.warehouseId, t.productId] })],
);

export const closingPeriods = pgTable(
  'closing_periods',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    year: integer('year').notNull(),
    month: integer('month').notNull(),
    closingNo: integer('closing_no').notNull(),
    periodStart: date('period_start').notNull(),
    periodEnd: date('period_end').notNull(),
    status: closingStatusEnum('status').notNull().default('OPEN'),
    reviewStartedAt: timestamp('review_started_at', { withTimezone: true }),
    lockedAt: timestamp('locked_at', { withTimezone: true }),
    lockedBy: uuid('locked_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('uq_closing_period').on(t.warehouseId, t.year, t.month, t.closingNo)],
);

export const installmentSchedules = pgTable(
  'installment_schedules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    spId: uuid('sp_id')
      .notNull()
      .references(() => salesOrders.id, { onDelete: 'cascade' }),
    periodNo: integer('period_no').notNull(),
    dueDate: date('due_date').notNull(),
    expectedAmount: rupiahNumeric('expected_amount').notNull(),
    paidAmount: rupiahNumeric('paid_amount').notNull().default(0n),
    status: installmentStatusEnum('status').notNull().default('UNPAID'),
    settledBy: text('settled_by'),
    paidAt: timestamp('paid_at', { withTimezone: true }),
  },
  (t) => [
    unique('uq_sp_schedule_period').on(t.spId, t.periodNo),
    index('idx_sched_due').on(t.dueDate, t.status),
  ],
);

export const installmentAndCnLedger = pgTable(
  'installment_and_cn_ledger',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    spId: uuid('sp_id')
      .notNull()
      .references(() => salesOrders.id),
    closingId: uuid('closing_id')
      .notNull()
      .references(() => closingPeriods.id),
    entryType: ledgerEntryEnum('entry_type').notNull(),
    periodNo: integer('period_no'),
    amount: rupiahNumeric('amount').notNull(),
    entryDate: date('entry_date').notNull().defaultNow(),
    reason: text('reason'),
    collectorId: uuid('collector_id').references(() => users.id),
    approvedBy: uuid('approved_by').references(() => users.id),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_ledger_sp').on(t.spId, t.entryType),
    index('idx_ledger_closing').on(t.closingId, t.entryType),
  ],
);

export const kasbonLedger = pgTable(
  'kasbon_ledger',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    partnerTeamId: uuid('partner_team_id')
      .notNull()
      .references(() => partnerTeams.id),
    closingIdTarget: uuid('closing_id_target')
      .notNull()
      .references(() => closingPeriods.id),
    lane: kasbonLaneEnum('lane').notNull(),
    category: text('category').notNull(),
    description: text('description').notNull(),
    amount: rupiahNumeric('amount').notNull(),
    entryDate: date('entry_date').notNull(),
    crossMonthReason: text('cross_month_reason'),
    status: kasbonStatusEnum('status').notNull().default('DRAFT'),
    installmentPlanId: uuid('installment_plan_id'),
    receiptUrl: text('receipt_url'),
    referenceType: text('reference_type'),
    referenceId: uuid('reference_id'),
    revisionLog: jsonb('revision_log').notNull().default([]),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    approvedBy: uuid('approved_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_kasbon_user_closing').on(t.userId, t.closingIdTarget),
    index('idx_kasbon_wh_lane').on(t.warehouseId, t.lane),
    index('idx_kasbon_ref').on(t.referenceType, t.referenceId),
  ],
);

export const kasbonInstallmentPlans = pgTable('kasbon_installment_plans', {
  id: uuid('id').primaryKey().defaultRandom(),
  warehouseId: uuid('warehouse_id')
    .notNull()
    .references(() => warehouses.id),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id),
  partnerTeamId: uuid('partner_team_id')
    .notNull()
    .references(() => partnerTeams.id),
  title: text('title').notNull(),
  totalAmount: rupiahNumeric('total_amount').notNull(),
  periods: integer('periods').notNull(),
  perPeriod: rupiahNumeric('per_period').notNull(),
  startClosingId: uuid('start_closing_id')
    .notNull()
    .references(() => closingPeriods.id),
  status: text('status').notNull().default('ACTIVE'),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const payrollClosingSnapshots = pgTable(
  'payroll_closing_snapshots',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    closingId: uuid('closing_id')
      .notNull()
      .references(() => closingPeriods.id),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    partnerTeamId: uuid('partner_team_id')
      .notNull()
      .references(() => partnerTeams.id),
    grossValue: rupiahNumeric('gross_value').notNull(),
    cnTotal: rupiahNumeric('cn_total').notNull().default(0n),
    minrefTotal: rupiahNumeric('minref_total').notNull().default(0n),
    netValue: rupiahNumeric('net_value').notNull(),
    incentivePerPartner: rupiahNumeric('incentive_per_partner').notNull(),
    kasbonOps: rupiahNumeric('kasbon_ops').notNull().default(0n),
    kasbonTunai: rupiahNumeric('kasbon_tunai').notNull().default(0n),
    kasbonBarang: rupiahNumeric('kasbon_barang').notNull().default(0n),
    kasbonTotal: rupiahNumeric('kasbon_total').notNull().default(0n),
    carryoverIn: rupiahNumeric('carryover_in').notNull().default(0n),
    netSalary: rupiahNumeric('net_salary').notNull(),
    carryoverOut: rupiahNumeric('carryover_out').notNull().default(0n),
    status: payrollStatusEnum('status').notNull().default('DRAFT'),
    pdfUrl: text('pdf_url'),
    pdfGeneratedAt: timestamp('pdf_generated_at', { withTimezone: true }),
    lockedAt: timestamp('locked_at', { withTimezone: true }),
    lockedBy: uuid('locked_by').references(() => users.id),
  },
  (t) => [
    unique('uq_payroll_once').on(t.closingId, t.userId),
    index('idx_payroll_closing').on(t.closingId),
    index('idx_payroll_user').on(t.userId),
  ],
);

export const archiveFolders = pgTable(
  'archive_folders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    closingId: uuid('closing_id').references(() => closingPeriods.id),
    folderPath: text('folder_path').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('uq_archive_folder').on(t.warehouseId, t.closingId, t.folderPath)],
);

export const archiveFiles = pgTable(
  'archive_files',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    closingId: uuid('closing_id').references(() => closingPeriods.id),
    spId: uuid('sp_id').references(() => salesOrders.id),
    folderPath: text('folder_path').notNull(),
    fileName: text('file_name').notNull(),
    storageKey: text('storage_key').notNull().unique(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    checksumSha256: text('checksum_sha256').notNull(),
    category: archiveCategoryEnum('category').notNull(),
    uploadedBy: uuid('uploaded_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_archive_wh_closing').on(t.warehouseId, t.closingId),
    index('idx_archive_sp').on(t.spId),
  ],
);

export const inboundShipments = pgTable('inbound_shipments', {
  id: uuid('id').primaryKey().defaultRandom(),
  warehouseId: uuid('warehouse_id')
    .notNull()
    .references(() => warehouses.id),
  productId: uuid('product_id')
    .notNull()
    .references(() => products.id),
  plannedQty: integer('planned_qty').notNull(),
  actualQty: integer('actual_qty').notNull(),
  varianceQty: integer('variance_qty').notNull(),
  varianceReason: text('variance_reason'),
  suratJalanPhotoId: uuid('surat_jalan_photo_id').references(() => archiveFiles.id),
  shipmentDate: date('shipment_date').notNull(),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const dispatchBatches = pgTable('dispatch_batches', {
  id: uuid('id').primaryKey().defaultRandom(),
  warehouseId: uuid('warehouse_id')
    .notNull()
    .references(() => warehouses.id),
  courierId: uuid('courier_id')
    .notNull()
    .references(() => users.id),
  routeDate: date('route_date').notNull(),
  variant: bottleVariantEnum('variant').notNull().default('UNGU'),
  bufferOut: integer('buffer_out').notNull().default(0),
  bufferUsed: integer('buffer_used').notNull().default(0),
  bufferReturn: integer('buffer_return').notNull().default(0),
  status: text('status').notNull().default('PLANNED'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const souvenirAllocations = pgTable(
  'souvenir_allocations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    triggerIndex: integer('trigger_index').notNull(),
    unitsTriggered: integer('units_triggered').notNull(),
    souvenirType: text('souvenir_type').notNull(),
    recipientTeamId: uuid('recipient_team_id').references(() => partnerTeams.id),
    status: text('status').notNull().default('ALLOCATED'),
    allocatedAt: timestamp('allocated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('uq_souvenir_trigger').on(t.warehouseId, t.triggerIndex)],
);

export const collectionFollowups = pgTable('collection_followups', {
  id: uuid('id').primaryKey().defaultRandom(),
  spId: uuid('sp_id')
    .notNull()
    .references(() => salesOrders.id, { onDelete: 'cascade' }),
  followupDate: date('followup_date').notNull(),
  method: followupMethodEnum('method').notNull(),
  result: text('result').notNull(),
  nextActionDate: date('next_action_date'),
  createdBy: uuid('created_by')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const auditLog = pgTable(
  'audit_log',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    actorId: uuid('actor_id').references(() => users.id),
    actorRole: userRoleEnum('actor_role'),
    warehouseId: uuid('warehouse_id'),
    entity: text('entity').notNull(),
    entityId: text('entity_id').notNull(),
    action: text('action').notNull(),
    before: jsonb('before'),
    after: jsonb('after'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_audit_entity').on(t.entity, t.entityId),
    index('idx_audit_time').on(t.createdAt),
  ],
);

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    key: text('key').notNull(),
    actorId: uuid('actor_id')
      .notNull()
      .references(() => users.id),
    endpoint: text('endpoint').notNull(),
    requestHash: text('request_hash'),
    responseStatus: integer('response_status').notNull(),
    responseBody: jsonb('response_body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('uq_idempotency_actor_key').on(t.actorId, t.endpoint, t.key)],
);

export const authRefreshTokens = pgTable(
  'auth_refresh_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_refresh_user').on(t.userId)],
);

/**
 * Hashed login rate-limit buckets. No raw email/IP is persisted; bucket hashes
 * are HMACed by the application with the JWT secret.
 */
export const authLoginRateLimits = pgTable(
  'auth_login_rate_limits',
  {
    keyHash: text('key_hash').primaryKey(),
    attemptCount: integer('attempt_count').notNull().default(0),
    windowStartedAt: timestamp('window_started_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_auth_login_rate_limits_window').on(t.windowStartedAt)],
);
