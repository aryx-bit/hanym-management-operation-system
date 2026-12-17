import { ValidationError } from './errors.js';
import type { Rupiah } from './money.js';

export const KASBON_LANES = ['OPS', 'KASBON_TUNAI', 'KASBON_BARANG'] as const;
export type KasbonLane = (typeof KASBON_LANES)[number];

export const OPS_RECEIPT_THRESHOLD: Rupiah = 100_000n;

export function isDifferentYearMonth(entryDateIso: string, targetPeriodEndIso: string): boolean {
  return entryDateIso.slice(0, 7) !== targetPeriodEndIso.slice(0, 7);
}

export function validateKasbonEntry(params: {
  lane: KasbonLane;
  amount: Rupiah;
  entryDate: string;
  closingIdTarget: string | null | undefined;
  targetPeriodEnd: string;
  receiptUrl?: string | null;
  crossMonthReason?: string | null;
}): void {
  if (!params.closingIdTarget) {
    throw new ValidationError('KASBON_TARGET_REQUIRED', 'Kasbon wajib memiliki periode closing target');
  }
  if (params.amount <= 0n) {
    throw new ValidationError('KASBON_AMOUNT_INVALID', 'Nominal kasbon harus lebih besar dari Rp0');
  }
  if (params.lane === 'OPS' && params.amount > OPS_RECEIPT_THRESHOLD && !params.receiptUrl) {
    throw new ValidationError(
      'RECEIPT_REQUIRED',
      'Kasbon OPS di atas Rp100.000 wajib melampirkan bukti nota/foto',
    );
  }
  if (isDifferentYearMonth(params.entryDate, params.targetPeriodEnd)) {
    const reason = params.crossMonthReason?.trim() ?? '';
    if (reason.length < 10) {
      throw new ValidationError(
        'KASBON_CROSS_MONTH_INVALID',
        'Kasbon lintas bulan wajib menyertakan alasan minimal 10 karakter',
      );
    }
  }
}

export function buildKasbonInstallmentAmounts(totalAmount: Rupiah, periods: number): Rupiah[] {
  if (totalAmount <= 0n) {
    throw new ValidationError('KASBON_AMOUNT_INVALID', 'Total cicilan kasbon harus > Rp0');
  }
  if (!Number.isInteger(periods) || periods < 2 || periods > 24) {
    throw new ValidationError('KASBON_PERIODS_INVALID', 'Periode cicilan aset harus antara 2 s/d 24 periode');
  }
  const perPeriod = totalAmount / BigInt(periods);
  const remainder = totalAmount % BigInt(periods);
  return Array.from({ length: periods }, (_, idx) =>
    idx === periods - 1 ? perPeriod + remainder : perPeriod,
  );
}
