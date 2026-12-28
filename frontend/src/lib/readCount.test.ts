import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { api } from './api';
import { countRead } from './readCount';

const HOUR = 60 * 60 * 1000;

describe('counting a read', () => {
  let send: MockInstance<typeof api.recordView>;
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ now: new Date('2026-12-24T08:00:00Z') });
    send = vi.spyOn(api, 'recordView').mockResolvedValue({ ok: true } as Response);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('counts a guest once for each chapter within twelve hours', async () => {
    await countRead('one', 'story', 1, true);
    await countRead('one', 'story', 1, true);
    await countRead('two', 'story', 2, true);
    expect(send.mock.calls).toEqual([['story', 1], ['story', 2]]);
    vi.advanceTimersByTime(13 * HOUR);
    await countRead('one', 'story', 1, true);
    expect(send).toHaveBeenCalledTimes(3);
    expect(Object.keys(JSON.parse(localStorage.getItem('aetha-counted')!))).toEqual(['one']);
  });

  it('tries again when the server was not reached', async () => {
    send.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ ok: false } as Response);
    for (let i = 0; i < 4; i++) await countRead('one', 'story', 1, true);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('leaves accounts to the server, so that two people can share a phone', async () => {
    await countRead('one', 'story', 1, false);
    await countRead('one', 'story', 1, false);
    expect(send).toHaveBeenCalledTimes(2);
    expect(localStorage.length).toBe(0);
  });

  it('survives a broken entry', async () => {
    localStorage.setItem('aetha-counted', '{oops');
    await countRead('one', 'story', 1, true);
    await countRead('one', 'story', 1, true);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
