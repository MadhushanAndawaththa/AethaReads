import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import type { Review } from '@/lib/types';
import { MyRating } from './Stars';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('./AuthProvider', () => { const user = { id: 'u1', username: 'reader' }; return { useAuth: () => ({ user, loading: false }) }; });

it('changes the stars with one tap and leaves the words alone', async () => {
  const review = (overall_rating: number, body: string) => ({ id: 'r1', overall_rating, body }) as Review;
  vi.spyOn(api, 'getMyReview').mockResolvedValue({ review: review(4, 'Kept me awake.'), has_read: true });
  const save = vi.spyOn(api, 'saveReview').mockImplementation(async (_slug, rating, body) => review(rating, body ?? 'Kept me awake.'));
  render(<MyRating slug="bus" />);
  const words = await screen.findByRole<HTMLTextAreaElement>('textbox');

  fireEvent.click(screen.getByRole('button', { name: '5 stars' }));
  await waitFor(() => expect(screen.getByRole('button', { name: '5 stars' })).toHaveAttribute('aria-pressed', 'true'));
  expect(save).toHaveBeenLastCalledWith('bus', 5, undefined);
  expect(words).toHaveValue('Kept me awake.');

  fireEvent.change(words, { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(save).toHaveBeenLastCalledWith('bus', 5, ''));
});
