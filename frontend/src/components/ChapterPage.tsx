'use client';

import { api } from '@/lib/api';
import type { Chapter } from '@/lib/types';
import { BackLink } from './BackLink';
import { ChapterEditor } from './ChapterEditor';
import { useI18n } from './I18nProvider';
import { LoadFailed } from './LoadFailed';
import { useLoad } from './useLoad';

/** The writing page, for a new chapter and for changes to one. */
export function ChapterPage({ novelId, chapter, onCreated }: { novelId: string; chapter?: Chapter; onCreated?: () => void }) {
  const { t } = useI18n();
  const { data, error, reload } = useLoad(novelId, () => api.getMyNovel(novelId));

  if (!data) return error ? <LoadFailed error={error} onRetry={reload} /> : <div className="h-96 animate-pulse rounded-lg bg-[var(--bg-secondary)]" />;
  const { title, status, language, novel_type: type, chapter_count: published } = data.novel;
  // A poem or a short story in one piece has one title. The site changes it in both places.
  const whole = !!chapter && status === 'completed' && published < 2 && chapter.title === title;
  return (
    <div className="max-w-3xl">
      <BackLink href={`/dashboard/novel/${novelId}`}>{title}</BackLink>
      <h1 className="mb-6 font-display text-3xl font-extrabold">{whole ? t('edit') : chapter ? `${t('editChapter')} ${chapter.chapter_number}` : t('newChapter')}</h1>
      <ChapterEditor key={chapter?.id} novelId={novelId} chapter={chapter} language={language} whole={whole} verse={type === 'poetry'} onCreated={onCreated} />
    </div>
  );
}
