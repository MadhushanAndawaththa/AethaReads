// Presentation of stories in lists. No client code, so these also render on the server.
import Link from 'next/link';
import type { Locale, Translate } from '@/lib/i18n';
import type { Award, Novel, NovelUpdate, RankedNovel, ReadingList } from '@/lib/types';
import { formatDate } from '@/lib/dates';
import { blurb, extent, formatNumber, getLanguageLabel, isOnePart, placeName, readingTime, statusKey, storyPath } from '@/lib/utils';
import { Cover } from './Cover';

export function Rating({ value }: { value: number }) {
  if (!value) return null;
  return <span className="whitespace-nowrap font-semibold text-[var(--rating)]">★ {value.toFixed(1)}</span>;
}

/** Where a story stands. Its writer also sees "draft", as long as nothing of it is published. */
export function StatusBadge({ status, t }: { status: string; t: Translate }) {
  const colour = status === 'completed' ? 'text-emerald-800 bg-emerald-600/15 dark:text-emerald-300' : status === 'hiatus' || status === 'draft' ? 'text-amber-900 bg-amber-500/20 dark:text-amber-300' : 'text-sky-900 bg-sky-600/15 dark:text-sky-300';
  return <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-semibold ${colour}`}>{t(status === 'draft' ? status : statusKey(status))}</span>;
}

export function AdultBadge({ t }: { t: Translate }) {
  return <span className="whitespace-nowrap rounded bg-red-600/15 px-1.5 py-0.5 text-xs font-semibold text-[var(--accent)]">{t('adultBadge')}</span>;
}

/** The places won in challenges, on the page of a story or of its writer. */
export function Awards({ awards, t }: { awards?: Award[]; t: Translate }) {
  if (!awards?.length) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {awards.map(({ challenge_slug: slug, challenge_title: title, place }) => (
        <li key={`${slug} ${place}`}>
          <Link href={`/challenges/${slug}`} className="inline-flex items-center gap-2 rounded-md bg-gold-500/15 px-3 py-1.5 text-sm font-semibold text-[var(--rating)] hover:underline">★ {placeName(place, t)} · {title}</Link>
        </li>
      ))}
    </ul>
  );
}

/** "English · 12 chapters · 40 min read", or "English · Poem · 1 min read" */
export function Facts({ novel, t, children }: { novel: Novel; t: Translate; children?: React.ReactNode }) {
  return (
    <p className="facts text-sm text-[var(--text-muted)]">
      <span>{getLanguageLabel(novel.language, t)}</span>
      <span>{extent(novel, t)}</span>
      {novel.word_count > 0 && <span>{readingTime(novel.word_count, t)}</span>}
      {children}
    </p>
  );
}

/** Cover with a title below, for shelves. */
export function NovelCard({ novel, t, eager }: { novel: Novel; t: Translate; eager?: boolean }) {
  return (
    <Link href={storyPath(novel)} className="group block w-full">
      <Cover title={novel.title} author={novel.author} src={novel.cover_url} eager={eager} className="transition-transform duration-200 group-hover:-translate-y-1" />
      <span className="mt-2 line-clamp-2 font-semibold leading-snug group-hover:text-[var(--accent)]">{novel.title}</span>
      <span className="mt-0.5 flex items-center gap-2 text-sm text-[var(--text-muted)]">
        <span className="truncate">{readingTime(novel.word_count, t)}</span>
        {novel.adult && <AdultBadge t={t} />}
        <Rating value={novel.rating} />
      </span>
    </Link>
  );
}

/** A poem in a list: its first lines say more than any cover. `byline` is off on the page of its writer. */
export function PoemCard({ novel, t, byline = true }: { novel: Novel; t: Translate; byline?: boolean }) {
  return (
    <Link href={storyPath(novel)} className="card group flex h-full flex-col p-5 hover:border-[var(--accent)]">
      <span className="font-display text-xl font-bold leading-snug group-hover:text-[var(--accent)]">{novel.title}</span>
      <span className="mb-4 mt-2 line-clamp-6 whitespace-pre-line font-reading leading-relaxed text-[var(--text-secondary)]">{blurb(novel)}</span>
      <span className="mt-auto flex flex-wrap items-center gap-x-2 text-sm text-[var(--text-muted)]">
        <span className="truncate">{byline ? novel.author : t('viewsN', { n: formatNumber(novel.views) })}</span>
        {!isOnePart(novel) && <span>· {extent(novel, t)}</span>}
        {novel.adult && <AdultBadge t={t} />}
      </span>
    </Link>
  );
}

/** What to read after a work: poems as text, everything else as covers. */
export function Suggestions({ novels, t }: { novels: Novel[]; t: Translate }) {
  const poems = novels.filter((novel) => novel.novel_type === 'poetry');
  const others = novels.filter((novel) => novel.novel_type !== 'poetry');
  return (
    <div className="space-y-6">
      {poems.length > 0 && <div className="grid gap-4 sm:grid-cols-2">{poems.map((novel) => <PoemCard key={novel.id} novel={novel} t={t} />)}</div>}
      {others.length > 0 && <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">{others.map((novel) => <NovelCard key={novel.id} novel={novel} t={t} />)}</div>}
    </div>
  );
}

/** The dense catalogue entry: everything needed to decide, plus a way straight into the
 * story: to chapter one, or to `place`, where the reader stopped. */
export function NovelRow({ novel, t, place }: { novel: Novel; t: Translate; place?: { chapter: number; unread: number; finished: boolean } }) {
  const onePart = isOnePart(novel);
  const stoppedAt = place && !place.finished && !onePart ? place.chapter : 0;
  return (
    <article className="flex gap-4 border-b border-[var(--border-color)] py-5">
      <Link href={storyPath(novel)} className="w-24 shrink-0 sm:w-28" tabIndex={-1} aria-hidden="true">
        <Cover title={novel.title} author={novel.author} src={novel.cover_url} />
      </Link>
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-xl font-bold leading-snug">
          <Link href={storyPath(novel)} className="hover:text-[var(--accent)]">{novel.title}</Link>
        </h2>
        <p className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[var(--text-secondary)]">
          <span className="truncate">{novel.author}</span>
          {!onePart && <StatusBadge status={novel.status} t={t} />}
          {novel.adult && <AdultBadge t={t} />}
          <Rating value={novel.rating} />
        </p>
        <Facts novel={novel} t={t}>
          <span>{t('viewsN', { n: formatNumber(novel.views) })}</span>
        </Facts>
        <p className={`mt-2 line-clamp-2 text-sm leading-relaxed text-[var(--text-secondary)] sm:line-clamp-3 ${novel.opening ? 'whitespace-pre-line' : ''}`}>{blurb(novel)}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {novel.chapter_count > 0 && (
            <Link href={`/novel/${novel.slug}/${stoppedAt || 1}`} className="btn-secondary px-3 py-1.5 text-sm">{stoppedAt ? t('resumeAt', { n: stoppedAt }) : t('startReading')}</Link>
          )}
          {!!place?.unread && <strong className="text-sm text-[var(--accent)]">{t('unread', { n: place.unread })}</strong>}
          <TagLinks tags={novel.tags?.slice(0, 3)} />
        </div>
      </div>
    </article>
  );
}

/** One work on the page of its writer, where the name of the writer would only repeat. */
export function WorkRow({ novel, t }: { novel: Novel; t: Translate }) {
  return (
    <li className="flex gap-4 border-b border-[var(--border-color)] py-4">
      <Link href={storyPath(novel)} className="w-16 shrink-0 sm:w-20" tabIndex={-1} aria-hidden="true">
        <Cover title={novel.title} src={novel.cover_url} />
      </Link>
      <div className="min-w-0 flex-1">
        <h3 className="font-display text-lg font-bold leading-snug"><Link href={storyPath(novel)} className="hover:text-[var(--accent)]">{novel.title}</Link></h3>
        <p className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm empty:hidden">
          {!isOnePart(novel) && <StatusBadge status={novel.status} t={t} />}
          {novel.adult && <AdultBadge t={t} />}
          <Rating value={novel.rating} />
        </p>
        <Facts novel={novel} t={t}><span>{t('viewsN', { n: formatNumber(novel.views) })}</span></Facts>
        <p className={`mt-1.5 line-clamp-2 text-sm leading-relaxed text-[var(--text-secondary)] ${novel.opening ? 'whitespace-pre-line' : ''}`}>{blurb(novel)}</p>
      </div>
    </li>
  );
}

const PILE = ['z-30', 'z-20', 'z-10'];

/** A list that its owner made public, with a pile of its newest covers. */
export function ListCard({ list, t }: { list: ReadingList; t: Translate }) {
  return (
    <Link href={`/list/${list.id}`} className="card group flex h-full items-center gap-4 p-3 hover:border-[var(--accent)]">
      <span className="isolate flex shrink-0 -space-x-6">
        {list.covers?.map((story, i) => <Cover key={i} title={story.title} author={story.author} src={story.cover_url} className={`w-12 ring-2 ring-[var(--bg-card)] ${PILE[i]}`} />)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-semibold leading-snug group-hover:text-[var(--accent)]">{list.name}</span>
        <span className="block text-sm text-[var(--text-muted)]">{t('worksN', { n: list.count })}</span>
      </span>
    </Link>
  );
}

export function TagLinks({ tags }: { tags?: string[] }) {
  return tags?.map((tag) => (
    <Link key={tag} href={`/browse?tag=${encodeURIComponent(tag)}`} className="py-1 text-sm text-[var(--text-muted)] hover:text-[var(--accent)]">#{tag}</Link>
  ));
}

export function UpdateRow({ novel, t, locale }: { novel: NovelUpdate; t: Translate; locale: Locale }) {
  return (
    <li className="flex gap-3 border-b border-[var(--border-color)] py-3">
      <Link href={storyPath(novel)} className="w-12 shrink-0" tabIndex={-1} aria-hidden="true">
        <Cover title={novel.title} src={novel.cover_url} />
      </Link>
      <div className="min-w-0 flex-1">
        <Link href={storyPath(novel)} className="block truncate font-semibold hover:text-[var(--accent)]">{novel.title}</Link>
        {isOnePart(novel) ? <p className="truncate text-sm text-[var(--text-secondary)]">{extent(novel, t)} · {novel.author}</p> : (
          <Link href={`/novel/${novel.slug}/${novel.latest_chapter_number}`} className="block truncate py-0.5 text-sm text-[var(--text-secondary)] hover:text-[var(--accent)]">
            {t('chapterN', { n: novel.latest_chapter_number })}{novel.latest_chapter_title && `: ${novel.latest_chapter_title}`}
          </Link>
        )}
        <p className="truncate text-sm text-[var(--text-muted)]">
          {getLanguageLabel(novel.language, t)}
          {novel.last_chapter_at && <> · <time dateTime={novel.last_chapter_at} suppressHydrationWarning>{formatDate(novel.last_chapter_at, locale)}</time></>}
        </p>
      </div>
    </li>
  );
}

export function RankedRow({ novel, rank, t }: { novel: RankedNovel; rank: number; t: Translate }) {
  return (
    <li className="flex items-center gap-3 border-b border-[var(--border-color)] py-3">
      <span className={`w-7 shrink-0 text-center font-display text-2xl font-extrabold tabular-nums ${rank <= 3 ? 'text-[var(--rating)]' : 'text-[var(--text-muted)]'}`}>{rank}</span>
      <Link href={storyPath(novel)} className="w-12 shrink-0" tabIndex={-1} aria-hidden="true">
        <Cover title={novel.title} src={novel.cover_url} />
      </Link>
      <div className="min-w-0 flex-1">
        <Link href={storyPath(novel)} className="block truncate font-semibold hover:text-[var(--accent)]">{novel.title}</Link>
        <p className="truncate text-sm text-[var(--text-secondary)]">{novel.author}</p>
        <p className="flex gap-2 text-sm text-[var(--text-muted)]">
          <span>{t('readsN', { n: formatNumber(novel.period_views) })}</span><Rating value={novel.rating} />
        </p>
      </div>
    </li>
  );
}

export function SectionHead({ title, href, t }: { title: string; href?: string; t: Translate }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 className="section-title">{title}</h2>
      {href && <Link href={href} className="link shrink-0 text-sm">{t('seeAll')}</Link>}
    </div>
  );
}

/** Where nothing is to be seen. When that goes for the whole page, the title is its heading. */
export function Empty({ title, as: Title = 'p', children }: { title: string; as?: 'p' | 'h1'; children?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-[var(--border-color)] px-6 py-10 text-center">
      <Title className="text-[var(--text-secondary)]">{title}</Title>
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}
