'use client';

import { cn } from '@hanyym/ui';
import { X } from 'lucide-react';
import React, { useEffect, useId } from 'react';

export interface OfficeSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}

/**
 * Detail drawer / bottom sheet untuk pola List-Detail mobile-first.
 * - Mobile: bottom sheet (bottom-0 inset-x-0 max-h-[85vh] rounded-t-3xl)
 * - Desktop: kanan layar (md:inset-y-0 md:right-0 md:w-[460px] md:rounded-l-3xl)
 * Semua tombol sentuh min-h-[44px].
 */
export function OfficeSheet({ open, onClose, title, children }: OfficeSheetProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60]">
      <div
        className="fixed inset-0 bg-ink/50 backdrop-blur-sm transition-opacity duration-200"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={cn(
          'fixed z-[61] flex flex-col border border-line bg-white shadow-2xl',
          'bottom-0 inset-x-0 max-h-[85vh] rounded-t-3xl',
          'md:inset-y-0 md:right-0 md:left-auto md:w-[460px] md:h-full md:max-h-full md:rounded-l-3xl md:rounded-tr-none md:border-t-0 md:border-l',
        )}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-line shrink-0">
          <h3
            id={titleId}
            className="font-display font-semibold text-ink text-base tracking-tight truncate"
          >
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] shrink-0 rounded-xl border border-line bg-paper/60 text-ink-soft flex items-center justify-center hover:bg-paper-deep hover:text-ink transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau"
            aria-label="Tutup detail panel"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">{children}</div>
        <div className="p-4 sm:p-5 border-t border-line bg-paper/40 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] w-full rounded-xl border border-line-strong bg-white text-ink font-semibold flex items-center justify-center gap-2 hover:bg-paper transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
}
