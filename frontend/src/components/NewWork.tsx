'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { NOVEL_TYPES, type NovelType } from '@/lib/types';
import { newId } from '@/lib/utils';
import { useAuth } from './AuthProvider';
import { useI18n } from './I18nProvider';
import { NovelForm } from './NovelForm';
import { PieceEditor } from './PieceEditor';

/** First the question what somebody is writing, then a page that asks only what this needs. */
export function NewWork({ type }: { type?: NovelType }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const router = useRouter();
  const [id] = useState(newId);
  if (!user) return null;

  const heading = 'font-display text-3xl font-extrabold';
  if (!type) {
    return (
      <>
        <h1 className={`${heading} mb-6`}>{t('whatToWrite')}</h1>
        <ul className="grid gap-4 sm:grid-cols-3">
          {NOVEL_TYPES.map((name) => (
            <li key={name}>
              <Link href={`/dashboard/novel/new?type=${name}`} className="card group block h-full p-5 hover:border-[var(--accent)]">
                <h2 className="font-display text-2xl font-bold leading-tight group-hover:text-[var(--accent)]">{t(`type_${name}`)}</h2>
                <p className="mt-1.5 leading-relaxed text-[var(--text-secondary)]">{t(`about_${name}`)}</p>
              </Link>
            </li>
          ))}
        </ul>
      </>
    );
  }

  return (
    <>
      <h1 className={heading}>{t(`type_${type}`)}</h1>
      {/* Said before anybody starts, not after the text is there. */}
      <p className="mb-6 mt-1 text-sm text-[var(--text-muted)]">{t('ownWork')} <Link href="/copyright" className="link">{t('copyright')}</Link></p>
      {type === 'web_novel' ? (
        <NovelForm author={user.display_name || user.username} submitLabel={t('createStory')} onSubmit={async (values) => {
          const novel = await api.createNovel({ id, ...values });
          // Straight to the blank page: a novel without a chapter helps nobody.
          router.push(`/dashboard/novel/${novel.id}/chapter/new`);
        }} />
      ) : <div className="max-w-3xl"><PieceEditor key={type} type={type} user={user} /></div>}
    </>
  );
}
