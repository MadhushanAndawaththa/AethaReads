'use client';

import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import type { Novel, WriterFound } from '@/lib/types';
import { extent, getLanguageLabel, storyPath } from '@/lib/utils';
import { Avatar } from './Avatar';
import { Cover } from './Cover';
import { Icon } from './Icon';
import { useI18n } from './I18nProvider';

const TYPING_MS = 300;
const MIN_LETTERS = 2;

export function SearchModal({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ novels: Novel[]; writers: WriterFound[]; none: string } | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const wanted = query.trim();
  const long = [...wanted].length >= MIN_LETTERS;

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    if (!long) return setFound(null);
    let active = true;
    const timer = setTimeout(() => {
      api.search(wanted)
        .then(({ data, writers }) => ({ novels: data || [], writers, none: t('searchNone', { q: wanted }) }), (err) => ({ novels: [], writers: [], none: errorText(err, t) }))
        .then((answer) => { if (active) setFound(answer); });
    }, TYPING_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [wanted, long, t]);

  // The results are there already. "Search" on the keyboard of a phone puts it away, so that
  // they can be seen, and a second press opens the first one.
  const onKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    const first = results.current?.querySelector('a');
    if (first) first.focus();
    else event.currentTarget.blur();
  };

  return (
    <dialog
      ref={ref} aria-label={t('search')} onClose={() => { if (!ref.current?.open) onClose(); }}
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
      className="mx-auto mb-auto mt-3 w-[calc(100%-1.5rem)] max-w-xl rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-0 text-[var(--text-primary)] shadow-2xl backdrop:bg-black/60 md:mt-20"
    >
      <div className="flex items-center gap-3 border-b border-[var(--border-color)] px-4 py-2">
        <Icon name="search" className="h-5 w-5 text-[var(--text-muted)]" />
        <input autoFocus type="text" inputMode="search" enterKeyHint="search" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={onKey} placeholder={t('searchPlaceholder')} aria-label={t('search')} maxLength={100} className="min-w-0 flex-1 bg-transparent py-2 outline-none placeholder:text-[var(--text-muted)]" />
        <button onClick={onClose} aria-label={t('close')} className="touch-compact -mr-2 p-2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"><Icon name="close" /></button>
      </div>
      <div ref={results} className="max-h-[60dvh] overflow-y-auto overscroll-contain p-2" aria-live="polite">
        {!found && <p className="px-4 py-8 text-center text-sm text-[var(--text-muted)]">{long ? '…' : t('searchHint')}</p>}
        {found && !found.novels.length && !found.writers.length && <p className="px-4 py-8 text-center text-[var(--text-muted)]">{found.none}</p>}
        {found?.writers.map((writer) => (
          <Link key={writer.username} href={`/user/${writer.username}`} onClick={onClose} className="flex items-center gap-3 rounded-md p-2 hover:bg-[var(--bg-hover)]">
            <Avatar name={writer.display_name || writer.username} src={writer.avatar_url} className="h-10 w-10" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{writer.display_name || writer.username}</span>
              <span className="block truncate text-sm text-[var(--text-secondary)]">@{writer.username} · {t('worksN', { n: writer.works })}</span>
            </span>
          </Link>
        ))}
        {found?.novels.map((novel) => (
          <Link key={novel.id} href={storyPath(novel)} onClick={onClose} className="flex items-center gap-3 rounded-md p-2 hover:bg-[var(--bg-hover)]">
            <Cover title={novel.title} src={novel.cover_url} className="w-10 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{novel.title}</span>
              <span className="block truncate text-sm text-[var(--text-secondary)]">{novel.author} · {getLanguageLabel(novel.language, t)} · {extent(novel, t)}</span>
            </span>
          </Link>
        ))}
      </div>
    </dialog>
  );
}
