'use client';

import { useId, useState, type InputHTMLAttributes } from 'react';
import { Icon } from './Icon';
import { useI18n } from './I18nProvider';

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'id' | 'onChange'> {
  label: string;
  hint?: string;
  onText: (text: string) => void;
}

/** A password that people can look at: on a phone, letters go wrong and dots do not show it. */
export function PasswordField({ label, hint, onText, ...input }: Props) {
  const { t } = useI18n();
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="field-label">{label}</label>
      <div className="relative">
        <input {...input} id={id} type={shown ? 'text' : 'password'} required autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby={hint && `${id}-hint`} onChange={(event) => onText(event.target.value)} className="field pr-12" />
        <button type="button" onClick={() => setShown(!shown)} aria-pressed={shown} aria-label={t('showPassword')} title={t('showPassword')} className={`absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded ${shown ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}`}><Icon name="eye" /></button>
      </div>
      {hint && <p id={`${id}-hint`} className="mt-1 text-sm text-[var(--text-muted)]">{hint}</p>}
    </div>
  );
}
