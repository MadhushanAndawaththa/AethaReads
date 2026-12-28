import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { dropPress, heldPress, rememberSession } from '@/lib/account';
import { api, ApiError } from '@/lib/api';
import type { AuthResponse, User } from '@/lib/types';
import { ConfirmFirstProvider, useAccountPress } from './AccountPress';
import { AuthProvider, useAuth } from './AuthProvider';

const push = vi.fn();
const router = { push };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/novel/bus' }));
HTMLDialogElement.prototype.showModal = function open() { this.open = true; };
HTMLDialogElement.prototype.close = function close() { this.open = false; };

const carriedOut = vi.fn();
function Button({ confirmed }: { confirmed?: boolean }) {
  const press = useAccountPress('rate:bus', 'Rate', (stars: number, late) => { carriedOut(stars, late); }, { confirmed, hash: '#reviews' });
  const { login } = useAuth();
  return <><button onClick={() => press(4)}>Rate</button><button onClick={() => login('a@b.lk', 'secret')}>Sign in</button></>;
}
const page = (confirmed = false) => <AuthProvider><ConfirmFirstProvider><Button confirmed={confirmed} /></ConfirmFirstProvider></AuthProvider>;
const person = (email_verified: boolean) => ({ user: { id: 'u1', username: 'nimal', email: 'nimal@example.test', email_verified } as User } as AuthResponse);
const click = (name: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name })); });

beforeEach(() => {
  localStorage.clear();
  push.mockReset();
  carriedOut.mockReset();
});
afterEach(() => { vi.useRealTimers(); });

it('carries out what a visitor pressed as soon as they are signed in', async () => {
  vi.spyOn(api, 'login').mockResolvedValue(person(false));
  const count = vi.spyOn(api, 'countUse').mockImplementation(() => {});
  render(page());
  await click('Rate');
  expect(push).toHaveBeenCalledWith('/auth/register?next=%2Fnovel%2Fbus%23reviews');
  expect(carriedOut).not.toHaveBeenCalled();
  await click('Sign in');
  expect(carriedOut.mock.calls).toEqual([[4, true]]);
  expect(heldPress()).toBeNull();
  await click('Rate');
  expect(carriedOut).toHaveBeenLastCalledWith(4, false);
  expect(count.mock.calls).toEqual([['press']]); // shows whether this is worth keeping
});

it('waits for the link in the email where the site needs a confirmed address', async () => {
  rememberSession(true);
  const me = vi.spyOn(api, 'getMe').mockResolvedValue(person(false));
  render(page(true));
  await click('Rate');
  expect(await screen.findByRole('dialog')).toHaveTextContent('nimal@example.test');
  expect(carriedOut).not.toHaveBeenCalled();
  expect(push).not.toHaveBeenCalled();

  me.mockResolvedValue(person(true));
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  await waitFor(() => expect(carriedOut.mock.calls).toEqual([[4, true]]));
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('goes on when the link was opened on a phone, while this page stayed in view', async () => {
  vi.useFakeTimers();
  rememberSession(true);
  const me = vi.spyOn(api, 'getMe').mockResolvedValue(person(false));
  await act(async () => { render(page(true)); });
  await click('Rate');
  await act(() => vi.advanceTimersByTimeAsync(2 * 3_600_000));
  expect(screen.getByRole('dialog')).toHaveTextContent('“Rate” is then done for you.');
  expect(carriedOut).not.toHaveBeenCalled();

  me.mockResolvedValue(person(true));
  await act(() => vi.advanceTimersByTimeAsync(5_000));
  expect(carriedOut.mock.calls).toEqual([[4, true]]);
  expect(screen.queryByRole('dialog')).toBeNull();
  me.mockClear();
  await act(() => vi.advanceTimersByTimeAsync(20_000));
  expect(me).not.toHaveBeenCalled();
});

it('does nothing twice when the tab of the link has done it already', async () => {
  rememberSession(true);
  const me = vi.spyOn(api, 'getMe').mockResolvedValue(person(false));
  render(page(true));
  await click('Rate');
  dropPress();
  me.mockResolvedValue(person(true));
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(carriedOut).not.toHaveBeenCalled();
});

it('forgets the press of somebody who closes that question, and does not ask once more after the link', async () => {
  rememberSession(true);
  const me = vi.spyOn(api, 'getMe').mockResolvedValue(person(false));
  render(page(true));
  await click('Rate');
  await click('Close');
  expect(heldPress()).toBeNull();

  me.mockResolvedValue(person(true));
  await click('Rate');
  expect(carriedOut.mock.calls).toEqual([[4, false]]);
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('says so when nobody can be asked who is here', async () => {
  rememberSession(true);
  vi.spyOn(api, 'getMe').mockRejectedValue(new ApiError('No connection', 0));
  render(page());
  await click('Rate');
  expect(carriedOut).not.toHaveBeenCalled();
  expect(push).not.toHaveBeenCalled();
});
