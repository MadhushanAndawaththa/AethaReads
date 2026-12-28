'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { NOVEL_TYPES, type NovelType } from '@/lib/types';
import { newId } from '@/lib/utils';
import { useAuth } from './AuthProvider';
import { ChallengeNote } from './ChallengeNote';
import { useI18n } from './I18nProvider';
import { LoadFailed } from './LoadFailed';
import { NovelForm } from './NovelForm';
import { PieceEditor } from './PieceEditor';
import { useLoad } from './useLoad';

/**
 * A new text that was saved as a draft has its id in the address, see useAfterSaving. When
 * such a page is opened again, this leads to the draft. True while it does.
 */
export function useSavedDraft(): boolean {
  const router = useRouter();
  const params = useSearchParams();
  const [draft] = useState(() => params.get('draft'));
  useEffect(() => { if (draft) router.replace(`/dashboard/chapter/${draft}/edit`); }, [draft, router]);
  return !!draft;
}

/** First the question what somebody is writing, then a page that asks only what this needs. */
export function NewWork({ type, challenge: slug = '' }: { type?: NovelType; challenge?: string }) {
  const { t } = useI18n();
  const { user, refreshUser } = useAuth();
  const router = useRouter();
  const [id] = useState(newId);
  const elsewhere = useSavedDraft();
  const { data: challenge, error, reload } = useLoad(slug, async () => (slug ? (await api.getChallenge(slug)).challenge : null));

  if (!user || elsewhere || challenge === undefined) return error ? <LoadFailed error={error} onRetry={reload} /> : <div className="h-96 animate-pulse rounded-lg bg-[var(--bg-secondary)]" />;

  const heading = 'font-display text-3xl font-extrabold';
  if (!type || (challenge && type === 'web_novel')) {
    // A challenge ends in a few weeks, and only something whole can win it.
    const types = NOVEL_TYPES.filter((name) => !challenge || name !== 'web_novel');
    return (
      <>
        <h1 className={`${heading} mb-6`}>{t('whatToWrite')}</h1>
        {challenge && <ChallengeNote challenge={challenge} />}
        <ul className="grid gap-4 sm:grid-cols-3">
          {types.map((name) => (
            <li key={name}>
              <Link href={`/dashboard/novel/new?type=${name}${challenge ? `&challenge=${encodeURIComponent(slug)}` : ''}`} className="card group block h-full p-5 hover:border-[var(--accent)]">
                <h2 className="font-display text-2xl font-bold leading-tight group-hover:text-[var(--accent)]">{t(`type_${name}`)}</h2>
                <p className="mt-1.5 leading-relaxed text-[var(--text-secondary)]">{t(`about_${name}`)}</p>
              </Link>
            </li>
          ))}
        </ul>
      </>
    );
  }

  return (
    <>
      <h1 className={heading}>{t(`type_${type}`)}</h1>
      {/* Said before anybody starts, not after the text is there. */}
      <p className="mb-6 mt-1 text-sm text-[var(--text-muted)]">{t('ownWork')} <Link href="/copyright" className="link">{t('copyright')}</Link></p>
      {type === 'web_novel' ? (
        <NovelForm author={user.display_name || user.username} submitLabel={t('toFirstChapter')} onSubmit={async (values) => {
          const novel = await api.createNovel({ id, ...values });
          refreshUser(); // now a writer, whose menus lead to the studio
          // Straight to the blank page: a novel without a chapter helps nobody.
          router.replace(`/dashboard/novel/${novel.id}/chapter/new`);
        }} />
      ) : (
        <div className="max-w-3xl">
          {challenge && <ChallengeNote challenge={challenge} />}
          <PieceEditor key={type} type={type} user={user} challenge={challenge} onCreated={refreshUser} />
        </div>
      )}
    </>
  );
}
