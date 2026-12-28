'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { useI18n } from './I18nProvider';

export type ToastVariant = 'success' | 'error' | 'info';

/** One thing to do about the message, such as undoing what it reports. */
interface Action {
  label: string;
  onClick: () => void;
}

interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
  action?: Action;
}

type ShowToast = (message: string, variant?: ToastVariant, action?: Action) => void;

const ToastContext = createContext<{ toast: ShowToast }>({ toast: () => {} });

const SHOW_MS = 4_000;
const SHOW_WITH_ACTION_MS = 8_000;
/** Long messages stay until slow readers are through. */
const MS_PER_LETTER = 80;

let counter = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts((shown) => shown.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback<ShowToast>((message, variant = 'info', action) => {
    const id = ++counter;
    // More than two at once only hide the page.
    setToasts((shown) => [...shown.slice(-1), { id, message, variant, action }]);
    timers.current.set(id, setTimeout(() => dismiss(id), Math.max(action ? SHOW_WITH_ACTION_MS : SHOW_MS, message.length * MS_PER_LETTER)));
  }, [dismiss]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="pointer-events-none fixed inset-x-4 bottom-20 z-[200] flex flex-col items-center gap-2 md:bottom-6">
        {toasts.map(({ id, message, variant, action }) => (
          <div key={id} role={variant === 'error' ? 'alert' : 'status'}
            className={`animate-slide-up pointer-events-auto flex max-w-md items-center gap-3 rounded-lg py-1.5 pl-4 pr-1.5 text-sm font-medium shadow-lg ${variant === 'error' ? 'bg-red-700 text-white' : 'bg-[var(--text-primary)] text-[var(--bg-primary)]'}`}>
            {variant === 'success' && <Icon name="check" className="h-4 w-4" />}
            {/* After a long message there is no room left beside it on a phone. */}
            <div className="flex min-w-0 flex-wrap items-center gap-x-3">
              <span className="min-w-0 break-words py-1.5">{message}</span>
              {action && <button onClick={() => { dismiss(id); action.onClick(); }} className="rounded py-1.5 text-left font-bold underline underline-offset-4">{action.label}</button>}
            </div>
            <button onClick={() => dismiss(id)} aria-label={t('close')} className="flex min-w-9 items-center justify-center rounded p-1.5 opacity-70 hover:opacity-100"><Icon name="close" className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
