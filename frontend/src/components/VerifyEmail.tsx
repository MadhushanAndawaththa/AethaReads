'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useAuth } from './AuthProvider';
import { useI18n } from './I18nProvider';

/** Sends the message with the link once more, and says so in its own place: it may stand in a dialog. */
export function ResendButton() {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState('');
  const send = async () => {
    setBusy(true);
    try {
      await api.resendVerification();
      setAnswer(t('verifySent'));
    } catch (err) {
      setAnswer(errorText(err, t));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {!answer && <button type="button" onClick={send} disabled={busy} className="btn-secondary text-sm">{t('verifyResend')}</button>}
      <span role="status" className="text-sm font-semibold">{answer}</span>
    </>
  );
}

/** The link in an email opens in another tab. Back in this one, the page looks again. */
export function useLinkOpened(waiting: boolean, look: () => unknown) {
  useEffect(() => {
    if (!waiting) return;
    const back = () => { if (document.visibilityState === 'visible') look(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [waiting, look]);
}

/** Reminds people to confirm their address, and goes away by itself once they have. */
export function VerifyEmail() {
  const { t } = useI18n();
  const { user } = useAuth();
  // An address on the same page is no visit for the browser, so the settings hear of it (useOpenRow).
  const settings = usePathname() === '/settings' ? '' : '/settings';

  if (!user || user.email_verified) return null;
  return (
    <section className="mb-8 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4">
      <h2 className="font-bold">{t('verifyTitle')}</h2>
      <p className="mb-3 mt-1 text-sm">{t('verifyBody', { email: user.email })}</p>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-2"><ResendButton /> <a href={`${settings}#email`} className="link py-1 text-sm">{t('wrongAddress')}</a></p>
    </section>
  );
}
