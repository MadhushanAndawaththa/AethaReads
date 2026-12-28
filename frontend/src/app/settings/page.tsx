'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react';
import { AdultSwitch } from '@/components/AdultGate';
import { useAuth } from '@/components/AuthProvider';
import { Icon } from '@/components/Icon';
import { useI18n } from '@/components/I18nProvider';
import { LanguageSettings, useStoryLanguage } from '@/components/Languages';
import { LoadFailed } from '@/components/LoadFailed';
import { MembersOnly } from '@/components/MembersOnly';
import { ProfileForm } from '@/components/ProfileForm';
import { useToast } from '@/components/Toast';
import { useLoad } from '@/components/useLoad';
import { useLinkOpened, VerifyEmail } from '@/components/VerifyEmail';
import { showsAdult } from '@/lib/adult';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { LOCALE_NAMES } from '@/lib/i18n';
import { pushState, turnPushOff, turnPushOn, type PushState } from '@/lib/push';
import type { CurrentProfileResponse, User } from '@/lib/types';

export default function SettingsPage() {
  return <MembersOnly>{(user) => <Settings user={user} />}</MembersOnly>;
}

/** Every setting is one line that says how it stands now, and opens where it is. */
function Settings({ user }: { user: User }) {
  const { t } = useI18n();
  const { data: profile, error, reload } = useLoad('profile', () => api.getMyProfile());
  useOpenRow();
  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <h1 className="mb-6 font-display text-3xl font-extrabold">{t('settings')}</h1>
      <VerifyEmail />
      <div className="border-b border-[var(--border-color)]">
        <Row id="profile" title={t('profile')} value={user.display_name || user.username}>
          {profile ? <ProfileForm {...profile} /> : error ? <LoadFailed onRetry={reload} /> : <div className="h-96 animate-pulse rounded-lg bg-[var(--bg-secondary)]" />}
        </Row>
        <Language />
        <Notices />
        <Adult />
        <Email user={user} profile={profile} reload={reload} />
        {user.has_password && <Password />}
        <DeleteAccount user={user} />
      </div>
    </div>
  );
}

/** Links such as /settings#email open their row. */
function useOpenRow() {
  useEffect(() => {
    const open = () => {
      const row = document.getElementById(window.location.hash.slice(1));
      if (!(row instanceof HTMLDetailsElement)) return;
      row.open = true;
      row.scrollIntoView();
    };
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, []);
}

function Row({ id, title, value, children }: { id: string; title: string; value?: ReactNode; children: ReactNode }) {
  return (
    <details id={id} className="group scroll-mt-16 border-t border-[var(--border-color)]">
      <summary className="flex min-h-[4rem] cursor-pointer list-none items-center gap-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <h2 className="font-bold">{title}</h2>
          {value && <span className="block break-words text-sm text-[var(--text-muted)]">{value}</span>}
        </span>
        <Icon name="down" className="h-5 w-5 text-[var(--text-muted)] transition-transform group-open:rotate-180" />
      </summary>
      <div className="pb-8 pt-2">{children}</div>
    </details>
  );
}

function Language() {
  const { t, locale } = useI18n();
  const [stories, chooseStories] = useStoryLanguage();
  return (
    <Row id="language" title={t('language')} value={(
      <span className="language-name">
        {LOCALE_NAMES[locale]}{stories && stories !== locale && ` · ${t('storiesIn', { language: stories === 'all' ? t('allLanguages') : LOCALE_NAMES[stories] })}`}
      </span>
    )}>
      <LanguageSettings stories={stories} chooseStories={chooseStories} />
    </Row>
  );
}

/** Notices belong to the device in the hand, not to the account. */
function Notices() {
  const { t, locale } = useI18n();
  const { toast } = useToast();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { pushState().then(setState).catch(() => setState('unsupported')); }, []);

  const change = async () => {
    setBusy(true);
    try {
      setState(await (state === 'on' ? turnPushOff() : turnPushOn(locale)));
    } catch (err) {
      toast(errorText(err, t), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Row id="notices" title={t('phoneNotices')} value={state ? t(state === 'on' ? 'on' : 'off') : '…'}>
      <p className="text-sm text-[var(--text-secondary)]">{t('phoneNoticesBody')}</p>
      {state === 'blocked' || state === 'unsupported'
        ? <p className="mt-3 text-sm">{t(state === 'blocked' ? 'phoneNoticesBlocked' : 'phoneNoticesUnsupported')}</p>
        : <button onClick={change} disabled={busy || !state} className="btn-secondary mt-3 text-sm">{t(state === 'on' ? 'turnOff' : 'turnOn')}</button>}
    </Row>
  );
}

function Adult() {
  const { t } = useI18n();
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => setOn(showsAdult()), []);
  return (
    <Row id="adult" title={t('adultStories')} value={on === null ? '…' : t(on ? 'on' : 'off')}>
      <p className="text-sm text-[var(--text-secondary)]">{t('adultHint')}</p>
      {on !== null && <AdultSwitch on={on} onChange={setOn} />}
    </Row>
  );
}

/** Sends a form once per press. When that fails, `problem` says why. */
function useSend(send: () => Promise<unknown>) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await send();
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setBusy(false);
    }
  };
  return { submit, busy, problem: error && <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm">{error}</p> };
}

function Field({ label, onText, ...input }: { label: string; onText: (text: string) => void } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="field-label">{label}</span>
      <input required onChange={(event) => onText(event.target.value)} className="field" {...input} />
    </label>
  );
}

/** Whoever mistyped the address at sign-up would otherwise wait for a message that went to nobody. */
function Email({ user, profile, reload }: { user: User; profile?: CurrentProfileResponse; reload: () => Promise<void> }) {
  const { t } = useI18n();
  const { refreshUser } = useAuth();
  const { toast } = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const waiting = profile?.new_email;
  const { submit, busy, problem } = useSend(async () => {
    const { mailed } = await api.changeEmail(email, password);
    await Promise.all([refreshUser(), reload()]);
    setEmail('');
    setPassword('');
    toast(t(mailed ? 'verifySent' : 'saved'), 'success');
  });
  useLinkOpened(!!waiting, () => { refreshUser(); reload(); });

  const value = [user.email, waiting && `→ ${waiting}`, !user.email_verified && `(${t('notConfirmed')})`].filter(Boolean).join(' ');
  return (
    <Row id="email" title={t('email')} value={value}>
      {!user.has_password ? <p className="text-sm">{t('googleEmail')}</p> : (
        <>
          {waiting && <p className="mb-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">{t('emailWaits', { email: waiting })}</p>}
          {user.email_verified && profile?.email_links && <p className="mb-4 text-sm text-[var(--text-secondary)]">{t('changeEmailHint')}</p>}
          <form onSubmit={submit} className="space-y-4">
            <Field label={t('newEmail')} type="email" autoComplete="email" maxLength={254} value={email} onText={setEmail} />
            <Field label={t('password')} type="password" autoComplete="current-password" value={password} onText={setPassword} />
            {problem}
            <button disabled={busy} className="btn-secondary">{t('changeEmail')}</button>
          </form>
        </>
      )}
    </Row>
  );
}

function Password() {
  const { t } = useI18n();
  const { toast } = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const { submit, busy, problem } = useSend(async () => {
    await api.changePassword(current, next);
    toast(t('passwordChanged'), 'success');
    setCurrent('');
    setNext('');
  });
  return (
    <Row id="password" title={t('password')}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t('currentPassword')} type="password" autoComplete="current-password" value={current} onText={setCurrent} />
        <div>
          <Field label={t('newPassword')} type="password" minLength={8} autoComplete="new-password" aria-describedby="new-password-hint" value={next} onText={setNext} />
          <p id="new-password-hint" className="mt-1 text-sm text-[var(--text-muted)]">{t('passwordHint')}</p>
        </div>
        {problem}
        <p className="flex flex-wrap items-center gap-4">
          <button disabled={busy} className="btn-secondary">{t('changePassword')}</button>
          <Link href="/auth/forgot-password" className="link text-sm">{t('forgotPassword')}</Link>
        </p>
      </form>
    </Row>
  );
}

/** For good, and with everything they published, so it asks for the password first. */
function DeleteAccount({ user }: { user: User }) {
  const { t } = useI18n();
  const { deleteAccount } = useAuth();
  const { toast } = useToast();
  const [proof, setProof] = useState('');
  const { submit, busy, problem } = useSend(async () => {
    await deleteAccount(user.has_password ? { password: proof } : { username: proof });
    toast(t('accountDeleted'), 'success');
  });
  return (
    <Row id="delete" title={t('deleteAccount')}>
      <p className="mb-2">{t('deleteAccountBody')}</p>
      {user.role !== 'reader' && <p className="mb-2">{t('deleteAccountKeep')} <Link href="/dashboard" className="link">{t('myStories')}</Link></p>}
      <form onSubmit={submit} className="mt-4 space-y-4">
        {user.has_password
          ? <Field label={t('password')} type="password" autoComplete="current-password" value={proof} onText={setProof} />
          : <Field label={t('typeUsername', { name: user.username })} type="text" autoComplete="off" autoCapitalize="none" value={proof} onText={setProof} />}
        {problem}
        <button disabled={busy} className="btn-primary !bg-red-700 hover:!bg-red-800">{t('deleteAccount')}</button>
      </form>
    </Row>
  );
}
