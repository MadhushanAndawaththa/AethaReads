import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useLoad, usePages } from './useLoad';

describe('loading', () => {
  it('ignores the late answer to an earlier question', async () => {
    const answers: Record<string, (value: string) => void> = {};
    const { result, rerender } = renderHook(({ id }) => useLoad(id, () => new Promise<string>((resolve) => { answers[id] = resolve; })), { initialProps: { id: 'a' } });
    rerender({ id: 'b' });
    await act(async () => answers.b('second'));
    await act(async () => answers.a('first'));
    expect(result.current.data).toBe('second');
  });

  it('keeps what is on the screen when loading it again fails', async () => {
    const load = vi.fn().mockResolvedValueOnce('shown').mockRejectedValueOnce(new Error('offline'));
    const { result } = renderHook(() => useLoad('a', load));
    await waitFor(() => expect(result.current.data).toBe('shown'));
    await act(() => result.current.reload());
    expect(result.current).toMatchObject({ data: 'shown', error: new Error('offline') });
  });

  it('tells a list that could not be loaded from an empty one', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([]);
    const { result } = renderHook(() => useLoad<string[]>('a', load));
    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.data).toBeUndefined();
    await act(() => result.current.reload());
    expect(result.current).toMatchObject({ data: [], error: undefined });
  });

  it('adds page after page, without entries that moved from one to the next', async () => {
    const pages: Record<number, string[]> = { 1: ['a', 'b'], 2: ['b', 'c'] };
    const load = vi.fn(async (page: number) => ({ data: pages[page].map((id) => ({ id })), page, per_page: 2, total: 3, total_pages: 2 }));
    const { result } = renderHook(() => usePages('x', load));
    await waitFor(() => expect(result.current.items).toHaveLength(2));
    load.mockRejectedValueOnce(new Error('offline'));
    await act(async () => result.current.more?.load());
    expect(result.current.more).toMatchObject({ failed: true, loading: false });
    await act(async () => result.current.more?.load());
    expect(result.current.items?.map(({ id }) => id)).toEqual(['a', 'b', 'c']);
    expect(result.current.more).toBeUndefined();
    act(() => result.current.change((items) => items.slice(1), -1));
    expect(result.current).toMatchObject({ items: [{ id: 'b' }, { id: 'c' }], total: 2 });
  });
});
