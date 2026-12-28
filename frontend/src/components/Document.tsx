'use client';

import type { ReactNode } from 'react';
import type { Locale } from '@/lib/i18n';
import { ConfirmFirstProvider } from './AccountPress';
import { AuthProvider } from './AuthProvider';
import { BottomNav } from './BottomNav';
import { ConfirmProvider } from './ConfirmDialog';
import { Footer } from './Footer';
import { Header } from './Header';
import { I18nProvider } from './I18nProvider';
import { PwaRegister } from './PwaRegister';
import { THEME_SCRIPT, ThemeProvider } from './ThemeProvider';
import { ToastProvider } from './Toast';

// Every page needs these. The others wait until a page shows a letter from them.
const FONTS = ['noto-sans-latin', 'abhaya-libre-latin-700', 'abhaya-libre-latin-800'];

/** The frame around every page. */
export function Document({ locale, chosen, contactEmail, children }: { locale: Locale; chosen: boolean; contactEmail?: string; children: ReactNode }) {
  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {FONTS.map((name) => <link key={name} rel="preload" href={`/fonts/${name}.woff2`} as="font" type="font/woff2" crossOrigin="" />)}
      </head>
      <body className="flex min-h-screen flex-col font-sans">
        <I18nProvider locale={locale} chosen={chosen}>
          <ThemeProvider>
            <AuthProvider>
              <ToastProvider>
                <ConfirmProvider>
                  <ConfirmFirstProvider>
                    <Header />
                    <main id="content" className="flex-1">{children}</main>
                    <Footer contactEmail={contactEmail} />
                    <div className="h-14 md:hidden" />
                    <BottomNav />
                    <PwaRegister />
                  </ConfirmFirstProvider>
                </ConfirmProvider>
              </ToastProvider>
            </AuthProvider>
          </ThemeProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
