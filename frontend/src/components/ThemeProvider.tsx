'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { ReadingTheme } from '@/lib/types';

const THEMES: ReadingTheme[] = ['light', 'dark', 'sepia'];

// Runs before the first paint, so the page never flashes in the wrong colours and does
// not jump when “Continue reading” appears for people who have read here before.
export const THEME_SCRIPT = `try{var t=localStorage.getItem('aetha-theme');if(['light','dark','sepia'].indexOf(t)<0)t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.classList.add(t);if(localStorage.getItem('aetha-progress')>'[]')document.documentElement.dataset.reader=''}catch(e){}`;

const ThemeContext = createContext<{ theme: ReadingTheme; setTheme: (theme: ReadingTheme) => void }>({
  theme: 'light',
  setTheme: () => {},
});

export const useTheme = () => useContext(ThemeContext);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ReadingTheme>('light');

  useEffect(() => {
    const active = THEMES.find((name) => document.documentElement.classList.contains(name));
    if (active) setThemeState(active);
  }, []);

  const setTheme = useCallback((next: ReadingTheme) => {
    setThemeState(next);
    document.documentElement.classList.remove(...THEMES);
    document.documentElement.classList.add(next);
    try {
      localStorage.setItem('aetha-theme', next);
    } catch {}
  }, []);

  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
}
