'use client';

import React, { useEffect, useId } from 'react';
import { X } from 'lucide-react';
import { cn } from '@hanyym/ui';

export interface FieldBottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}

/**
 * Panel detail / bottom sheet mobile-first.
 * - Mobile: sheet yang geser dari bawah (max-h-[85vh], rounded-t-3xl).
 * - Desktop: drawer kanan (md:w-[440px], tinggi penuh, rounded-l-3xl).
 * Semua tombol aksi di dalamnya harus pakai min-h-[44px] (dikelola pemakai).
 */
export function FieldBottomSheet({
  open,
  onClose,
  title,
  children,
}: FieldBottomSheetProps) {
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
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-ink/50 backdrop-blur-sm transition-opacity duration-200"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Panel: bottom sheet di mobile, drawer kanan di desktop */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn(
          'fixed z-[61] flex flex-col border border-line bg-white shadow-2xl',
          'bottom-0 inset-x-0 max-h-[85vh] rounded-t-3xl',
          'md:inset-y-0 md:right-0 md:left-auto md:w-[440px] md:h-full md:max-h-full md:rounded-l-3xl md:rounded-tr-none md:border-t-0 md:border-l',
        )}
      >
        {/* Header panel */}
        <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-3 shrink-0">
          <h3
            id={titleId}
            className="font-display font-semibold text-base text-ink tracking-tight truncate"
          >
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail"
            className="min-h-[44px] min-w-[44px] shrink-0 rounded-xl border border-line bg-paper/60 text-ink-soft flex items-center justify-center hover:text-ink hover:bg-paper-deep transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Konten scrollable */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">{children}</div>
      </div>
    </div>
  );
}
