'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import type { NovelUpdate, RankedNovel, RankingPeriod } from '@/lib/types';
import { useI18n } from './I18nProvider';
import { LoadFailed } from './LoadFailed';
import { Empty, RankedRow, UpdateRow } from './novels';

const PER_PAGE = 10;

export function UpdateFeed({ initial, language }: { initial: NovelUpdate[]; language?: string }) {
  const { t, locale } = useI18n();
  const [items, setItems] = useState(initial);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(initial.length === PER_PAGE);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.getUpdates({ language, page: page + 1, per_page: PER_PAGE });
      setItems((shown) => [...shown, ...data.filter((novel) => !shown.some((old) => old.id === novel.id))]);
      setPage(page + 1);
      setMore(data.length === PER_PAGE);
    } catch {
      // The button stays, so the reader can try again.
    } finally {
      setLoading(false);
    }
  };

  if (!items.length) return <Empty title={t('emptyCatalogue')} />;
  return (
    <>
      <ul className="border-t border-[var(--border-color)]">{items.map((novel) => <UpdateRow key={novel.id} novel={novel} t={t} locale={locale} />)}</ul>
      {more && <button onClick={load} disabled={loading} className="btn-secondary mt-4 w-full text-sm">{t('loadMore')}</button>}
    </>
  );
}

export function RankingTabs({ initial, language }: { initial: RankedNovel[]; language?: string }) {
  const { t } = useI18n();
  const [period, setPeriod] = useState<RankingPeriod>('weekly');
  const [lists, setLists] = useState<Partial<Record<RankingPeriod, RankedNovel[]>>>({ weekly: initial });
  const [failed, setFailed] = useState(false);

  const choose = (next: RankingPeriod) => {
    setPeriod(next);
    setFailed(false);
    if (lists[next]) return;
    api.getRankings({ period: next, language, limit: 10 })
      .then(({ data }) => setLists((known) => ({ ...known, [next]: data })))
      .catch(() => setFailed(true));
  };

  const list = lists[period];
  return (
    <>
      <div className="tabs">
        {(['weekly', 'rising'] as const).map((name) => (
          <button key={name} aria-pressed={period === name} onClick={() => choose(name)} className={`tab ${period === name ? 'tab-on' : ''}`}>{t(name)}</button>
        ))}
      </div>
      {!list && failed && <LoadFailed onRetry={() => choose(period)} />}
      {list?.length === 0
        ? <p className="py-8 text-center text-sm text-[var(--text-muted)]">{t('emptyCatalogue')}</p>
        : <ol className={list || failed ? '' : 'min-h-64'}>{list?.map((novel, i) => <RankedRow key={novel.id} novel={novel} rank={i + 1} t={t} />)}</ol>}
    </>
  );
}
