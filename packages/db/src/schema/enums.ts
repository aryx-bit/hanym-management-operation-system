import { pgEnum } from 'drizzle-orm/pg-core';

export const userRoleEnum = pgEnum('user_role', [
  'OWNER',
  'ADMIN',
  'BOXER',
  'DEMONSTRATOR',
  'COORDINATOR',
  'DELIVERY',
]);

export const bottleVariantEnum = pgEnum('bottle_variant', ['UNGU', 'HIJAU', 'BIRU']);

export const slotShareEnum = pgEnum('slot_share', [
  'WAREHOUSE_WIDE',
  'SPECIFIC_DEMONSTRATOR',
]);

export const slotStatusEnum = pgEnum('slot_status', [
  'OPEN',
  'CLAIMED',
  'COMPLETED',
  'CANCELLED',
]);

export const spTypeEnum = pgEnum('sp_type', ['CREDIT', 'CASH', 'CASH_TEMPO']);

export const spStatusEnum = pgEnum('sp_status', [
  'PENDING_SP',
  'READY_DISPATCH',
  'ACTIVE',
  'PAID_OFF',
  'PARTIAL_MINREF',
  'CN_CANCELLED',
  'GAJADI',
  'WRITTEN_OFF',
]);

export const priceTierEnum = pgEnum('price_tier', [
  'STANDARD_140K',
  'UMUM_100K',
  'KHUSUS_80K',
  'HISTORIS_133K',
  'HISTORIS_135K',
  'HISTORIS_150K',
]);

export const movementTypeEnum = pgEnum('movement_type', [
  'INBOUND_PLANNED',
  'INBOUND_ACTUAL',
  'OUTBOUND_JB',
  'BUFFER_OUT',
  'BUFFER_RETURN',
  'STOCK_OPNAME_ADJUST',
  'RETURN_SELLABLE',
  'RETURN_DAMAGED',
  'GAJADI',
  'SUVENIR_OUT',
]);

export const ledgerEntryEnum = pgEnum('ledger_entry', [
  'INSTALLMENT',
  'CN',
  'MINREF',
  'WRITE_OFF',
]);

export const installmentStatusEnum = pgEnum('installment_status', [
  'UNPAID',
  'PARTIAL',
  'PAID',
  'WRITTEN_OFF',
]);

export const kasbonLaneEnum = pgEnum('kasbon_lane', [
  'OPS',
  'KASBON_TUNAI',
  'KASBON_BARANG',
]);

export const kasbonStatusEnum = pgEnum('kasbon_status', [
  'DRAFT',
  'APPROVED',
  'POSTED',
  'REJECTED',
]);

export const followupMethodEnum = pgEnum('followup_method', [
  'PHONE',
  'VISIT',
  'LETTER',
  'LEGAL',
]);

export const closingStatusEnum = pgEnum('closing_status', ['OPEN', 'REVIEW', 'LOCKED']);

export const payrollStatusEnum = pgEnum('payroll_status', ['DRAFT', 'LOCKED', 'DEFISIT']);

export const archiveCategoryEnum = pgEnum('archive_category', [
  'SP_BUKTI_KIRIM',
  'SURAT_JALAN_INBOUND',
  'BUKTI_KASBON',
  'BERITA_ACARA_CN_MINREF',
  'SLIP_GAJI',
  'OPNAME',
  'LAINNYA',
]);
