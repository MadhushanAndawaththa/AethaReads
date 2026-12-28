'use client';

import { useState } from 'react';
import { REPORT_REASONS, reasonText } from '@/lib/utils';
import { Dialog } from './Dialog';
import { useI18n } from './I18nProvider';

export const TAKE_DOWN_NOTE = 'Readers no longer see it. The writer keeps the text and is told the reason.';
export const SUSPEND_NOTE = 'They cannot use the site any more, and are told the reason when they sign in. Their stories, comments and ratings disappear, and come back when you restore the account.';

interface Choice { value: string; onChange: (reason: string) => void; label: string }

export function ReasonList({ value, onChange, label }: Choice) {
  const { t } = useI18n();
  return (
    <div role="radiogroup" aria-label={label} className="mb-4">
      {REPORT_REASONS.map((name) => (
        <label key={name} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2.5 hover:bg-[var(--bg-hover)]">
          <input type="radio" name="reason" value={name} required checked={value === name} onChange={() => onChange(name)} className="h-5 w-5 shrink-0 accent-brand-600" />
          {reasonText(name, t)}
        </label>
      ))}
    </div>
  );
}

/** Asks a moderator why. The person concerned is told the reason, so "something else" needs words. */
export function ReasonDialog({ title, note, button, reported = '', onChoose, onClose }: { title: string; note: string; button: string; reported?: string; onChoose: (reason: string) => void; onClose: () => void }) {
  const [reason, setReason] = useState(reported);
  const [words, setWords] = useState('');
  const other = reason === 'other';
  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={(event) => { event.preventDefault(); onChoose(other ? words.trim() : reason); }}>
        <p className="mb-3 text-sm text-[var(--text-secondary)]">{note}</p>
        <ReasonList value={reason} onChange={setReason} label="Reason" />
        {other && <input autoFocus data-autofocus required maxLength={200} pattern=".*\S.*" value={words} onChange={(event) => setWords(event.target.value)} placeholder="Say what it is" aria-label="Say what it is" className="field mb-4" />}
        <button disabled={!reason} className="btn-primary w-full !bg-red-700 py-3 hover:!bg-red-800">{button}</button>
      </form>
    </Dialog>
  );
}
