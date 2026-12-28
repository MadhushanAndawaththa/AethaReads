'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { MessageKey } from '@/lib/i18n';
import type { Notification } from '@/lib/types';
import { formatDate } from '@/lib/dates';
import { reasonText } from '@/lib/utils';
import { useAuth } from './AuthProvider';
import { Icon } from './Icon';
import { useI18n } from './I18nProvider';
import { usePopover } from './usePopover';

const CHECK_MS = 120_000;

// What happened, in the reader's language. The server only sends names and quotes.
const LABELS: Record<string, MessageKey> = {
  new_chapter: 'newChapter', new_story: 'recentUpdates', comment: 'notice_comment', comment_reply: 'notice_comment_reply',
  review: 'notice_review', correction: 'notice_correction', correction_used: 'notice_correction_used', award: 'notice_award',
  taken_down: 'notice_taken_down', put_back: 'notice_put_back',
};

export function NotificationBell() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const { open, setOpen, ref } = usePopover<HTMLDivElement>();
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);

  const load = useCallback(() => {
    api.getNotifications(20).then(({ data, unread_count: count }) => { setItems(data || []); setUnread(count || 0); }).catch(() => {});
  }, []);

  // Asks again every two minutes while the page is visible, to spare mobile data.
  useEffect(() => {
    if (!user) return;
    load();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, CHECK_MS);
    return () => clearInterval(timer);
  }, [user, load]);

  if (!user) return null;

  const press = () => {
    if (!open && unread > 0) {
      setUnread(0);
      api.markNotificationsRead().catch(() => {});
    }
    // New ones stay marked while the list is open.
    if (open) setItems((shown) => shown.map((item) => ({ ...item, is_read: true })));
    setOpen(!open);
  };

  return (
    <div className="relative" ref={ref}>
      <button onClick={press} aria-expanded={open} aria-label={unread ? `${t('notifications')} (${unread})` : t('notifications')} className="relative flex min-w-[44px] items-center justify-center rounded-md p-2 hover:bg-[var(--bg-hover)]">
        <Icon name="bell" />
        {unread > 0 && <span aria-hidden="true" className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-bold leading-none text-white">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="card animate-slide-up fixed inset-x-2 top-14 z-50 overflow-hidden shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96">
          <p className="border-b border-[var(--border-color)] px-4 py-3 font-semibold">{t('notifications')}</p>
          {items.length === 0 ? <p className="px-4 py-8 text-center text-sm text-[var(--text-muted)]">{t('noNotifications')}</p> : (
            <ul className="max-h-[60dvh] overflow-y-auto overscroll-contain">
              {items.map((item) => (
                <li key={item.id}>
                  <Link href={item.link || '#'} onClick={() => setOpen(false)} className={`block border-b border-[var(--border-color)] px-4 py-3 text-sm hover:bg-[var(--bg-hover)] ${item.is_read ? '' : 'bg-brand-500/10'}`}>
                    <span className="flex justify-between gap-3 text-[var(--text-secondary)]"><span className={item.is_read ? '' : 'font-semibold text-[var(--accent)]'}>{LABELS[item.type] && t(LABELS[item.type])}</span><span className="shrink-0">{formatDate(item.created_at, locale)}</span></span>
                    <span className="mt-0.5 block font-semibold leading-snug">{item.title}</span>
                    {item.body && <span className="line-clamp-2 text-[var(--text-secondary)]">{item.type === 'taken_down' ? reasonText(item.body, t) : item.body}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
