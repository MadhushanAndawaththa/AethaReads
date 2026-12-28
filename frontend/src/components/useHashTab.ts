import { useCallback, useEffect, useState } from 'react';

/** Keeps the open tab in the address (#reviews), so links to it and the Back button work. */
export function useHashTab<T extends string>(tabs: readonly T[]) {
  const [tab, setTab] = useState<T>(tabs[0]);

  useEffect(() => {
    const read = () => {
      const { hash } = window.location;
      const named = hash ? tabs.find((name) => `#${name}` === hash) : tabs[0];
      if (named) setTab(named);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [tabs]);

  const choose = useCallback((name: T) => {
    setTab(name);
    window.history.replaceState(null, '', `#${name}`);
  }, []);

  return [tab, choose] as const;
}
