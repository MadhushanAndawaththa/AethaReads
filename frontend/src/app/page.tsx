import type { Metadata } from 'next';
import Link from 'next/link';
import { ContinueReading, StartButton } from '@/components/ContinueReading';
import { Cover } from '@/components/Cover';
import { RankingTabs, UpdateFeed } from '@/components/HomeLists';
import { StoryLanguages } from '@/components/Languages';
import { Empty, Facts, NovelCard, PoemCard, Rating, SectionHead } from '@/components/novels';
import { adultAllowed } from '@/lib/adult-server';
import { api } from '@/lib/api';
import { browseUrl } from '@/lib/browse';
import { isStoryLanguage, LOCALES } from '@/lib/i18n';
import { getI18n, storyLanguage } from '@/lib/i18n-server';
import { formatDay } from '@/lib/dates';
import { blurb, genreName, jsonLd, SITE_NAME, siteUrl, storyPath } from '@/lib/utils';

// Fewer than this look lost in a row of their own. They are among the newest works anyway.
const POEMS = 3;

export const metadata: Metadata = { alternates: { canonical: '/' } };

export default async function HomePage({ searchParams }: { searchParams: Promise<{ language?: string }> }) {
  const { t, locale } = await getI18n();
  const { language: asked } = await searchParams;
  const language = await storyLanguage(asked);
  const adult = await adultAllowed();

  const [featured, quick, poems, updates, ranking, challenges, genres] = await Promise.all([
    api.getNovels({ featured: true, language, adult, per_page: 6 }),
    api.getNovels({ type: 'prose', length: 'short', status: 'completed', language, adult, sort: 'popular', per_page: 12 }),
    api.getNovels({ type: 'poetry', language, adult, sort: 'newest', per_page: POEMS }),
    api.getUpdates({ language, adult, per_page: 10 }),
    api.getRankings({ period: 'weekly', language, adult, limit: 10 }),
    api.getChallenges(),
    api.getGenres(),
  ]);
  // Whoever was sent a link to one language gets it on the lists behind this page too.
  const linked = isStoryLanguage(asked) ? asked : undefined;

  // A different pick every day, without anyone having to change it. Where languages are mixed,
  // Tamil comes last: here only when there is nothing else.
  const mixed = language === 'all';
  const best = featured.data.length ? featured.data : ranking.data;
  const others = best.filter((novel) => novel.language !== 'ta');
  const picks = mixed && others.length ? others : best;
  const pick = picks[Math.floor(Date.now() / 86_400_000) % picks.length];

  const now = Date.now();
  const running = challenges.data.filter((c) => Date.parse(c.starts_at) <= now && now < Date.parse(c.ends_at));
  const challenge = running.find((c) => mixed || !c.language || c.language === language);

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd({
        '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, url: siteUrl(), inLanguage: LOCALES,
      }) }} />
    <div className="mx-auto max-w-6xl space-y-14 px-4 py-6 md:py-10">
      <div>
        <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <h1 className="max-w-xl font-display text-3xl font-extrabold leading-tight md:text-4xl">{t('tagline')}</h1>
          <StoryLanguages on={language} path="/" />
        </div>

        <ContinueReading />

        {pick ? (
          <section className="grid grid-cols-[7.5rem_1fr] gap-x-5 gap-y-4 rounded-lg bg-[var(--bg-secondary)] p-4 sm:grid-cols-[12rem_1fr] sm:p-6 md:grid-cols-[15rem_1fr] md:gap-x-9">
            <Link href={storyPath(pick)} tabIndex={-1} aria-hidden="true" className="sm:row-span-2">
              <Cover title={pick.title} author={pick.author} src={pick.cover_url} eager />
            </Link>
            <div className="min-w-0 self-end">
              {pick.featured && <p className="mb-1 text-sm font-semibold text-[var(--accent)]">{t('editorsPick')}</p>}
              <h2 className="font-display text-2xl font-extrabold leading-tight md:text-4xl">
                <Link href={storyPath(pick)} className="hover:text-[var(--accent)]">{pick.title}</Link>
              </h2>
              <p className="mb-2 mt-1 text-[var(--text-secondary)]">{pick.author}</p>
              <Facts novel={pick} t={t}><Rating value={pick.rating} /></Facts>
            </div>
            <div className="col-span-2 sm:col-span-1 sm:col-start-2">
              <p className={`line-clamp-4 max-w-prose leading-relaxed text-[var(--text-secondary)] md:text-lg ${pick.opening ? 'whitespace-pre-line' : ''}`}>{blurb(pick)}</p>
              {pick.chapter_count > 0 && <StartButton slug={pick.slug} className="mt-5 w-full sm:w-auto" />}
            </div>
          </section>
        ) : (
          <Empty title={`${t('emptyCatalogue')} ${t('beFirst')}`}><Link href="/write" className="btn-primary">{t('startWriting')}</Link></Empty>
        )}
      </div>

      {quick.data.length > 0 && (
        <section>
          <SectionHead title={t('quickReads')} href={browseUrl({ type: 'prose', length: 'short', status: 'completed', language: linked })} t={t} />
          <div className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pt-1 md:mx-0 md:grid md:grid-cols-6 md:overflow-visible md:px-0">
            {quick.data.slice(0, 12).map((novel) => (
              <div key={novel.id} className="w-32 shrink-0 snap-start md:w-auto"><NovelCard novel={novel} t={t} /></div>
            ))}
          </div>
        </section>
      )}

      {poems.data.length >= POEMS && (
        <section>
          <SectionHead title={t('types_poetry')} href={browseUrl({ type: 'poetry', language: linked })} t={t} />
          <div className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0">
            {poems.data.map((poem) => <div key={poem.id} className="w-72 shrink-0 snap-start md:w-auto"><PoemCard novel={poem} t={t} /></div>)}
          </div>
        </section>
      )}

      {challenge && (
        <Link href={`/challenges/${challenge.slug}`} className="group flex flex-col gap-4 rounded-lg bg-brand-700 p-6 text-white md:flex-row md:items-center md:justify-between md:p-8">
          <span>
            <span className="text-sm font-semibold text-gold-400">{t('challengeEnds', { date: formatDay(challenge.ends_at, locale) })}</span>
            <span className="block font-display text-3xl font-extrabold leading-tight">{challenge.title}</span>
            <span className="mt-1 line-clamp-2 block max-w-2xl text-brand-100">{challenge.description}</span>
          </span>
          <span className="shrink-0 self-start rounded-md bg-white px-5 py-2.5 font-semibold text-brand-700 group-hover:bg-brand-50 md:self-center">{t('challengeEnter')}</span>
        </Link>
      )}

      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section>
          <SectionHead title={t('recentUpdates')} href={browseUrl({ language: linked })} t={t} />
          <UpdateFeed key={language} initial={updates.data} language={language} />
        </section>
        <section>
          <SectionHead title={t('popularNow')} href={`/rankings${linked ? `?language=${linked}` : ''}`} t={t} />
          <RankingTabs key={language} initial={ranking.data} language={language} />
        </section>
      </div>

      <section>
        <SectionHead title={t('byGenre')} t={t} />
        <div className="flex flex-wrap gap-2">
          {genres.data.map((genre) => <Link key={genre.id} href={browseUrl({ genre: genre.slug, language: linked })} className="chip">{genreName(genre, locale)}</Link>)}
        </div>
      </section>

      <section className="border-t border-[var(--border-color)] pt-10">
        <h2 className="font-display text-3xl font-extrabold">{t('writeStripTitle')}</h2>
        <p className="mb-5 mt-2 max-w-xl leading-relaxed text-[var(--text-secondary)]">{t('writeStripBody')}</p>
        <Link href="/write" className="btn-primary">{t('startWriting')}</Link>
      </section>
    </div>
    </>
  );
}
