'use client';

import type { ReactNode } from 'react';
import { useAuth } from './AuthProvider';

/** On the page of a person or their work, shows that person something else than everybody else. */
export function IfMine({ username, children, others }: { username?: string; children: ReactNode; others: ReactNode }) {
  const { user } = useAuth();
  return user && user.username === username ? children : others;
}
