import type { Metadata } from 'next';
import Link from 'next/link';
import { AdultGate } from '@/components/AdultGate';
import { Avatar } from '@/components/Avatar';
import { StartButton } from '@/components/ContinueReading';
import { Cover } from '@/components/Cover';
import { SupportLink } from '@/components/EndOfStory';
import { FollowButton } from '@/components/FollowButton';
import { Icon } from '@/components/Icon';
import { IfMine } from '@/components/IfMine';
import { MoreMenu } from '@/components/MoreMenu';
import { NovelTabs } from '@/components/NovelTabs';
import { AdultBadge, Awards, Facts, StatusBadge, Suggestions } from '@/components/novels';
import { OfflineButton } from '@/components/OfflineButton';
import { ReportButton } from '@/components/ReportButton';
import { SaveButton } from '@/components/SaveButton';
import { ShareButton } from '@/components/ShareButton';
import { adultAllowed } from '@/lib/adult-server';
import { api } from '@/lib/api';
import { getI18n } from '@/lib/i18n-server';
import { loadNovel } from '@/lib/load';
import { formatDay } from '@/lib/dates';
import { beginning, blurb, formatNumber, genreName, isOnePart, jsonLd, siteUrl, storyPath, warningName } from '@/lib/utils';

// A story that calls itself ongoing but has been silent this long gets a plain note,
// so nobody starts it expecting an ending soon.
const QUIET_MS = 90 * 86_400_000;

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const { novel } = await loadNovel(slug);
  const description = beginning(novel.description || blurb(novel), 200) || novel.title;
  return {
    title: `${novel.title} – ${novel.author}`,
    description,
    alternates: { canonical: storyPath(novel) },
    robots: novel.adult ? { index: false } : undefined,
    openGraph: { type: 'book', title: novel.title, description, images: [novel.cover_url || '/og.png'] },
  };
}

export default async function NovelPage({ params }: Props) {
  const { t, locale } = await getI18n();
  const { slug } = await params;
  const { novel, chapters: list } = await loadNovel(slug);
  const adult = await adultAllowed();
  if (novel.adult && !adult) return <AdultGate title={novel.title} />;
  const chapters = list ?? [];
  // Suggestions are an extra: the page must open without them.
  const { data: similar } = await api.getSimilar(slug, adult).catch(() => ({ data: [] }));
  // One text opens at once, so this page only holds what else there is to know about it.
  const onePart = isOnePart(novel);
  const poem = onePart && novel.novel_type === 'poetry';
  const quiet = novel.status === 'ongoing' && novel.last_chapter_at && Date.now() - Date.parse(novel.last_chapter_at) > QUIET_MS;
  const url = `${siteUrl()}/novel/${slug}`;
  const rated = novel.rating_count > 0;
  const figures: { label: string; value: string; gold?: boolean }[] = [{ label: t('views', { n: formatNumber(novel.views) }), value: formatNumber(novel.views) }];
  // Nobody gives a poem stars, and nobody follows what is finished from the start.
  if (!poem) figures.unshift({ label: rated ? t('ratingsN', { n: novel.rating_count }) : t('rating'), value: rated ? `★ ${novel.rating.toFixed(1)}` : '–', gold: rated });
  if (!onePart) figures.push({ label: t('followers', { n: formatNumber(novel.follower_count) }), value: formatNumber(novel.follower_count) });

  const about = (
    <div className="space-y-6">
      <Awards awards={novel.awards} t={t} />
      <p className="max-w-prose whitespace-pre-line text-lg leading-relaxed text-[var(--text-secondary)]">{novel.description || blurb(novel) || t('noDescription')}</p>
      {novel.genres?.length > 0 && (
        <div className="flex flex-wrap gap-2">{novel.genres.map((genre) => <Link key={genre.id} href={`/browse?genre=${genre.slug}`} className="chip">{genreName(genre, locale)}</Link>)}</div>
      )}
      {novel.tags?.length > 0 && (
        <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm">{novel.tags.map((tag) => <Link key={tag} href={`/browse?tag=${encodeURIComponent(tag)}`} className="text-[var(--text-muted)] hover:text-[var(--accent)]">#{tag}</Link>)}</p>
      )}
      {novel.warnings?.length > 0 && (
        <p className="text-sm text-[var(--text-secondary)]"><strong>{t('contentWarnings')}:</strong> {novel.warnings.map((warning) => warningName(warning, locale)).join(', ')}</p>
      )}
      <SupportLink url={novel.support_url} />
    </div>
  );

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 md:py-10">
      {/* A single text says this on its own page, which is the one search engines should show. */}
      {!onePart && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd({
        '@context': 'https://schema.org', '@type': 'Book', name: novel.title, url, description: novel.description,
        author: { '@type': 'Person', name: novel.author }, inLanguage: novel.language === 'bilingual' ? undefined : novel.language,
        genre: novel.genres?.map((genre) => genre.name), image: novel.cover_url ? new URL(novel.cover_url, siteUrl()).href : undefined,
      }) }} />}

      <div className="mb-8 grid grid-cols-[7rem_1fr] gap-x-5 gap-y-5 sm:grid-cols-[13rem_1fr] sm:gap-x-8">
        <Cover title={novel.title} author={novel.author} src={novel.cover_url} eager className="sm:row-span-2" />
        <div className="min-w-0 self-end">
          <h1 className="font-display text-3xl font-extrabold leading-tight sm:text-4xl">{novel.title}</h1>
          <p className="mb-3 mt-1 text-lg text-[var(--text-secondary)]">
            {novel.author_username ? (
              <Link href={`/user/${novel.author_username}`} className="link inline-flex max-w-full items-center gap-2">
                <Avatar name={novel.author} src={novel.author_avatar} className="h-7 w-7 text-xs" /> <span className="min-w-0 break-words">{novel.author}</span>
              </Link>
            ) : novel.author}
          </p>
          {(!onePart || novel.adult) && (
            <p className="mb-2 flex flex-wrap items-center gap-2 text-sm">
              {!onePart && <StatusBadge status={novel.status} t={t} />}
              {novel.adult && <AdultBadge t={t} />}
              {!onePart && <span className="text-[var(--text-muted)]">{t(`type_${novel.novel_type}`)}</span>}
            </p>
          )}
          <Facts novel={novel} t={t} />
          {quiet && novel.last_chapter_at && <p className="mt-1 text-sm text-[var(--text-muted)]">{t('quietSince', { date: formatDay(novel.last_chapter_at, locale) })}</p>}
        </div>
        <div className="col-span-2 sm:col-span-1 sm:col-start-2">
          <dl className="mb-5 flex flex-wrap gap-x-8 gap-y-3">
            {figures.map(({ label, value, gold }) => (
              <div key={label} className="flex flex-col-reverse">
                <dt className="text-sm text-[var(--text-muted)]">{label}</dt>
                <dd className={`text-xl font-bold tabular-nums ${gold ? 'text-[var(--rating)]' : ''}`}>{value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2 [&>*]:flex-auto sm:[&>*]:flex-none">
            {chapters.length > 0 && <StartButton slug={slug} className="!basis-full sm:!basis-auto" />}
            <IfMine username={novel.author_username} others={
              // A finished story has nothing new to announce.
              <FollowButton slug={slug} onlyIfFollowing={novel.status === 'completed'} />
            }>
              <Link href={`/dashboard/novel/${novel.id}`} className="btn-secondary"><Icon name="pen" className="h-4 w-4" /> {t('edit')}</Link>
            </IfMine>
            <SaveButton slug={slug} />
            <div className="flex gap-2 [&>span]:flex-1">
              <ShareButton path={storyPath(novel)} title={onePart ? `${novel.title} – ${novel.author}` : novel.title} className="btn-secondary w-full" />
              <MoreMenu>
                <OfflineButton slug={slug} chapters={chapters.map((chapter) => chapter.chapter_number)} />
                <span className="flex items-center gap-3 rounded px-3 hover:bg-[var(--bg-hover)]"><Icon name="flag" className="h-4 w-4" /><ReportButton targetType="novel" targetId={novel.id} className="flex-1 py-2.5 text-left text-sm" /></span>
              </MoreMenu>
            </div>
          </div>
        </div>
      </div>

      {poem ? about : <NovelTabs slug={slug} authorUsername={novel.author_username} chapters={chapters} onePart={onePart} about={about} />}

      {similar.length > 0 && (
        <section className="mt-14 border-t border-[var(--border-color)] pt-8">
          <h2 className="section-title mb-4">{t('similar')}</h2>
          <Suggestions novels={similar} t={t} />
        </section>
      )}
    </div>
  );
}
