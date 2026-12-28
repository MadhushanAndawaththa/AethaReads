'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { MouseEvent } from 'react';
import { accountPage } from '@/lib/account';
import type { MessageKey } from '@/lib/i18n';
import { useAuth } from './AuthProvider';
import { useI18n } from './I18nProvider';

/** Leads to a new text. Visitors get an account on the way, and arrive there all the same. */
export function StartWriting({ href = '/dashboard/novel/new', label = 'startWriting' }: { href?: string; label?: MessageKey }) {
  const { t } = useI18n();
  const { user, loading, unsure } = useAuth();
  const router = useRouter();
  const go = (event: MouseEvent) => {
    if (user || loading || unsure || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    router.push(accountPage(href));
  };
  return <Link href={href} onClick={go} className="btn-primary px-6 py-3">{t(label)}</Link>;
}
