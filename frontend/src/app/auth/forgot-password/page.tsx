'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useI18n } from '@/components/I18nProvider';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';

export default function ForgotPasswordPage() {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.forgotPassword(email.trim().toLowerCase());
      setSent(true);
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-sm px-4 py-16">
      <h1 className="mb-3 font-display text-3xl font-extrabold leading-tight">{t('forgotPassword')}</h1>
      {sent ? <p role="status" className="leading-relaxed text-[var(--text-secondary)]">{t('resetSent', { email: email.trim() })}</p> : (
        <>
          <p className="mb-6 leading-relaxed text-[var(--text-secondary)]">{t('resetBody')}</p>
          {error && <p role="alert" className="mb-4 rounded-md border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm">{error}</p>}
          <form method="post" onSubmit={submit} className="space-y-4">
            <label className="block">
              <span className="field-label">{t('email')}</span>
              <input type="email" name="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="field" />
            </label>
            <button disabled={busy} className="btn-primary w-full py-3">{t(busy ? 'sending' : 'sendLink')}</button>
          </form>
        </>
      )}
      <p className="mt-6"><Link href="/auth/login" className="link text-sm">{t('signIn')}</Link></p>
    </div>
  );
}
