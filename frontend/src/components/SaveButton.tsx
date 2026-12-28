'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import type { ReadingList } from '@/lib/types';
import { useAccountPress } from './AccountPress';
import { useAuth } from './AuthProvider';
import { Dialog } from './Dialog';
import { Icon } from './Icon';
import { useI18n } from './I18nProvider';
import { useToast } from './Toast';

/** One tap keeps a story for later. Own lists stay out of the way until somebody wants them. */
export function SaveButton({ slug, className = 'btn-secondary' }: { slug: string; className?: string }) {
  const { user } = useAuth();
  const { t } = useI18n();
  const { toast } = useToast();
  const [lists, setLists] = useState<ReadingList[] | null>(null);
  const [choosing, setChoosing] = useState(false);
  const saved = !!lists?.some((list) => list.has);

  useEffect(() => {
    if (user) api.getMyLists(slug).then(({ data }) => setLists(data)).catch(() => {});
    else setLists(null);
  }, [user, slug]);

  const press = useAccountPress(`save:${slug}`, t('save'), async () => {
    try {
      const known = lists ?? (await api.getMyLists(slug)).data;
      if (known.some((list) => list.has)) {
        setLists(known);
        return setChoosing(true);
      }
      await api.setSaved('later', slug, true);
      setLists((await api.getMyLists(slug)).data);
      toast(t('savedToLater'), 'success', { label: t('chooseList'), onClick: () => setChoosing(true) });
    } catch (err) {
      toast(errorText(err, t), 'error');
    }
  });

  return (
    <>
      <button onClick={() => press()} aria-pressed={saved} className={`${className} ${saved ? '!text-[var(--accent)]' : ''}`}>
        <Icon name="bookmark" filled={saved} className="h-4 w-4" /> {t(saved ? 'saved' : 'save')}
      </button>
      {choosing && lists && <ListPicker slug={slug} lists={lists} onChange={setLists} onClose={() => setChoosing(false)} />}
    </>
  );
}

function ListPicker({ slug, lists, onChange, onClose }: { slug: string; lists: ReadingList[]; onChange: (lists: ReadingList[]) => void; onClose: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (change: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await change();
      onChange((await api.getMyLists(slug)).data);
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setBusy(false);
    }
  };

  // Making the list may work and the saving fail. The next try must not make a second one.
  const made = useRef<{ name: string; id: string } | null>(null);
  const create = (event: React.FormEvent) => {
    event.preventDefault();
    const wanted = name.trim();
    if (!wanted) return;
    run(async () => {
      if (made.current?.name !== wanted) made.current = { name: wanted, id: (await api.createList(wanted)).id };
      await api.setSaved(made.current.id, slug, true);
      made.current = null;
      setName('');
    });
  };

  return (
    <Dialog title={t('saveTo')} onClose={onClose}>
      <ul className="mb-3 max-h-[40dvh] overflow-y-auto">
        {lists.map((list) => (
          <li key={list.id}>
            <label className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2.5 hover:bg-[var(--bg-hover)]">
              <input type="checkbox" checked={list.has} disabled={busy} onChange={() => run(() => api.setSaved(list.id, slug, !list.has))} className="h-5 w-5 shrink-0 accent-brand-600" />
              <span className="min-w-0 flex-1 truncate">{list.name || t('readLater')}</span>
              <span className="text-sm tabular-nums text-[var(--text-muted)]">{list.count}</span>
            </label>
          </li>
        ))}
      </ul>
      <form onSubmit={create} className="mb-4 flex gap-2">
        <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder={t('newList')} aria-label={t('newList')} className="field" />
        <button disabled={busy || !name.trim()} className="btn-secondary shrink-0">{t('add')}</button>
      </form>
      {error && <p role="alert" className="mb-3 text-sm text-[var(--accent)]">{error}</p>}
      <button onClick={onClose} className="btn-primary w-full py-3">{t('done')}</button>
    </Dialog>
  );
}
