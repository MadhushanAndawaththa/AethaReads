import type { Metadata } from 'next';
import Link from 'next/link';
import { Empty } from '@/components/novels';
import { api } from '@/lib/api';
import { getI18n } from '@/lib/i18n-server';
import type { Challenge } from '@/lib/types';
import { formatDay } from '@/lib/dates';
import { getLanguageLabel } from '@/lib/utils';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('challenges'), description: t('challengesIntro'), alternates: { canonical: '/challenges' } };
}

function state(challenge: Challenge): 'challengeOpen' | 'challengeSoon' | 'challengeClosed' {
  if (Date.now() < Date.parse(challenge.starts_at)) return 'challengeSoon';
  return Date.now() < Date.parse(challenge.ends_at) ? 'challengeOpen' : 'challengeClosed';
}

export default async function ChallengesPage() {
  const { t, locale } = await getI18n();
  const { data } = await api.getChallenges();
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="font-display text-3xl font-extrabold">{t('challenges')}</h1>
      <p className="mb-8 mt-2 max-w-prose leading-relaxed text-[var(--text-secondary)]">{t('challengesIntro')}</p>
      {data.length === 0 && <Empty title={t('challengeNone')} />}
      <ul className="space-y-4">
        {data.map((challenge) => {
          const now = state(challenge);
          return (
            <li key={challenge.id}>
              <Link href={`/challenges/${challenge.slug}`} className="card block p-5 hover:border-[var(--accent)]">
                <span className={`text-sm font-semibold ${now === 'challengeOpen' ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}`}>
                  {t(now)} · {now === 'challengeSoon' ? t('challengeStarts', { date: formatDay(challenge.starts_at, locale) }) : now === 'challengeOpen' ? t('challengeEnds', { date: formatDay(challenge.ends_at, locale) }) : formatDay(challenge.ends_at, locale)}
                </span>
                <span className="mt-1 block font-display text-2xl font-bold">{challenge.title}</span>
                <span className="mt-1 line-clamp-2 block text-[var(--text-secondary)]">{challenge.description}</span>
                <span className="mt-3 block text-sm text-[var(--text-muted)]">
                  {[getLanguageLabel(challenge.language, t) || t('allLanguages'), challenge.min_words > 0 && t('challengeMinWords', { n: challenge.min_words }), t('challengeEntries', { n: challenge.entry_count })].filter(Boolean).join(' · ')}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
