'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import type { Challenge, ChallengeWork } from '@/lib/types';
import { useAuth } from './AuthProvider';
import { useI18n } from './I18nProvider';
import { Icon } from './Icon';
import { StartWriting } from './StartWriting';
import { useToast } from './Toast';
import { useLoad } from './useLoad';

/** The ways into a running challenge: write something for it, or enter something that fits. */
export function ChallengeEntry({ challenge: { slug, min_words: least } }: { challenge: Challenge }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const { data: works = [], reload } = useLoad(`${slug} ${user?.id ?? ''}`, async () => (user ? (await api.getChallengeWorks(slug)).data : []));
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState(false);

  const entered = works.filter((work) => work.entered);
  const others = works.filter((work) => !work.entered);
  const chosen = others.find((work) => work.id === choice) ?? others[0];

  const enter = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await api.enterChallenge(slug, chosen.id);
      await reload();
      router.refresh();
    } catch (err) {
      toast(errorText(err, t), 'error');
    } finally {
      setBusy(false);
    }
  };

  const standing = ({ title, chapter_count: parts, word_count: words }: ChallengeWork) => (
    !parts ? t('workNotOut', { title }) : words < least ? t('workTooShort', { title, n: least - words }) : t('workTakesPart', { title })
  );

  return (
    <div className="space-y-5">
      {entered.length > 0 && (
        <ul className="space-y-1">
          {entered.map((work) => (
            <li key={work.id}><Link href={`/dashboard/novel/${work.id}`} className="inline-flex items-center gap-2 py-1 font-semibold hover:text-[var(--accent)]"><Icon name={work.chapter_count && work.word_count >= least ? 'check' : 'pen'} className="h-4 w-4 text-[var(--accent)]" /> {standing(work)}</Link></li>
          ))}
        </ul>
      )}
      <p><StartWriting href={`/dashboard/novel/new?challenge=${encodeURIComponent(slug)}`} label="challengeWrite" /></p>
      {chosen && (
        <form onSubmit={enter} className="flex max-w-md flex-col gap-3 sm:flex-row sm:items-end">
          <label className="min-w-0 flex-1">
            <span className="field-label">{t('challengeOr')}</span>
            <select value={chosen.id} onChange={(event) => setChoice(event.target.value)} className="field">
              {others.map((work) => <option key={work.id} value={work.id}>{work.title}</option>)}
            </select>
          </label>
          <button disabled={busy} className="btn-secondary">{t('challengeEnter')}</button>
        </form>
      )}
    </div>
  );
}
