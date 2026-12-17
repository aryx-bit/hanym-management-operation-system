/**
 * Label tampilan berbahasa Indonesia & DEC-009 untuk seluruh nilai enum
 * yang tampil di antarmuka, agar kode enum mentah tidak pernah bocor ke UI.
 */

export const SP_STATUS_LABEL: Record<string, string> = {
  PENDING_SP: 'Menunggu JB',
  READY_DISPATCH: 'Siap kirim',
  ACTIVE: 'Aktif',
  PAID_OFF: 'Lunas',
  PARTIAL_MINREF: 'MINREF sebagian',
  CN_CANCELLED: 'Dibatalkan (CN)',
  GAJADI: 'Dibatalkan',
  WRITTEN_OFF: 'Dihapus buku',
  'Pending Delivery': 'Menunggu Kirim',
  'In Transit': 'Dalam Pengiriman',
  Active: 'Aktif',
  Overdue: 'Menunggak',
  'Void on Delivery': 'Batal saat Kirim',
  'Paid Off': 'Lunas',
  'Written Off': 'Dihapus Buku',
  'Returned Good': 'Retur Baik',
  'Returned Damaged': 'Retur Rusak',
  Defaulted: 'Macet',
};

export const SP_STATUS_LABELS = SP_STATUS_LABEL;

export const SP_TYPE_LABEL: Record<string, string> = {
  CREDIT: 'Angsuran',
  CASH: 'Tunai',
  CASH_TEMPO: 'Cash tempo',
  'Installment 10M': 'Angsuran 10 Bulan',
  Cash: 'Tunai',
  'Cash Tempo': 'Cash Tempo',
};

export const SP_TYPE_LABELS = SP_TYPE_LABEL;

export const PRICE_TIER_LABEL: Record<string, string> = {
  STANDARD_140K: 'Standar (Rp140.000/bln)',
  UMUM_100K: 'Umum (Rp100.000)',
  KHUSUS_80K: 'Khusus (Rp80.000)',
  HISTORIS_133K: 'Historis (Rp133.000)',
  HISTORIS_135K: 'Historis (Rp135.000)',
  HISTORIS_150K: 'Historis (Rp150.000)',
};

export const PRICE_TIER_LABELS = PRICE_TIER_LABEL;

export const INSTALLMENT_STATUS_LABEL: Record<string, string> = {
  UNPAID: 'Belum bayar',
  PARTIAL: 'Sebagian',
  PAID: 'Lunas',
  WRITTEN_OFF: 'Dihapus buku',
  Upcoming: 'Mendatang',
  Paid: 'Lunas',
  Overdue: 'Menunggak',
  Cancelled: 'Dibatalkan',
};

export const INSTALLMENT_STATUS_LABELS = INSTALLMENT_STATUS_LABEL;

export const SLOT_SHARING_LABEL: Record<string, string> = {
  WAREHOUSE_WIDE: 'Seluruh gudang',
  SPECIFIC_DEMONSTRATOR: 'Demonstrator tertentu',
  Public: 'Publik (Seluruh gudang)',
  'Partner Only': 'Khusus pasangan',
};

export const SLOT_SHARING_LABELS = SLOT_SHARING_LABEL;

export const SLOT_STATUS_LABEL: Record<string, string> = {
  OPEN: 'Terbuka',
  CLAIMED: 'Terklaim',
  COMPLETED: 'Selesai',
  CANCELLED: 'Dibatalkan',
  Open: 'Terbuka',
  Claimed: 'Terklaim',
  Completed: 'Selesai',
  Cancelled: 'Dibatalkan',
};

export const SLOT_STATUS_LABELS = SLOT_STATUS_LABEL;

export const CLOSING_STATUS_LABEL: Record<string, string> = {
  OPEN: 'Terbuka',
  REVIEW: 'Dalam tinjauan',
  LOCKED: 'Terkunci',
  Open: 'Terbuka',
  'In Review': 'Dalam Tinjauan',
  Locked: 'Terkunci',
};

export const CLOSING_STATUS_LABELS = CLOSING_STATUS_LABEL;

export const INVENTORY_MOVEMENT_LABEL: Record<string, string> = {
  INBOUND_PLANNED: 'Rencana masuk',
  INBOUND_ACTUAL: 'Barang masuk',
  OUTBOUND_JB: 'Keluar JB',
  BUFFER_OUT: 'Buffer keluar',
  BUFFER_RETURN: 'Buffer kembali',
  STOCK_OPNAME_ADJUST: 'Penyesuaian opname',
  RETURN_SELLABLE: 'Retur layak jual',
  RETURN_DAMAGED: 'Retur rusak/karantina',
  GAJADI: 'Batal kirim',
  SUVENIR_OUT: 'Suvenir keluar',
  Inbound: 'Barang masuk',
  Dispatch: 'Pengiriman',
  Return: 'Retur',
};

export const INVENTORY_MOVEMENT_LABELS = INVENTORY_MOVEMENT_LABEL;

export const BUFFER_STATUS_LABEL: Record<string, string> = {
  ACTIVE: 'Aktif di kurir',
  RECONCILED: 'Terekonsiliasi',
  RETURNED: 'Dikembalikan',
  Active: 'Aktif',
  Delivered: 'Terkirim',
  Returned: 'Dikembalikan',
};

export const BUFFER_STATUS_LABELS = BUFFER_STATUS_LABEL;

export const BOTTLE_COLOR_LABEL: Record<string, string> = {
  UNGU: 'Ungu',
  HIJAU: 'Hijau',
  BIRU: 'Biru',
  Purple: 'Ungu',
  Green: 'Hijau',
  Blue: 'Biru',
};

export const BOTTLE_COLOR_LABELS = BOTTLE_COLOR_LABEL;

export const KASBON_LANE_LABEL: Record<string, string> = {
  OPS: 'OPS',
  KASBON_TUNAI: 'Tunai',
  KASBON_BARANG: 'Barang',
  'Ops Advance': 'Lajur 1 — Operasional',
  'Cash Advance': 'Lajur 2 — Kasbon Tunai',
  'Item Advance': 'Lajur 3 — Kasbon Barang',
};

export const KASBON_LANE_LABELS = KASBON_LANE_LABEL;

export const KASBON_STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Draf',
  APPROVED: 'Disetujui',
  POSTED: 'Terposting',
  REJECTED: 'Ditolak',
};

export const KASBON_STATUS_LABELS = KASBON_STATUS_LABEL;

export const PAYROLL_STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Draf',
  LOCKED: 'Terkunci',
  DEFISIT: 'Defisit',
};

export const PAYROLL_STATUS_LABELS = PAYROLL_STATUS_LABEL;

export const SOUVENIR_TYPE_LABEL: Record<string, string> = {
  PAKET_PROMOSI_200_UNIT: 'Paket Promosi 200 Unit',
};

export const SOUVENIR_TYPE_LABELS = SOUVENIR_TYPE_LABEL;

export const SOUVENIR_STATUS_LABEL: Record<string, string> = {
  ALLOCATED: 'Dialokasikan',
  DISTRIBUTED: 'Tersalurkan',
  CLAIMED: 'Diklaim',
  CANCELLED: 'Dibatalkan',
};

export const SOUVENIR_STATUS_LABELS = SOUVENIR_STATUS_LABEL;

export const KASBON_CATEGORY_LABEL: Record<string, string> = {
  UANG_JALAN: 'Uang Jalan',
  TRANSPORT: 'Transportasi',
  LOGISTIK: 'Logistik',
  PERJAMUAN: 'Perjamuan',
  LAINNYA: 'Lainnya',
  OPERASIONAL: 'Operasional',
  BARANG: 'Barang',
  SEABANK: 'Cicilan Perangkat',
  MINREF_SPLIT: 'Split MINREF 50:50',
};

export const KASBON_CATEGORY_LABELS = KASBON_CATEGORY_LABEL;

export function formatEnumLabel(
  map: Record<string, string>,
  value: string | null | undefined,
  fallback = '-',
): string {
  if (!value) return fallback;
  return map[value] ?? value;
}
