'use client';

import { useRouter } from 'next/navigation';
import React from 'react';

/**
 * Halaman verifikasi usia (Age Consent Gate).
 * Minimal 17 tahun sesuai ketentuan lokal.
 *
 * - Jika sudah disetujui (localStorage + cookie): redirect ke /login atau /dashboard.
 * - Jika "di atas 17" dipilih: set cookie `hanym_age_consent=true` + localStorage,
 *   lalu redirect ke /login.
 * - Jika "di bawah 17" dipilih: tampilkan halaman penolakan dengan alasan.
 *
 * Tanpa AI runtime. Semua logika sisi klien deterministik.
 */

const AGE_CONSENT_KEY = 'hanym_age_consent';
const AGE_CONSENT_COOKIE = 'hanym_age_consent';

function isAgeConsented(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const ls = window.localStorage.getItem(AGE_CONSENT_KEY) === 'true';
    const cookie =
      document.cookie
        .split('; ')
        .some((row) => row.startsWith(`${AGE_CONSENT_COOKIE}=true`)) ?? false;
    return ls || cookie;
  } catch {
    return false;
  }
}

function setAgeConsent(value: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AGE_CONSENT_KEY, String(value));
    document.cookie = `${AGE_CONSENT_COOKIE}=${value}; path=/; max-age=${365 * 24 * 60 * 60}; SameSite=Lax`;
  } catch {
    // diam saja
  }
}

export default function AgeConsentPage() {
  const router = useRouter();
  const [underage, setUnderage] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    if (isAgeConsented()) {
      // Sudah pernah setuju → arahkan ke login (gateway utama aplikasi).
      router.replace('/login');
      return;
    }
  }, [router]);

  if (underage === true) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-paper px-4 sm:px-6 lg:px-8">
        <div className="max-w-md w-full border border-line rounded-2xl bg-white shadow-xl p-6 sm:p-8">
          <div className="flex flex-col items-center gap-3 text-center">
            <span className="inline-flex items-center justify-center h-10 w-10 rounded-full bg-ink/10 text-ink">
              ⚠️
            </span>
            <h2 className="font-display font-semibold text-ink text-lg sm:text-xl">
              Belum cukup usia
            </h2>
            <p className="text-sm text-ink-muted leading-relaxed">
              Hanym hanya untuk pengguna berusia 17 ke atas. Jika Anda di bawah
              17 tahun, silakan ditemanangi wali atau orang tua saat menggunakan
              aplikasi ini.
            </p>
          </div>
          <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
            <button
              type="button"
              onClick={() => setUnderage(false)}
              className="min-h-[44px] px-4 py-2 rounded-lg border border-line bg-white text-ink font-medium hover:bg-paper-deep transition"
            >
              Coba lagi
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-paper px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full border border-line rounded-2xl bg-white shadow-xl p-6 sm:p-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="inline-flex items-center justify-center h-10 w-10 rounded-full bg-ink/10 text-ink">
            🎂
          </span>
          <h2 className="font-display font-semibold text-ink text-lg sm:text-xl">
            Verifikasi Usia
          </h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            Hanym hanya untuk pengguna berusia 17 ke atas. Konfirmasi usia Anda
            sebelum melanjutkan.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setAgeConsent(true);
            router.replace('/login');
          }}
          className="mt-6 flex flex-col gap-3 w-full"
        >
          <button
            type="submit"
            className="min-h-[44px] w-full rounded-lg bg-ink text-white font-semibold flex items-center justify-center gap-2 hover:bg-ink-800 transition"
          >
            <span className="flex items-center gap-1">✔️</span>
            <span>Di atas 17 tahun</span>
          </button>
          <button
            type="button"
            onClick={() => setUnderage(true)}
            className="min-h-[44px] w-full rounded-lg border border-line bg-white text-ink font-semibold flex items-center justify-center gap-2 hover:bg-paper-deep transition"
          >
            <span className="flex items-center gap-1">❌</span>
            <span>Di bawah 17 tahun</span>
          </button>
        </form>

        <p className="mt-4 text-xs text-ink-muted text-center">
          Pilihan Anda disimpan di perangkat ini. Ubah kapan saja di pengaturan.
        </p>
      </div>
    </div>
  );
}
