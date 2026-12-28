'use client';

import type { ReactNode } from 'react';
import { useAuth } from './AuthProvider';

/** On the page of a person, shows that person something else than everybody else. */
export function IfMine({ username, children, others }: { username: string; children: ReactNode; others: ReactNode }) {
  const { user } = useAuth();
  return user?.username === username ? children : others;
}
