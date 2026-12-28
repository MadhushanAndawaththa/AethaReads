'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import type { Correction } from '@/lib/types';
import { formatDate } from '@/lib/dates';
import { errorText } from '@/lib/errors';
import { useI18n } from './I18nProvider';
import { LoadFailed } from './LoadFailed';
import { Empty } from './novels';
import { useToast } from './Toast';
import { useLoad } from './useLoad';

/** Mistakes that readers pointed out. One tap changes the chapter; nobody else sees them. */
export function Corrections({ novelId, piece, onChange }: { novelId: string; piece: boolean; onChange: (left: number) => void }) {
  const { t, locale } = useI18n();
  const { toast } = useToast();
  const { data: items, error, reload, change } = useLoad(novelId, async () => (await api.getCorrections(novelId)).data ?? []);
  const [byHand, setByHand] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const resolve = async (item: Correction, action: 'apply' | 'done' | 'decline') => {
    setBusy(true);
    try {
      await api.resolveCorrection(item.id, action);
      const left = (items ?? []).filter((other) => other.id !== item.id);
      change(() => left);
      onChange(left.length);
      if (action !== 'decline') toast(t('saved'), 'success');
    } catch (err) {
      // The words were changed since, or stand there more than once.
      if (err instanceof ApiError && err.status === 409) setByHand((ids) => [...ids, item.id]);
      else toast(errorText(err, t), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!items) return error ? <LoadFailed onRetry={reload} /> : <div className="h-40 animate-pulse rounded-lg bg-[var(--bg-secondary)]" />;
  if (!items.length) return <Empty title={t('correctionsDone')} />;
  return (
    <ul className="space-y-4">
      {items.map((item) => (
        <li key={item.id} className="card p-4">
          <p className="mb-2 text-sm text-[var(--text-muted)]">{!piece && `${t('chapterN', { n: item.chapter_number })}: `}{item.chapter_title} · {item.reader} · {formatDate(item.created_at, locale)}</p>
          <p className="font-reading text-lg leading-relaxed">
            <span className="text-[var(--text-muted)]">{item.text_before && '…'}{item.text_before}</span>
            <del className="bg-red-500/15 decoration-[var(--accent)]">{item.original}</del>{' '}
            <ins className="bg-emerald-600/15 font-semibold no-underline">{item.suggestion}</ins>
            <span className="text-[var(--text-muted)]">{item.text_after}{item.text_after && '…'}</span>
          </p>
          {byHand.includes(item.id) && <p role="status" className="mt-3 text-sm">{t('correctionMoved')}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {byHand.includes(item.id) ? (
              <>
                <Link href={`/dashboard/chapter/${item.chapter_id}/edit`} className="btn-primary text-sm">{t(piece ? 'edit' : 'editChapter')}</Link>
                <button disabled={busy} onClick={() => resolve(item, 'done')} className="btn-secondary text-sm">{t('done')}</button>
              </>
            ) : <button disabled={busy} onClick={() => resolve(item, 'apply')} className="btn-primary text-sm">{t('correctionUse')}</button>}
            <button disabled={busy} onClick={() => resolve(item, 'decline')} className="btn-secondary text-sm">{t('correctionSkip')}</button>
          </div>
        </li>
      ))}
    </ul>
  );
}
