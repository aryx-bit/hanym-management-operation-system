import { ForbiddenError, ValidationError } from './errors.js';
import type { Rupiah } from './money.js';
import type { Role } from './rbac.js';

export function computeCnAmount(params: {
  totalValue: Rupiah;
  totalInstallmentsPaid: Rupiah;
  totalMinref?: Rupiah;
}): Rupiah {
  const remaining = params.totalValue - params.totalInstallmentsPaid - (params.totalMinref ?? 0n);
  if (remaining <= 0n) {
    throw new ValidationError('CN_EXCEEDS_BALANCE', 'SP sudah tidak memiliki sisa pokok untuk di-CN');
  }
  return remaining;
}

export function validateCnAmount(cnAmount: Rupiah, remainingPrincipal: Rupiah, reason: string): void {
  if (cnAmount <= 0n) {
    throw new ValidationError('CN_ZERO', 'Nominal CN harus lebih besar dari Rp0');
  }
  if (cnAmount > remainingPrincipal) {
    throw new ValidationError('CN_EXCEEDS_BALANCE', 'Nominal CN tidak boleh melebihi sisa pokok SP');
  }
  if (reason.trim().length < 5) {
    throw new ValidationError('CN_REASON_REQUIRED', 'Alasan CN wajib diisi minimal 5 karakter');
  }
}

export function splitMinref5050(
  minrefAmount: Rupiah,
  remainingPrincipal?: Rupiah,
): {
  boxerShare: Rupiah;
  demonstratorShare: Rupiah;
} {
  if (minrefAmount <= 0n) {
    throw new ValidationError('MINREF_ZERO', 'Nominal MINREF harus lebih besar dari Rp0');
  }
  if (remainingPrincipal !== undefined && minrefAmount > remainingPrincipal) {
    throw new ValidationError('MINREF_EXCEEDS_BALANCE', 'Nominal MINREF melebihi sisa pokok SP');
  }
  const half = minrefAmount / 2n;
  const remainder = minrefAmount % 2n;
  return {
    boxerShare: half + remainder,
    demonstratorShare: half,
  };
}

export function validateWriteOffEligibility(params: {
  actorRole: Role;
  monthsPastOrder: number;
  remainingPrincipal: Rupiah;
  reason: string;
}): void {
  if (params.actorRole !== 'OWNER') {
    throw new ForbiddenError('FORBIDDEN_ROLE', 'Hanya OWNER yang dapat melakukan Write-Off piutang');
  }
  if (params.monthsPastOrder <= 10) {
    throw new ValidationError(
      'WRITE_OFF_NOT_ELIGIBLE',
      'Write-Off hanya berlaku untuk SP dengan umur tunggakan > 10 bulan',
    );
  }
  if (params.remainingPrincipal <= 0n) {
    throw new ValidationError('WRITE_OFF_ZERO_BALANCE', 'Tidak ada sisa pokok untuk di-write-off');
  }
  if (params.reason.trim().length < 5) {
    throw new ValidationError('WRITE_OFF_REASON_REQUIRED', 'Alasan Write-Off wajib diisi');
  }
}
