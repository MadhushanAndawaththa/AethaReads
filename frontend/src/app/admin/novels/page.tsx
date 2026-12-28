'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useAdminList } from '@/components/AdminSearch';
import { useI18n } from '@/components/I18nProvider';
import { ReasonDialog, TAKE_DOWN_NOTE } from '@/components/Reasons';
import { api } from '@/lib/api';
import type { Novel } from '@/lib/types';
import { formatNumber, getLanguageLabel, reasonText } from '@/lib/utils';

export default function AdminNovelsPage() {
  const { rows, act, search } = useAdminList(api.getAdminNovels);
  const { t } = useI18n();
  const [taking, setTaking] = useState<Novel | null>(null);
  return (
    <>
      <h1 className="mb-1 font-display text-3xl font-extrabold">Stories</h1>
      <p className="mb-4 text-sm text-[var(--text-muted)]">Featured stories take turns at the top of the home page, one each day.</p>
      {search('Title or author')}
      <ul className="border-t border-[var(--border-color)]">
        {rows?.map((novel) => (
          <li key={novel.id} className="flex flex-col gap-2 border-b border-[var(--border-color)] py-3 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <Link href={`/novel/${novel.slug}`} className="block truncate font-semibold hover:text-[var(--accent)]">{novel.title}</Link>
              <p className="text-sm text-[var(--text-muted)]">
                {novel.author} · {getLanguageLabel(novel.language)} · {novel.chapter_count} {novel.chapter_count === 1 ? 'chapter' : 'chapters'} · {formatNumber(novel.views)} views
                {novel.hidden && <strong className="text-[var(--accent)]"> · Taken down{novel.hidden_reason && `: ${reasonText(novel.hidden_reason, t)}`}</strong>}
              </p>
            </div>
            <div className="flex gap-2">
              <button onClick={() => act(() => api.setNovelFeatured(novel.id, !novel.featured), novel.featured ? 'No longer featured' : 'Featured')} aria-pressed={novel.featured} className={`btn-secondary px-3 py-1.5 text-sm ${novel.featured ? '!text-[var(--rating)]' : ''}`}>{novel.featured ? '★ Featured' : 'Feature'}</button>
              <button onClick={() => (novel.hidden ? act(() => api.setNovelHidden(novel.id, false), 'Story restored') : setTaking(novel))} className="btn-secondary px-3 py-1.5 text-sm">{novel.hidden ? 'Restore' : 'Take down'}</button>
            </div>
          </li>
        ))}
      </ul>
      {rows?.length === 0 && <p className="py-8 text-[var(--text-muted)]">No stories found.</p>}
      {taking && (
        <ReasonDialog title={`Take down “${taking.title}”?`} note={TAKE_DOWN_NOTE} button="Take down" onClose={() => setTaking(null)} onChoose={(reason) => {
          act(() => api.setNovelHidden(taking.id, true, reason), 'Story taken down');
          setTaking(null);
        }} />
      )}
    </>
  );
}
