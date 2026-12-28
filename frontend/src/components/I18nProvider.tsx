'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { createTranslator, type Locale, type Translate } from '@/lib/i18n';

interface I18n {
  locale: Locale;
  /** Somebody picked this language here. Otherwise it is only what the browser suggests. */
  chosen: boolean;
  t: Translate;
}

const I18nContext = createContext<I18n>({ locale: 'en', chosen: true, t: createTranslator('en') });

export function I18nProvider({ locale, chosen, children }: { locale: Locale; chosen: boolean; children: ReactNode }) {
  const value = useMemo(() => ({ locale, chosen, t: createTranslator(locale) }), [locale, chosen]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export const useI18n = () => useContext(I18nContext);
