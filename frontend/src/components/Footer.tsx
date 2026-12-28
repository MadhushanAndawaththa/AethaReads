'use client';

import Link from 'next/link';
import type { MessageKey } from '@/lib/i18n';
import { useI18n } from './I18nProvider';
import { Logo } from './Logo';

const LINKS: { href: string; label: MessageKey }[] = [
  { href: '/about', label: 'aboutUs' },
  { href: '/guidelines', label: 'guidelines' },
  { href: '/terms', label: 'terms' },
  { href: '/privacy', label: 'privacy' },
  { href: '/copyright', label: 'copyright' },
];

export function Footer({ contactEmail }: { contactEmail?: string }) {
  const { t } = useI18n();
  return (
    <footer className="mt-16 border-t border-[var(--border-color)] bg-[var(--bg-secondary)]">
      <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-8 md:flex-row md:items-center md:justify-between">
        <div>
          <Logo />
          <p className="mt-2 text-sm text-[var(--text-muted)]">{t('tagline')}</p>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {LINKS.map(({ href, label }) => (
            <Link key={href} href={href} className="py-1 text-[var(--text-secondary)] hover:text-[var(--accent)]">{t(label)}</Link>
          ))}
          {contactEmail && (
            <a href={`mailto:${contactEmail}`} className="py-1 text-[var(--text-secondary)] hover:text-[var(--accent)]">{t('contact')}</a>
          )}
        </div>
      </div>
    </footer>
  );
}
