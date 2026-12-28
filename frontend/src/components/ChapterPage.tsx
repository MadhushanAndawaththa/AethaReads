'use client';

import { api } from '@/lib/api';
import type { Chapter } from '@/lib/types';
import { useAuth } from './AuthProvider';
import { BackLink } from './BackLink';
import { ChallengeNote } from './ChallengeNote';
import { ChapterEditor } from './ChapterEditor';
import { useI18n } from './I18nProvider';
import { LoadFailed } from './LoadFailed';
import { PieceEditor } from './PieceEditor';
import { useLoad } from './useLoad';

/** The writing page, for a new chapter and for changes to one. */
export function ChapterPage({ novelId, chapter }: { novelId: string; chapter?: Chapter }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const { data, error, reload } = useLoad(novelId, () => api.getMyNovel(novelId));

  if (!data || !user) return error ? <LoadFailed error={error} onRetry={reload} /> : <div className="h-96 animate-pulse rounded-lg bg-[var(--bg-secondary)]" />;
  const { novel, challenge } = data;
  // A poem or a short story in one piece has one title. The site changes it in both places.
  const whole = !!chapter && novel.novel_type !== 'web_novel' && novel.status === 'completed' && novel.chapter_count < 2 && chapter.title === novel.title;
  return (
    <div className="max-w-3xl">
      <BackLink href={`/dashboard/novel/${novelId}`}>{novel.title}</BackLink>
      <h1 className="mb-6 font-display text-3xl font-extrabold">{whole ? t('edit') : chapter ? `${t('editChapter')} ${chapter.chapter_number}` : t('newChapter')}</h1>
      {challenge && <ChallengeNote challenge={challenge} />}
      {whole ? <PieceEditor key={chapter.id} type={novel.novel_type === 'poetry' ? 'poetry' : 'short_story'} user={user} novel={novel} chapter={chapter} challenge={challenge} />
        : <ChapterEditor key={chapter?.id} novel={novel} chapter={chapter} />}
    </div>
  );
}
