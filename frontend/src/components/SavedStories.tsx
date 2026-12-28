'use client';

import { useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import type { Novel } from '@/lib/types';
import { useConfirm } from './ConfirmDialog';
import type { ReadingEntry } from './ContinueReading';
import { Icon } from './Icon';
import { useI18n } from './I18nProvider';
import { LoadFailed } from './LoadFailed';
import { Empty, NovelRow } from './novels';
import { ShareButton } from './ShareButton';
import { useToast } from './Toast';
import { useLoad } from './useLoad';

/** "Read later", and the lists a reader made. New lists are made where a story is saved. */
export function SavedStories({ find, read }: { find: ReactNode; read: ReadingEntry[] | null }) {
  const { t } = useI18n();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [open, setOpen] = useState('later');
  const { data: lists, error: noLists, reload: reloadLists } = useLoad('lists', async () => (await api.getMyLists()).data);
  const { data: page, error: noPage, reload, change } = useLoad(open, () => api.getMyList(open));

  const failed = (err: unknown) => toast(errorText(err, t), 'error');

  const setSaved = async (novel: Novel, saved: boolean) => {
    try {
      await api.setSaved(open, novel.slug, saved);
      if (saved) return void Promise.all([reload(), reloadLists()]);
      change((shown) => ({ ...shown, novels: shown.novels.filter((other) => other.id !== novel.id) }));
      reloadLists();
      toast(t('removedFromLibrary'), 'success', { label: t('undo'), onClick: () => setSaved(novel, true) });
    } catch (err) {
      failed(err);
    }
  };

  const share = async (isPublic: boolean) => {
    if (!page) return;
    try {
      await api.updateList(page.id, page.name, isPublic);
      change((shown) => ({ ...shown, is_public: isPublic }));
    } catch (err) {
      failed(err);
    }
  };

  const remove = async () => {
    if (!page || !(await confirm({ message: t('deleteListAsk', { name: page.name }), confirmLabel: t('delete'), danger: true }))) return;
    try {
      await api.deleteList(page.id);
      setOpen('later');
      reloadLists();
    } catch (err) {
      failed(err);
    }
  };

  if (!lists) return noLists ? <LoadFailed onRetry={reloadLists} /> : null;
  return (
    <>
      {lists.length > 1 && (
        <div className="no-scrollbar mb-4 flex gap-2 overflow-x-auto">
          {lists.map(({ id, name, count }) => {
            const key = name ? id : 'later';
            return <button key={key} aria-pressed={open === key} onClick={() => setOpen(key)} className={`chip whitespace-nowrap ${open === key ? 'chip-on' : ''}`}>{name || t('readLater')} ({count})</button>;
          })}
        </div>
      )}
      {page && page.name && (
        <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-[var(--bg-secondary)] px-4 py-2 text-sm">
          <span className="text-[var(--text-secondary)]">{t(page.is_public ? 'listPublic' : 'listPrivate')}</span>
          {page.is_public && <ShareButton path={`/list/${page.id}`} title={page.name} />}
          <button onClick={() => share(!page.is_public)} className="link">{t(page.is_public ? 'makePrivate' : 'makePublic')}</button>
          <button onClick={remove} className="text-[var(--text-muted)] hover:text-[var(--accent)]">{t('delete')}</button>
        </div>
      )}
      {!page && !!noPage && <LoadFailed onRetry={reload} />}
      {page && (page.novels.length === 0
        ? <Empty title={t('savedEmpty')}>{find}</Empty>
        : (
          <ul className="border-t border-[var(--border-color)]">
            {page.novels.map((novel) => (
              <li key={novel.id} className="relative">
                <NovelRow novel={novel} t={t} place={read?.find(({ slug }) => slug === novel.slug)} />
                <button onClick={() => setSaved(novel, false)} aria-label={t('removeFromLibrary', { title: novel.title })} className="absolute right-0 top-2 flex min-w-[44px] items-center justify-center p-3 text-[var(--text-muted)] hover:text-[var(--accent)]"><Icon name="close" className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        ))}
    </>
  );
}
