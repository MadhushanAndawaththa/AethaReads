// What this device remembers about having an account.

const SESSION_HINT = 'aetha-session';
const PRESS = 'aetha-press';
const PRESS_WAITS_MS = 30 * 60_000;
const LINK_WORKS_MS = 24 * 60 * 60_000;

const write = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* private windows may keep nothing */ }
};

/** False only for visitors who never signed in here. They are spared two failing requests on every page. */
export const maySignedIn = () => { try { return localStorage.getItem(SESSION_HINT) === '1'; } catch { return true; } };
export const rememberSession = (on: boolean) => write(SESSION_HINT, on ? '1' : '0');

/** Where a visitor gets an account: to sign in where somebody has done so before, otherwise to join. */
export function accountPage(next: string): string {
  let known = false;
  try { known = localStorage.getItem(SESSION_HINT) !== null; } catch { /* as if new */ }
  return `/auth/${known ? 'login' : 'register'}?next=${encodeURIComponent(next)}`;
}

/** Something that was pressed and first needs an account, or a confirmed email address. */
export interface Press {
  /** What it does to what, such as "follow:the-last-bus". */
  id: string;
  /** The words on the button. */
  label: string;
  value?: unknown;
  /** The site takes it from confirmed addresses only. */
  confirmed?: boolean;
  /** The page to come back to. */
  path: string;
  /** What has become of it so far. */
  note?: string;
}

// Kept on the device and not in the tab: the link in the email opens in another one.
const hold = (press: Press, ms: number) => write(PRESS, JSON.stringify({ ...press, at: Date.now(), until: Date.now() + ms }));
export const holdPress = (press: Press) => hold(press, PRESS_WAITS_MS);
/** For a press that waits for the link in an email. Many people open that in the evening. */
export const holdForLink = (press: Press) => hold(press, LINK_WORKS_MS);
export const dropPress = () => write(PRESS, null);

/** Signing in on the way to what somebody was about to do. */
export const signInAndGoOn = (more = '') => `/auth/login?${more}next=${encodeURIComponent(heldPress()?.path ?? '/')}`;

/** What was pressed in the last half hour. With `late` also what has waited longer for a link: nobody expects that to happen by itself any more. */
export function heldPress(late = false): Press | null {
  try {
    const press = JSON.parse(localStorage.getItem(PRESS) ?? 'null');
    if (typeof press?.id === 'string' && Date.now() < press.until) return late || Date.now() - press.at < PRESS_WAITS_MS ? press : null;
    if (press) dropPress();
  } catch { /* unreadable is as good as none */ }
  return null;
}

/** Makes what waits for a link new again, unless another tab has done it in the meantime. */
export function renewPress() {
  const press = heldPress(true);
  if (press) holdForLink(press);
}
