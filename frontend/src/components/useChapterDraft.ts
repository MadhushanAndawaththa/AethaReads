import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, ApiError, type ChapterInput } from '@/lib/api';
import { getChapterEditorialError, type ChapterPublicationStatus } from '@/lib/chapterEditorialValidation';
import { errorText } from '@/lib/errors';
import type { Chapter } from '@/lib/types';
import { newId } from '@/lib/utils';
import { useI18n } from './I18nProvider';
import { useToast } from './Toast';

const KEEP_AFTER_MS = 1_000;
const SEND_AFTER_MS = 20_000;

export interface ChapterText {
  title: string;
  content: string;
  note: string;
}

/** What the site has, as far as this page knows. A chapter that is not there yet has no version. */
interface OnSite {
  text: ChapterText;
  version?: string;
  status: ChapterPublicationStatus;
}

/** What the device keeps: the text, the version it was made from, and a second text to choose from. */
interface Copy extends ChapterText {
  base?: string;
  rival?: ChapterText | null;
  /** Id of a new chapter that was sent without an answer. Sent again under this id, it cannot appear twice. */
  sentAs?: string;
}

/** The chapter went online while a draft of it was about to be sent. */
class PublishedMeanwhile extends Error {}

const same = (a: ChapterText, b: ChapterText) =>
  a.content === b.content && a.title.trim() === b.title.trim() && a.note.trim() === b.note.trim();

const stored = (chapter: Chapter): OnSite => ({
  text: { title: chapter.title, content: chapter.content_md || '', note: chapter.author_note ?? '' },
  version: chapter.updated_at,
  status: chapter.status as ChapterPublicationStatus,
});

function begin(key: string, chapter?: Chapter) {
  const site = chapter ? stored(chapter) : { text: { title: '', content: '', note: '' }, status: 'draft' as const };
  let copy: Copy | null = null;
  try { copy = JSON.parse(localStorage.getItem(key) || 'null'); } catch {}
  if (typeof copy?.content !== 'string') return { site, text: site.text, rival: null, restored: false, kept: false };
  const mine = { title: copy.title ?? '', content: copy.content, note: copy.note ?? '' };
  if (same(mine, site.text)) return { site, text: site.text, rival: copy.rival ?? null, restored: false, kept: true };
  if (copy.base === site.version) return { site, text: mine, rival: copy.rival ?? null, restored: true, kept: true, sentAs: copy.sentAs };
  // The chapter was changed elsewhere after this was written. Only the writer knows which is right.
  return { site, text: site.text, rival: mine, restored: false, kept: true };
}

interface Options {
  /** Under this name the device keeps a text that is not on the site yet. */
  name: string;
  chapter?: Chapter;
  /** Brings a new text to the site, under an id that stays the same when it has to be sent again. */
  create: (id: string, body: ChapterInput) => Promise<Chapter>;
  /** Called when a new text has arrived there. */
  onCreated?: (chapter: Chapter) => void;
}

export type ChapterDraft = ReturnType<typeof useChapterDraft>;

/**
 * The text of a chapter while somebody writes it. This device keeps it after every pause, and
 * a draft also goes to the site by itself. The same chapter may be open in another window or
 * on a phone: when both have changed it, both texts stay until the writer has chosen one.
 *
 * Use it with a `key` for each chapter, and only in the browser.
 */
export function useChapterDraft({ name, chapter, create, onCreated }: Options) {
  const { t } = useI18n();
  const { toast } = useToast();
  const storageKey = `aetha-draft-${chapter?.id ?? name}`;
  const [first] = useState(() => begin(storageKey, chapter));

  const [text, setText] = useState(first.text);
  const [onSite, setOnSite] = useState<OnSite>(first.site);
  const [rival, setRival] = useState<ChapterText | null>(first.rival);
  const [restored, setRestored] = useState(first.restored);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const dirty = !same(text, onSite.text);

  const now = useRef({ text, rival });
  useLayoutEffect(() => { now.current = { text, rival }; });
  // Requests follow one another faster than React draws, so they read this and not the state.
  const site = useRef(onSite);
  const know = (next: OnSite) => { site.current = next; setOnSite(next); };

  const sentAs = useRef(first.sentAs);
  const id = useRef(chapter?.id ?? first.sentAs ?? '');
  if (!id.current) id.current = newId();
  /** Sent, but no answer came. It may have arrived all the same. */
  const unanswered = useRef<ChapterText | null>(null);
  const running = useRef<Promise<void> | null>(null);
  const asked = useRef(false);

  // ── On this device ───────────────────────────────────────
  const kept = useRef(first.kept);
  const forget = useCallback(() => {
    try { localStorage.removeItem(storageKey); } catch {}
    kept.current = false;
  }, [storageKey]);
  const keep = useCallback(() => {
    const { text: mine, rival: other } = now.current;
    if (other || !same(mine, site.current.text)) {
      const copy: Copy = { ...mine, base: site.current.version, rival: other, sentAs: sentAs.current };
      try { localStorage.setItem(storageKey, JSON.stringify(copy)); } catch {}
      kept.current = true;
    } else if (kept.current) forget(); // another window's copy is not ours to remove
  }, [storageKey, forget]);

  useEffect(() => {
    const timer = setTimeout(keep, KEEP_AFTER_MS);
    return () => clearTimeout(timer);
  }, [text, onSite, rival, keep]);

  // A phone closes pages in the background without a word.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') keep(); };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      keep();
    };
  }, [keep]);

  const unsaved = dirty || !!rival;
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true; // what older browsers look at
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  // ── To the site ──────────────────────────────────────────
  /** Sends what is on the screen, and gives what the site has now. Null when another version has to be looked at first. */
  const send = async (status: ChapterPublicationStatus, publishAt?: string): Promise<Chapter | null> => {
    const mine = now.current.text;
    const store = () => {
      const body = {
        title: mine.title.trim(), content_md: mine.content, author_note: mine.note.trim(), status,
        publish_at: status === 'scheduled' && publishAt ? new Date(publishAt).toISOString() : undefined,
      };
      const { version } = site.current;
      return version ? api.updateChapter(id.current, version, body) : create(id.current, body);
    };

    let answer: Chapter;
    try {
      answer = await store();
    } catch (err) {
      if (!(err instanceof ApiError) || err.status !== 409) {
        if (err instanceof ApiError && (err.status === 0 || err.status >= 500)) {
          unanswered.current = mine;
          sentAs.current = id.current;
          keep();
        }
        throw err;
      }
      // Something has changed since this page last looked. Is it anything the writer does not know?
      const before = site.current;
      const theirs = stored(await api.getChapterForEdit(id.current));
      know(theirs);
      const ours = same(theirs.text, before.text) || (unanswered.current && same(theirs.text, unanswered.current));
      if (!ours || (before.status === 'published' && theirs.status !== 'published')) {
        setRival(theirs.text);
        return null;
      }
      if (theirs.status === 'published' && status !== 'published') throw new PublishedMeanwhile();
      answer = await store();
    }
    unanswered.current = null;
    know({ ...stored(answer), text: mine });
    setRestored(false);
    setSavedAt(new Date());
    if (same(now.current.text, mine)) forget();
    return answer;
  };

  /** What the writer asks for with a button. Answers "choose" when there are two versions to choose from. */
  const save = async (status: ChapterPublicationStatus, publishAt?: string): Promise<'choose' | void> => {
    if (asked.current) return;
    if (now.current.rival) return 'choose';
    const problem = getChapterEditorialError({ ...now.current.text, status, publishAt });
    setError(problem ? t(problem) : '');
    if (problem) return;

    asked.current = true;
    setBusy(true);
    const isNew = !site.current.version;
    let leaving = false;
    try {
      await running.current; // the version that one makes is the one to go on from
      let asDraft = false;
      const answer = await send(status, publishAt).catch((err) => {
        if (!(err instanceof ApiError) || err.code !== 'confirm_email' || site.current.status === 'published') throw err;
        asDraft = true;
        return send('draft');
      });
      if (!answer) return 'choose';
      toast(t(asDraft ? 'savedAsDraft' : 'saved'), asDraft ? 'info' : 'success');
      leaving = isNew;
      if (isNew) onCreated?.(answer);
    } catch (err) {
      setError(err instanceof PublishedMeanwhile ? t('publishedMeanwhile') : errorText(err, t));
    } finally {
      // After a new chapter another page opens. A second press until then would only confuse.
      if (!leaving) {
        asked.current = false;
        setBusy(false);
      }
    }
  };

  // Only drafts, and only once the writer has settled what the text is: readers must never see
  // a change that nobody asked for, and restored text may be an accident.
  const sendQuietly = useRef(() => {});
  useLayoutEffect(() => {
    sendQuietly.current = () => {
      if (asked.current || running.current || getChapterEditorialError({ ...now.current.text, status: 'draft' })) return;
      running.current = send('draft').then(() => {}, () => {}).finally(() => { running.current = null; });
    };
  });
  const quiet = dirty && !rival && !restored && !!onSite.version && onSite.status === 'draft';
  useEffect(() => {
    if (!quiet) return;
    const timer = setTimeout(() => sendQuietly.current(), SEND_AFTER_MS);
    return () => clearTimeout(timer);
  }, [quiet, text, onSite]);

  return {
    text, dirty, busy, error, setError, savedAt, restored, rival, save,
    status: onSite.status,
    write: useCallback((change: Partial<ChapterText> | ((old: ChapterText) => Partial<ChapterText>)) => {
      setText((old) => ({ ...old, ...(typeof change === 'function' ? change(old) : change) }));
    }, []),
    /** Goes back to the text the site has. */
    discard: () => {
      setText(site.current.text);
      setRestored(false);
      forget();
      if (!site.current.version) {
        // Whatever comes next is another chapter.
        id.current = newId();
        sentAs.current = undefined;
      }
    },
    /** Shows the other version, and keeps the one on the screen as the other. */
    swap: () => {
      if (!rival) return;
      setRival(text);
      setText(rival);
    },
    choose: () => setRival(null),
  };
}
