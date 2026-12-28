'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { forgetLocalProgress, readLocalProgress, saveLocalProgress, type LocalProgress } from '@/lib/localProgress';
import { useAuth } from './AuthProvider';
import { Cover } from './Cover';
import { Icon } from './Icon';
import { useI18n } from './I18nProvider';
import { SectionHead } from './novels';
import { useToast } from './Toast';

export interface ReadingEntry {
  slug: string;
  title: string;
  author?: string;
  cover?: string;
  chapter: number;
  total: number;
  unread: number;
  scroll: number;
  finished: boolean;
  at: number;
}

const fromLocal = (p: LocalProgress): ReadingEntry => ({ ...p, unread: 0, finished: !!p.finished });

/** Where the visitor left off: from the account when signed in, otherwise from this device. */
export function useReadingList() {
  const { user, loading, unsure } = useAuth();
  const { t } = useI18n();
  const { toast } = useToast();
  const [items, setItems] = useState<ReadingEntry[] | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      setItems(readLocalProgress().map(fromLocal));
      return;
    }
    api.getAllProgress()
      .then(({ data }) => setItems((data || []).map((p) => ({
        slug: p.novel_slug, title: p.novel_title, author: p.novel_author, cover: p.novel_cover_url, chapter: p.chapter_number, total: p.chapter_count,
        unread: p.unread_chapters, scroll: p.scroll_position, finished: p.finished, at: Date.parse(p.updated_at),
      }))))
      .catch(() => setItems(readLocalProgress().map(fromLocal)));
  }, [user, loading]);

  const failed = (err: unknown) => toast(errorText(err, t), 'error');

  /** Takes a story off the list. A slip of the finger can be undone. */
  const remove = async (item: ReadingEntry) => {
    const onDevice = readLocalProgress().find((other) => other.slug === item.slug);
    const undo = async () => {
      try {
        if (user) await api.importProgress([{ slug: item.slug, chapter_number: item.chapter, scroll_position: item.scroll, updated_at: new Date(item.at).toISOString() }]);
        if (onDevice) saveLocalProgress(onDevice, onDevice.at, onDevice.finished);
        setItems((shown) => [...(shown ?? []), item].sort((a, b) => b.at - a.at));
      } catch (err) {
        failed(err);
      }
    };
    try {
      if (user) await api.forgetProgress(item.slug);
      forgetLocalProgress(item.slug);
      setItems((shown) => shown?.filter((other) => other.slug !== item.slug) ?? null);
      toast(t('removedFromLibrary'), 'success', { label: t('undo'), onClick: undo });
    } catch (err) {
      failed(err);
    }
  };

  return { items, local: !loading && !unsure && !user, remove };
}

export function ReadingItem({ item, onRemove }: { item: ReadingEntry; onRemove?: (item: ReadingEntry) => void }) {
  const { t } = useI18n();
  const done = item.total > 0 ? Math.min(100, ((item.chapter - 1 + item.scroll / 100) / item.total) * 100) : 0;
  return (
    <div className="card relative hover:border-[var(--accent)]">
      {/* A finished story opens at its own page, to rate it or start again. A single text is all there is. */}
      <Link href={item.finished && item.total > 1 ? `/novel/${item.slug}` : `/novel/${item.slug}/${item.chapter}`} className="group flex h-full gap-3 p-3">
        <Cover title={item.title} src={item.cover} className="w-14 shrink-0" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={`line-clamp-2 font-semibold leading-snug group-hover:text-[var(--accent)] ${onRemove ? 'pr-8' : ''}`}>{item.title}</span>
          {item.total <= 1 ? item.author && <span className="mt-0.5 truncate text-sm text-[var(--text-muted)]">{item.author}</span> : (
            <span className="mt-0.5 text-sm text-[var(--text-muted)]">
              {item.finished ? t('chaptersN', { n: item.total }) : t('chapterN', { n: item.chapter })}
              {item.unread > 0 && <strong className="ml-2 text-[var(--accent)]">{t('unread', { n: item.unread })}</strong>}
            </span>
          )}
          {!item.finished && (
            <span className="mt-auto block h-1 overflow-hidden rounded-full bg-[var(--bg-secondary)]">
              <span className="block h-full bg-brand-600" style={{ width: `${done}%` }} />
            </span>
          )}
        </span>
      </Link>
      {onRemove && (
        <button onClick={() => onRemove(item)} aria-label={t('removeFromLibrary', { title: item.title })} title={t('delete')} className="absolute right-0 top-0 flex min-w-[44px] items-center justify-center p-3 text-[var(--text-muted)] hover:text-[var(--accent)]">
          <Icon name="close" className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

/** The way back into a story, first on the home page. Phones show only the latest one. */
export function ContinueReading() {
  const { t } = useI18n();
  const { items } = useReadingList();
  const open = items?.filter((item) => !item.finished);
  if (open && !open.length) return null;
  return (
    // Stays empty until the list is known; globals.css then keeps its place free.
    <section className="continue mb-10">
      {open && (
        <>
          <SectionHead title={t('continueReading')} href="/library" t={t} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {open.slice(0, 3).map((item, i) => <div key={item.slug} className={i ? 'hidden sm:block' : ''}><ReadingItem item={item} /></div>)}
          </div>
        </>
      )}
    </section>
  );
}

/** "Start reading", or the chapter this visitor stopped at. */
export function StartButton({ slug, className = '' }: { slug: string; className?: string }) {
  const { t } = useI18n();
  const { user, loading } = useAuth();
  const [chapter, setChapter] = useState(1);

  useEffect(() => {
    if (loading) return;
    const onDevice = readLocalProgress().find((item) => item.slug === slug)?.chapter ?? 1;
    if (!user) return setChapter(onDevice);
    api.getProgress(slug)
      .then(({ progress }) => setChapter(progress && !progress.finished ? progress.chapter_number : 1))
      .catch(() => setChapter(onDevice));
  }, [user, loading, slug]);

  return (
    <Link href={`/novel/${slug}/${chapter}`} className={`btn-primary px-6 py-3 ${className}`}>
      {chapter > 1 ? t('resumeAt', { n: chapter }) : t('startReading')}
    </Link>
  );
}
