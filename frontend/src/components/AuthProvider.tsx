'use client';

import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { AuthResponse, User } from '@/lib/types';
import { api, ApiError, setCsrfToken } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { adoptLocalProgress, dropAccountProgress } from '@/lib/localProgress';
import { turnPushOff } from '@/lib/push';
import { useI18n } from './I18nProvider';
import { useToast } from './Toast';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  /** Nobody could be asked who is here. The site is asked again until it answers. */
  unsure: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, username: string, password: string) => Promise<void>;
  /** Fails when the site cannot be reached: the person is then still signed in. */
  logout: () => Promise<void>;
  /** For good, with everything the person published. */
  deleteAccount: (proof: Parameters<typeof api.deleteAccount>[0]) => Promise<void>;
  /** Somebody signed out on this very page. */
  left: boolean;
  refreshUser: () => Promise<void>;
  /** Who is signed in, once that is known. Fails without a connection. */
  whoIsHere: () => Promise<User | null>;
}

// Remembers that this browser has signed in, so visitors who never did are not
// charged two failing requests on every page.
const SESSION_HINT = 'aetha-session';
const hint = {
  get: () => { try { return localStorage.getItem(SESSION_HINT) === '1'; } catch { return true; } },
  set: (on: boolean) => { try { if (on) localStorage.setItem(SESSION_HINT, '1'); else localStorage.removeItem(SESSION_HINT); } catch {} },
};

const ASK_AGAIN_MS = 15_000;

/** The session has ended, or the account is suspended or gone. */
const REFUSED = [401, 403, 404];

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [unsure, setUnsure] = useState(false);
  const pathname = usePathname();
  const [leftAt, setLeftAt] = useState('');
  useEffect(() => setLeftAt(''), [pathname]);
  const known = useRef<User | null>(null);
  const answer = useRef<Promise<User | null>>(Promise.resolve(null));

  const meet = useCallback((person: User | null) => {
    known.current = person;
    hint.set(!!person);
    setUser(person);
    return person;
  }, []);

  const welcome = useCallback(async (data: AuthResponse) => {
    if (data.csrf_token) setCsrfToken(data.csrf_token);
    await adoptLocalProgress(data.user.id);
    return meet(data.user);
  }, [meet]);

  const refreshUser = useCallback(async () => {
    answer.current = api.getMe().then(welcome).catch((err) => {
      if (err instanceof ApiError && REFUSED.includes(err.status)) return meet(null);
      // A dropped connection or a restarting server signs nobody out.
      if (known.current) return known.current;
      throw err;
    });
    await answer.current.then(() => setUnsure(false), () => setUnsure(true));
  }, [welcome, meet]);

  useEffect(() => {
    if (!hint.get()) {
      setLoading(false);
      return;
    }
    refreshUser().finally(() => setLoading(false));
  }, [refreshUser]);

  useEffect(() => {
    if (!unsure) return;
    const timer = setInterval(refreshUser, ASK_AGAIN_MS);
    window.addEventListener('online', refreshUser);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', refreshUser);
    };
  }, [unsure, refreshUser]);

  const whoIsHere = useCallback(() => answer.current.catch(() => {
    refreshUser();
    return answer.current;
  }), [refreshUser]);

  const enter = async (data: AuthResponse) => { answer.current = welcome(data); await answer.current; setUnsure(false); };

  const login = async (email: string, password: string) => enter(await api.login(email, password));

  const register = async (email: string, username: string, password: string) => enter(await api.register(email, username, password));

  /** What belongs to the account leaves a device that others may use too. */
  const leave = async () => {
    await turnPushOff().catch(() => {});
    dropAccountProgress();
    setCsrfToken('');
    setLeftAt(pathname);
    answer.current = Promise.resolve(meet(null));
  };

  const logout = async () => {
    // A session that has ended already is as good as signed out.
    await api.logout().catch((err) => { if (err.status !== 401) throw err; });
    await leave();
  };

  const deleteAccount: AuthContextType['deleteAccount'] = async (proof) => {
    await api.deleteAccount(proof);
    await leave();
  };

  return (
    <AuthContext.Provider value={{ user, loading, unsure, login, register, logout, deleteAccount, left: leftAt === pathname, refreshUser, whoIsHere }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

/**
 * For buttons that need an account: gives the person, or sends a visitor to sign in and
 * come back. A press that comes before the page knows who is here waits for the answer.
 */
export function useNeedAccount() {
  const { whoIsHere } = useAuth();
  const { t } = useI18n();
  const { toast } = useToast();
  const router = useRouter();
  const pathname = usePathname();
  return useCallback(async () => {
    try {
      const user = await whoIsHere();
      if (!user) router.push(`/auth/login?next=${encodeURIComponent(pathname)}`);
      return user;
    } catch (err) {
      toast(errorText(err, t), 'error');
      return null;
    }
  }, [whoIsHere, router, pathname, toast, t]);
}
