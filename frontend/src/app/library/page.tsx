'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { ReadingItem, useReadingList } from '@/components/ContinueReading';
import { FollowedStories } from '@/components/FollowedStories';
import { useI18n } from '@/components/I18nProvider';
import { Empty } from '@/components/novels';
import { SavedStories } from '@/components/SavedStories';
import { useHashTab } from '@/components/useHashTab';
import { api } from '@/lib/api';
import type { MessageKey } from '@/lib/i18n';
import type { ReadingStreak } from '@/lib/types';

const TABS = ['reading', 'following', 'saved', 'finished'] as const;
const LABELS: Record<(typeof TABS)[number], MessageKey> = { reading: 'tabReading', following: 'tabFollowing', saved: 'tabSaved', finished: 'tabFinished' };

export default function LibraryPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { items, local, remove } = useReadingList();
  const [chosen, choose] = useHashTab(TABS);
  // Without an account there is only what was read on this device, all of it on one shelf.
  const tab = user ? chosen : 'reading';

  const find = <Link href="/browse" className="btn-primary">{t('findStory')}</Link>;
  const shelf = (finished: boolean, empty: MessageKey) => {
    const shown = items?.filter((item) => local || item.finished === finished);
    if (!shown) return null;
    return shown.length
      ? <div className="grid gap-3 sm:grid-cols-2">{shown.map((item) => <ReadingItem key={item.slug} item={item} onRemove={remove} />)}</div>
      : <Empty title={t(empty)}>{find}</Empty>;
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="mb-6 font-display text-3xl font-extrabold">{t('library')}</h1>

      {local && (
        <div className="mb-6 flex flex-col gap-3 rounded-lg bg-[var(--bg-secondary)] p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-[var(--text-secondary)]">{t('continueLocal')}</p>
          <Link href="/auth/login?next=/library" className="btn-primary shrink-0 text-sm">{t('signIn')}</Link>
        </div>
      )}

      {user && (
        <div className="tabs mb-6">
          {TABS.map((name) => (
            <button key={name} aria-pressed={tab === name} onClick={() => choose(name)} className={`tab ${tab === name ? 'tab-on' : ''}`}>{t(LABELS[name])}</button>
          ))}
        </div>
      )}

      {tab === 'reading' && <>{user && <Streak />}{shelf(false, 'libraryEmpty')}</>}
      {tab === 'following' && <FollowedStories find={find} read={items} />}
      {tab === 'saved' && <SavedStories find={find} read={items} />}
      {tab === 'finished' && shelf(true, 'finishedEmpty')}
    </div>
  );
}

function Streak() {
  const { t } = useI18n();
  const [streak, setStreak] = useState<ReadingStreak | null>(null);
  useEffect(() => { api.getStreak().then(setStreak).catch(() => {}); }, []);
  if (!streak?.current) return null;
  return (
    <div className="mb-6 flex items-center gap-4 rounded-lg bg-[var(--bg-secondary)] p-4">
      <span className="font-display text-5xl font-extrabold leading-none text-[var(--rating)]">{streak.current}</span>
      <span>
        <span className="block font-semibold">{t('streakDays', { n: streak.current })}</span>
        <span className="text-sm text-[var(--text-muted)]">{t(streak.read_today ? 'streakToday' : 'streakPending')} {streak.longest > streak.current && t('streakBest', { n: streak.longest })}</span>
      </span>
    </div>
  );
}
