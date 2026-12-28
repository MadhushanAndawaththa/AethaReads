'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useI18n } from '@/components/I18nProvider';
import { api, ApiError } from '@/lib/api';
import { errorText } from '@/lib/errors';

function ResetPassword() {
  const { t } = useI18n();
  const router = useRouter();
  const token = useSearchParams().get('token');
  const [password, setPassword] = useState('');
  const [expired, setExpired] = useState(!token);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.resetPassword(token ?? '', password);
      router.push('/auth/login?reset=1');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'link_expired') setExpired(true);
      else setError(errorText(err, t));
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-sm px-4 py-16">
      <h1 className="mb-6 font-display text-3xl font-extrabold leading-tight">{t('changePassword')}</h1>
      {expired ? (
        <>
          <p role="alert" className="mb-6 leading-relaxed text-[var(--text-secondary)]">{t('linkExpired')}</p>
          <Link href="/auth/forgot-password" className="btn-primary">{t('sendLink')}</Link>
        </>
      ) : (
        <form method="post" onSubmit={submit} className="space-y-4">
          <label className="block">
            <span className="field-label">{t('newPassword')}</span>
            <input type="password" name="password" autoComplete="new-password" required minLength={8} aria-describedby="password-hint" value={password} onChange={(event) => setPassword(event.target.value)} className="field" />
            <span id="password-hint" className="mt-1 block text-sm text-[var(--text-muted)]">{t('passwordHint')}</span>
          </label>
          {error && <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm">{error}</p>}
          <button disabled={busy} className="btn-primary w-full py-3">{t(busy ? 'saving' : 'changePassword')}</button>
        </form>
      )}
    </div>
  );
}

export default function ResetPasswordPage() {
  return <Suspense><ResetPassword /></Suspense>;
}
