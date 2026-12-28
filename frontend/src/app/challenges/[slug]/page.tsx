import type { Metadata } from 'next';
import { ChallengeEntry } from '@/components/ChallengeEntry';
import { Empty, NovelRow } from '@/components/novels';
import { getI18n } from '@/lib/i18n-server';
import { loadChallenge } from '@/lib/load';
import { formatDay } from '@/lib/dates';
import { getLanguageLabel, placeName } from '@/lib/utils';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const { challenge } = await loadChallenge(slug);
  return { title: challenge.title, description: challenge.description.slice(0, 160), alternates: { canonical: `/challenges/${slug}` } };
}

export default async function ChallengePage({ params }: Props) {
  const { t, locale } = await getI18n();
  const { slug } = await params;
  const { challenge, entries } = await loadChallenge(slug);
  const winners = entries.filter((entry) => entry.place);
  const others = entries.filter((entry) => !entry.place);
  const open = Date.parse(challenge.starts_at) <= Date.now() && Date.now() < Date.parse(challenge.ends_at);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="font-display text-4xl font-extrabold leading-tight">{challenge.title}</h1>
      <p className="mt-2 text-sm text-[var(--text-muted)]">
        {[t('challengeStarts', { date: formatDay(challenge.starts_at, locale) }), t('challengeEnds', { date: formatDay(challenge.ends_at, locale) }),
          getLanguageLabel(challenge.language, t) || t('allLanguages'), challenge.min_words > 0 && t('challengeMinWords', { n: challenge.min_words })].filter(Boolean).join(' · ')}
      </p>
      <p className="my-6 max-w-prose whitespace-pre-line text-lg leading-relaxed text-[var(--text-secondary)]">{challenge.description}</p>
      {open ? <ChallengeEntry challenge={challenge} /> : <p className="font-semibold text-[var(--text-muted)]">{t(Date.now() < Date.parse(challenge.starts_at) ? 'challengeSoon' : 'challengeClosed')}</p>}
      {winners.length > 0 && (
        <section className="mt-12">
          <h2 className="section-title mb-4">{t('winners')}</h2>
          {winners.map((novel) => (
            <div key={novel.id} className="mt-4">
              <p className="font-semibold text-[var(--rating)]">★ {placeName(novel.place ?? 0, t)}</p>
              <NovelRow novel={novel} t={t} />
            </div>
          ))}
        </section>
      )}
      {/* When every entry won something, there is nothing left to list. */}
      {(others.length > 0 || !winners.length) && <h2 className="section-title mb-4 mt-12">{t('challengeEntries', { n: entries.length })}</h2>}
      {entries.length === 0 && <Empty title={t('challengeNoEntries')} />}
      {others.map((novel) => <NovelRow key={novel.id} novel={novel} t={t} />)}
    </div>
  );
}
