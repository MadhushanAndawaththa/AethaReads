'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import type { Novel } from '@/lib/types';
import { useAuth } from './AuthProvider';
import { useI18n } from './I18nProvider';
import { useToast } from './Toast';

export function ChallengeEntry({ slug }: { slug: string }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const [novels, setNovels] = useState<Novel[] | null>(null);
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState(false);

  if (!user || user.role === 'reader') {
    return <Link href="/write" className="btn-primary">{t('challengeEnter')}</Link>;
  }

  const open = async () => {
    try {
      const { data } = await api.getMyNovels();
      setNovels(data || []);
      setChoice(data?.[0]?.id ?? '');
    } catch (err) {
      toast(errorText(err, t), 'error');
    }
  };

  const enter = async () => {
    setBusy(true);
    try {
      await api.enterChallenge(slug, choice);
      toast(t('challengeEntered'), 'success');
      setNovels(null);
      router.refresh();
    } catch (err) {
      toast(errorText(err, t), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!novels) return <button onClick={open} className="btn-primary">{t('challengeEnter')}</button>;
  if (!novels.length) return <Link href="/dashboard/novel/new" className="btn-primary">{t('newStory')}</Link>;
  return (
    <div className="flex max-w-md flex-col gap-3 sm:flex-row sm:items-end">
      <label className="flex-1">
        <span className="field-label">{t('challengeChoose')}</span>
        <select value={choice} onChange={(event) => setChoice(event.target.value)} className="field">
          {novels.map((novel) => <option key={novel.id} value={novel.id}>{novel.title}</option>)}
        </select>
      </label>
      <button onClick={enter} disabled={busy} className="btn-primary">{t('challengeEnter')}</button>
    </div>
  );
}
