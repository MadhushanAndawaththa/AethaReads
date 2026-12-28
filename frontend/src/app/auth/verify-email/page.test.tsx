import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { holdPress } from '@/lib/account';
import { api, ApiError } from '@/lib/api';
import type { User } from '@/lib/types';
import VerifyEmailPage from './page';

let user: Partial<User> | null = null;
const refreshUser = vi.fn();
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('token=abc') }));
vi.mock('@/components/AuthProvider', () => ({ useAuth: () => ({ user, refreshUser }) }));

const refuse = (code: string, status: number) => vi.spyOn(api, 'verifyEmail').mockRejectedValue(new ApiError(code, status, code));

beforeEach(() => { user = null; localStorage.clear(); });

it('confirms the address, also on a device where nobody is signed in', async () => {
  vi.spyOn(api, 'verifyEmail').mockResolvedValue({ message: 'ok' });
  render(<VerifyEmailPage />);
  expect(await screen.findByText(/^Your email is confirmed/)).toBeInTheDocument();
  await waitFor(() => expect(refreshUser).toHaveBeenCalled());
});

it('leads on to what somebody was about to do, and says what it is', async () => {
  vi.spyOn(api, 'verifyEmail').mockResolvedValue({ message: 'ok' });
  holdPress({ id: 'publish:c1', label: 'Publish', confirmed: true, path: '/dashboard/chapter/c1/edit' });
  render(<VerifyEmailPage />);
  expect(await screen.findByRole('link', { name: 'Publish' })).toHaveAttribute('href', '/dashboard/chapter/c1/edit');
});

it('offers a new link when an account still waits for its first one', async () => {
  refuse('link_expired', 400);
  user = { email: 'nimal@example.test', email_verified: false };
  render(<VerifyEmailPage />);
  expect(await screen.findByText('This link no longer works. Ask for a new one.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Send the email again' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Wrong address/ })).toHaveAttribute('href', '/settings#email');
});

// The account is confirmed, but not with the address that this link was for.
it('says which address counts when the link for a new one is too old', async () => {
  refuse('link_expired', 400);
  user = { email: 'old@example.test', email_verified: true };
  render(<VerifyEmailPage />);
  expect(await screen.findByText('This link no longer works. The address of your account is old@example.test.')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings#email');
  expect(screen.queryByText(/^Your email is confirmed/)).toBeNull();
});

it('says so when the address has gone to another account in the meantime', async () => {
  refuse('email_taken', 409);
  render(<VerifyEmailPage />);
  expect(await screen.findByText(/There is already an account with this email/)).toBeInTheDocument();
});
