import { ValidationError } from './errors.js';

export type Rupiah = bigint;

const IDR_FORMATTER = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

export function toSignedRupiah(value: string | number | bigint): Rupiah {
  if (typeof value === 'bigint') {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) {
      throw new ValidationError('MONEY_NOT_INTEGER', 'Nominal rupiah wajib bilangan bulat tanpa desimal');
    }
    return BigInt(value);
  }
  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed)) {
    throw new ValidationError('MONEY_NOT_INTEGER', `Format rupiah tidak valid: ${value}`);
  }
  return BigInt(trimmed);
}

export function toRupiah(value: string | number | bigint): Rupiah {
  const amount = toSignedRupiah(value);
  if (amount < 0n) {
    throw new ValidationError('MONEY_NEGATIVE', 'Nominal rupiah tidak boleh negatif');
  }
  return amount;
}

export function fromDbNumeric(value: string | null | undefined): Rupiah {
  if (value === null || value === undefined || value === '') {
    return 0n;
  }
  const trimmed = value.trim();
  const match = /^(-?\d+)(?:\.(\d+))?$/.exec(trimmed);
  if (!match) {
    throw new ValidationError('MONEY_DB_INVALID', `Nilai NUMERIC database tidak valid: ${value}`);
  }
  const integerPart = match[1]!;
  const decimalPart = match[2];
  if (decimalPart !== undefined && !/^0+$/.test(decimalPart)) {
    throw new ValidationError('MONEY_FRACTION_FORBIDDEN', `Nilai rupiah mengandung sen non-nol: ${value}`);
  }
  return BigInt(integerPart);
}

export function toDbNumeric(value: Rupiah): string {
  return `${value.toString()}.00`;
}

export function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) {
    throw new ValidationError('DENOMINATOR_INVALID', 'Penyebut pembulatan harus lebih besar dari nol');
  }
  const negative = numerator < 0n;
  const abs = negative ? -numerator : numerator;
  const q = abs / denominator;
  const r = abs % denominator;
  const rounded = r * 2n >= denominator ? q + 1n : q;
  return negative ? -rounded : rounded;
}

export function formatRupiah(value: Rupiah): string {
  return IDR_FORMATTER.format(value);
}
