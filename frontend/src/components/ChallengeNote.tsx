'use client';

import Link from 'next/link';
import { formatDay } from '@/lib/dates';
import type { Challenge } from '@/lib/types';
import { useI18n } from './I18nProvider';

/** Above a text that is written for a challenge: which one, and what it asks for. */
export function ChallengeNote({ challenge }: { challenge: Challenge }) {
  const { t, locale } = useI18n();
  const { slug, title, min_words: words, ends_at: end } = challenge;
  return (
    <p className="mb-5 rounded-md bg-[var(--bg-secondary)] px-4 py-3 text-sm leading-relaxed">
      <Link href={`/challenges/${slug}`} className="link">{t('forChallenge', { title })}</Link>
      <span className="text-[var(--text-secondary)]">{words > 0 && ` · ${t('challengeMinWords', { n: words })}`} · {t(Date.parse(end) > Date.now() ? 'challengeEnds' : 'challengeClosed', { date: formatDay(end, locale) })}</span>
    </p>
  );
}
