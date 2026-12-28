'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { ChapterReadResponse, Novel } from '@/lib/types';
import { useAuth } from './AuthProvider';
import { Avatar } from './Avatar';
import { FollowButton, FollowWriterButton } from './FollowButton';
import { Icon } from './Icon';
import { useI18n } from './I18nProvider';
import { Suggestions } from './novels';
import { MyRating } from './Stars';

// Without URL.canParse(): phones a few years old do not have it.
function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** The writer's own page for tips. The address was checked when it was saved. */
export function SupportLink({ url = '' }: { url?: string }) {
  const { t } = useI18n();
  const host = hostOf(url);
  if (!host) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <a href={url} target="_blank" rel="noopener noreferrer nofollow ugc" className="btn-secondary"><Icon name="heart" className="h-4 w-4" /> {t('supportWriter')}</a>
      <span className="text-sm text-[var(--text-muted)]">{t('supportNote', { host })}</span>
    </p>
  );
}

// This part of the page, for coming back to it after signing in.
const PLACE = '#end';

/** Who wrote this. After a good story, people look for more by the same writer. */
function Writer({ data }: { data: ChapterReadResponse }) {
  const { t } = useI18n();
  const { author, author_username: username, author_avatar: avatar, author_bio: bio, author_others: others } = data;
  if (!username) return null;
  return (
    <section className="card flex gap-4 p-4">
      <Avatar name={author} src={avatar} className="h-14 w-14 font-display text-2xl" />
      <div className="min-w-0 flex-1">
        <p className="text-sm text-[var(--text-muted)]">{t('writtenBy')}</p>
        <h2 className="text-lg font-bold leading-snug"><Link href={`/user/${username}`} className="hover:text-[var(--accent)]">{author}</Link></h2>
        {bio && <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-[var(--text-secondary)]">{bio}</p>}
        <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <FollowWriterButton username={username} name={author} hash={PLACE} className="btn-secondary text-sm" />
          {others > 0 && <Link href={`/user/${username}`} className="link py-1 text-sm">{t('moreBy', { name: author })} ({others})</Link>}
        </p>
      </div>
    </section>
  );
}

/**
 * What follows the last chapter: a rating or the next notice, the writer, a tip, and something
 * else to read. Nobody gives a poem stars, and writers neither rate nor follow themselves.
 */
export function EndOfStory({ data }: { data: ChapterReadResponse }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const { novel_slug: slug, novel_status: status, author_username: username } = data;
  const mine = !!user && user.username === username;
  const [similar, setSimilar] = useState<Novel[]>([]);
  const completed = status === 'completed';
  const poem = data.one_part && data.novel_type === 'poetry';

  useEffect(() => { api.getSimilar(slug).then((res) => setSimilar(res.data)).catch(() => {}); }, [slug]);

  return (
    <div id="end" className="mt-10 scroll-mt-20 space-y-8 border-t border-[var(--border-color)] pt-8 empty:hidden">
      {poem || mine ? null : completed ? (
        <section>
          <p className="text-[var(--text-secondary)]">{t('storyFinished')}</p>
          <h2 className="section-title mb-1">{t('howWasIt')}</h2>
          <MyRating slug={slug} authorUsername={username} hash={PLACE} finished />
        </section>
      ) : (
        <section>
          <h2 className="section-title">{t('endOfStory')}</h2>
          <p className="mb-4 mt-1 text-[var(--text-secondary)]">{t('endOfStoryFollow')}</p>
          <FollowButton slug={slug} hash={PLACE} className="btn-primary" />
        </section>
      )}
      {completed && !mine && <Writer data={data} />}
      <SupportLink url={data.support_url} />
      {similar.length > 0 && (
        <section>
          <h2 className="section-title mb-4">{t('readNext')}</h2>
          <Suggestions novels={similar} t={t} />
        </section>
      )}
    </div>
  );
}
