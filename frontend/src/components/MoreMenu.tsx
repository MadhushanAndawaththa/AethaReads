'use client';

import type { ReactNode } from 'react';
import { Icon } from './Icon';
import { useI18n } from './I18nProvider';
import { usePopover } from './usePopover';

/** Holds what few people need, so that it does not stand between the others and the story. */
export function MoreMenu({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { open, setOpen, ref } = usePopover<HTMLDivElement>();
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label={t('more')} title={t('more')} className="btn-secondary h-full px-3"><Icon name="more" /></button>
      {/* Kept in the page while closed, so a download that is running is not forgotten. */}
      <div hidden={!open} className="card absolute right-0 top-full z-30 mt-2 w-64 p-1 shadow-xl">{children}</div>
    </div>
  );
}
