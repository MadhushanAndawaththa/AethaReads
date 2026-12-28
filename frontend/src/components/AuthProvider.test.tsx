import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from '@/lib/api';
import { readLocalProgress, saveLocalProgress } from '@/lib/localProgress';
import type { AuthResponse } from '@/lib/types';
import { AuthProvider, useAuth } from './AuthProvider';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/' }));

const wrapper = ({ children }: { children: ReactNode }) => <AuthProvider>{children}</AuthProvider>;
const here = { user: { id: 'u1', username: 'reader' } } as AuthResponse;
const me = vi.spyOn(api, 'getMe');

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('aetha-session', '1');
  me.mockReset();
});
afterEach(() => { vi.useRealTimers(); });

describe('who is here', () => {
  it('is asked again while the site does not answer, and nobody is signed out for that', async () => {
    vi.useFakeTimers();
    me.mockRejectedValueOnce(new ApiError('Restarting', 503)).mockResolvedValue(here);
    const { result } = renderHook(useAuth, { wrapper });
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(result.current).toMatchObject({ user: null, loading: false, unsure: true });
    expect(localStorage.getItem('aetha-session')).toBe('1');
    await act(() => vi.advanceTimersByTimeAsync(16_000));
    expect(result.current).toMatchObject({ user: here.user, unsure: false });

    me.mockRejectedValue(new ApiError('No connection', 0));
    await act(() => result.current.refreshUser());
    expect(result.current).toMatchObject({ user: here.user, unsure: false });
    expect(await result.current.whoIsHere()).toBe(here.user);
  });

  it('is nobody once the session has ended', async () => {
    me.mockRejectedValue(new ApiError('expired', 401));
    const { result } = renderHook(useAuth, { wrapper });
    await waitFor(() => expect(result.current).toMatchObject({ user: null, loading: false, unsure: false }));
    expect(localStorage.getItem('aetha-session')).toBeNull();
  });

  it('stays the same when signing out fails, and leaves nothing behind when it works', async () => {
    me.mockResolvedValue(here);
    const { result } = renderHook(useAuth, { wrapper });
    await waitFor(() => expect(result.current.user).toBe(here.user));
    saveLocalProgress({ slug: 'bus', title: 'Bus', language: 'en', chapter: 2, total: 5, scroll: 10, owner: 'u1' });

    const out = vi.spyOn(api, 'logout').mockRejectedValueOnce(new ApiError('No connection', 0));
    await act(() => expect(result.current.logout()).rejects.toThrow());
    expect(result.current.user).toBe(here.user);
    expect(readLocalProgress()).toHaveLength(1);

    out.mockResolvedValue({ message: 'bye' });
    await act(() => result.current.logout());
    expect(result.current).toMatchObject({ user: null, left: true });
    expect(readLocalProgress()).toHaveLength(0);
  });

  it('is nobody after the account was deleted, but not after a wrong password', async () => {
    me.mockResolvedValue(here);
    const { result } = renderHook(useAuth, { wrapper });
    await waitFor(() => expect(result.current.user).toBe(here.user));
    saveLocalProgress({ slug: 'bus', title: 'Bus', language: 'en', chapter: 2, total: 5, scroll: 10, owner: 'u1' });

    const gone = vi.spyOn(api, 'deleteAccount').mockRejectedValueOnce(new ApiError('Password is incorrect', 401));
    await act(() => expect(result.current.deleteAccount({ password: 'guess' })).rejects.toThrow());
    expect(result.current.user).toBe(here.user);
    expect(readLocalProgress()).toHaveLength(1);

    gone.mockResolvedValue({ message: 'bye' });
    await act(() => result.current.deleteAccount({ password: 'right' }));
    expect(result.current).toMatchObject({ user: null, left: true });
    expect(localStorage.getItem('aetha-session')).toBeNull();
    expect(readLocalProgress()).toHaveLength(0);
  });
});
