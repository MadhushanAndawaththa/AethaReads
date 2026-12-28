// Notices on the reader's phone or computer, through the browser's own push service.
import { api } from './api';
import type { Locale } from './i18n';

export type PushState = 'on' | 'off' | 'blocked' | 'unsupported';

const ASKED = 'aetha-notices-asked';

async function current(): Promise<{ registration?: ServiceWorkerRegistration; subscription?: PushSubscription | null }> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return {};
  const registration = await navigator.serviceWorker.getRegistration();
  return { registration, subscription: await registration?.pushManager.getSubscription() };
}

export async function pushState(): Promise<PushState> {
  const { registration, subscription } = await current();
  if (!registration) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return subscription && Notification.permission === 'granted' ? 'on' : 'off';
}

function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const text = atob(key.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(text, (letter) => letter.charCodeAt(0));
}

/** Asks the browser for permission. Call it from a click, or browsers refuse. */
export async function turnPushOn(language: Locale): Promise<PushState> {
  const { registration, subscription } = await current();
  if (!registration) return 'unsupported';
  if ((await Notification.requestPermission()) !== 'granted') return pushState();
  const kept = subscription ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes((await api.getPushKey()).key) });
  await api.turnPushOn(kept.toJSON(), language);
  return 'on';
}

/** Also called when signing out: the next person on this device must not get these notices. */
export async function turnPushOff(): Promise<PushState> {
  const { subscription } = await current();
  if (subscription) {
    await api.turnPushOff(subscription.endpoint).catch(() => {});
    await subscription.unsubscribe();
  }
  return pushState();
}

/** True once per device, and only where a yes would work. Nobody is asked twice. */
export async function shouldAskForPush(): Promise<boolean> {
  try {
    if (localStorage.getItem(ASKED) || (await pushState()) !== 'off') return false;
    localStorage.setItem(ASKED, '1');
    return true;
  } catch {
    return false;
  }
}
