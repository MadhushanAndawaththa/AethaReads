'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { BackLink } from './BackLink';
import { StartWriting } from './BecomeAuthor';
import { useI18n } from './I18nProvider';
import { MembersOnly } from './MembersOnly';
import { VerifyEmail } from './VerifyEmail';

export function DashboardShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { t } = useI18n();
  return (
    <MembersOnly>
      {(user) => (user.role === 'reader' ? (
        <div className="mx-auto max-w-lg px-4 py-20 text-center">
          <h1 className="font-display text-3xl font-extrabold">{t('becomeAuthorTitle')}</h1>
          <p className="mb-6 mt-2 leading-relaxed text-[var(--text-secondary)]">{t('becomeAuthorBody')}</p>
          <StartWriting />
        </div>
      ) : (
        <div className="mx-auto max-w-5xl px-4 py-6">
          <VerifyEmail />
          {/* A chapter has its own link, back to its story. */}
          {pathname !== '/dashboard' && !pathname.includes('/chapter/') && <BackLink href="/dashboard">{t('myStories')}</BackLink>}
          {children}
        </div>
      ))}
    </MembersOnly>
  );
}
