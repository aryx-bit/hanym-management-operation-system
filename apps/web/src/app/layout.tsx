import type { Metadata } from 'next';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/nunito';
import { AppProviders } from '@/components/providers';
import { AgeConsentBanner } from '@/components/hanym/legal/age-consent-banner';
import { CookieConsentBanner } from '@/components/hanym/legal/cookie-consent';
import './globals.css';

export const metadata: Metadata = {
  title: 'Hanym Management Operation System',
  description: 'Aplikasi operasional multi-gudang deterministik penjualan botol 3 warna Hanym',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body>
        <a href="#main-content" className="skip-link">
          Lewat ke konten utama
        </a>
        <AppProviders>
          {children}
          <AgeConsentBanner />
          <CookieConsentBanner />
        </AppProviders>
      </body>
    </html>
  );
}
