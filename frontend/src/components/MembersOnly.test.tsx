import { act, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { api, ApiError } from '@/lib/api';
import type { AuthResponse } from '@/lib/types';
import { AuthProvider, useAuth } from './AuthProvider';
import { MembersOnly } from './MembersOnly';

const replace = vi.fn();
const router = { replace, push: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/dashboard' }));

function SignOut() {
  const { logout } = useAuth();
  return <button onClick={() => logout()}>Sign out</button>;
}
const page = <AuthProvider><MembersOnly>{(user) => <p>{user.username} <SignOut /></p>}</MembersOnly></AuthProvider>;

beforeEach(() => {
  replace.mockReset();
  localStorage.setItem('aetha-session', '1');
});

it('asks a visitor to sign in, and comes back here afterwards', async () => {
  vi.spyOn(api, 'getMe').mockRejectedValue(new ApiError('expired', 401));
  window.history.replaceState(null, '', '/dashboard?of=me#corrections');
  await act(async () => { render(page); });
  expect(replace.mock.calls).toEqual([['/auth/login?next=%2Fdashboard%3Fof%3Dme%23corrections']]);
});

it('sends home who signs out here, so that nobody else signs in to this page', async () => {
  vi.spyOn(api, 'getMe').mockResolvedValue({ user: { id: 'u1', username: 'nimal' } } as AuthResponse);
  vi.spyOn(api, 'logout').mockResolvedValue({ message: 'bye' });
  render(page);
  const button = await screen.findByRole('button', { name: 'Sign out' });
  await act(async () => button.click());
  expect(replace.mock.calls).toEqual([['/']]);
});
