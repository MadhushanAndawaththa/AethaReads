'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import type { ChapterListItem } from '@/lib/types';
import { formatDate } from '@/lib/dates';
import { readingTime } from '@/lib/utils';
import { useI18n } from './I18nProvider';
import { ReviewSection } from './ReviewSection';
import { useHashTab } from './useHashTab';

type Tab = 'about' | 'chapters' | 'reviews';
const TABS: readonly Tab[] = ['about', 'chapters', 'reviews'];
const TABS_OF_ONE_PART: readonly Tab[] = ['about', 'reviews'];

export function NovelTabs({ slug, authorUsername, chapters, onePart, about }: { slug: string; authorUsername?: string; chapters: ChapterListItem[]; onePart: boolean; about: ReactNode }) {
  const { t } = useI18n();
  const tabs = onePart ? TABS_OF_ONE_PART : TABS;
  const [tab, choose] = useHashTab(tabs);

  return (
    <>
      <div role="tablist" className="tabs mb-6">
        {tabs.map((name) => (
          <button key={name} role="tab" id={`tab-${name}`} aria-selected={tab === name} aria-controls={`panel-${name}`} onClick={() => choose(name)} className={`tab ${tab === name ? 'tab-on' : ''}`}>
            {t(name)}{name === 'chapters' && ` (${chapters.length})`}
          </button>
        ))}
      </div>
      {/* All panels stay in the page, so search engines see the chapter links. */}
      <div role="tabpanel" id="panel-about" aria-labelledby="tab-about" hidden={tab !== 'about'}>{about}</div>
      {!onePart && <div role="tabpanel" id="panel-chapters" aria-labelledby="tab-chapters" hidden={tab !== 'chapters'}><ChapterList slug={slug} chapters={chapters} /></div>}
      <div role="tabpanel" id="panel-reviews" aria-labelledby="tab-reviews" hidden={tab !== 'reviews'}><ReviewSection slug={slug} authorUsername={authorUsername} /></div>
    </>
  );
}

function ChapterList({ slug, chapters }: { slug: string; chapters: ChapterListItem[] }) {
  const { t, locale } = useI18n();
  const [newest, setNewest] = useState(false);
  if (!chapters.length) return <p className="text-[var(--text-muted)]">{t('noChapters')}</p>;
  const ordered = newest ? [...chapters].reverse() : chapters;
  return (
    <>
      {chapters.length > 5 && <button onClick={() => setNewest(!newest)} className="link mb-2 text-sm">{t(newest ? 'oldestFirst' : 'newestFirst')}</button>}
      <ol className="border-t border-[var(--border-color)]">
        {ordered.map((chapter) => (
          <li key={chapter.id}>
            <Link href={`/novel/${slug}/${chapter.chapter_number}`} prefetch={false} className="group flex items-baseline gap-3 border-b border-[var(--border-color)] py-3">
              <span className="w-8 shrink-0 text-right tabular-nums text-[var(--text-muted)]">{chapter.chapter_number}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold group-hover:text-[var(--accent)]">{chapter.title}</span>
                <span className="text-sm text-[var(--text-muted)]" suppressHydrationWarning>{readingTime(chapter.word_count, t)} · {formatDate(chapter.published_at ?? chapter.created_at, locale)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </>
  );
}
