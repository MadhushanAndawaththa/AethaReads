'use client';

import Link from 'next/link';
import { ApiError } from '@/lib/api';
import { useI18n } from './I18nProvider';
import { Empty } from './novels';
import type { usePages } from './useLoad';

/**
 * Shown in place of what could not be loaded, so that it does not look as if nothing were
 * there. Given the `error`, a writer's page also says when a story or chapter is gone.
 */
export function LoadFailed({ error, onRetry }: { error?: unknown; onRetry: () => void }) {
  const { t } = useI18n();
  if (error instanceof ApiError && error.status === 404) return <Empty as="h1" title={t('notFoundTitle')}><Link href="/dashboard" className="btn-primary">{t('myStories')}</Link></Empty>;
  return <Empty title={t('errorBody')}><button type="button" onClick={onRetry} className="btn-primary">{t('tryAgain')}</button></Empty>;
}

/** The button below a list that comes page by page. */
export function LoadMore({ more }: { more: ReturnType<typeof usePages>['more'] }) {
  const { t } = useI18n();
  return more ? <button type="button" onClick={more.load} disabled={more.loading} className="btn-secondary mt-4 w-full text-sm">{t(more.failed ? 'tryAgain' : 'loadMore')}</button> : null;
}
