import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Document } from '@/components/Document';
import { getI18n } from '@/lib/i18n-server';
import { SITE_NAME, siteUrl } from '@/lib/utils';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  const title = `${SITE_NAME}: ${t('tagline')}`;
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: title, template: `%s | ${SITE_NAME}` },
    description: t('siteDescription'),
    applicationName: SITE_NAME,
    // Without a title here, a shared link carries the title and the description of its own page.
    openGraph: { type: 'website', siteName: SITE_NAME, images: ['/og.png'] },
    twitter: { card: 'summary_large_image' },
    icons: { icon: '/icon.svg', apple: '/icon-192.png' },
    manifest: '/manifest.webmanifest',
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#14110f' },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { locale, chosen } = await getI18n();
  return <Document locale={locale} chosen={chosen} contactEmail={process.env.CONTACT_EMAIL}>{children}</Document>;
}
