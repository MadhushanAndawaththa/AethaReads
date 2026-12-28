'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { api } from '@/lib/api';
import type { Chapter } from '@/lib/types';
import { useI18n } from './I18nProvider';
import { Icon } from './Icon';
import { useLoad } from './useLoad';

const NEWS_FOR_MS = 3_600_000;

/**
 * What writers see above their own text. In the first hour it says that the text is out, and
 * what comes next: nobody reads a new writer who does not send the link to somebody.
 */
export function WriterCard({ chapter, onePart, share }: { chapter: Chapter; onePart: boolean; share: ReactNode }) {
  const { t } = useI18n();
  const { data } = useLoad(chapter.novel_id, () => api.getMyNovel(chapter.novel_id));
  const news = !!chapter.published_at && Date.now() - Date.parse(chapter.published_at) < NEWS_FOR_MS;
  const missing = data?.challenge ? data.challenge.min_words - data.novel.word_count : 0;

  const links = (
    <>
      {!onePart && <Link href={`/dashboard/novel/${chapter.novel_id}/chapter/new`} className="btn-secondary text-sm"><Icon name="pen" className="h-4 w-4" /> {t('newChapter')}</Link>}
      <Link href={`/dashboard/chapter/${chapter.id}/edit`} className="btn-secondary text-sm">{onePart && <Icon name="pen" className="h-4 w-4" />} {t('edit')}</Link>
    </>
  );
  if (!news) return <p className="mb-6 flex flex-wrap gap-2">{links}</p>;
  return (
    <section className="card mb-10 p-4">
      <h2 className="font-display text-xl font-bold">{t('itIsOut')}</h2>
      <p className="mt-1 leading-relaxed text-[var(--text-secondary)]">{t('itIsOutBody')}</p>
      {data?.challenge && (
        <p className="mt-2 leading-relaxed">
          <Link href={`/challenges/${data.challenge.slug}`} className="link">{missing > 0 ? t('needsWordsFor', { n: missing, title: data.challenge.title }) : t('takesPartIn', { title: data.challenge.title })}</Link>
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">{share}{links}</div>
    </section>
  );
}
