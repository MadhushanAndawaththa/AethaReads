'use client';

import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { useI18n } from './I18nProvider';

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * A window over the page: a sheet at the bottom of a phone, a box in the middle of a
 * larger screen. The browser's own <dialog> keeps the keyboard inside it, closes it
 * with Escape and gives the focus back afterwards. It stands outside of what opened it,
 * which may be a menu that closes meanwhile.
 */
export function Dialog({ title, onClose, children }: Props) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  const titleId = useId();

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    // Without this the browser picks the first button, which is the one that closes.
    (dialog.querySelector<HTMLElement>('[data-autofocus]') ?? dialog).focus();
    return () => dialog.close();
  }, []);

  return createPortal(
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-labelledby={titleId}
      className="dialog outline-none"
      onClose={() => { if (!ref.current?.open) onClose(); }}
      // Only a press that starts outside counts: selecting text may end there.
      onMouseDown={(event) => { pressedOutside.current = event.target === event.currentTarget; }}
      onClick={(event) => { if (pressedOutside.current && event.target === event.currentTarget) onClose(); }}
    >
      <div className="p-5">
        <div className="mb-4 flex items-start gap-3">
          <h2 id={titleId} className="min-w-0 flex-1 text-lg font-bold leading-snug">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t('close')} className="touch-compact -m-2 p-2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"><Icon name="close" /></button>
        </div>
        {children}
      </div>
    </dialog>,
    document.body,
  );
}
