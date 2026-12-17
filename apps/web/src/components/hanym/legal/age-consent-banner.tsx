'use client';

import { usePathname } from 'next/navigation';
import React from 'react';
import { Check, ShieldCheck } from 'lucide-react';
import { isAgeConsented, setAgeConsentValue } from '@/lib/consent';

const AGE_BUTTON_BASE =
  'group inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 whitespace-normal rounded-xl border px-4 py-2.5 text-sm font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau focus-visible:ring-offset-2 active:scale-[0.97] sm:w-auto';

/**
 * Age consent overlay — tampil pertama kali sebelum cookie consent.
 * Persist di localStorage + cookie sehingga tidak muncul lagi setelah refresh.
 * Dibaca setelah mount (efek) supaya tidak ada hydration mismatch / DOM SSR basi.
 */
export function AgeConsentBanner() {
  const pathname = usePathname();
  const [checked, setChecked] = React.useState(false);
  const [visible, setVisible] = React.useState(false);
  const [rejected, setRejected] = React.useState(false);

  React.useEffect(() => {
    setRejected(false);
    const excluded = pathname === '/login' || pathname === '/age-consent';
    setVisible(!excluded && !isAgeConsented());
    setChecked(true);
  }, [pathname]);

  if (!checked || !visible) return null;

  const handleAccept = () => {
    setAgeConsentValue(true);
    setRejected(false);
    setVisible(false);
  };

  const handleUnderage = () => {
    setAgeConsentValue(false);
    setRejected(true);
  };

  return (
    <div className="fixed inset-0 z-[60] pointer-events-none flex items-end justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:pt-[max(1.5rem,env(safe-area-inset-top))]">
      <div
        className="fixed inset-0 z-[59] bg-ink/40 backdrop-blur-sm pointer-events-auto"
        aria-hidden="true"
      />

      <style>{`
        @keyframes age-consent-rise {
          from { opacity: 0; transform: translateY(12px) scale(0.99); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @media (prefers-reduced-motion: reduce) {
          .age-consent-panel { animation: none !important; }
          .age-consent-actions button { transition: none !important; transform: none !important; }
        }
      `}</style>

      <section
        role="dialog"
        aria-modal={true}
        aria-labelledby="age-consent-title"
        aria-describedby="age-consent-description"
        className="age-consent-panel z-[60] pointer-events-auto flex max-h-full w-full max-w-[520px] flex-col overflow-hidden rounded-[24px] border border-line-strong/80 bg-white shadow-[0_24px_70px_-24px_rgba(21,29,24,0.35)] animate-[age-consent-rise_240ms_cubic-bezier(0.22,1,0.36,1)_both]"
      >
        {/* Blok informasi — grid simetris: ikon + teks sejajar, padding sama dengan cookie consent. */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 pt-5 sm:px-6 sm:pb-5 sm:pt-6">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-100 sm:h-11 sm:w-11">
              <ShieldCheck aria-hidden="true" className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                Verifikasi Usia
              </p>
              <h2
                id="age-consent-title"
                className="mt-0.5 font-display text-lg font-semibold leading-tight text-ink"
              >
                Apakah Anda berusia 17 tahun ke atas?
              </h2>
            </div>
          </div>
          <p
            id="age-consent-description"
            className="mt-4 max-w-[65ch] text-sm leading-6 text-ink-muted"
          >
            Hanym hanya untuk pengguna berusia 17 tahun ke atas. Konfirmasi usia
            Anda untuk melanjutkan menggunakan aplikasi.
          </p>
          {rejected && (
            <p
              role="alert"
              className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium leading-5 text-rose-700"
            >
              Maaf, Hanym hanya dapat digunakan oleh pengguna berusia 17 tahun ke
              atas.
            </p>
          )}
        </div>

        {/* Blok aksi — mobile menumpuk vertikal full-width, desktop satu baris di kanan. */}
        <div className="age-consent-actions flex shrink-0 flex-col gap-2 w-full border-t border-line/80 bg-white px-4 py-4 sm:flex-row sm:w-auto sm:justify-end sm:px-6 sm:py-5">
          <button
            type="button"
            onClick={handleUnderage}
            aria-label="Saya di bawah 17 tahun"
            className={`${AGE_BUTTON_BASE} border-line bg-white text-ink hover:border-line-strong hover:bg-paper`}
          >
            Di bawah 17 tahun
          </button>
          <button
            type="button"
            onClick={handleAccept}
            aria-label="Saya di atas 17 tahun"
            className={`${AGE_BUTTON_BASE} border-ink bg-ink text-white hover:border-ink-soft hover:bg-ink-soft`}
          >
            <Check aria-hidden="true" className="h-4 w-4" />
            Di atas 17 tahun
          </button>
        </div>
      </section>
    </div>
  );
}
