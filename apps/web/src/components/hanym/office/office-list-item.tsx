'use client';

import { cn } from '@hanyym/ui';
import React from 'react';

interface OfficeListItemProps {
  children: React.ReactNode;
  onPress?: () => void;
  className?: string;
  active?: boolean;
}

/**
 * Tombol daftar vertikal mobile-first dengan target sentuh min-h-[44px].
 * Ketik membuka detail drawer.
 */
export function OfficeListItem({ children, onPress, className, active }: OfficeListItemProps) {
  return (
    <button
      type="button"
      onClick={onPress}
      className={cn(
        'w-full min-h-[44px] flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau',
        active
          ? 'bg-emerald-50 border-emerald-200 text-emerald-900 shadow-sm'
          : 'bg-white border-line text-ink hover:bg-paper hover:text-ink',
        className,
      )}
      disabled={!onPress}
    >
      <div className="min-w-0 flex-1 flex items-center justify-between gap-3">{children}</div>
      {onPress && (
        <span className="shrink-0 text-ink-muted select-none" aria-hidden="true">
          ›
        </span>
      )}
    </button>
  );
}
