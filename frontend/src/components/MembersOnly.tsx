'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import type { User } from '@/lib/types';
import { useAuth } from './AuthProvider';
import { LoadFailed } from './LoadFailed';

/**
 * Around pages that need an account. Visitors are sent to sign in, and come back afterwards.
 * Who signs out here goes home: the next person on this device should not end up on their page.
 */
export function MembersOnly({ children }: { children: (user: User) => ReactNode }) {
  const { user, loading, unsure, left, refreshUser } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const visitor = !loading && !unsure && !user;

  useEffect(() => {
    if (visitor) router.replace(left ? '/' : `/auth/login?next=${encodeURIComponent(pathname + window.location.search + window.location.hash)}`);
  }, [visitor, left, router, pathname]);

  if (user) return children(user);
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      {unsure ? <LoadFailed onRetry={refreshUser} /> : <div className="h-96 animate-pulse rounded-lg bg-[var(--bg-secondary)]" />}
    </div>
  );
}
