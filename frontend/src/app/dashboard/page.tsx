'use client';

import Link from 'next/link';
import { Cover } from '@/components/Cover';
import { Icon } from '@/components/Icon';
import { useI18n } from '@/components/I18nProvider';
import { LoadFailed } from '@/components/LoadFailed';
import { Empty, Facts, StatusBadge } from '@/components/novels';
import { useLoad } from '@/components/useLoad';
import { api } from '@/lib/api';
import type { MessageKey } from '@/lib/i18n';
import { formatNumber, isOnePart } from '@/lib/utils';

export default function DashboardPage() {
  const { t } = useI18n();
  const { data: novels, error, reload } = useLoad('novels', async () => (await api.getMyNovels()).data ?? []);
  const { data: stats } = useLoad('stats', () => api.getAuthorStats());

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <h1 className="font-display text-3xl font-extrabold">{t('myStories')}</h1>
        {/* Where there is nothing yet, the button stands in the middle of the page. */}
        {novels?.length !== 0 && <Link href="/dashboard/novel/new" className="btn-primary text-sm"><Icon name="pen" className="h-4 w-4" /> {t('newStory')}</Link>}
      </div>

      {stats && stats.total_chapters > 0 && (
        <dl className="mb-8 flex flex-wrap gap-x-10 gap-y-4">
          {([[stats.total_views, 'views'], [stats.total_follows, 'followers']] as [number, MessageKey][]).map(([value, label]) => (
            <div key={label} className="flex flex-col-reverse">
              <dt className="text-sm text-[var(--text-muted)]">{t(label, { n: value })}</dt>
              <dd className="text-2xl font-bold tabular-nums">{formatNumber(value)}</dd>
            </div>
          ))}
        </dl>
      )}

      {!novels && (error ? <LoadFailed onRetry={reload} /> : <div className="h-40 animate-pulse rounded-lg bg-[var(--bg-secondary)]" />)}
      {novels?.length === 0 && <Empty title={t('noStories')}><Link href="/dashboard/novel/new" className="btn-primary">{t('newStory')}</Link></Empty>}
      <ul>
        {novels?.map((novel) => (
          <li key={novel.id} className="flex gap-4 border-b border-[var(--border-color)] py-4 sm:items-center">
            <Link href={`/dashboard/novel/${novel.id}`} className="w-16 shrink-0" tabIndex={-1} aria-hidden="true"><Cover title={novel.title} src={novel.cover_url} /></Link>
            <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-4">
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-lg font-semibold"><Link href={`/dashboard/novel/${novel.id}`} className="hover:text-[var(--accent)]">{novel.title}</Link></h2>
                {!isOnePart(novel) && <p className="my-1"><StatusBadge status={novel.chapter_count ? novel.status : 'draft'} t={t} /></p>}
                <Facts novel={novel} t={t}>{novel.chapter_count > 0 && <span>{t('viewsN', { n: formatNumber(novel.views) })}</span>}</Facts>
              </div>
              {novel.status !== 'completed' && <Link href={`/dashboard/novel/${novel.id}/chapter/new`} className="btn-secondary mt-3 text-sm sm:mt-0">{t('newChapter')}</Link>}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
