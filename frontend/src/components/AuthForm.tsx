'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { dropPress, heldPress } from '@/lib/account';
import { api, ApiError } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { moderated, safeNext, SITE_NAME } from '@/lib/utils';
import { useAuth } from './AuthProvider';
import { useI18n } from './I18nProvider';
import { LogoMark } from './Logo';
import { PasswordField } from './PasswordField';
import { useToast } from './Toast';

// Google brings people back to one fixed page, so the way on waits in this tab.
const NEXT_KEY = 'aetha-next';
const rememberNext = (next: string) => { try { sessionStorage.setItem(NEXT_KEY, next); } catch {} };
export const rememberedNext = () => { try { return safeNext(sessionStorage.getItem(NEXT_KEY)); } catch { return '/'; } };

/** Stays in the field for people who first open the wrong one of the forms, or have forgotten their password. */
let typed = '';
export const typedEmail = () => typed;
export const keepEmail = (email: string) => { typed = email; };

export const errorStyle = 'rounded-md border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm';

/** The name that others see. The address of the profile is made from it. */
export function NameField({ value, onText }: { value: string; onText: (text: string) => void }) {
  const { t } = useI18n();
  return (
    <label className="block">
      <span className="field-label">{t('shownName')}</span>
      <input name="name" autoComplete="nickname" required maxLength={60} aria-describedby="name-hint" value={value} onChange={(event) => onText(event.target.value)} className="field" />
      <span id="name-hint" className="mt-1 block text-sm text-[var(--text-muted)]">{t('nameHint')}</span>
    </label>
  );
}

export function AgreeTerms() {
  const { t } = useI18n();
  return <p className="mt-4 text-sm text-[var(--text-muted)]">{t('agreeTerms')} <Link href="/terms" className="underline">{t('terms')}</Link> · <Link href="/guidelines" className="underline">{t('guidelines')}</Link></p>;
}

export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const { t, locale } = useI18n();
  const { user, loading, login, register } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const joining = mode === 'register';

  const [email, setEmail] = useState(typed);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  // Where Google sign-in ended, see GoogleCallback on the server.
  const [error, setError] = useState(() => ({ google: t('googleFailed'), suspended: moderated('accountSuspended', '', t) })[params.get('error') ?? ''] ?? '');
  const [busy, setBusy] = useState(false);
  const [google, setGoogle] = useState(false);
  const [wanted, setWanted] = useState('');

  useEffect(() => {
    api.getConfig().then((config) => setGoogle(config.google_login)).catch(() => {});
  }, []);
  // Says what the account is for. A press from another page is no longer what this is about.
  useEffect(() => {
    const press = heldPress();
    if (press?.path === next) setWanted(press.label);
    else dropPress();
  }, [next]);
  useEffect(() => {
    if (loading || !user || busy) return;
    // The account may have brought another language, and only a full load swaps all of the text.
    if (user.language && user.language !== locale) window.location.replace(next);
    else router.replace(next);
  }, [loading, user, busy, router, next, locale]);

  const join = async () => {
    try {
      const person = await register(email.trim(), name.trim(), password);
      // Nobody has to stop for the email. What needs it says so when the time comes, which may be now.
      if (!person.email_verified && !heldPress()?.confirmed) toast(t('verifyBody', { email: person.email }), 'success', { label: t('wrongAddress'), onClick: () => router.push('/settings#email') });
    } catch (taken) {
      if (!(taken instanceof ApiError) || taken.code !== 'email_taken') throw taken;
      // People forget that they have joined before. Their password is all it takes.
      return login(email.trim(), password).catch((err) => { throw err.code === 'wrong_login' ? taken : err; });
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await (joining ? join() : login(email.trim(), password));
      typed = '';
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-sm px-4 py-12">
      <LogoMark className="mb-5 h-11 w-11" />
      <h1 className="font-display text-3xl font-extrabold leading-tight">{joining ? t('joinTitle', { site: SITE_NAME }) : t('welcomeBack')}</h1>
      <p className="mt-1 text-[var(--text-secondary)]">{wanted ? t('accountFor', { label: wanted }) : t('joinBody')}</p>
      <p className="mb-6 mt-4 text-sm text-[var(--text-secondary)]">
        {t(joining ? 'haveAccount' : 'noAccount')}{' '}
        <Link href={`/auth/${joining ? 'login' : 'register'}${next === '/' ? '' : `?next=${encodeURIComponent(next)}`}`} replace className="link">{t(joining ? 'signIn' : 'signUp')}</Link>
      </p>

      {params.get('reset') === '1' && <p role="status" className="mb-4 rounded-md border border-emerald-600/40 bg-emerald-600/10 px-4 py-3 text-sm">{t('signInAgain')}</p>}

      {/* POST, so that a click before the scripts load never puts the password in the address. */}
      <form method="post" onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="field-label">{t('email')}</span>
          <input type="email" name="email" autoComplete="email" required value={email} onChange={(event) => { keepEmail(event.target.value); setEmail(event.target.value); }} className="field" />
        </label>
        {joining && <NameField value={name} onText={setName} />}
        <div>
          <PasswordField label={t('password')} hint={joining ? t('passwordHint') : undefined} name="password" autoComplete={joining ? 'new-password' : 'current-password'} minLength={joining ? 8 : undefined} value={password} onText={setPassword} />
          {!joining && <Link href="/auth/forgot-password" className="link mt-2 inline-block text-sm">{t('forgotPassword')}</Link>}
        </div>
        {/* Next to the button, where people look when nothing happens. */}
        {error && <p role="alert" className={errorStyle}>{error}</p>}
        <button disabled={busy} className="btn-primary w-full py-3">{t(joining ? 'signUp' : 'signIn')}</button>
      </form>

      {google && <a href="/api/auth/google" onClick={() => rememberNext(next)} className="btn-secondary mt-3 w-full py-3">{t('withGoogle')}</a>}
      {joining && <AgreeTerms />}
    </div>
  );
}
