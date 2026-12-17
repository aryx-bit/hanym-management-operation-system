'use client';

import React, { useMemo } from 'react';
import { cn } from './utils.js';

export interface CurrencyInputProps {
  id?: string;
  name?: string;
  value: string | number | bigint;
  onChange: (integerRupiah: string) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
}

const THOUSANDS_FMT = new Intl.NumberFormat('id-ID', {
  maximumFractionDigits: 0,
});

/**
 * Komponen input uang sesuai 01-ARSITEKTUR-TECH-STACK §3.2:
 * Hanya menerima digit bulat integer rupiah (tanpa sen/desimal/float).
 */
export function CurrencyInput({
  id,
  name,
  value,
  onChange,
  placeholder = '0',
  disabled,
  required,
  className,
}: CurrencyInputProps) {
  const digitsOnly = useMemo(() => {
    const raw = String(value ?? '').replace(/[^\d]/g, '');
    return raw.replace(/^0+(?=\d)/, '');
  }, [value]);

  const formatted = useMemo(() => {
    if (!digitsOnly) return '';
    try {
      return THOUSANDS_FMT.format(BigInt(digitsOnly));
    } catch {
      return digitsOnly;
    }
  }, [digitsOnly]);

  return (
    <div className={cn('relative flex items-center', className)}>
      <span className="pointer-events-none absolute left-3 text-xs font-semibold text-ink-muted">
        Rp
      </span>
      <input
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={formatted}
        disabled={disabled}
        required={required}
        placeholder={placeholder}
        onChange={(e) => {
          const nextDigits = e.target.value.replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '');
          onChange(nextDigits || '0');
        }}
        className="w-full min-h-[44px] rounded-xl border border-line-strong bg-white py-2 pl-10 pr-3 text-right text-sm tabular text-ink transition placeholder:text-ink-muted/80 focus:border-bottle-hijau focus:ring-2 focus:ring-bottle-hijau/20 focus:outline-none disabled:bg-paper disabled:text-ink-muted"
      />
    </div>
  );
}
