'use client';

import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Dialog } from './Dialog';
import { useI18n } from './I18nProvider';

interface ConfirmOptions {
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface Question extends ConfirmOptions {
  answer: (confirmed: boolean) => void;
}

const ConfirmContext = createContext<{ confirm: (options: ConfirmOptions) => Promise<boolean> }>({
  confirm: () => Promise.resolve(false),
});

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [question, setQuestion] = useState<Question | null>(null);

  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => {
    setQuestion({ ...options, answer: (confirmed) => { resolve(confirmed); setQuestion(null); } });
  }), []);

  return (
    <ConfirmContext.Provider value={{ confirm }}>
      {children}
      {question && (
        <Dialog title={question.message} onClose={() => question.answer(false)}>
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button onClick={() => question.answer(false)} className="btn-secondary">{question.cancelLabel ?? t('cancel')}</button>
            <button onClick={() => question.answer(true)} className={question.danger ? 'btn-primary !bg-red-700 hover:!bg-red-800' : 'btn-primary'}>{question.confirmLabel ?? t('done')}</button>
          </div>
        </Dialog>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  return useContext(ConfirmContext);
}
