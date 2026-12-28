import { useEffect, useState, type RefObject } from 'react';
import { api } from '@/lib/api';
import { markSent, readLocalProgress, saveLocalProgress } from '@/lib/localProgress';
import type { ChapterReadResponse } from '@/lib/types';
import { useAuth } from './AuthProvider';

const SAVE_AFTER_MS = 2_000;
const ASK_FOR_MS = 3_000;

/** Brings a reader back to the line they left, and remembers how far they get. Returns the percentage read. */
export function useReadingPosition(text: RefObject<HTMLElement | null>, data: ChapterReadResponse): number {
  const { novel_slug: slug, novel_title: title, author, novel_language: language, total_chapters: total } = data;
  const number = data.chapter.chapter_number;
  const completed = data.novel_status === 'completed';
  const { user, loading } = useAuth();
  const [done, setDone] = useState(0);

  useEffect(() => {
    if (loading) return;
    let active = true;
    let waiting: ReturnType<typeof setTimeout> | undefined;
    let scroll = 0;
    let kept = -1;
    let peeking = false;

    const look = () => {
      const box = text.current?.getBoundingClientRect();
      if (!box?.height) return; // already replaced by the next page, which starts at its top
      scroll = Math.round(Math.min(1, Math.max(0, (window.innerHeight - box.top) / box.height)) * 100);
      setDone(scroll);
    };
    const save = () => {
      clearTimeout(waiting);
      waiting = undefined;
      if (scroll === kept || (peeking && scroll < 50)) return;
      peeking = false;
      kept = scroll;
      const at = Date.now();
      saveLocalProgress({ slug, title, author, language, chapter: number, total, scroll, owner: user?.id, unsent: !!user }, at, completed);
      if (user) api.updateProgress(slug, number, scroll).then(() => markSent(slug, at), () => { kept = -1; });
    };
    const onScroll = () => {
      look();
      clearTimeout(waiting);
      waiting = setTimeout(save, SAVE_AFTER_MS);
    };
    // Somebody may leave in the same moment as they scroll, before the browser has said so.
    const onHide = () => { if (document.visibilityState === 'hidden') { look(); save(); } };

    // Go back to the saved line first; saving earlier would overwrite it with the top.
    const resume = async () => {
      const places = readLocalProgress().filter((item) => item.slug === slug).map(({ chapter, scroll, at }) => ({ chapter, scroll, at }));
      if (user) {
        // With a weak signal, the reader is already reading by the time an answer comes.
        const late = new Promise<{ progress: null }>((resolve) => { setTimeout(resolve, ASK_FOR_MS, { progress: null }); });
        const { progress } = await Promise.race([api.getProgress(slug), late]).catch(() => ({ progress: null }));
        if (progress) places.push({ chapter: progress.chapter_number, scroll: progress.scroll_position, at: Date.parse(progress.updated_at) });
      }
      if (!active) return;
      // Opening a chapter far ahead is often just a look. Its middle shows that somebody reads on from there.
      peeking = number > Math.max(0, ...places.map(({ chapter }) => chapter)) + 1;
      // The device and the account may both know a place in this chapter: the later one counts.
      const saved = places.filter((place) => place.chapter === number).sort((a, b) => b.at - a.at)[0]?.scroll ?? 0;
      const box = text.current?.getBoundingClientRect();
      if (box && saved > 5 && saved < 95 && window.scrollY < 50 && !window.location.hash) {
        const top = box.top + window.scrollY + (box.height * saved) / 100 - window.innerHeight;
        if (top > 0) window.scrollTo({ top });
      }
      look();
      save();
      window.addEventListener('scroll', onScroll, { passive: true });
      document.addEventListener('visibilitychange', onHide);
    };
    resume();

    return () => {
      active = false;
      if (waiting) save(); // on to another page of the site
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [loading, user, slug, title, author, language, number, total, completed, text]);

  return done;
}
