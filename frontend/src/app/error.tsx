'use client';

import { useI18n } from '@/components/I18nProvider';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const { t } = useI18n();
  return (
    <div className="mx-auto max-w-lg px-4 py-24 text-center">
      <h1 className="font-display text-3xl font-extrabold">{t('errorTitle')}</h1>
      <p className="mb-6 mt-2 text-[var(--text-secondary)]">{t('errorBody')}</p>
      <button onClick={() => { reset(); window.location.reload(); }} className="btn-primary">{t('tryAgain')}</button>
    </div>
  );
}
