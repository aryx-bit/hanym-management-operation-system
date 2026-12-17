import { ConflictError, ValidationError } from './errors.js';
import type { Rupiah } from './money.js';

export const BOTTLE_VARIANTS = ['UNGU', 'HIJAU', 'BIRU'] as const;
export type BottleVariant = (typeof BOTTLE_VARIANTS)[number];

export const SP_TYPES = ['CREDIT', 'CASH', 'CASH_TEMPO'] as const;
export type SpType = (typeof SP_TYPES)[number];

export const PRICE_TIERS = {
  STANDARD_140K: 140_000n,
  UMUM_100K: 100_000n,
  KHUSUS_80K: 80_000n,
  HISTORIS_133K: 133_000n,
  HISTORIS_135K: 135_000n,
  HISTORIS_150K: 150_000n,
} as const;

export type PriceTier = keyof typeof PRICE_TIERS;

export interface SpLineInput {
  productId: string;
  variant: BottleVariant;
  qtyUnit: number;
  unitPrice?: Rupiah;
  priceTier: PriceTier;
  priceNote?: string | null;
  isPending?: boolean;
}

export interface ComputedSpLine {
  productId: string;
  variant: BottleVariant;
  qtyUnit: number;
  unitPrice: Rupiah;
  priceTier: PriceTier;
  priceNote: string | null;
  lineMonthly: Rupiah;
  lineTotal: Rupiah;
  isPending: boolean;
}

export function computeSpLineItem(input: SpLineInput, tenor: number): ComputedSpLine {
  if (!Number.isInteger(input.qtyUnit) || input.qtyUnit <= 0) {
    throw new ValidationError('LINE_QTY_INVALID', 'Jumlah unit (dhg++) harus bilangan bulat > 0');
  }
  const resolvedPrice = input.unitPrice ?? PRICE_TIERS[input.priceTier];
  if (resolvedPrice <= 0n) {
    throw new ValidationError('LINE_PRICE_INVALID', 'Harga satuan harus lebih besar dari Rp0');
  }
  const cleanNote = input.priceNote?.trim() ?? null;
  if (input.priceTier === 'KHUSUS_80K' && (!cleanNote || cleanNote.length < 10)) {
    throw new ValidationError(
      'PRICE_NOTE_REQUIRED',
      'Tier harga KHUSUS_80K wajib menyertakan alasan diskon minimal 10 karakter',
    );
  }

  const lineMonthly = BigInt(input.qtyUnit) * resolvedPrice;
  const lineTotal = lineMonthly * BigInt(tenor);

  return {
    productId: input.productId,
    variant: input.variant,
    qtyUnit: input.qtyUnit,
    unitPrice: resolvedPrice,
    priceTier: input.priceTier,
    priceNote: cleanNote,
    lineMonthly,
    lineTotal,
    isPending: input.isPending ?? true,
  };
}

export function validateSpTenor(spType: SpType, tenor: number): void {
  if (spType === 'CREDIT' && tenor !== 10) {
    throw new ValidationError('SP_INVALID_TENOR', 'SP skema CREDIT wajib memiliki tenor 10 bulan');
  }
  if (spType !== 'CREDIT' && tenor !== 1) {
    throw new ValidationError('SP_TYPE_TENOR_MISMATCH', 'SP skema CASH atau CASH_TEMPO wajib memiliki tenor 1');
  }
}

export function computeSalesOrderTotals(params: {
  spType: SpType;
  tenor: number;
  lines: SpLineInput[];
}): {
  lines: ComputedSpLine[];
  monthlyInstallment: Rupiah;
  totalValue: Rupiah;
} {
  if (params.lines.length === 0) {
    throw new ValidationError('SP_EMPTY_LINES', 'Surat Pesanan wajib memiliki minimal 1 baris item');
  }
  validateSpTenor(params.spType, params.tenor);
  const computedLines = params.lines.map((line) => computeSpLineItem(line, params.tenor));

  let monthlyInstallment = 0n;
  let totalValue = 0n;
  for (const line of computedLines) {
    monthlyInstallment += line.lineMonthly;
    totalValue += line.lineTotal;
  }

  return {
    lines: computedLines,
    monthlyInstallment,
    totalValue,
  };
}

export function computeCreditToCashConversion(params: {
  oldTotalValue: Rupiah;
  discountAmount: Rupiah;
  hasInstallments: boolean;
  targetType: 'CASH' | 'CASH_TEMPO';
}): {
  newSpType: 'CASH' | 'CASH_TEMPO';
  newTenor: 1;
  newTotalValue: Rupiah;
  newMonthlyInstallment: Rupiah;
} {
  if (params.hasInstallments) {
    throw new ConflictError(
      'ALREADY_HAS_INSTALLMENTS',
      'SP yang sudah memiliki setoran angsuran tidak dapat dikonversi ke tunai',
    );
  }
  if (params.discountAmount < 0n) {
    throw new ValidationError('CONVERSION_DISCOUNT_NEGATIVE', 'Potongan konversi tidak boleh negatif');
  }
  if (params.discountAmount >= params.oldTotalValue) {
    throw new ValidationError(
      'CONVERSION_EXCEEDS_VALUE',
      'Potongan konversi tidak boleh melebihi atau menghabiskan nilai total SP',
    );
  }
  const newTotalValue = params.oldTotalValue - params.discountAmount;
  return {
    newSpType: params.targetType,
    newTenor: 1,
    newTotalValue,
    newMonthlyInstallment: newTotalValue,
  };
}

function normalizeCustomerIdentity(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function assertRepeatOrderMatch(
  parent: { warehouseId: string; customerName: string; customerAddress: string },
  child: { warehouseId: string; customerName: string; customerAddress: string },
): void {
  if (parent.warehouseId !== child.warehouseId) {
    throw new ValidationError('RO_WAREHOUSE_MISMATCH', 'Repeat Order harus berada di gudang yang sama dengan SP induk');
  }
  if (
    normalizeCustomerIdentity(parent.customerName) !== normalizeCustomerIdentity(child.customerName) ||
    normalizeCustomerIdentity(parent.customerAddress) !== normalizeCustomerIdentity(child.customerAddress)
  ) {
    throw new ValidationError(
      'RO_CUSTOMER_MISMATCH',
      'Repeat Order wajib memiliki nama dan alamat pelanggan yang sama dengan SP induk',
    );
  }
}
