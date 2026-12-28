'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { moderated, safeNext, SITE_NAME } from '@/lib/utils';
import { useAuth } from './AuthProvider';
import { useI18n } from './I18nProvider';
import { LogoMark } from './Logo';

// Google brings people back to one fixed page, so the way on waits in this tab.
const NEXT_KEY = 'aetha-next';
const rememberNext = (next: string) => { try { sessionStorage.setItem(NEXT_KEY, next); } catch {} };
export const rememberedNext = () => { try { return safeNext(sessionStorage.getItem(NEXT_KEY)); } catch { return '/'; } };

export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const { t, locale } = useI18n();
  const { user, loading, login, register } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const suffix = next === '/' ? '' : `?next=${encodeURIComponent(next)}`;

  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  // Where Google sign-in ended, see GoogleCallback on the server.
  const [error, setError] = useState(() => ({ google: t('googleFailed'), suspended: moderated('accountSuspended', '', t) })[params.get('error') ?? ''] ?? '');
  const [busy, setBusy] = useState(false);
  const [google, setGoogle] = useState(false);

  useEffect(() => {
    api.getConfig().then((config) => setGoogle(config.google_login)).catch(() => {});
  }, []);
  useEffect(() => {
    if (loading || !user || busy) return;
    const way = mode === 'login' || user.email_verified ? next : `/auth/verify-email${suffix}`;
    // The account may have brought another language, and only a full load swaps all of the text.
    if (user.language && user.language !== locale) window.location.replace(way);
    else router.replace(way);
  }, [loading, user, busy, router, next, suffix, mode, locale]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') await login(email.trim(), password);
      else await register(email.trim(), username.trim(), password);
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-sm px-4 py-12">
      <LogoMark className="mb-5 h-11 w-11" />
      <h1 className="font-display text-3xl font-extrabold leading-tight">{mode === 'login' ? t('welcomeBack') : t('joinTitle', { site: SITE_NAME })}</h1>
      <p className="mb-6 mt-1 text-[var(--text-secondary)]">{t('joinBody')}</p>

      {params.get('reset') === '1' && <p role="status" className="mb-4 rounded-md border border-emerald-600/40 bg-emerald-600/10 px-4 py-3 text-sm">{t('signInAgain')}</p>}
      {error && <p role="alert" className="mb-4 rounded-md border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm">{error}</p>}

      {/* POST, so that a click before the scripts load never puts the password in the address. */}
      <form method="post" onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="field-label">{t('email')}</span>
          <input type="email" name="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="field" />
        </label>
        {mode === 'register' && (
          <label className="block">
            <span className="field-label">{t('username')}</span>
            <input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required minLength={3} maxLength={30} pattern="[A-Za-z0-9_]+" title={t('usernameHint')} aria-describedby="username-hint" value={username} onChange={(event) => setUsername(event.target.value)} className="field" />
            <span id="username-hint" className="mt-1 block text-sm text-[var(--text-muted)]">{t('usernameHint')}</span>
          </label>
        )}
        <div>
          <label className="field-label" htmlFor="password">{t('password')}</label>
          <input id="password" type="password" name="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'register' ? 8 : undefined} value={password} onChange={(event) => setPassword(event.target.value)} className="field" />
          {mode === 'register'
            ? <span className="mt-1 block text-sm text-[var(--text-muted)]">{t('passwordHint')}</span>
            : <Link href="/auth/forgot-password" className="link mt-2 inline-block text-sm">{t('forgotPassword')}</Link>}
        </div>
        <button disabled={busy} className="btn-primary w-full py-3">{t(mode === 'login' ? 'signIn' : 'signUp')}</button>
      </form>

      {google && <a href="/api/auth/google" onClick={() => rememberNext(next)} className="btn-secondary mt-3 w-full py-3">{t('withGoogle')}</a>}

      {mode === 'register' && <p className="mt-4 text-sm text-[var(--text-muted)]">{t('agreeTerms')} <Link href="/terms" className="underline">{t('terms')}</Link> · <Link href="/guidelines" className="underline">{t('guidelines')}</Link></p>}
      <p className="mt-6 border-t border-[var(--border-color)] pt-5 text-sm text-[var(--text-secondary)]">
        {t(mode === 'login' ? 'noAccount' : 'haveAccount')}{' '}
        <Link href={mode === 'login' ? `/auth/register${suffix}` : `/auth/login${suffix}`} className="link">{t(mode === 'login' ? 'signUp' : 'signIn')}</Link>
      </p>
    </div>
  );
}
