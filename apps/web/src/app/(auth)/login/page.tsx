'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@hanyym/ui';
import { useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { apiFetch } from '@/lib/api-client';

const LoginFormSchema = z.object({
  email: z.string().email('Masukkan alamat email yang sah'),
  password: z.string().min(1, 'Kata sandi wajib diisi'),
});

type LoginFormValues = z.infer<typeof LoginFormSchema>;

function BottleShelf() {
  return (
    <svg viewBox="0 0 320 264" className="mt-10 h-52 w-auto" aria-hidden="true">
      <line x1="24" y1="236" x2="296" y2="236" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />

      <g>
        <rect x="52" y="112" width="56" height="124" rx="10" fill="#6D46B8" />
        <rect x="70" y="92" width="20" height="24" fill="#6D46B8" />
        <rect x="67" y="82" width="26" height="12" rx="3" fill="#8A65CC" />
        <rect x="60" y="144" width="40" height="34" rx="4" fill="rgba(255,255,255,0.14)" />
        <line x1="66" y1="156" x2="94" y2="156" stroke="rgba(255,255,255,0.4)" strokeWidth="2" />
        <line x1="66" y1="165" x2="86" y2="165" stroke="rgba(255,255,255,0.28)" strokeWidth="2" />
        <text x="80" y="256" textAnchor="middle" fill="#B7C2B9" fontSize="10">
          Ungu
        </text>
      </g>

      <g>
        <rect x="132" y="96" width="56" height="140" rx="10" fill="#1E7A54" />
        <rect x="150" y="74" width="20" height="26" fill="#1E7A54" />
        <rect x="147" y="64" width="26" height="12" rx="3" fill="#46A17C" />
        <rect x="140" y="132" width="40" height="38" rx="4" fill="rgba(255,255,255,0.14)" />
        <line x1="146" y1="146" x2="174" y2="146" stroke="rgba(255,255,255,0.4)" strokeWidth="2" />
        <line x1="146" y1="156" x2="166" y2="156" stroke="rgba(255,255,255,0.28)" strokeWidth="2" />
        <text x="160" y="256" textAnchor="middle" fill="#B7C2B9" fontSize="10">
          Hijau
        </text>
      </g>

      <g>
        <rect x="212" y="120" width="56" height="116" rx="10" fill="#2A6C9E" />
        <rect x="230" y="100" width="20" height="24" fill="#2A6C9E" />
        <rect x="227" y="90" width="26" height="12" rx="3" fill="#568DBC" />
        <rect x="220" y="150" width="40" height="32" rx="4" fill="rgba(255,255,255,0.14)" />
        <line x1="226" y1="162" x2="254" y2="162" stroke="rgba(255,255,255,0.4)" strokeWidth="2" />
        <line x1="226" y1="171" x2="246" y2="171" stroke="rgba(255,255,255,0.28)" strokeWidth="2" />
        <text x="240" y="256" textAnchor="middle" fill="#B7C2B9" fontSize="10">
          Biru
        </text>
      </g>
    </svg>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const isProduction = process.env.NODE_ENV === 'production';

  // Pulihkan sesi otomatis bila refresh cookie masih berlaku.
  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/me', { method: 'GET', cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { user?: { role?: string } };
        if (!cancelled && data?.user) {
          router.replace('/dashboard');
          router.refresh();
        }
      })
      .catch(() => {
        // Abaikan; user tetap dapat mengisi form login manual.
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(LoginFormSchema),
    defaultValues: {
      email: isProduction ? '' : 'owner@hanyym.id',
      password: '',
    },
  });

  async function onSubmit(values: LoginFormValues) {
    setServerError(null);
    try {
      await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      router.push('/dashboard');
      router.refresh();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Gagal masuk');
    }
  }

  return (
    <div className="min-h-screen bg-paper lg:grid lg:grid-cols-[1.05fr_1fr]">
      <aside className="ledger-lines relative hidden flex-col justify-between overflow-hidden bg-ink px-12 py-10 lg:flex">
        <div className="flex items-baseline justify-between">
          <div>
            <div className="font-display text-2xl font-bold tracking-tight text-white">
              Hanym
            </div>
            <div className="mt-1 text-xs font-medium tracking-wide text-slate-300">
              Buku besar operasional
            </div>
          </div>
          <div className="flex items-end gap-1.5" aria-hidden="true">
            <span className="h-4 w-1.5 rounded-sm bg-purple-400" />
            <span className="h-6 w-1.5 rounded-sm bg-emerald-400" />
            <span className="h-3 w-1.5 rounded-sm bg-sky-400" />
          </div>
        </div>

        <div className="max-w-[440px]">
          <h1 className="font-display text-[44px] font-semibold leading-[1.05] tracking-tight text-white">
            Tiga warna,
            <br />
            satu catatan.
          </h1>
          <p className="mt-4 max-w-[360px] text-sm leading-relaxed text-slate-200">
            Surat pesanan, stok gudang, penagihan, closing, dan payroll botol Hanym dalam satu
            sistem.
          </p>
          <BottleShelf />
        </div>

        <div className="border-t border-white/15 pt-4 text-xs text-slate-300">
          Tutup buku dua kali sebulan. Angka disimpan sebagai rupiah bulat.
        </div>
      </aside>

      <main
        id="main-content"
        tabIndex={-1}
        className="flex min-h-screen items-center justify-center px-4 py-8 sm:px-8"
      >
        <div className="w-full max-w-[400px] min-w-0">
          <div className="mb-8 flex items-baseline justify-between lg:hidden">
            <div>
              <div className="font-display text-xl font-bold tracking-tight text-ink">Hanym</div>
              <div className="text-xs text-ink-muted">Buku besar operasional</div>
            </div>
            <div className="flex items-end gap-1" aria-hidden="true">
              <span className="h-3.5 w-1 rounded-sm bg-bottle-ungu" />
              <span className="h-5 w-1 rounded-sm bg-bottle-hijau" />
              <span className="h-2.5 w-1 rounded-sm bg-bottle-biru" />
            </div>
          </div>

          <h2 className="font-display text-2xl sm:text-[26px] font-bold leading-tight text-ink">
            Masuk
          </h2>
          <p className="mt-1 text-sm text-ink-muted">Gunakan akun staf yang diberikan admin.</p>

          <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
            {serverError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
              >
                {serverError}
              </div>
            )}

            <div>
              <label htmlFor="email" className="mb-1.5 block text-xs font-semibold text-ink-soft">
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="username"
                aria-invalid={Boolean(errors.email)}
                {...register('email')}
                className="w-full min-h-[44px] rounded-xl border border-line-strong bg-white px-3.5 py-2.5 text-sm text-ink transition placeholder:text-ink-muted/80 focus-visible:border-bottle-hijau focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau/20"
              />
              {errors.email && (
                <p className="mt-1 text-xs font-medium text-rose-700">{errors.email.message}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-xs font-semibold text-ink-soft"
              >
                Kata sandi
              </label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                aria-invalid={Boolean(errors.password)}
                {...register('password')}
                placeholder="Masukkan kata sandi"
                className="w-full min-h-[44px] rounded-xl border border-line-strong bg-white px-3.5 py-2.5 text-sm text-ink transition placeholder:text-ink-muted/80 focus-visible:border-bottle-hijau focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau/20"
              />
              {errors.password && (
                <p className="mt-1 text-xs font-medium text-rose-700">{errors.password.message}</p>
              )}
            </div>

            <Button type="submit" disabled={isSubmitting} className="w-full">
              {isSubmitting ? 'Memeriksa akun...' : 'Masuk'}
            </Button>

            {!isProduction && (
              <div className="rounded-2xl border border-line bg-white p-4 shadow-sm">
                <div className="text-xs font-semibold text-ink">Akun untuk uji coba</div>
                <dl className="mt-2.5 space-y-1.5 text-xs text-ink-muted">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                    <dt>Owner</dt>
                    <dd className="tabular font-medium text-ink">owner@hanyym.id</dd>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                    <dt>Staf (semua peran)</dt>
                    <dd className="tabular font-medium text-ink">admin@hanyym.id</dd>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                    <dt>Kata sandi staf</dt>
                    <dd className="tabular font-medium text-ink">HanyymDemo#2026</dd>
                  </div>
                </dl>
                <p className="mt-2.5 border-t border-line/80 pt-2.5 text-[11px] leading-relaxed text-ink-muted">
                  Staf lain memakai pola coordinator, delivery, boxer, atau demonstrator di domain yang
                  sama. Kata sandi owner berbeda dan tercatat di README.
                </p>
              </div>
            )}
          </form>

          <p className="mt-8 text-xs text-ink-muted">Hanym. Sistem internal.</p>
        </div>
      </main>
    </div>
  );
}
