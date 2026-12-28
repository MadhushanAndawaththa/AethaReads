'use client';

import Link from 'next/link';
import { api } from '@/lib/api';
import type { Review } from '@/lib/types';
import { formatDate } from '@/lib/dates';
import { errorText } from '@/lib/errors';
import { useAuth } from './AuthProvider';
import { Avatar } from './Avatar';
import { useI18n } from './I18nProvider';
import { LoadFailed, LoadMore } from './LoadFailed';
import { ReportButton } from './ReportButton';
import { MyRating, Stars } from './Stars';
import { useToast } from './Toast';
import { usePages } from './useLoad';

export function ReviewSection({ slug, authorUsername }: { slug: string; authorUsername?: string }) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { toast } = useToast();
  const { items: reviews, error, reload, change, more } = usePages(slug, (page) => api.getReviews(slug, page));

  const vote = async (review: Review) => {
    try {
      const { helpful_count } = await api.voteReview(review.id, true);
      change((shown) => shown.map((item) => (item.id === review.id ? { ...item, helpful_count } : item)));
    } catch (err) {
      toast(errorText(err, t), 'error');
    }
  };

  return (
    <section>
      <h2 className="section-title mb-1">{t('yourRating')}</h2>
      <div className="mb-8"><MyRating slug={slug} authorUsername={authorUsername} hash="#reviews" onSaved={reload} /></div>

      {!reviews && (error ? <LoadFailed onRetry={reload} /> : <div className="h-24 animate-pulse rounded-lg bg-[var(--bg-secondary)]" />)}
      {reviews?.length === 0 && <p className="text-[var(--text-muted)]">{t('noReviews')}</p>}
      <ul className={reviews?.length ? 'border-t border-[var(--border-color)]' : ''}>
        {reviews?.map((review) => (
          <li key={review.id} className="flex gap-3 border-b border-[var(--border-color)] py-4">
            <Avatar name={review.display_name} src={review.avatar_url} />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-3 text-sm">
                <Link href={`/user/${review.username}`} className="font-semibold hover:text-[var(--accent)]">{review.display_name}</Link> <Stars value={review.overall_rating} />
                <span className="text-[var(--text-muted)]">{formatDate(review.created_at, locale)}</span>
              </p>
              {review.title && <p className="mt-1 font-semibold">{review.title}</p>}
              {review.body && <p className="mt-1 whitespace-pre-line break-words leading-relaxed text-[var(--text-secondary)]">{review.body}</p>}
              {user && user.id !== review.user_id && (
                <p className="mt-1 flex items-center gap-4">
                  {review.body && <button onClick={() => vote(review)} className="touch-compact py-1 text-sm text-[var(--text-muted)] hover:text-[var(--accent)]">{t('helpful')}{review.helpful_count > 0 && ` (${review.helpful_count})`}</button>}
                  <ReportButton targetType="review" targetId={review.id} className="touch-compact py-1 text-sm text-[var(--text-muted)] hover:text-[var(--accent)]" />
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
      <LoadMore more={more} />
    </section>
  );
}
