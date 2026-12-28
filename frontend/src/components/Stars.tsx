'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { readLocalProgress } from '@/lib/localProgress';
import type { Review } from '@/lib/types';
import { useAccountPress } from './AccountPress';
import { useAuth } from './AuthProvider';
import { useI18n } from './I18nProvider';
import { useToast } from './Toast';

/** Shows a rating, for reading only. */
export function Stars({ value }: { value: number }) {
  const { t } = useI18n();
  return (
    <span role="img" aria-label={t('starsN', { n: value })} className="whitespace-nowrap leading-none text-[var(--rating)]">
      {'★'.repeat(Math.round(value))}<span className="opacity-30">{'★'.repeat(5 - Math.round(value))}</span>
    </span>
  );
}

interface Props {
  slug: string;
  authorUsername?: string;
  /** Where on the page the stars are. */
  hash: string;
  /** Set where the reader has just finished the story, so nothing needs to be checked. */
  finished?: boolean;
  onSaved?: () => void;
}

/** One tap rates the story and is saved at once. Words are optional and come afterwards. */
export function MyRating({ slug, authorUsername, hash, finished = false, onSaved }: Props) {
  const { t } = useI18n();
  const { user, loading } = useAuth();
  const { toast } = useToast();
  const [review, setReview] = useState<Review | null>(null);
  const [hasRead, setHasRead] = useState<boolean | null>(finished || null);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) {
      setReview(null);
      setBody('');
      setHasRead(finished || readLocalProgress().some((story) => story.slug === slug));
      return;
    }
    api.getMyReview(slug).then(({ review: mine, has_read: read }) => {
      // Stars that were just given are newer than this answer.
      setReview((given) => given ?? mine);
      setBody((words) => words || (mine?.body ?? ''));
      setHasRead(finished || read || !!mine);
    }).catch(() => setHasRead(true));
  }, [user, slug, finished]);

  /** Without `words`, those that were written before stay. */
  const save = useCallback(async (rating: number, words?: string) => {
    setBusy(true);
    try {
      const saved = await api.saveReview(slug, rating, words?.trim());
      setReview(saved);
      setBody((typed) => typed || saved.body);
      onSaved?.();
      toast(t('saved'), 'success');
    } catch (err) {
      toast(errorText(err, t), 'error');
    } finally {
      setBusy(false);
    }
  }, [slug, onSaved, toast, t]);

  const remove = async () => {
    setBusy(true);
    try {
      await api.deleteMyReview(slug);
      setReview(null);
      setBody('');
      onSaved?.();
    } catch (err) {
      toast(errorText(err, t), 'error');
    } finally {
      setBusy(false);
    }
  };

  const press = useAccountPress(`rate:${slug}`, t('yourRating'), (star: number) => save(star), { confirmed: true, hash });

  if (loading || hasRead === null || (user && user.username === authorUsername)) return null;
  if (!hasRead) return <p className="text-sm text-[var(--text-muted)]">{t('readToRate')}</p>;

  const value = review?.overall_rating ?? 0;
  return (
    <div>
      <div role="group" aria-label={t('yourRating')} className="-ml-1.5 flex">
        {[1, 2, 3, 4, 5].map((star) => (
          <button key={star} type="button" disabled={busy} onClick={() => press(star)} aria-label={t('starsN', { n: star })} aria-pressed={star === value}
            className={`flex h-12 w-12 items-center justify-center text-4xl leading-none transition-colors hover:text-[var(--rating)] ${star <= value ? 'text-[var(--rating)]' : 'text-[var(--text-muted)] opacity-50 hover:opacity-100'}`}>
            {star <= value ? '★' : '☆'}
          </button>
        ))}
      </div>
      {!review && <p className="text-sm text-[var(--text-muted)]">{t(user ? 'tapToRate' : 'needsAccount')}</p>}
      {review && (
        <form className="mt-2 max-w-xl" onSubmit={(event) => { event.preventDefault(); save(value, body); }}>
          <textarea value={body} onChange={(event) => setBody(event.target.value)} rows={body ? 4 : 2} maxLength={2000} placeholder={t('reviewBody')} aria-label={t('reviewBody')} className="field resize-y" />
          <div className="mt-2 flex items-center gap-4">
            {body.trim() !== review.body && <button disabled={busy} className="btn-primary text-sm">{t('save')}</button>}
            <button type="button" onClick={remove} disabled={busy} className="touch-compact py-2 text-sm text-[var(--text-muted)] hover:text-[var(--accent)]">{t('delete')}</button>
          </div>
        </form>
      )}
    </div>
  );
}
