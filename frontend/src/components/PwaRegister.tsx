'use client';

import { useEffect } from 'react';
import { useI18n } from './I18nProvider';

export function PwaRegister() {
  const { locale } = useI18n();
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      // The page for times without a connection is stored in one language: it has to be this one.
      navigator.serviceWorker.register('/sw.js').then(({ active }) => active?.postMessage({ type: 'language', language: locale })).catch(() => {});
    }
  }, [locale]);
  return null;
}
