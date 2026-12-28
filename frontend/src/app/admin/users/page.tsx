'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useAdminList } from '@/components/AdminSearch';
import { useAuth } from '@/components/AuthProvider';
import { ReasonDialog, SUSPEND_NOTE } from '@/components/Reasons';
import { api } from '@/lib/api';
import { formatDay } from '@/lib/dates';
import type { User } from '@/lib/types';

export default function AdminUsersPage() {
  const { rows, act, search } = useAdminList(api.getAdminUsers);
  const [closing, setClosing] = useState<User | null>(null);
  const { user: me } = useAuth();
  return (
    <>
      <h1 className="mb-4 font-display text-3xl font-extrabold">Users</h1>
      {search('Name, username or email')}
      <ul className="border-t border-[var(--border-color)]">
        {rows?.map((user) => (
          <li key={user.id} className="flex items-center gap-3 border-b border-[var(--border-color)] py-3">
            <div className="min-w-0 flex-1">
              <Link href={`/user/${user.username}`} className="font-semibold hover:text-[var(--accent)]">{user.display_name || user.username}</Link>
              <p className="truncate text-sm text-[var(--text-muted)]">@{user.username} · {user.email} · {user.role} · joined {formatDay(user.created_at)}{user.suspended_at && <strong className="text-[var(--accent)]"> · Suspended</strong>}</p>
            </div>
            {user.id !== me?.id && (
              <button onClick={() => (user.suspended_at ? act(() => api.unsuspendUser(user.id), 'Account restored') : setClosing(user))} className="btn-secondary px-3 py-1.5 text-sm">{user.suspended_at ? 'Restore' : 'Suspend'}</button>
            )}
          </li>
        ))}
      </ul>
      {rows?.length === 0 && <p className="py-8 text-[var(--text-muted)]">No users found.</p>}
      {closing && (
        <ReasonDialog title={`Suspend @${closing.username}?`} note={SUSPEND_NOTE} button="Suspend" onClose={() => setClosing(null)} onChoose={(reason) => {
          act(() => api.suspendUser(closing.id, reason), 'Account suspended');
          setClosing(null);
        }} />
      )}
    </>
  );
}
