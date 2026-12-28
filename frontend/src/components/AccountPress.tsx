'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { accountPage, dropPress, heldPress, holdForLink, holdPress, renewPress, type Press } from '@/lib/account';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useAuth } from './AuthProvider';
import { Dialog } from './Dialog';
import { useI18n } from './I18nProvider';
import { useToast } from './Toast';
import { ResendButton, useLinkOpened } from './VerifyEmail';

const LOOK_EVERY_MS = 5_000;

const ConfirmFirst = createContext<(press: Press) => void>(() => {});

/** Keeps a press that the site takes from confirmed addresses only, and asks to open the link in the email. */
export const useConfirmFirst = () => useContext(ConfirmFirst);

export function ConfirmFirstProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { user, refreshUser } = useAuth();
  const [press, setPress] = useState<Press | null>(null);
  const unconfirmed = !!user && !user.email_verified;
  const asking = unconfirmed && !!press;
  const ask = useCallback((next: Press) => { holdForLink(next); setPress(next); }, []);
  const close = () => { dropPress(); setPress(null); };
  useEffect(() => { if (!unconfirmed) setPress(null); }, [unconfirmed]);

  // As long as the question is on the screen, the press does not grow old.
  const goOn = useCallback(() => {
    if (asking) renewPress();
    return refreshUser();
  }, [asking, refreshUser]);
  // The link opens in another tab. Back in this one, the page goes on by itself.
  useLinkOpened(unconfirmed, goOn);
  // Or it opens on a phone, while this page stays in view on a computer.
  useEffect(() => {
    if (!asking) return;
    const look = async () => {
      if (document.visibilityState === 'visible' && (await api.getMe()).user.email_verified) await goOn();
    };
    const timer = setInterval(() => { look().catch(() => {}); }, LOOK_EVERY_MS);
    return () => clearInterval(timer);
  }, [asking, goOn]);

  return (
    <ConfirmFirst.Provider value={ask}>
      {children}
      {press && unconfirmed && (
        <Dialog title={t('verifyTitle')} onClose={close}>
          <p className="mb-5 break-words leading-relaxed">{press.note} {t('confirmThen', { email: user.email, label: press.label })}</p>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-2"><ResendButton /> <Link href="/settings#email" onClick={() => setPress(null)} className="link py-1 text-sm">{t('wrongAddress')}</Link></p>
        </Dialog>
      )}
    </ConfirmFirst.Provider>
  );
}

/** Carries out a press from before, once the person who made it has what it needs: an account, and for some a confirmed address. */
export function useHeldPress<V>(id: string, act: (value: V) => unknown) {
  const { user } = useAuth();
  const confirmFirst = useConfirmFirst();
  const latest = useRef(act);
  useEffect(() => { latest.current = act; });

  useEffect(() => {
    const held = user && heldPress();
    if (held?.id !== id) return;
    if (held.confirmed && !user?.email_verified) return confirmFirst(held);
    dropPress();
    api.countUse('press');
    latest.current(held.value as V);
  }, [user, id, confirmFirst]);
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
  const { whoIsHere, refreshUser } = useAuth();
  const { t } = useI18n();
  const { toast } = useToast();
  const confirmFirst = useConfirmFirst();
  const router = useRouter();
  const path = usePathname() + hash;
  const latest = useRef(act);
  useEffect(() => { latest.current = act; });
  useHeldPress(id, (value: V) => act(value, true));

  // A press that comes before the page knows who is here waits for the answer.
  return useCallback(async (value: V) => {
    const press = { id, label, value, confirmed, path };
    try {
      let person = await whoIsHere();
      if (person && confirmed && !person.email_verified) {
        // The link may have been opened on another device since this page asked.
        await refreshUser();
        person = await whoIsHere();
      }
      if (!person) {
        holdPress(press);
        router.push(accountPage(path));
      } else if (confirmed && !person.email_verified) confirmFirst(press);
      else await latest.current(value, false);
    } catch (err) {
      toast(errorText(err, t), 'error');
    }
  }, [whoIsHere, refreshUser, id, label, path, confirmed, confirmFirst, router, toast, t]);
}
