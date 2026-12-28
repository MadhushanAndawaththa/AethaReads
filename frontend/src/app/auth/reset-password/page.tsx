'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { errorStyle } from '@/components/AuthForm';
import { useI18n } from '@/components/I18nProvider';
import { PasswordField } from '@/components/PasswordField';
import { heldPress } from '@/lib/account';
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
      // The link opened in a new tab. If somebody was about to follow or comment, that page is next.
      router.push(`/auth/login?reset=1&next=${encodeURIComponent(heldPress()?.path ?? '/')}`);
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
          <PasswordField label={t('newPassword')} hint={t('passwordHint')} name="password" autoComplete="new-password" minLength={8} value={password} onText={setPassword} />
          {error && <p role="alert" className={errorStyle}>{error}</p>}
          <button disabled={busy} className="btn-primary w-full py-3">{t(busy ? 'saving' : 'changePassword')}</button>
        </form>
      )}
    </div>
  );
}

export default function ResetPasswordPage() {
  return <Suspense><ResetPassword /></Suspense>;
}
