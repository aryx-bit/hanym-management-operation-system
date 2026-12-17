import { ValidationError } from './errors.js';
import { roundHalfUp, type Rupiah } from './money.js';

export const TEAM_INCENTIVE_PERCENT = 21n;
export const PERCENT_DIVISOR = 100n;

export interface PayrollInput {
  grossValue: Rupiah;
  cnTotal: Rupiah;
  minrefTotal: Rupiah;
  kasbonOps: Rupiah;
  kasbonTunai: Rupiah;
  kasbonBarang: Rupiah;
  carryoverIn: Rupiah;
  partnerCount?: bigint;
}

export interface PayrollResult {
  netValue: Rupiah;
  incentivePerPartner: Rupiah;
  kasbonTotal: Rupiah;
  netSalary: Rupiah;
  transferAmount: Rupiah;
  carryoverOut: Rupiah;
  status: 'LOCKED' | 'DEFISIT';
}

export function incentivePerPartner(netValue: Rupiah, partners = 2n): Rupiah {
  if (netValue < 0n) {
    throw new ValidationError(
      'PAYROLL_NEGATIVE_INCENTIVE',
      'Value bersih periode negatif; insentif negatif tidak diizinkan',
      { netValue: netValue.toString() },
    );
  }
  return roundHalfUp(netValue * TEAM_INCENTIVE_PERCENT, PERCENT_DIVISOR * partners);
}

export function computePayroll(input: PayrollInput): PayrollResult {
  if (input.carryoverIn > 0n) {
    throw new ValidationError(
      'PAYROLL_CARRYOVER_POSITIVE',
      'Carry-over masuk hanya boleh bernilai <= 0 (defisit periode sebelumnya)',
    );
  }
  const partners = input.partnerCount ?? 2n;
  const netValue = input.grossValue - input.cnTotal - input.minrefTotal;
  const incentive = incentivePerPartner(netValue, partners);
  const kasbonTotal = input.kasbonOps + input.kasbonTunai + input.kasbonBarang;
  const netSalary = incentive + input.carryoverIn - kasbonTotal;
  const isDefisit = netSalary < 0n;

  return {
    netValue,
    incentivePerPartner: incentive,
    kasbonTotal,
    netSalary,
    transferAmount: isDefisit ? 0n : netSalary,
    carryoverOut: isDefisit ? netSalary : 0n,
    status: isDefisit ? 'DEFISIT' : 'LOCKED',
  };
}
