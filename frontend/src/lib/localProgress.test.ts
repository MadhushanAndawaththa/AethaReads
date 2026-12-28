import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from './api';
import { adoptLocalProgress, dropAccountProgress, forgetLocalProgress, markSent, readLocalProgress, saveLocalProgress } from './localProgress';

const entry = (slug: string, owner?: string) => ({ slug, title: slug, language: 'si' as const, chapter: 2, total: 5, scroll: 40, owner });
const slugs = () => readLocalProgress().map((item) => item.slug);

describe('the reading position on the device', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('keeps each story once, the latest first, and not more than 30', () => {
    saveLocalProgress(entry('a'), 1);
    saveLocalProgress(entry('b'), 2);
    saveLocalProgress(entry('a'), 3);
    expect(slugs()).toEqual(['a', 'b']);
    forgetLocalProgress('a');
    expect(slugs()).toEqual(['b']);
    for (let i = 0; i < 40; i++) saveLocalProgress(entry(`s${i}`), 10 + i);
    expect(slugs()).toHaveLength(30);
    expect(slugs()[0]).toBe('s39');
  });

  it('does not lose the place when somebody looks something up in an earlier chapter', () => {
    const place = () => { const [{ chapter, scroll, at }] = readLocalProgress(); return [chapter, scroll, at]; };
    saveLocalProgress({ ...entry('a'), chapter: 4, scroll: 60 }, 1);
    saveLocalProgress({ ...entry('a', 'me'), chapter: 2, scroll: 10 }, 2); // signed in since
    expect(place()).toEqual([4, 60, 2]);
    saveLocalProgress({ ...entry('a', 'me'), chapter: 4, scroll: 20 }, 3);
    expect(place()).toEqual([4, 20, 3]);
    saveLocalProgress({ ...entry('a', 'other'), chapter: 1, scroll: 5 }, 4); // somebody else on this device
    expect(place()).toEqual([1, 5, 4]);
  });

  it('starts anew when a completed story was read to its end', () => {
    const again = { ...entry('a'), chapter: 1, scroll: 5 };
    saveLocalProgress({ ...entry('a'), chapter: 5, scroll: 95 }, 1);
    saveLocalProgress(again, 2); // more chapters may come
    expect(readLocalProgress()[0].chapter).toBe(5);
    saveLocalProgress(again, 3, true);
    expect(readLocalProgress()[0].chapter).toBe(1);
  });

  it('knows what has been read to the end, so that it stops asking to go on with it', () => {
    const poem = { ...entry('poem'), chapter: 1, total: 1 };
    saveLocalProgress({ ...poem, scroll: 40 }, 1, true);
    expect(readLocalProgress()[0].finished).toBe(false);
    saveLocalProgress({ ...poem, scroll: 100 }, 2, true);
    expect(readLocalProgress()[0].finished).toBe(true);
    // The last chapter of a story that goes on is not its end.
    saveLocalProgress({ ...entry('a'), chapter: 5, scroll: 100 }, 3, false);
    expect(readLocalProgress()[0].finished).toBe(false);
  });

  it('survives a broken entry', () => {
    localStorage.setItem('aetha-progress', '{oops');
    expect(readLocalProgress()).toEqual([]);
  });

  it('gives a guest\'s reading to the account once, and never one account\'s to another', async () => {
    const send = vi.spyOn(api, 'importProgress').mockResolvedValue({ imported: 1 } as never);
    saveLocalProgress(entry('guest'), 1);
    saveLocalProgress(entry('theirs', 'other'), 2);
    await adoptLocalProgress('me');
    expect(send.mock.calls[0][0].map((item) => item.slug)).toEqual(['guest']);
    await adoptLocalProgress('me');
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('tries again when the connection failed', async () => {
    const send = vi.spyOn(api, 'importProgress').mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ imported: 1 } as never);
    saveLocalProgress(entry('guest'), 1);
    await adoptLocalProgress('me');
    await adoptLocalProgress('me');
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('sends what the connection lost, but only to the account that read it', async () => {
    const send = vi.spyOn(api, 'importProgress').mockResolvedValue({ imported: 1 } as never);
    saveLocalProgress({ ...entry('lost', 'me'), unsent: true }, 1);
    saveLocalProgress({ ...entry('arrived', 'me'), unsent: true }, 2);
    saveLocalProgress({ ...entry('theirs', 'other'), unsent: true }, 3);
    markSent('lost', 99); // an answer to something older or newer says nothing about this one
    markSent('arrived', 2);
    await adoptLocalProgress('me');
    expect(send.mock.calls[0][0].map((item) => item.slug)).toEqual(['lost']);
    await adoptLocalProgress('me');
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('takes the account\'s reading off the device after signing out', () => {
    saveLocalProgress(entry('mine', 'me'), 1);
    saveLocalProgress(entry('guest'), 2);
    dropAccountProgress();
    expect(slugs()).toEqual(['guest']);
  });
});
