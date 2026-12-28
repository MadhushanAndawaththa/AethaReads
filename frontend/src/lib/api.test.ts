import { afterEach, describe, expect, it, vi } from 'vitest';

import { api } from './api';

function jsonResponse(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('api auth retry flow', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('refreshes the session once after a 401 and retries the original request', async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ error: 'Invalid or expired token' }, 401))
      .mockResolvedValueOnce(jsonResponse({ user: { username: 'reader' }, access_token: 'fresh-token' }, 200))
      .mockResolvedValueOnce(jsonResponse({ user: { id: '1', username: 'reader', display_name: 'Reader', avatar_url: '', role: 'reader', bio: '', created_at: new Date().toISOString() } }, 200));

    vi.stubGlobal('fetch', fetchMock);

    const result = await api.getMe();

    expect(result.user.username).toBe('reader');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/auth/refresh', expect.objectContaining({
      method: 'POST',
      credentials: 'include',
    }));
  });

  it('does not recursively retry the refresh endpoint itself', async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ error: 'No refresh token' }, 401));

    vi.stubGlobal('fetch', fetchMock);

    await expect(api.refresh()).rejects.toThrow('No refresh token');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refreshes once when several requests find the session expired', async () => {
    let fresh = false;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      if (url === '/api/auth/refresh') {
        fresh = true;
        return jsonResponse({ user: { username: 'reader' }, csrf_token: 'fresh' }, 200);
      }
      return fresh ? jsonResponse({ current: 3 }, 200) : jsonResponse({ error: 'expired' }, 401);
    });
    vi.stubGlobal('fetch', fetchMock);

    const answers = await Promise.all([api.getStreak(), api.getStreak()]);

    expect(answers.map((streak) => streak.current)).toEqual([3, 3]);
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/auth/refresh')).toHaveLength(1);
  });

  it('tells a session that has ended from a site that does not answer', async () => {
    const answers = (refresh: Response | Error) => vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockImplementation(async (url) => {
      if (url !== '/api/auth/refresh') return jsonResponse({ error: 'expired' }, 401);
      if (refresh instanceof Error) throw refresh;
      return refresh;
    }));
    answers(jsonResponse({ error: 'No session' }, 401));
    await expect(api.getMe()).rejects.toMatchObject({ status: 401 });
    answers(jsonResponse({ error: 'Restarting' }, 503));
    await expect(api.getMe()).rejects.toMatchObject({ status: 503 });
    answers(new TypeError('Failed to fetch'));
    await expect(api.getMe()).rejects.toMatchObject({ status: 0 });
  });

  it('holds a change back until the page knows who is here', async () => {
    let answer!: (response: Response) => void;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((url) => (url === '/api/auth/me'
      ? new Promise((resolve) => { answer = resolve; })
      : Promise.resolve(jsonResponse({ liked: true, count: 1 }, 200))));
    vi.stubGlobal('fetch', fetchMock);

    const me = api.getMe();
    const like = api.setLike('c1', true);
    await new Promise((resolve) => { setTimeout(resolve, 5); });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/auth/me']);

    answer(jsonResponse({ user: { username: 'reader' }, csrf_token: 'token-1' }, 200));
    await Promise.all([me, like]);
    expect(fetchMock).toHaveBeenLastCalledWith('/api/chapters/c1/like', expect.objectContaining({
      method: 'POST', headers: expect.objectContaining({ 'X-CSRF-Token': 'token-1' }),
    }));
  });
});

describe('lists and stories for adults', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.cookie = 'aetha_adult=; path=/; max-age=0';
  });

  it('asks for them only after the visitor said yes', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => jsonResponse({ data: [], query: '' }, 200));
    vi.stubGlobal('fetch', fetchMock);
    await api.search('බස්');
    document.cookie = 'aetha_adult=1; path=/';
    await api.search('bus & train');
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/search?q=%E0%B6%B6%E0%B7%83%E0%B7%8A',
      '/api/search?q=bus+%26+train&adult=1',
    ]);
  });
});
