'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { setAdult } from '@/lib/adult';
import { useI18n } from './I18nProvider';

/** Stands in for a story with sexual content until the visitor says they are 18 or older. */
export function AdultGate({ title }: { title: string }) {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center">
      <p className="mb-2 text-[var(--text-muted)]">{title}</p>
      <h1 className="font-display text-3xl font-extrabold leading-tight">{t('adultTitle')}</h1>
      <p className="mb-8 mt-3 leading-relaxed text-[var(--text-secondary)]">{t('adultBody')}</p>
      <div className="flex flex-col justify-center gap-2 sm:flex-row">
        <button onClick={() => { setAdult(true); router.refresh(); }} className="btn-primary px-6 py-3">{t('adultYes')}</button>
        <Link href="/browse" className="btn-secondary px-6 py-3">{t('adultNo')}</Link>
      </div>
    </div>
  );
}

/** The switch behind the gate, for turning it off again or on in advance. */
export function AdultSwitch({ on, onChange, className = '' }: { on: boolean; onChange?: (on: boolean) => void; className?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <label className={`flex cursor-pointer items-center gap-3 py-2 text-sm ${className}`}>
      <input type="checkbox" checked={on} onChange={(event) => { setAdult(event.target.checked); onChange?.(event.target.checked); router.refresh(); }} className="h-5 w-5 shrink-0 accent-brand-600" />
      {t('adultShow')}
    </label>
  );
}

/** "2 stories for adults are not shown", with a way to show them. */
export function AdultHidden({ count }: { count: number }) {
  const { t } = useI18n();
  const router = useRouter();
  if (!count) return null;
  return (
    <p className="py-4 text-sm text-[var(--text-muted)]">
      {t('adultHidden', { n: count })} <button onClick={() => { setAdult(true); router.refresh(); }} className="touch-compact link">{t('adultYes')}</button>
    </p>
  );
}
