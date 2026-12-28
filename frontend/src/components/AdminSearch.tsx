'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from './Toast';

/** Search box and list state shared by the admin tables. */
export function useAdminList<T>(load: (query: string) => Promise<{ data: T[] }>) {
  const { toast } = useToast();
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<T[] | null>(null);
  const round = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++round.current;
    try {
      const { data } = await load(query);
      // The answer to an earlier search may arrive after the one to the last.
      if (mine === round.current) setRows(data || []);
    } catch (err) {
      if (mine === round.current) toast(err instanceof Error ? err.message : 'Failed to load', 'error');
    }
  }, [load, query, toast]);

  useEffect(() => {
    const timer = setTimeout(refresh, 250);
    return () => clearTimeout(timer);
  }, [refresh]);

  /** Runs an action, reports the result and reloads the list. */
  const act = async (action: () => Promise<unknown>, done: string) => {
    try {
      await action();
      toast(done, 'success');
      await refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Action failed', 'error');
    }
  };

  const search = (label: string) => (
    <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={label} aria-label={label} className="field mb-4 max-w-md" />
  );
  return { rows, act, search };
}
