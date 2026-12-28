'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { useI18n } from '@/components/I18nProvider';
import { LoadFailed } from '@/components/LoadFailed';
import { useLoad } from '@/components/useLoad';
import { ResendButton } from '@/components/VerifyEmail';
import { heldPress, renewPress, type Press } from '@/lib/account';
import { api, ApiError } from '@/lib/api';
import { errorText } from '@/lib/errors';

/** Opened by the link in the email. */
function VerifyEmail() {
  const { t } = useI18n();
  const { user, refreshUser } = useAuth();
  const token = useSearchParams().get('token');
  const { data: confirmed, error, reload } = useLoad(token ?? '', async () => {
    if (!token) return false;
    await api.verifyEmail(token);
    return true;
  });
  const expired = error instanceof ApiError && error.code === 'link_expired';
  const taken = error instanceof ApiError && error.code === 'email_taken';
  useEffect(() => { if (confirmed) refreshUser(); }, [confirmed, refreshUser]);
  // What somebody pressed that needs a confirmed address, see useHeldPress.
  const [press, setPress] = useState<Press | null>(null);
  useEffect(() => setPress(heldPress(true)), []);

  // A link that no longer works may have been for another address than the one that counts.
  if (error && (taken || (expired && user?.email_verified))) {
    return (
      <div className="mx-auto w-full max-w-sm px-4 py-16">
        <h1 className="mb-3 font-display text-3xl font-extrabold leading-tight">{t('email')}</h1>
        <p role="status" className="mb-6 break-words leading-relaxed text-[var(--text-secondary)]">{taken || !user ? errorText(error, t) : t('oldLink', { email: user.email })}</p>
        <Link href="/settings#email" className="btn-secondary">{t('settings')}</Link>
      </div>
    );
  }

  // The link may be opened on another device than the one that is waiting.
  const done = confirmed || user?.email_verified;

  if (error && !expired) return <div className="mx-auto max-w-sm px-4 py-20"><LoadFailed onRetry={reload} /></div>;
  if (confirmed === undefined && !expired) return <div className="mx-auto max-w-sm px-4 py-20"><div className="h-32 animate-pulse rounded-lg bg-[var(--bg-secondary)]" /></div>;
  return (
    <div className="mx-auto w-full max-w-sm px-4 py-16">
      <h1 className="mb-3 font-display text-3xl font-extrabold leading-tight">{t(done ? 'verifyDone' : 'verifyTitle')}</h1>
      <p role="status" className="mb-6 leading-relaxed text-[var(--text-secondary)]">
        {done ? t('emailConfirmed') : expired ? t('linkExpired') : t('verifyBody', { email: user?.email ?? t('email') })}
      </p>
      <div className="flex flex-wrap gap-2">
        {press ? <Link href={press.path} onClick={renewPress} className={done ? 'btn-primary' : 'btn-secondary'}>{done ? press.label : t('goBack')}</Link>
          : done && user && user.role !== 'reader' ? <Link href="/dashboard" className="btn-primary">{t('myStories')}</Link>
          : <Link href="/" className={done ? 'btn-primary' : 'btn-secondary'}>{t('startReading')}</Link>}
        {!done && (user ? <ResendButton /> : expired && <Link href="/auth/login?next=/settings" className="btn-primary">{t('signIn')}</Link>)}
      </div>
      {/* The address stands above, so this is where people see that they mistyped it. */}
      {!done && user && <Link href="/settings#email" className="link mt-4 inline-block py-1 text-sm">{t('wrongAddress')}</Link>}
    </div>
  );
}

export default function VerifyEmailPage() {
  return <Suspense><VerifyEmail /></Suspense>;
}
