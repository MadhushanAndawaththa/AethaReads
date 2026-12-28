// What this device remembers about having an account.

const SESSION_HINT = 'aetha-session';
const PRESS = 'aetha-press';
const PRESS_WAITS_MS = 30 * 60_000;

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
}

/** Kept on the device and not in the tab: the link in the email opens in another one. */
export const holdPress = (press: Press) => write(PRESS, JSON.stringify({ ...press, at: Date.now() }));
export const dropPress = () => write(PRESS, null);

export function heldPress(): Press | null {
  try {
    const press = JSON.parse(localStorage.getItem(PRESS) ?? 'null');
    if (typeof press?.id === 'string' && Date.now() - press.at < PRESS_WAITS_MS) return press;
    if (press) dropPress();
  } catch { /* unreadable is as good as none */ }
  return null;
}
