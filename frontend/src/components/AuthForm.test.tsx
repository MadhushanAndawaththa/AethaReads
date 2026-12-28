import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { heldPress, holdPress } from '@/lib/account';
import { api, ApiError } from '@/lib/api';
import type { AuthResponse, User } from '@/lib/types';
import ForgotPasswordPage from '@/app/auth/forgot-password/page';
import ResetPasswordPage from '@/app/auth/reset-password/page';
import { AuthForm } from './AuthForm';
import { AuthProvider } from './AuthProvider';

const router = { push: vi.fn(), replace: vi.fn() };
let query = '';
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/auth/register', useSearchParams: () => new URLSearchParams(query) }));
vi.spyOn(api, 'getConfig').mockResolvedValue({ google_login: false });

const form = () => act(async () => { render(<AuthProvider><AuthForm mode="register" /></AuthProvider>); });
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const join = async () => {
  type('Email', 'nimal@example.test');
  type(/Your name/, ' නිමල් ');
  type('Password', 'correct horse 1');
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Create account' })); });
};
const person = { user: { id: 'u1', username: 'nimal', email_verified: true } as User } as AuthResponse;

beforeEach(() => {
  localStorage.clear();
  router.replace.mockReset();
  query = 'next=/novel/bus%23reviews';
});

it('asks for a name in any language, and goes back to where somebody came from', async () => {
  const register = vi.spyOn(api, 'register').mockResolvedValue(person);
  holdPress({ id: 'rate:bus', label: 'Your rating', path: '/novel/bus#reviews' });
  await form();
  expect(screen.getByText(/You need an account for “Your rating”/)).toBeInTheDocument();
  await join();
  expect(register).toHaveBeenCalledWith('nimal@example.test', 'නිමල්', 'correct horse 1');
  expect(router.replace).toHaveBeenLastCalledWith('/novel/bus#reviews');
  expect(heldPress()).not.toBeNull();
});

it('lets in who has joined before and gives the right password', async () => {
  vi.spyOn(api, 'register').mockRejectedValue(new ApiError('taken', 409, 'email_taken'));
  const login = vi.spyOn(api, 'login').mockRejectedValueOnce(new ApiError('wrong', 401, 'wrong_login')).mockResolvedValue(person);
  holdPress({ id: 'follow:train', label: 'Follow', path: '/novel/train' });
  await form();
  expect(heldPress()).toBeNull();
  await join();
  expect(screen.getByRole('alert')).toHaveTextContent('already an account');
  expect(router.replace).not.toHaveBeenCalled();
  await join();
  expect(login).toHaveBeenLastCalledWith('nimal@example.test', 'correct horse 1');
  expect(router.replace).toHaveBeenLastCalledWith('/novel/bus#reviews');
});

it('does not ask twice for the address of somebody who has forgotten the password, and keeps the way back', async () => {
  holdPress({ id: 'rate:bus', label: 'Your rating', path: '/novel/bus#reviews' });
  await form();
  type('Email', 'nimal@example.test');
  cleanup();
  render(<ForgotPasswordPage />);
  expect(screen.getByLabelText('Email')).toHaveValue('nimal@example.test');
  expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/auth/login?next=%2Fnovel%2Fbus%23reviews');
});

it('leaves only the new password to type after choosing one', async () => {
  vi.spyOn(api, 'resetPassword').mockResolvedValue({ message: 'ok', email: 'kamala@example.test' });
  holdPress({ id: 'rate:bus', label: 'Your rating', path: '/novel/bus#reviews' });
  query = 'token=abc';
  render(<ResetPasswordPage />);
  type('New password', 'correct horse 2');
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Change password' })); });
  expect(router.push).toHaveBeenCalledWith('/auth/login?reset=1&next=%2Fnovel%2Fbus%23reviews');
  cleanup();
  await form();
  expect(screen.getByLabelText('Email')).toHaveValue('kamala@example.test');
});

it('shows the password to who wants to check it', async () => {
  await form();
  const field = screen.getByLabelText('Password');
  expect(field).toHaveAttribute('type', 'password');
  fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
  expect(field).toHaveAttribute('type', 'text');
});
