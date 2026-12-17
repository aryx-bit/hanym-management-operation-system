import { ValidationError } from './errors.js';
import type { Rupiah } from './money.js';

export function lastDayOfMonth(year: number, month1To12: number): number {
  if (month1To12 < 1 || month1To12 > 12) {
    throw new ValidationError('INVALID_MONTH', `Bulan tidak valid: ${month1To12}`);
  }
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function computeClosingPeriodBounds(
  year: number,
  month1To12: number,
  closingNo: 1 | 2,
): { periodStart: string; periodEnd: string } {
  const mm = pad2(month1To12);
  if (closingNo === 1) {
    return {
      periodStart: `${year}-${mm}-01`,
      periodEnd: `${year}-${mm}-15`,
    };
  }
  const endDay = pad2(lastDayOfMonth(year, month1To12));
  return {
    periodStart: `${year}-${mm}-16`,
    periodEnd: `${year}-${mm}-${endDay}`,
  };
}

export function addMonthsClampedIso(isoDate: string, monthsToAdd: number): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!parts) {
    throw new ValidationError('INVALID_DATE', `Format tanggal harus YYYY-MM-DD: ${isoDate}`);
  }
  const startYear = Number(parts[1]);
  const startMonth = Number(parts[2]);
  const startDay = Number(parts[3]);

  const zeroBasedMonth = startMonth - 1 + monthsToAdd;
  const targetYear = startYear + Math.floor(zeroBasedMonth / 12);
  const targetMonth = (((zeroBasedMonth % 12) + 12) % 12) + 1;
  const maxDay = lastDayOfMonth(targetYear, targetMonth);
  const clampedDay = Math.min(startDay, maxDay);

  return `${targetYear}-${pad2(targetMonth)}-${pad2(clampedDay)}`;
}

export interface InstallmentScheduleItem {
  periodNo: number;
  dueDate: string;
  expectedAmount: Rupiah;
}

export function buildInstallmentSchedule(
  pjtDateIso: string,
  monthlyAmount: Rupiah,
  tenor = 10,
): InstallmentScheduleItem[] {
  if (monthlyAmount <= 0n) {
    throw new ValidationError('SCHEDULE_AMOUNT_INVALID', 'Nominal angsuran bulanan harus > Rp0');
  }
  return Array.from({ length: tenor }, (_, idx) => ({
    periodNo: idx + 1,
    dueDate: addMonthsClampedIso(pjtDateIso, idx),
    expectedAmount: monthlyAmount,
  }));
}

export function computeRemainingPrincipal(params: {
  totalValue: Rupiah;
  totalInstallmentsPaid: Rupiah;
  totalCn: Rupiah;
  totalMinref?: Rupiah;
}): Rupiah {
  const minref = params.totalMinref ?? 0n;
  return params.totalValue - params.totalInstallmentsPaid - params.totalCn - minref;
}

export function validateInstallmentPayment(params: {
  paymentAmount: Rupiah;
  remainingPrincipal: Rupiah;
}): { newRemainingPrincipal: Rupiah; isPaidOff: boolean } {
  if (params.paymentAmount <= 0n) {
    throw new ValidationError('INSTALLMENT_ZERO', 'Setoran angsuran harus lebih besar dari Rp0');
  }
  if (params.paymentAmount > params.remainingPrincipal) {
    throw new ValidationError(
      'INSTALLMENT_OVERPAYMENT',
      'Setoran melebihi sisa pokok piutang SP',
      {
        paymentAmount: params.paymentAmount.toString(),
        remainingPrincipal: params.remainingPrincipal.toString(),
      },
    );
  }
  const newRemainingPrincipal = params.remainingPrincipal - params.paymentAmount;
  return {
    newRemainingPrincipal,
    isPaidOff: newRemainingPrincipal === 0n,
  };
}
