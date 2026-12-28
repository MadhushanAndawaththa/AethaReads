import type { Metadata } from 'next';
import Link from 'next/link';
import { AdultHidden } from '@/components/AdultGate';
import { Avatar } from '@/components/Avatar';
import { Cover } from '@/components/Cover';
import { SupportLink } from '@/components/EndOfStory';
import { FollowWriterButton } from '@/components/FollowButton';
import { Icon } from '@/components/Icon';
import { IfMine } from '@/components/IfMine';
import { Awards, Empty, ListCard, PoemCard, WorkRow } from '@/components/novels';
import { ReportButton } from '@/components/ReportButton';
import { ShareButton } from '@/components/ShareButton';
import { Stars } from '@/components/Stars';
import { formatDate, formatMonth } from '@/lib/dates';
import { getI18n } from '@/lib/i18n-server';
import { loadProfile } from '@/lib/load';
import { NOVEL_TYPES } from '@/lib/types';
import { formatNumber, SITE_NAME, socialName } from '@/lib/utils';

type Props = { params: Promise<{ username: string }>; searchParams: Promise<{ sort?: string }> };

/** Fewer works than this fit on two screens of a phone, where nobody needs help to find one. */
const MANY = 6;

const isWebLink = (url: unknown): url is string => typeof url === 'string' && /^https?:\/\//i.test(url);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { user, novels, hidden_adult: hidden } = await loadProfile((await params).username);
  return {
    title: user.display_name || user.username,
    description: user.bio?.slice(0, 160) || novels.slice(0, 3).map((novel) => novel.title).join(' · ') || undefined,
    alternates: { canonical: `/user/${user.username}` },
    // Writers want to be found. Whoever only reads did not ask for that.
    robots: novels.length || hidden ? undefined : { index: false },
    openGraph: { type: 'profile', images: [user.avatar_url || '/og.png'] },
    twitter: { card: user.avatar_url ? 'summary' : 'summary_large_image' },
  };
}

export default async function UserPage({ params, searchParams }: Props) {
  const { t, locale } = await getI18n();
  const { user, novels, hidden_adult: hidden, lists, awards, reviews } = await loadProfile((await params).username);
  const popular = (await searchParams).sort === 'popular';
  const name = user.display_name || user.username;
  const path = `/user/${user.username}`;
  const profile = user.author_profile;
  const publishes = novels.length > 0 || hidden > 0;

  // The site sends the newest first.
  const sorted = popular ? [...novels].sort((a, b) => b.views - a.views) : novels;
  const works = NOVEL_TYPES.map((type) => ({ type, list: sorted.filter((novel) => novel.novel_type === type) })).filter(({ list }) => list.length > 0);
  const sections: { id: string; label: string; count?: number }[] = [
    ...works.map(({ type, list }) => ({ id: type, label: t(`types_${type}`), count: list.length })),
    ...(lists.length ? [{ id: 'lists', label: t('readingLists'), count: lists.length }] : []),
    ...(reviews.length ? [{ id: 'reviews', label: t('reviews') }] : []), // the latest ones, so there is nothing to count
  ];
  const heading = (id: string) => {
    const { label, count } = sections.find((section) => section.id === id)!;
    return <h2 className="section-title mb-3">{label} <span className="text-lg font-normal text-[var(--text-muted)]">{count}</span></h2>;
  };

  let social: [string, string][] = [];
  try {
    social = Object.entries(JSON.parse(profile?.social_links || '{}')).filter((entry): entry is [string, string] => isWebLink(entry[1]));
  } catch {}
  if (isWebLink(profile?.website_url)) social.unshift([new URL(profile.website_url).hostname, profile.website_url]);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <header className="mb-10 grid grid-cols-[auto_1fr] gap-x-4 gap-y-4 sm:gap-x-6">
        <Avatar name={name} src={user.avatar_url} className="h-20 w-20 font-display text-4xl sm:row-span-2 sm:h-28 sm:w-28 sm:text-6xl" />
        <div className="self-center">
          <h1 className="font-display text-3xl font-extrabold leading-tight">{name}</h1>
          <p className="facts mt-1 text-sm text-[var(--text-muted)]">
            <span>@{user.username}</span>
            {profile && publishes && <span>{t('followersN', { n: formatNumber(profile.total_followers) })}</span>}
            {profile && publishes && <span>{t('viewsN', { n: formatNumber(profile.total_views) })}</span>}
            <span>{t('since', { site: SITE_NAME, date: formatMonth(user.created_at, locale) })}</span>
          </p>
        </div>
        <div className="col-span-2 space-y-4 sm:col-span-1 sm:col-start-2">
          {user.bio && <p className="max-w-prose whitespace-pre-line leading-relaxed text-[var(--text-secondary)]">{user.bio}</p>}
          <Awards awards={awards} t={t} />
          {social.length > 0 && (
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {social.map(([label, url]) => <a key={label} href={url} target="_blank" rel="noopener noreferrer nofollow ugc" className="link">{socialName(label)}</a>)}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <IfMine username={user.username} others={(
              <>
                {publishes && <FollowWriterButton username={user.username} name={name} className="btn-primary" />}
                <ShareButton path={path} title={name} />
                <ReportButton targetType="user" targetId={user.id} className="px-2 py-2 text-sm text-[var(--text-muted)] hover:text-[var(--accent)]" />
              </>
            )}>
              <Link href="/settings#profile" className="btn-secondary"><Icon name="pen" className="h-4 w-4" /> {t('editProfile')}</Link>
              <ShareButton path={path} title={name} />
              <p className="mt-1 basis-full text-sm text-[var(--text-muted)]">{t('seenByOthers')}</p>
            </IfMine>
          </div>
          {publishes && <SupportLink url={profile?.support_url} />}
        </div>
      </header>

      {novels.length >= MANY && (
        <div className="mb-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-sm">
          {sections.length > 1 && (
            <nav aria-label={t('worksN', { n: novels.length })} className="flex flex-wrap gap-2">
              {sections.map(({ id, label, count }) => <a key={id} href={`#${id}`} className="chip">{label} {count}</a>)}
            </nav>
          )}
          <nav aria-label={t('sort')} className="flex gap-4">
            {([['sortNewest', path, !popular], ['sortPopular', `${path}?sort=popular`, popular]] as const).map(([label, href, on]) => (
              <Link key={label} href={href} scroll={false} aria-current={on ? 'true' : undefined} className={`py-1 ${on ? 'font-semibold' : 'link'}`}>{t(label)}</Link>
            ))}
          </nav>
        </div>
      )}

      <div className="space-y-12">
        {works.map(({ type, list }) => (
          <section key={type} id={type} className="scroll-mt-20">
            {heading(type)}
            {type === 'poetry'
              ? <div className="grid gap-4 sm:grid-cols-2">{list.map((novel) => <PoemCard key={novel.id} novel={novel} t={t} byline={false} />)}</div>
              : <ul className="border-t border-[var(--border-color)]">{list.map((novel) => <WorkRow key={novel.id} novel={novel} t={t} />)}</ul>}
          </section>
        ))}
        <AdultHidden count={hidden} />

        {lists.length > 0 && (
          <section id="lists" className="scroll-mt-20">
            {heading('lists')}
            <ul className="grid gap-3 sm:grid-cols-2">{lists.map((list) => <li key={list.id}><ListCard list={list} t={t} /></li>)}</ul>
          </section>
        )}

        {reviews.length > 0 && (
          <section id="reviews" className="scroll-mt-20">
            {heading('reviews')}
            <ul className="border-t border-[var(--border-color)]">
              {reviews.map((review) => (
                <li key={review.id} className="flex gap-4 border-b border-[var(--border-color)] py-4">
                  <Link href={`/novel/${review.novel_slug}`} className="w-12 shrink-0" tabIndex={-1} aria-hidden="true"><Cover title={review.novel_title} src={review.novel_cover_url} /></Link>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold leading-snug"><Link href={`/novel/${review.novel_slug}`} className="hover:text-[var(--accent)]">{review.novel_title}</Link></h3>
                    <p className="flex flex-wrap items-center gap-x-3 text-sm text-[var(--text-muted)]">
                      <Stars value={review.overall_rating} /> <span className="truncate">{review.novel_author}</span> <time dateTime={review.created_at}>{formatDate(review.created_at, locale)}</time>
                    </p>
                    <p className="mt-1.5 line-clamp-6 whitespace-pre-line break-words leading-relaxed text-[var(--text-secondary)]">{review.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {!publishes && sections.length === 0 && (
        <IfMine username={user.username} others={<Empty title={t('emptyCatalogue')} />}>
          <Empty title={t('emptyProfile')}><Link href="/browse" className="btn-primary">{t('findStory')}</Link></Empty>
        </IfMine>
      )}
    </div>
  );
}
