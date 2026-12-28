'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { AgreeTerms, errorStyle, NameField, rememberedNext } from '@/components/AuthForm';
import { useAuth } from '@/components/AuthProvider';
import { useI18n } from '@/components/I18nProvider';
import { LogoMark } from '@/components/Logo';
import { api, ApiError } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { SITE_NAME } from '@/lib/utils';

const Waiting = () => <div className="mx-auto max-w-sm px-4 py-20"><div className="h-32 animate-pulse rounded-lg bg-[var(--bg-secondary)]" /></div>;

/** Google sends people back here. Whoever has an account is signed in already. */
function SignedIn() {
  const { refreshUser } = useAuth();
  const router = useRouter();
  useEffect(() => { refreshUser().then(() => router.replace(rememberedNext())); }, [refreshUser, router]);
  return <Waiting />;
}

/** Somebody new chooses a name first: the one that Google knows would be on everything they publish. */
function Newcomer() {
  const { t } = useI18n();
  const { joinWithGoogle } = useAuth();
  const router = useRouter();
  const [person, setPerson] = useState<{ email: string; name: string } | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.getGoogleNewcomer().then((found) => { setPerson(found); setName(found.name); }).catch(() => router.replace('/auth/login?error=google'));
  }, [router]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await joinWithGoogle(name.trim());
      router.replace(rememberedNext());
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return router.replace('/auth/login?error=google');
      setError(errorText(err, t));
      setBusy(false);
    }
  };

  if (!person) return <Waiting />;
  return (
    <div className="mx-auto w-full max-w-sm px-4 py-12">
      <LogoMark className="mb-5 h-11 w-11" />
      <h1 className="font-display text-3xl font-extrabold leading-tight">{t('joinTitle', { site: SITE_NAME })}</h1>
      <p className="mb-6 mt-1 break-words text-[var(--text-secondary)]">{person.email}</p>
      <form method="post" onSubmit={submit} className="space-y-4">
        <NameField value={name} onText={setName} />
        {error && <p role="alert" className={errorStyle}>{error}</p>}
        <button disabled={busy} className="btn-primary w-full py-3">{t('signUp')}</button>
      </form>
      <AgreeTerms />
    </div>
  );
}

function Callback() {
  return useSearchParams().has('new') ? <Newcomer /> : <SignedIn />;
}

export default function AuthCallbackPage() {
  return <Suspense><Callback /></Suspense>;
}
