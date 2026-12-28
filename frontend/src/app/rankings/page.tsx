import type { Metadata } from 'next';
import Link from 'next/link';
import { StoryLanguages } from '@/components/Languages';
import { Empty, RankedRow } from '@/components/novels';
import { adultAllowed } from '@/lib/adult-server';
import { api } from '@/lib/api';
import { isStoryLanguage, type MessageKey } from '@/lib/i18n';
import { getI18n, storyLanguage } from '@/lib/i18n-server';
import type { RankingPeriod } from '@/lib/types';

const PERIODS: [RankingPeriod, MessageKey][] = [['weekly', 'weekly'], ['rising', 'rising'], ['monthly', 'monthly'], ['all', 'allTime']];

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t('rankings'), alternates: { canonical: '/rankings' } };
}

export default async function RankingsPage({ searchParams }: { searchParams: Promise<{ period?: string; language?: string }> }) {
  const { t } = await getI18n();
  const params = await searchParams;
  const period = PERIODS.find(([name]) => name === params.period)?.[0] ?? 'weekly';
  const language = await storyLanguage(params.language);
  const { data } = await api.getRankings({ period, language, adult: await adultAllowed(), limit: 50 });
  const linked = isStoryLanguage(params.language) ? `&language=${params.language}` : '';

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="mb-4 font-display text-3xl font-extrabold">{t('rankings')}</h1>
      <div className="mb-4 empty:hidden"><StoryLanguages on={language} path={`/rankings?period=${period}`} /></div>
      <nav aria-label={t('rankings')} className="tabs">
        {PERIODS.map(([name, label]) => <Link key={name} href={`/rankings?period=${name}${linked}`} aria-current={name === period ? 'page' : undefined} className={`tab ${name === period ? 'tab-on' : ''}`}>{t(label)}</Link>)}
      </nav>
      {data.length ? <ol>{data.map((novel, i) => <RankedRow key={novel.id} novel={novel} rank={i + 1} t={t} />)}</ol> : <div className="mt-6"><Empty title={t('emptyCatalogue')} /></div>}
    </div>
  );
}
