'use client';

import { usePathname } from 'next/navigation';
import React from 'react';
import { cn } from '@hanyym/ui';
import { ArrowLeft, Check, Cookie, SlidersHorizontal } from 'lucide-react';
import { isAgeConsented, AGE_CONSENT_EVENT } from '@/lib/consent';

/**
 * Cookie consent utilities untuk Hanym.
 * Semua preferensi disimpan di localStorage (hanym_cookie_prefs) sebagai preferensi
 * klien. Saat ini tidak ada pelacak analitik/pemasaran pihak ketiga yang dimuat.
 */

const COOKIE_PREFS_KEY = 'hanym_cookie_prefs';
const AGE_CONSENT_KEY = 'hanym_age_consent';
const AGE_CONSENT_COOKIE = 'hanym_age_consent';

export type CookieCategory = 'essential' | 'analytics' | 'marketing';

export interface CookiePrefs {
  essential: boolean;
  analytics: boolean;
  marketing: boolean;
  updatedAt: string;
}

const DEFAULT_PREFS: CookiePrefs = {
  essential: true,
  analytics: false,
  marketing: false,
  updatedAt: new Date().toISOString(),
};

function readCookiePrefs(): CookiePrefs {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(COOKIE_PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<CookiePrefs>;
    return { ...DEFAULT_PREFS, ...parsed };
  } catch {
    return DEFAULT_PREFS;
  }
}

function writeCookiePrefs(prefs: CookiePrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      COOKIE_PREFS_KEY,
      JSON.stringify({ ...prefs, updatedAt: new Date().toISOString() }),
    );
  } catch {
    // localStorage tidak tersedia / penuh, diam saja (non-blokir).
  }
}

function hasCookiePrefs(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(COOKIE_PREFS_KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * Base tombol aksi konsent. Perbaikan soal kartu sempit:
 * - copy dan aksi jadi blok terpisah (bukan satu flex-row yang saling seret lebar);
 * - `whitespace-normal` agar label seperti "Terima Semua" tidak terpotong;
 * - `w-full` di mobile (aksi menumpuk vertikal, penuh lebar, aman layar sempit),
 *   `sm:w-auto` di desktop (baris sendiri, rapi, tidak berdesakan);
 * - touch target min-h-[44px], press-ring aktif, reduced-motion matikan transform.
 */
const COOKIE_BUTTON_BASE =
  'group inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 whitespace-normal rounded-xl border px-4 py-2.5 text-sm font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau focus-visible:ring-offset-2 active:scale-[0.97] sm:w-auto';

interface PreferenceSwitchProps {
  category: CookieCategory;
  checked: boolean;
  disabled?: boolean;
  onChange?: () => void;
}

function PreferenceSwitch({
  category,
  checked,
  disabled = false,
  onChange,
}: PreferenceSwitchProps) {
  const labelId = `cookie-${category}-label`;
  const descriptionId = `cookie-${category}-description`;

  return (
    <button
      id={`cookie-${category}-switch`}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelId}
      aria-describedby={descriptionId}
      aria-disabled={disabled || undefined}
      disabled={disabled}
      onClick={disabled ? undefined : onChange}
      className={cn(
        'group inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau focus-visible:ring-offset-2 disabled:cursor-default active:scale-[0.96]',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'relative block h-6 w-11 rounded-full border-2 transition-[background-color,border-color] duration-200',
          checked
            ? 'border-emerald-600 bg-emerald-600'
            : 'border-line-strong bg-paper-deep group-hover:border-ink-faint',
        )}
      >
        <span
          className={cn(
            'absolute left-[2px] top-1/2 flex h-4 w-4 -translate-y-1/2 items-center justify-center rounded-full bg-white shadow-sm transition-transform duration-200 ease-out',
            checked ? 'translate-x-5' : 'translate-x-0',
          )}
        >
          <Check
            aria-hidden="true"
            strokeWidth={3}
            className={cn(
              'h-2.5 w-2.5 text-emerald-700 transition-[opacity,transform] duration-150',
              checked ? 'scale-100 opacity-100' : 'scale-50 opacity-0',
            )}
          />
        </span>
      </span>
    </button>
  );
}

export function CookieConsentBanner() {
  const pathname = usePathname();

  // ========================================================================
  // Semua React Hooks wajib dipanggil tanpa kondisi, dalam urutan yang sama,
  // SETIAP render. Early return baru dipasang DI BAWAH semua hook.
  // ========================================================================

  // Jangan tampilkan cookie banner sebelum usia diverifikasi (age consent).
  // Dengarkan event perubahan supaya banner cookie muncul tepat setelah age consent
  // diterima tanpa perlu refresh, dan tidak pernah tumpang tindih dengan overlay usia.
  const [ageConsented, setAgeConsented] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    const read = () => setAgeConsented(isAgeConsented());
    read();
    window.addEventListener(AGE_CONSENT_EVENT, read);
    return () => window.removeEventListener(AGE_CONSENT_EVENT, read);
  }, []);

  // Status buka banner dibaca di efek agar SSR & client render pertama sama-sama null
  // (menghindari hydration mismatch yang membuat DOM banner basi menempel).
  const [cookieReady, setCookieReady] = React.useState(false);
  const [open, setOpen] = React.useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [prefs, setPrefs] = React.useState<CookiePrefs>(readCookiePrefs());
  const [draftPrefs, setDraftPrefs] = React.useState<CookiePrefs>(prefs);
  const settingsTriggerRef = React.useRef<HTMLButtonElement>(null);
  const backButtonRef = React.useRef<HTMLButtonElement>(null);
  const restoreSettingsFocusRef = React.useRef(false);

  React.useEffect(() => {
    if (ageConsented !== true) {
      setCookieReady(false);
      return;
    }
    setOpen(!hasCookiePrefs());
    setCookieReady(true);
  }, [ageConsented]);

  const handleAcceptAll = () => {
    const next: CookiePrefs = {
      essential: true,
      analytics: true,
      marketing: true,
      updatedAt: new Date().toISOString(),
    };
    writeCookiePrefs(next);
    setPrefs(next);
    setOpen(false);
    setSettingsOpen(false);
  };

  const handleRejectAll = () => {
    const next: CookiePrefs = {
      essential: true,
      analytics: false,
      marketing: false,
      updatedAt: new Date().toISOString(),
    };
    writeCookiePrefs(next);
    setPrefs(next);
    setOpen(false);
    setSettingsOpen(false);
  };

  const handleSaveSettings = (next: CookiePrefs) => {
    writeCookiePrefs(next);
    setPrefs(next);
    restoreSettingsFocusRef.current = false;
    setOpen(false);
    setSettingsOpen(false);
  };

  const handleOpenSettings = () => {
    setDraftPrefs({ ...prefs });
    restoreSettingsFocusRef.current = true;
    setSettingsOpen(true);
  };

  const handleCloseSettings = React.useCallback(() => {
    // Kembali ke banner TANPA menyimpan perubahan sementara di panel settings.
    setDraftPrefs({ ...prefs });
    setSettingsOpen(false);
  }, [prefs]);

  const toggleCategory = (category: Exclude<CookieCategory, 'essential'>) => {
    setDraftPrefs((previous) => ({
      ...previous,
      [category]: !previous[category],
    }));
  };

  React.useEffect(() => {
    if (!settingsOpen) return;

    backButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      handleCloseSettings();
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleCloseSettings, settingsOpen]);

  React.useEffect(() => {
    if (settingsOpen || !open || !restoreSettingsFocusRef.current) return;
    settingsTriggerRef.current?.focus();
    restoreSettingsFocusRef.current = false;
  }, [open, settingsOpen]);

  // ========================================================================
  // Early return HANYA di sini, setelah semua hook selesai dipanggil.
  // ========================================================================
  if (pathname === '/age-consent') return null;
  if (ageConsented !== true || !cookieReady) return null;
  if (!open && !settingsOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] pointer-events-none flex items-end justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:pt-[max(1.5rem,env(safe-area-inset-top))]"
    >
      {/* Backdrop overlay: menutupi area di belakang panel agar jelas dan mencegah interaksi latar belakang. */}
      <div
        className="fixed inset-0 z-[59] bg-ink/40 backdrop-blur-sm pointer-events-auto"
        aria-hidden="true"
      />

      <style>{`
        @keyframes cookie-consent-rise {
          from { opacity: 0; transform: translateY(12px) scale(0.99); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes cookie-consent-forward {
          from { opacity: 0; transform: translateX(10px); }
          to { opacity: 1; transform: translateX(0); }
        }
        @keyframes cookie-consent-backward {
          from { opacity: 0; transform: translateX(-10px); }
          to { opacity: 1; transform: translateX(0); }
        }
        @media (prefers-reduced-motion: reduce) {
          [class*="animate-"] {
            animation: none !important;
          }
          [class*="transition-"] {
            transition: none !important;
          }
          [class*="translate-"],
          [class*="scale-"],
          [class*="rotate-"] {
            transform: none !important;
          }
        }
      `}</style>

      <section
        role={settingsOpen ? 'dialog' : 'region'}
        aria-modal={settingsOpen ? true : undefined}
        aria-labelledby={settingsOpen ? 'cookie-settings-title' : 'cookie-banner-title'}
        aria-describedby={
          settingsOpen ? 'cookie-settings-description' : 'cookie-banner-description'
        }
        className="z-[60] pointer-events-auto flex max-h-full w-full max-w-[520px] flex-col overflow-hidden rounded-[24px] border border-line-strong/80 bg-white shadow-[0_24px_70px_-24px_rgba(21,29,24,0.35)] animate-[cookie-consent-rise_240ms_cubic-bezier(0.22,1,0.36,1)_both]"
      >
        {settingsOpen ? (
          <div
            key="settings"
            className="flex min-h-0 flex-1 flex-col overflow-hidden animate-[cookie-consent-forward_180ms_cubic-bezier(0.22,1,0.36,1)_both]"
          >
            <div className="flex shrink-0 items-start gap-3 border-b border-line/80 px-4 py-4 sm:items-center sm:px-6">
              <button
                ref={backButtonRef}
                type="button"
                onClick={handleCloseSettings}
                aria-label="Kembali ke banner cookie tanpa menyimpan"
                className="group inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-white text-ink-muted transition-[background-color,border-color,color,transform] duration-150 hover:border-line-strong hover:bg-paper hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau focus-visible:ring-offset-2 active:scale-[0.96]"
              >
                <ArrowLeft
                  aria-hidden="true"
                  className="h-5 w-5 transition-transform duration-150 group-hover:-rotate-9 group-active:-rotate-4"
                />
              </button>
              <div className="min-w-0">
                <h2
                  id="cookie-settings-title"
                  className="font-display text-lg font-semibold leading-tight text-ink"
                >
                  Pengaturan Cookie
                </h2>
                <p
                  id="cookie-settings-description"
                  className="mt-1 text-xs leading-5 text-ink-muted sm:text-sm"
                >
                  Pilih cookie opsional yang Anda izinkan.
                </p>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
              <div className="space-y-3">
                {/* Esensial: selalu aktif, tidak bisa dimatikan. */}
                <div className="flex items-start justify-between gap-3 rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span
                        id="cookie-essential-label"
                        className="text-sm font-semibold text-ink"
                      >
                        Cookie esensial
                      </span>
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                        Selalu aktif
                      </span>
                    </div>
                    <p
                      id="cookie-essential-description"
                      className="mt-1 text-xs leading-5 text-ink-muted"
                    >
                      Diperlukan untuk sesi, keamanan, dan persetujuan usia.
                    </p>
                  </div>
                  <PreferenceSwitch category="essential" checked disabled />
                </div>

                {/* Analitik: opsional, nama jelas, switch sendiri (label bukan pembungkus tombol). */}
                <div className="flex items-start justify-between gap-3 rounded-2xl border border-line bg-white p-4">
                  <div className="min-w-0 flex-1">
                    <span
                      id="cookie-analytics-label"
                      className="block text-sm font-semibold text-ink"
                    >
                      Analitik dan performa
                    </span>
                    <p
                      id="cookie-analytics-description"
                      className="mt-1 text-xs leading-5 text-ink-muted"
                    >
                      Preferensi Anda disimpan lokal; saat ini belum ada pelacak analitik pihak
                      ketiga yang dimuat.
                    </p>
                  </div>
                  <PreferenceSwitch
                    category="analytics"
                    checked={draftPrefs.analytics}
                    onChange={() => toggleCategory('analytics')}
                  />
                </div>

                {/* Pemasaran: opsional, nama jelas, switch sendiri. */}
                <div className="flex items-start justify-between gap-3 rounded-2xl border border-line bg-white p-4">
                  <div className="min-w-0 flex-1">
                    <span
                      id="cookie-marketing-label"
                      className="block text-sm font-semibold text-ink"
                    >
                      Pemasaran dan promosi
                    </span>
                    <p
                      id="cookie-marketing-description"
                      className="mt-1 text-xs leading-5 text-ink-muted"
                    >
                      Preferensi Anda disimpan lokal; saat ini belum ada pelacak pemasaran pihak
                      ketiga yang dimuat.
                    </p>
                  </div>
                  <PreferenceSwitch
                    category="marketing"
                    checked={draftPrefs.marketing}
                    onChange={() => toggleCategory('marketing')}
                  />
                </div>
              </div>
              <p className="mt-4 text-xs leading-5 text-ink-muted">
                Perubahan hanya tersimpan setelah Anda memilih Simpan. Kembali atau
                menekan Esc akan membatalkan perubahan sementara.
              </p>
            </div>

            <div className="flex shrink-0 flex-col gap-2 w-full border-t border-line/80 bg-white px-4 py-4 sm:flex-row sm:w-auto sm:justify-end sm:px-6 sm:py-5">
              <button
                type="button"
                onClick={handleCloseSettings}
                aria-label="Batal, kembali ke banner tanpa menyimpan"
                className={cn(
                  COOKIE_BUTTON_BASE,
                  'border-line bg-white text-ink hover:border-line-strong hover:bg-paper',
                )}
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => handleSaveSettings({ ...draftPrefs, essential: true })}
                className={cn(
                  COOKIE_BUTTON_BASE,
                  'border-ink bg-ink text-white hover:border-ink-soft hover:bg-ink-soft',
                )}
              >
                <Check aria-hidden="true" className="h-4 w-4" />
                Simpan
              </button>
            </div>
          </div>
        ) : (
          <div
            key="banner"
            className="flex min-h-0 flex-1 flex-col overflow-hidden animate-[cookie-consent-backward_180ms_cubic-bezier(0.22,1,0.36,1)_both]"
          >
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 pt-5 sm:px-6 sm:pb-5 sm:pt-6">
              {/* Blok copy: terpisah dari aksi, lebar tersendiri, tidak menyempit. */}
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-100 sm:h-11 sm:w-11">
                  <Cookie aria-hidden="true" className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                    Privasi Hanym
                  </p>
                  <h2
                    id="cookie-banner-title"
                    className="mt-0.5 font-display text-lg font-semibold leading-tight text-ink"
                  >
                    Pengaturan Cookie
                  </h2>
                </div>
              </div>
              <p
                id="cookie-banner-description"
                className="mt-4 max-w-[65ch] text-sm leading-6 text-ink-muted"
              >
                Hanym menggunakan cookie esensial untuk menjaga sesi login dan
                keamanan. Pilihan analitik dan pemasaran hanya disimpan sebagai
                preferensi di browser Anda; belum ada pelacak pihak ketiga yang
                dimuat. Pilihan Anda dapat diubah kapan saja.
              </p>
            </div>

            {/* Blok aksi: terpisah dari copy. Mobile: menumpuk vertikal full-width.
                 Desktop: satu baris di kanan, tombol tidak berdesakan. */}
            <div className="flex shrink-0 flex-col gap-2 w-full border-t border-line/80 bg-white px-4 py-4 sm:flex-row sm:w-auto sm:justify-end sm:px-6 sm:py-5">
              <button
                type="button"
                onClick={handleRejectAll}
                aria-label="Tolak cookie non-esensial"
                className={cn(
                  COOKIE_BUTTON_BASE,
                  'border-line bg-white text-ink hover:border-line-strong hover:bg-paper',
                )}
              >
                Tolak
              </button>
              <button
                ref={settingsTriggerRef}
                type="button"
                onClick={handleOpenSettings}
                aria-label="Buka pengaturan cookie"
                className={cn(
                  COOKIE_BUTTON_BASE,
                  'border-line bg-white text-ink hover:border-line-strong hover:bg-paper',
                )}
              >
                {/* Icon morph halus: geser ke ArrowLeft saat panel settings terbuka,
                     cross-fade agar tidak tiba-tiba. Tidak ada dependensi baru. */}
                <span
                  key={settingsOpen ? 'back' : 'sliders'}
                  className="flex h-4 w-4 items-center justify-center transition-opacity duration-200"
                >
                  {settingsOpen ? (
                    <ArrowLeft aria-hidden="true" />
                  ) : (
                    <SlidersHorizontal
                      aria-hidden="true"
                      className="transition-transform duration-150 group-hover:-rotate-12"
                    />
                  )}
                </span>
                Pengaturan
              </button>
              <button
                type="button"
                onClick={handleAcceptAll}
                aria-label="Terima semua cookie"
                className={cn(
                  COOKIE_BUTTON_BASE,
                  'border-ink bg-ink text-white hover:border-ink-soft hover:bg-ink-soft',
                )}
              >
                <Check aria-hidden="true" className="h-4 w-4" />
                Terima Semua
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

/**
 * CookieConsentCheckbox — checkbox untuk formulir input.
 * Default tidak dicentang. Wajib dicentang sebelum submit (dikelola pemakai form).
 * Teks: "Saya setuju dengan kebijakan privasi dan syarat ketentuan" dengan link.
 */
interface CookieConsentCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  required?: boolean;
  className?: string;
}

export function CookieConsentCheckbox({
  checked,
  onChange,
  required = true,
  className,
}: CookieConsentCheckboxProps) {
  const checkboxId = React.useId();

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onChange(e.target.checked);
  };

  return (
    <label
      htmlFor={checkboxId}
      className={cn('flex min-h-[44px] items-start gap-3 py-2 cursor-pointer select-none', className)}
    >
      <input
        type="checkbox"
        id={checkboxId}
        checked={checked}
        onChange={handleChange}
        required={required}
        aria-required={required}
        className="mt-0.5 h-5 w-5 shrink-0 border border-line-strong rounded text-bottle-hijau focus:ring-2 focus:ring-bottle-hijau"
      />
      <span className="text-sm text-ink leading-relaxed">
        Saya setuju dengan{' '}
        <a
          href="/privacy"
          target="_blank"
          rel="noopener noreferrer"
          className="text-ink underline underline-offset-2 hover:text-ink-soft"
        >
          kebijakan privasi
        </a>{' '}
        dan{' '}
        <a
          href="/terms"
          target="_blank"
          rel="noopener noreferrer"
          className="text-ink underline underline-offset-2 hover:text-ink-soft"
        >
          syarat ketentuan
        </a>
        .
        {required && (
          <span className="text-ink font-medium ml-1">wajib dicentang</span>
        )}
      </span>
    </label>
  );
}

/**
 * useAgeConsent — helper untuk memeriksa persetujuan usia di localStorage / cookie.
 * Mengembalikan true jika usia telah diverifikasi.
 */
export function useAgeConsent(): boolean {
  const [verified, setVerified] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    if (typeof window === 'undefined') {
      setVerified(false);
      return;
    }
    try {
      const ls = window.localStorage.getItem(AGE_CONSENT_KEY) === 'true';
      const cookie =
        document.cookie
          .split('; ')
          .find((row) => row.startsWith(`${AGE_CONSENT_COOKIE}=true`)) !==
        undefined;
      setVerified(ls || cookie);
    } catch {
      setVerified(false);
    }
  }, []);

  return verified === true;
}

/**
 * setAgeConsent — menyimpan persetujuan usia ke localStorage dan cookie.
 */
export function setAgeConsent(value: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AGE_CONSENT_KEY, String(value));
    document.cookie = `${AGE_CONSENT_COOKIE}=${value}; path=/; max-age=${365 * 24 * 60 * 60}; SameSite=Lax`;
  } catch {
    // diam saja
  }
}

/**
 * clearAgeConsent — menghapus persetujuan usia.
 */
export function clearAgeConsent(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(AGE_CONSENT_KEY);
    document.cookie = `${AGE_CONSENT_COOKIE}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  } catch {
    // diam saja
  }
}
