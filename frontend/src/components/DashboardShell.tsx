'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { BackLink } from './BackLink';
import { useI18n } from './I18nProvider';
import { MembersOnly } from './MembersOnly';
import { VerifyEmail } from './VerifyEmail';

export function DashboardShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { t } = useI18n();
  return (
    <MembersOnly>
      {() => (
        <div className="mx-auto max-w-5xl px-4 py-6">
          <VerifyEmail />
          {/* A chapter has its own link, back to its story. */}
          {pathname !== '/dashboard' && !pathname.includes('/chapter/') && <BackLink href="/dashboard">{t('myStories')}</BackLink>}
          {children}
        </div>
      )}
    </MembersOnly>
  );
}
