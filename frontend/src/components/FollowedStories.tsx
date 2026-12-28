'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { api } from '@/lib/api';
import { Avatar } from './Avatar';
import type { ReadingEntry } from './ContinueReading';
import { useI18n } from './I18nProvider';
import { LoadFailed } from './LoadFailed';
import { Empty, NovelRow } from './novels';
import { useLoad } from './useLoad';

/** The writers and stories somebody hears news about. */
export function FollowedStories({ find, read }: { find: ReactNode; read: ReadingEntry[] | null }) {
  const { t } = useI18n();
  const { data, error, reload } = useLoad('followed', async () => {
    const [novels, writers] = await Promise.all([api.getFollowedNovels(), api.getFollowedAuthors()]);
    return { novels: novels.data ?? [], writers: writers.data ?? [] };
  });

  if (!data) return error ? <LoadFailed onRetry={reload} /> : null;
  const { novels, writers } = data;
  if (!novels.length && !writers.length) return <Empty title={t('followingEmpty')}>{find}</Empty>;
  return (
    <>
      {writers.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-3 text-sm font-semibold text-[var(--text-muted)]">{t('writersFollowed')}</h2>
          <ul className="flex flex-wrap gap-2">
            {writers.map((writer) => (
              <li key={writer.username}>
                <Link href={`/user/${writer.username}`} className="flex items-center gap-2 rounded-full border border-[var(--border-color)] py-1 pl-1 pr-4 text-sm font-semibold hover:border-[var(--accent)]">
                  <Avatar name={writer.display_name || writer.username} src={writer.avatar_url} className="h-8 w-8 text-sm" /> {writer.display_name || writer.username}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {novels.length > 0 && <div className="border-t border-[var(--border-color)]">{novels.map((novel) => <NovelRow key={novel.id} novel={novel} t={t} place={read?.find(({ slug }) => slug === novel.slug)} />)}</div>}
    </>
  );
}
