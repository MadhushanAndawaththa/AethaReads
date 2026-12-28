import { useCallback, useEffect, useRef, useState } from 'react';
import type { PaginatedResponse } from '@/lib/types';

/**
 * Loads something when a component appears, and anew when `key` changes. "It could not be
 * loaded" stays apart from "there is nothing", and a late answer never replaces a newer one.
 */
export function useLoad<T>(key: string, load: () => Promise<T>) {
  const [state, setState] = useState<{ key: string; data?: T; error?: unknown }>({ key });
  const latest = useRef({ key, load });
  const round = useRef(0);
  useEffect(() => { latest.current = { key, load }; });

  const reload = useCallback(async () => {
    const mine = ++round.current;
    const now = latest.current;
    try {
      const data = await now.load();
      if (mine === round.current) setState({ key: now.key, data });
    } catch (error) {
      // What is on the screen stays there when only loading it again fails.
      if (mine === round.current) setState((old) => (old.key === now.key ? { ...old, error } : { key: now.key, error }));
    }
  }, []);

  useEffect(() => {
    reload();
    return () => { round.current += 1; };
  }, [key, reload]);

  const change = useCallback((next: (data: T) => T) => setState((old) => (old.data === undefined ? old : { ...old, data: next(old.data) })), []);

  // The answer to an earlier question does not answer this one.
  const known = state.key === key ? state : undefined;
  return { data: known?.data, error: known?.error, reload, change };
}

/** A list that comes page by page, such as the comments on a chapter. */
export function usePages<T extends { id: string }>(key: string, load: (page: number) => Promise<PaginatedResponse<T>>) {
  const { data, error, reload, change } = useLoad(key, () => load(1));
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const more = async () => {
    if (!data) return;
    setLoading(true);
    setFailed(false);
    try {
      const next = await load(data.page + 1);
      change((shown) => ({ ...next, data: [...shown.data, ...next.data.filter((item) => !shown.data.some((known) => known.id === item.id))] }));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  return {
    items: data?.data, total: data?.total ?? 0, error, reload,
    /** Changes the list on the screen, together with its number of entries. */
    change: (next: (items: T[]) => T[], added = 0) => change((shown) => ({ ...shown, data: next(shown.data), total: Math.max(0, shown.total + added) })),
    more: data && data.page < data.total_pages ? { load: more, loading, failed } : undefined,
  };
}
