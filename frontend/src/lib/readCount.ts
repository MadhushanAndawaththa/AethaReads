// Counts a chapter as read. The server counts an account once in twelve hours, but it cannot
// tell guests apart who share an address (a family on one Wi-Fi, a class, phones on a mobile
// network). So the browser of a guest remembers which chapters it has counted.
import { api } from './api';

const KEY = 'aetha-counted';
const AGAIN_AFTER_MS = 12 * 60 * 60 * 1000;

function counted(): Record<string, number> {
  try {
    const all: Record<string, number> = JSON.parse(localStorage.getItem(KEY) || '{}');
    return Object.fromEntries(Object.entries(all).filter(([, at]) => Date.now() - at < AGAIN_AFTER_MS));
  } catch {
    return {};
  }
}

export async function countRead(chapterId: string, slug: string, number: number, guest: boolean): Promise<void> {
  if (guest && chapterId in counted()) return;
  try {
    const { ok } = await api.recordView(slug, number);
    if (ok && guest) localStorage.setItem(KEY, JSON.stringify({ ...counted(), [chapterId]: Date.now() }));
  } catch {
    // Read without a connection: not counted.
  }
}
