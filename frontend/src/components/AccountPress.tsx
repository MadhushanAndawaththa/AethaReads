'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { accountPage, dropPress, heldPress, holdPress } from '@/lib/account';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useAuth } from './AuthProvider';
import { Dialog } from './Dialog';
import { useI18n } from './I18nProvider';
import { useToast } from './Toast';
import { ResendButton, useLinkOpened } from './VerifyEmail';

const ConfirmFirst = createContext<() => void>(() => {});

/** Asks to open the link in the email, for what the site takes from confirmed addresses only. */
export const useConfirmFirst = () => useContext(ConfirmFirst);

export function ConfirmFirstProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { user, refreshUser } = useAuth();
  const [asked, setAsked] = useState(false);
  const unconfirmed = !!user && !user.email_verified;
  const ask = useCallback(() => setAsked(true), []);
  const close = () => { dropPress(); setAsked(false); };
  // The link opens in another tab. Back in this one, the page goes on by itself.
  useLinkOpened(unconfirmed, refreshUser);
  useEffect(() => { if (!unconfirmed) setAsked(false); }, [unconfirmed]);

  return (
    <ConfirmFirst.Provider value={ask}>
      {children}
      {asked && unconfirmed && (
        <Dialog title={t('verifyTitle')} onClose={close}>
          <p className="mb-5 break-words leading-relaxed">{t('confirmThen', { email: user.email })}</p>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-2"><ResendButton /> <Link href="/settings#email" onClick={() => setAsked(false)} className="link py-1 text-sm">{t('wrongAddress')}</Link></p>
        </Dialog>
      )}
    </ConfirmFirst.Provider>
  );
}

interface Options {
  /** The site takes this from confirmed addresses only. */
  confirmed?: boolean;
  /** The part of the page to come back to, such as #reviews. */
  hash?: string;
}

/**
 * For buttons that need an account. The press of a visitor waits while they join or sign in,
 * and is carried out when they are back: nobody has to find the button again. `act` is told
 * when a press comes from before.
 */
export function useAccountPress<V = void>(id: string, label: string, act: (value: V, late: boolean) => unknown, { confirmed = false, hash = '' }: Options = {}) {
  const { user, whoIsHere } = useAuth();
  const { t } = useI18n();
  const { toast } = useToast();
  const confirmFirst = useConfirmFirst();
  const router = useRouter();
  const path = usePathname() + hash;
  const latest = useRef(act);
  useEffect(() => { latest.current = act; });

  useEffect(() => {
    const held = user && heldPress();
    if (held?.id !== id) return;
    if (confirmed && !user?.email_verified) return confirmFirst();
    dropPress();
    api.countUse('press');
    latest.current(held.value as V, true);
  }, [user, id, confirmed, confirmFirst]);

  // A press that comes before the page knows who is here waits for the answer.
  return useCallback(async (value: V) => {
    try {
      const person = await whoIsHere();
      if (person && (person.email_verified || !confirmed)) return void (await latest.current(value, false));
      holdPress({ id, label, value, confirmed, path });
      if (person) confirmFirst();
      else router.push(accountPage(path));
    } catch (err) {
      toast(errorText(err, t), 'error');
    }
  }, [whoIsHere, id, label, path, confirmed, confirmFirst, router, toast, t]);
}
