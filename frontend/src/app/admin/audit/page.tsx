'use client';

import { useEffect, useState } from 'react';
import { useI18n } from '@/components/I18nProvider';
import { LoadFailed, LoadMore } from '@/components/LoadFailed';
import { usePages } from '@/components/useLoad';
import { api } from '@/lib/api';
import { formatDay, formatTime } from '@/lib/dates';
import type { AuditEntry } from '@/lib/types';
import { reasonText } from '@/lib/utils';

const ACCOUNT: Record<string, string> = {
  'auth.register': 'signed up',
  'auth.login': 'signed in',
  'auth.login_failed': 'could not sign in: wrong password',
  'auth.oauth_login': 'signed in with Google',
  'auth.logout': 'signed out',
  'auth.password_changed': 'changed the password',
  'auth.password_reset_requested': 'asked for a link to choose a new password',
  'auth.password_reset_completed': 'chose a new password with the link from the email',
  'auth.email_verified': 'confirmed the email address',
  'auth.email_verification_resent': 'asked for another confirmation email',
  'auth.email_change_requested': 'asked for another email address',
};

/** The story, comment, challenge or person something was done to. */
function thing({ kind, person, title }: AuditEntry): string {
  const story = title ? `“${title}”` : 'something that has been deleted since';
  const who = person ? `@${person}` : 'a deleted account';
  switch (kind) {
    case 'user': return who;
    case 'comment': return `a comment by ${who} on ${story}`;
    case 'review': return `a review by ${who} of ${story}`;
    case 'challenge': return `the challenge ${story}`;
    default: return `${kind === 'chapter' ? 'a chapter of ' : ''}${story}${person && ` by ${who}`}`;
  }
}

function deed(entry: AuditEntry): string {
  const { action, details } = entry;
  switch (action) {
    case 'auth.account_deleted': return `deleted their account${details.stories ? `, with ${details.stories === 1 ? 'one story' : `${details.stories} stories`}` : ''}`;
    case 'auth.email_changed': return `changed their email address, which was ${details.before}`;
    case 'moderation.novel_visibility': return `${details.hidden ? 'took down' : 'put back'} ${thing(entry)}`;
    case 'moderation.user_suspended': return `suspended ${thing(entry)}`;
    case 'moderation.user_unsuspended': return `restored the account of ${thing(entry)}`;
    case 'moderation.report_created': return `reported ${thing(entry)}`;
    case 'moderation.report_updated':
      if (details.action === 'hide') return `${entry.kind === 'novel' ? 'took down' : 'hid'} ${thing(entry)} after a report`;
      if (details.action === 'suspend') return `suspended ${thing(entry)} after a report`;
      return `${details.action === 'dismiss' ? 'found nothing wrong with' : 'handled a report about'} ${thing(entry)}`;
    case 'editorial.novel_featured': return `${details.featured ? 'featured' : 'no longer features'} ${thing(entry)}`;
    case 'editorial.challenge_created': return `created ${thing(entry)}`;
    case 'editorial.challenge_deleted': return `deleted ${thing(entry)}`;
    case 'editorial.challenge_winners': return `chose the winners of ${thing(entry)}`;
    default: return ACCOUNT[action] ?? action;
  }
}

export default function AdminHistoryPage() {
  const { t } = useI18n();
  const [accounts, setAccounts] = useState(false);
  const [query, setQuery] = useState('');
  const [asked, setAsked] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setAsked(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);
  const { items, error, reload, more } = usePages(`${accounts} ${asked}`, (page) => api.getHistory(accounts, asked, page));

  return (
    <>
      <h1 className="mb-1 font-display text-3xl font-extrabold">History</h1>
      <p className="mb-4 max-w-prose text-sm text-[var(--text-muted)]">Who decided what, and why. Sign-ins are kept for 90 days, with the internet address they came from.</p>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Story, challenge or person" aria-label="Story, challenge or person" className="field max-w-md" />
        <select value={accounts ? 'accounts' : ''} onChange={(event) => setAccounts(event.target.value !== '')} aria-label="What to show" className="field sm:w-auto">
          <option value="">Decisions</option>
          <option value="accounts">Sign-ins and accounts</option>
        </select>
      </div>
      {!items ? (error ? <LoadFailed onRetry={reload} /> : <div className="h-96 animate-pulse rounded-lg bg-[var(--bg-secondary)]" />) : (
        <>
          <ul className="border-t border-[var(--border-color)]">
            {items.map((entry) => (
              <li key={entry.id} className="border-b border-[var(--border-color)] py-3">
                <p className="break-words"><strong>{entry.actor ? `@${entry.actor}` : entry.details.email || 'Somebody'}</strong> {deed(entry)}</p>
                <p className="text-sm text-[var(--text-muted)]">
                  {[`${formatDay(entry.created_at)}, ${formatTime(new Date(entry.created_at))}`, entry.details.reason && reasonText(entry.details.reason, t), entry.details.ip].filter(Boolean).join(' · ')}
                </p>
              </li>
            ))}
          </ul>
          {items.length === 0 && <p className="py-8 text-[var(--text-muted)]">Nothing found.</p>}
          <LoadMore more={more} />
        </>
      )}
    </>
  );
}
