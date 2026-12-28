'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { heldPress } from '@/lib/account';
import { api } from '@/lib/api';
import type { Comment } from '@/lib/types';
import { formatDate } from '@/lib/dates';
import { errorText } from '@/lib/errors';
import { useAccountPress } from './AccountPress';
import { useAuth } from './AuthProvider';
import { Avatar } from './Avatar';
import { useConfirm } from './ConfirmDialog';
import { useI18n } from './I18nProvider';
import { LoadFailed, LoadMore } from './LoadFailed';
import { ReportButton } from './ReportButton';
import { useToast } from './Toast';
import { usePages } from './useLoad';

const MAX = 2000;
const DEEPEST_REPLY = 2;

/** Puts a new comment first, and an answer after everything already said in the thread it belongs to. */
export function insertComment(list: Comment[], comment: Comment): Comment[] {
  const parent = list.find((item) => item.id === comment.parent_id);
  const at = parent ? list.reduce((last, item, i) => (item.id === parent.id || item.path.startsWith(`${parent.path}.`) ? i : last), -1) : -1;
  return [...list.slice(0, at + 1), comment, ...list.slice(at + 1)];
}

interface Written { body: string; parent?: string }

export function CommentSection({ chapterId, authorUsername }: { chapterId: string; authorUsername?: string }) {
  const { user, loading } = useAuth();
  const { t, locale } = useI18n();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const { items: comments, total, error: notLoaded, reload, change, more } = usePages(chapterId, (page) => api.getComments(chapterId, page));
  // What a visitor wrote before joining is still there afterwards.
  const [body, setBody] = useState(() => { const held = heldPress(); return held?.id === `comment:${chapterId}` ? (held.value as Written).body : ''; });
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const isWriter = !!user && user.username === authorUsername;

  const post = useAccountPress(`comment:${chapterId}`, t('postComment'), async (written: Written) => {
    setBusy(true);
    setError('');
    try {
      const comment = await api.createComment(chapterId, written.body, written.parent);
      if (comments) change((shown) => insertComment(shown, comment), 1);
      else reload();
      setBody('');
      setReplyTo(null);
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setBusy(false);
    }
  }, { confirmed: true, hash: '#comments' });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (body.trim()) post({ body: body.trim(), parent: replyTo?.id });
  };

  const remove = async (comment: Comment) => {
    if (!(await confirm({ message: t('deleteCommentAsk'), confirmLabel: t('delete'), danger: true }))) return;
    try {
      await api.deleteComment(comment.id);
      // Its place stays while there are answers to it.
      change((shown) => (shown.some((item) => item.path.startsWith(`${comment.path}.`))
        ? shown.map((item) => (item.id === comment.id ? { ...item, removed: true, body: '' } : item))
        : shown.filter((item) => item.id !== comment.id)), -1);
    } catch (err) {
      toast(errorText(err, t), 'error');
    }
  };

  const action = 'touch-compact py-1 text-sm text-[var(--text-muted)] hover:text-[var(--accent)]';
  return (
    <section className="mt-8">
      <h2 className="section-title mb-4">{t('comments')} {comments && `(${total})`}</h2>

      <form onSubmit={submit} className="mb-8">
        {replyTo && (
          <p className="mb-2 flex items-center gap-3 text-sm text-[var(--text-muted)]">
            {t('replyingTo', { name: replyTo.display_name })} <button type="button" onClick={() => setReplyTo(null)} className="touch-compact link">{t('cancel')}</button>
          </p>
        )}
        <textarea ref={field} value={body} onChange={(event) => setBody(event.target.value)} rows={3} maxLength={MAX} placeholder={t('commentPlaceholder')} aria-label={t('commentPlaceholder')} className="field resize-y" />
        {error && <p role="alert" className="mt-2 text-sm text-[var(--accent)]">{error}</p>}
        <div className="mt-2 flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
          {/* Said before somebody writes a long comment. */}
          {!user && !loading && <span className="text-sm text-[var(--text-muted)]">{t('needsAccount')}</span>}
          {body.length > MAX * 0.8 && <span className="text-sm tabular-nums text-[var(--text-muted)]">{body.length} / {MAX}</span>}
          <button disabled={busy || !body.trim()} className="btn-primary text-sm">{t('postComment')}</button>
        </div>
      </form>

      {!comments && (notLoaded ? <LoadFailed onRetry={reload} /> : <div className="h-24 animate-pulse rounded-lg bg-[var(--bg-secondary)]" />)}
      {comments?.length === 0 && <p className="text-[var(--text-muted)]">{t('noComments')}</p>}
      <ul className="space-y-5">
        {comments?.map((comment) => (
          <li key={comment.id} style={{ marginLeft: `${Math.min(comment.depth, 3) * 1.75}rem` }}>
            {comment.removed ? <p className="text-sm italic text-[var(--text-muted)]">{t('commentRemoved')}</p> : (
              <div className="flex gap-3">
                <Avatar name={comment.display_name} src={comment.avatar_url} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 text-sm">
                    <Link href={`/user/${comment.username}`} className="font-semibold hover:text-[var(--accent)]">{comment.display_name}</Link>
                    {comment.is_author && <span className="rounded bg-brand-600 px-1.5 py-0.5 text-xs font-semibold text-white">{t('authorBadge')}</span>}
                    <span className="text-[var(--text-muted)]">{formatDate(comment.created_at, locale)}</span>
                  </p>
                  <p className="mt-0.5 whitespace-pre-line break-words leading-relaxed text-[var(--text-secondary)]">{comment.body}</p>
                  {user && (
                    <p className="flex items-center gap-4">
                      {comment.depth < DEEPEST_REPLY && <button onClick={() => { setReplyTo(comment); field.current?.focus(); }} className={action}>{t('reply')}</button>}
                      {(isWriter || comment.user_id === user.id) && <button onClick={() => remove(comment)} className={action}>{t('delete')}</button>}
                      {comment.user_id !== user.id && <ReportButton targetType="comment" targetId={comment.id} className={action} />}
                    </p>
                  )}
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      <LoadMore more={more} />
    </section>
  );
}
