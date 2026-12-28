// Reading position kept on the device, so people can come back without an account.
import { api } from './api';
import type { NovelLanguage } from './types';

export interface LocalProgress {
  slug: string;
  title: string;
  author?: string;
  language: NovelLanguage;
  chapter: number;
  total: number;
  scroll: number;
  at: number;
  /** Id of the account this was read with. Nobody else on the device may take it over. */
  owner?: string;
  /** The account has not confirmed it yet, for example because the connection was gone. */
  unsent?: boolean;
  /** The story is complete, and was read to its end. */
  finished?: boolean;
}

const KEY = 'aetha-progress';
const LIMIT = 30;

export function readLocalProgress(): LocalProgress[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function store(list: LocalProgress[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, LIMIT)));
  } catch {}
}

/**
 * As in the account, reading only moves forward: opening chapter 2 again to look something up
 * must not lose the place in chapter 9. Only a `completed` story read to its end starts anew.
 */
export function saveLocalProgress(entry: Omit<LocalProgress, 'at'>, at = Date.now(), completed = false): void {
  const list = readLocalProgress();
  const known = list.find((item) => item.slug === entry.slug && (!item.owner || item.owner === entry.owner));
  const readToEnd = completed && known && known.chapter >= entry.total && known.scroll >= 90;
  const place = known && known.chapter > entry.chapter && !readToEnd ? { chapter: known.chapter, scroll: known.scroll } : {};
  const now = { ...entry, ...place, at };
  const finished = completed && now.chapter >= now.total && now.scroll >= 90;
  store([{ ...now, finished }, ...list.filter((item) => item.slug !== entry.slug)].sort((a, b) => b.at - a.at));
}

export function markSent(slug: string, at: number): void {
  store(readLocalProgress().map((item) => (item.slug === slug && item.at === at ? { ...item, unsent: false } : item)));
}

export function forgetLocalProgress(slug: string): void {
  store(readLocalProgress().filter((item) => item.slug !== slug));
}

/** What somebody read before signing in, or without a connection, belongs in their library afterwards. */
export async function adoptLocalProgress(userId: string): Promise<void> {
  const list = readLocalProgress();
  const missing = list.filter((item) => !item.owner || (item.unsent && item.owner === userId));
  if (!missing.length) return;
  try {
    await api.importProgress(missing.map(({ slug, chapter, scroll, at }) => ({
      slug, chapter_number: chapter, scroll_position: scroll, updated_at: new Date(at || Date.now()).toISOString(),
    })));
    store(list.map((item) => (missing.includes(item) ? { ...item, owner: userId, unsent: false } : item)));
  } catch {
    // It stays on the device and is tried again on the next visit.
  }
}

/** Signing out takes the account's reading off a shared device. */
export function dropAccountProgress(): void {
  store(readLocalProgress().filter((item) => !item.owner));
}
