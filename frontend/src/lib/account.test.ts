import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { accountPage, dropPress, heldPress, holdPress, maySignedIn, rememberSession } from './account';

beforeEach(() => localStorage.clear());
afterEach(() => { vi.useRealTimers(); });

it('sends new visitors to join, and those who were here before to sign in', () => {
  expect(maySignedIn()).toBe(false);
  expect(accountPage('/novel/bus#reviews')).toBe('/auth/register?next=%2Fnovel%2Fbus%23reviews');
  rememberSession(true);
  expect(maySignedIn()).toBe(true);
  rememberSession(false);
  expect(maySignedIn()).toBe(false);
  expect(accountPage('/')).toBe('/auth/login?next=%2F');
});

it('holds one press for half an hour', () => {
  vi.useFakeTimers();
  const follow = { id: 'follow:bus', label: 'Follow', value: true, path: '/novel/bus' };
  holdPress({ ...follow, id: 'save:bus' });
  holdPress(follow);
  expect(heldPress()).toMatchObject(follow);
  vi.advanceTimersByTime(31 * 60_000);
  expect(heldPress()).toBeNull();
  expect(localStorage).toHaveLength(0);

  holdPress(follow);
  dropPress();
  expect(heldPress()).toBeNull();
  localStorage.setItem('aetha-press', '{broken');
  expect(heldPress()).toBeNull();
});
