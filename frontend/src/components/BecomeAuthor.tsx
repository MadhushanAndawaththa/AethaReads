'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useAuth } from './AuthProvider';
import { useI18n } from './I18nProvider';
import { useToast } from './Toast';

/** The next step towards writing, whoever is looking: join, open the studio, or go there. */
export function StartWriting() {
  const { t } = useI18n();
  const { user, loading, refreshUser } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const style = 'btn-primary px-6 py-3';

  if (loading) return <span className={`${style} opacity-60`}>{t('startWriting')}</span>;
  if (!user) return <Link href="/auth/register?next=/write" className={style}>{t('startWriting')}</Link>;
  if (user.role !== 'reader') return <Link href="/dashboard/novel/new" className={style}>{t('newStory')}</Link>;

  const become = async () => {
    setBusy(true);
    try {
      await api.becomeAuthor();
      await api.refresh();
      await refreshUser();
      router.push('/dashboard/novel/new');
    } catch (err) {
      toast(errorText(err, t), 'error');
      setBusy(false);
    }
  };
  return <button onClick={become} disabled={busy} className={style}>{t('becomeAuthorButton')}</button>;
}
