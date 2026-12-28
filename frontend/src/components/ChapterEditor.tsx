'use client';

import { useRouter } from 'next/navigation';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { MAX_CHAPTER_LETTERS, type ChapterPublicationStatus } from '@/lib/chapterEditorialValidation';
import { formatTime } from '@/lib/dates';
import { readDocx, readOldFontPaste, type Imported } from '@/lib/docx';
import { errorText } from '@/lib/errors';
import { convertFinishedWord, singlishToSinhala } from '@/lib/singlish';
import type { Chapter, Novel } from '@/lib/types';
import { readingTime, toLocalInput } from '@/lib/utils';
import { Icon } from './Icon';
import { useI18n } from './I18nProvider';
import { useToast } from './Toast';
import { useChapterDraft, type ChapterDraft, type ChapterText } from './useChapterDraft';

const MAX_FILE_BYTES = 20_000_000;
const SINGLISH_KEY = 'aetha-singlish';

type Field = HTMLInputElement | HTMLTextAreaElement;

const countWords = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** Puts signs such as ** around the words of each line. Next to a space, or across lines, they would show as they are. */
export const markWords = (text: string, sign: string) =>
  text.replace(/^([ \t]*(?:(?:[-*+>]|#{1,6}|\d+[.)])[ \t]+)*)(.*?)([ \t]*)$/gm, (line, before, words, after) => (words ? before + sign + words + sign + after : line));

const wantsSinglish = () => { try { return localStorage.getItem(SINGLISH_KEY) === '1'; } catch { return false; } };

/** Whether words typed in English letters turn into Sinhala. A device remembers the last answer. */
export function useSinglish() {
  const [on, setOn] = useState(wantsSinglish);
  const turn = (next: boolean) => {
    setOn(next);
    try { localStorage.setItem(SINGLISH_KEY, next ? '1' : '0'); } catch {}
  };
  return [on, turn] as const;
}

interface Kind {
  /** This text is the whole work, and not a chapter of it. */
  whole?: boolean;
  verse?: boolean;
}

/**
 * Where a writer is after saving. A text that has just come out opens as its readers see it,
 * ready to be shared. A draft stays under the hands of its writer. Its address then leads to
 * it (see useSavedDraft), because opened again this page would be an empty one.
 */
export function useAfterSaving() {
  const router = useRouter();
  return (slug: string, { id, novel_id: novelId, chapter_number: number, status }: Chapter, was?: ChapterPublicationStatus): boolean => {
    if (status === 'draft' || was === 'published') {
      if (was) return false;
      const address = new URL(window.location.href);
      address.searchParams.set('draft', id);
      window.history.replaceState(null, '', address);
      return false;
    }
    router.replace(status === 'published' ? `/novel/${slug}/${number}` : `/dashboard/novel/${novelId}`);
    return true;
  };
}

/** Mounted with a `key` for each chapter, and only in the browser. */
export function ChapterEditor({ novel, chapter }: { novel: Pick<Novel, 'id' | 'slug' | 'language' | 'novel_type'>; chapter?: Chapter }) {
  const helper = useSinglish();
  const after = useAfterSaving();
  const draft = useChapterDraft({
    name: `new-${novel.id}`, chapter, create: (id, body) => api.createChapter(novel.id, id, body), onSaved: (saved, was) => after(novel.slug, saved, was),
  });
  return <TextEditor verse={novel.novel_type === 'poetry'} draft={draft} helper={novel.language === 'si' || novel.language === 'bilingual' ? helper : undefined} due={chapter?.status === 'scheduled' ? chapter.published_at : undefined} />;
}

interface TextEditorProps extends Kind {
  draft: ChapterDraft;
  /** The switch from `useSinglish`, where the text may be in Sinhala. */
  helper?: ReturnType<typeof useSinglish>;
  /** When a scheduled text comes out. */
  due?: string;
  /** Further fields: before the title, after the text, and those that few people need. */
  above?: ReactNode;
  children?: ReactNode;
  details?: ReactNode;
}

export function TextEditor({ draft, helper, whole = false, verse = false, due, above, children, details }: TextEditorProps) {
  const { t } = useI18n();
  const { toast } = useToast();
  const { text, write, dirty, busy, error, setError, savedAt, restored, rival, status, save, discard, swap, choose } = draft;
  const { content, note } = text;

  const [publishAt, setPublishAt] = useState(due ? toLocalInput(new Date(due)) : '');
  const [wantsTime, setWantsTime] = useState(status === 'scheduled');
  const [preview, setPreview] = useState<string | null>(null);
  const [oldFont, setOldFont] = useState('');
  const [hadNote] = useState(note !== '');
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const versionsRef = useRef<HTMLDivElement>(null);

  const longestTitle = whole ? 200 : 300;
  const singlish = !!helper?.[0];
  const scheduling = wantsTime && status !== 'published';

  const submit = async (wanted: 'draft' | 'published' | 'scheduled') => {
    if ((await save(wanted, publishAt)) === 'choose') requestAnimationFrame(() => versionsRef.current?.scrollIntoView({ block: 'center' }));
  };

  // ── Typing ───────────────────────────────────────────────
  // Text set from here sends the caret to the end. It is put back as soon as the text is on
  // the screen: any later, and a fast writer's next letter would land in the wrong place.
  const afterRender = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    afterRender.current?.();
    afterRender.current = null;
  });

  /** Where the last letter was typed. Only a word that is being typed turns into Sinhala, not one that stood there before. */
  const typedAt = useRef(-1);
  const typing = (name: keyof ChapterText) => ({
    value: text[name],
    readOnly: busy,
    spellCheck: !singlish,
    // Phones like to begin with a capital letter, which stands for another Sinhala letter.
    ...(singlish && { autoCapitalize: 'none', autoCorrect: 'off' }),
    onChange: ({ target }: React.ChangeEvent<Field>) => {
      const caret = target.selectionStart ?? target.value.length;
      const typed = target.value.length === text[name].length + 1;
      const converted = singlish && typed ? convertFinishedWord(target.value, caret) : null;
      typedAt.current = typed ? caret : -1;
      write({ [name]: converted?.text ?? target.value });
      if (converted) afterRender.current = () => target.setSelectionRange(converted.caret, converted.caret);
    },
    // The last word has no space after it, so it is finished when the writer leaves the box.
    onBlur: ({ target }: React.FocusEvent<Field>) => {
      const caret = target.selectionStart ?? -1;
      const { value } = target;
      if (singlish && caret === typedAt.current && !/^[A-Za-z]/.test(value.slice(caret))) {
        const done = convertFinishedWord(`${value.slice(0, caret)}\n`, caret + 1);
        if (done) write({ [name]: done.text.slice(0, -1) + value.slice(caret) });
      }
      typedAt.current = -1;
    },
  });

  /** Replaces what is selected, and selects `from`..`to` afterwards. */
  const replaceSelection = (change: (chosen: string) => { words: string; from: number; to: number }) => {
    const area = areaRef.current;
    if (!area || busy) return;
    const { selectionStart: start, selectionEnd: end } = area;
    const { words, from, to } = change(content.slice(start, end));
    write({ content: content.slice(0, start) + words + content.slice(end) });
    afterRender.current = () => {
      area.focus();
      area.setSelectionRange(start + from, start + to);
    };
  };

  const mark = (sign: string) => replaceSelection((chosen) => {
    const words = chosen.trim() ? markWords(chosen, sign) : sign + sign;
    // One line stays selected without the signs, so that a second sign can go around it.
    const inner = words.indexOf(sign) + sign.length;
    return chosen.includes('\n') ? { words, from: 0, to: words.length } : { words, from: inner, to: words.lastIndexOf(sign) };
  });
  const sceneBreak = () => replaceSelection(() => ({ words: '\n\n---\n\n', from: 7, to: 7 }));

  const linePrefix = (prefix: string) => {
    const area = areaRef.current;
    if (!area || busy) return;
    const { selectionStart: from, selectionEnd: to } = area;
    const start = from && content.lastIndexOf('\n', from - 1) + 1;
    write({ content: content.slice(0, start) + prefix + content.slice(start) });
    afterRender.current = () => {
      area.focus();
      area.setSelectionRange(from + prefix.length, to + prefix.length);
    };
  };

  const paste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const found = busy ? null : readOldFontPaste(event.clipboardData.getData('text/html'), verse);
    if (!found) return;
    event.preventDefault();
    setOldFont(found.font);
    const area = event.currentTarget;
    // This way the browser's own Undo still works.
    if (!document.execCommand('insertText', false, found.text)) write({ content: content.slice(0, area.selectionStart) + found.text + content.slice(area.selectionEnd) });
  };

  const importFile = async (file?: File) => {
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;
    setError('');
    if (file.size > MAX_FILE_BYTES) return setError(t('importTooLarge'));
    let found: Imported;
    try {
      found = /\.docx$/i.test(file.name) ? await readDocx(await file.arrayBuffer(), verse) : { title: '', text: (await file.text()).replace(/\r\n?/g, '\n').trim(), font: '' };
      // What an old .doc, a PDF or a picture looks like when it is read as text.
      if (!found.text || found.text.includes('\0')) throw new Error('no text');
    } catch {
      return setError(t('importFailed'));
    }
    if ([...found.text].length > MAX_CHAPTER_LETTERS) return setError(t('importTooLarge'));
    api.countUse('import');
    write((old) => {
      // Where the chapter has a name already, the heading of the file stays in the text.
      const added = old.title && found.title ? `## ${found.title}\n\n${found.text}` : found.text;
      return {
        title: old.title || (found.title || file.name.replace(/\.[^.]+$/, '')).slice(0, longestTitle),
        content: old.content.trim() ? `${old.content.trimEnd()}\n\n${added}` : added,
      };
    });
    setOldFont(found.font);
  };

  const showPreview = async () => {
    if (preview !== null) return setPreview(null);
    try {
      setPreview((await api.previewChapter(content)).content);
    } catch (err) {
      toast(errorText(err, t), 'error');
    }
  };

  const words = countWords(content);
  const lastWord = singlish ? /[A-Za-z]+$/.exec(content.slice(0, areaRef.current?.selectionStart ?? content.length))?.[0] : undefined;
  const tool = 'touch-compact flex h-10 min-w-10 items-center justify-center rounded px-2 text-sm hover:bg-[var(--bg-hover)]';

  return (
    <form onSubmit={(event) => { event.preventDefault(); submit(scheduling ? 'scheduled' : 'published'); }}>
      {rival && (
        <div ref={versionsRef} role="alert" className="mb-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          <p className="mb-3">{t(dirty ? 'versionMine' : 'versionSaved')}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={swap} className="btn-secondary text-sm">{t('versionOther')}</button>
            <button type="button" onClick={choose} className="btn-secondary text-sm">{t('versionKeep')}</button>
          </div>
        </div>
      )}
      {restored && !rival && (
        <p className="mb-4 flex flex-wrap items-center gap-3 rounded-md bg-[var(--bg-secondary)] px-4 py-3 text-sm">
          {t('draftRestored')} <button type="button" onClick={discard} className="link">{t('discard')}</button>
        </p>
      )}

      {above}
      {/* Before the first field: who has no Sinhala keyboard needs it from the first letter on. */}
      {helper && (
        <div className="mb-4 text-sm">
          <label className="flex min-h-11 items-center gap-2 font-semibold">
            <input type="checkbox" checked={singlish} onChange={(event) => helper[1](event.target.checked)} className="h-5 w-5 shrink-0 accent-brand-600" />
            {t('singlish')}
          </label>
          {singlish && (
            <p className="text-[var(--text-muted)]">
              {t('singlishHelp')} <span className="text-[var(--text-secondary)]">a අ · aa ආ · ae ඇ · th ත · t ට · dh ද · d ඩ · N ණ · L ළ · sh ශ · Sh ෂ · x ං · zdh ඳ · zg ඟ · B ඹ · f ෆ</span>
            </p>
          )}
        </div>
      )}
      <label className="mb-4 block">
        <span className="field-label">{t(whole ? 'title' : 'chapterTitle')}</span>
        <input {...typing('title')} maxLength={longestTitle} required className="field font-display text-xl font-bold"
          // Enter would publish the text.
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); areaRef.current?.focus(); } }} />
      </label>

      <div className="card overflow-hidden focus-within:border-[var(--accent)]">
        <div className="flex flex-wrap items-center gap-0.5 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] p-1">
          {([
            ['bold', 'B', 'font-bold', () => mark('**')],
            ['italic', 'I', 'font-reading italic', () => mark('*')],
            ['heading', 'H', 'font-semibold', () => linePrefix('## ')],
            ['quoteText', '“', 'text-lg', () => linePrefix('> ')],
            ['sceneBreak', '❖', '', sceneBreak],
          ] as const).map(([key, sign, look, act]) => (
            // A press keeps the writer in the text: the words stay selected and a phone's keyboard stays open.
            <button key={key} type="button" onMouseDown={(event) => event.preventDefault()} onClick={act} className={`${tool} ${look}`} aria-label={t(key)} title={t(key)}>{sign}</button>
          ))}
          <button type="button" className={tool} onClick={() => fileRef.current?.click()}><Icon name="open" className="mr-1 h-4 w-4" />{t('importFile')}</button>
          <input ref={fileRef} type="file" accept=".docx,.txt,.md,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" className="sr-only" tabIndex={-1} aria-label={t('importFile')} onChange={(event) => importFile(event.target.files?.[0])} />
          <button type="button" className={`${tool} ml-auto font-semibold ${preview !== null ? 'bg-[var(--bg-hover)]' : ''}`} aria-pressed={preview !== null} onClick={showPreview}>{t('preview')}</button>
        </div>
        {preview !== null ? (
          <div className="reader-content min-h-[55vh] px-5 py-6 font-reading text-lg leading-loose" dangerouslySetInnerHTML={{ __html: preview }} />
        ) : (
          <textarea
            ref={areaRef} {...typing('content')} onPaste={paste} aria-label={t(whole ? 'pieceText' : 'chapterText')} placeholder={t('chapterPlaceholder')}
            className="block min-h-[55vh] w-full resize-y bg-transparent px-5 py-5 font-reading !text-lg leading-loose outline-none placeholder:text-[var(--text-muted)]"
          />
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--border-color)] bg-[var(--bg-secondary)] px-4 py-2 text-sm text-[var(--text-muted)]">
          <span>{t('words', { n: words })}</span>
          {words > 0 && <span>{readingTime(words, t)}</span>}
          {lastWord && <span lang="si" className="font-semibold text-[var(--text-primary)]">{lastWord} → {singlishToSinhala(lastWord)}</span>}
          <span className="ml-auto" aria-live="polite">{savedAt && !dirty && `${t('saved')} ${formatTime(savedAt)}`}</span>
        </div>
      </div>

      {oldFont && <p role="status" className="mt-3 rounded-md border border-emerald-600/40 bg-emerald-600/10 px-4 py-3 text-sm">{t('oldFontConverted', { font: oldFont })}</p>}

      {children && <div className="mt-4">{children}</div>}

      <details open={hadNote} className="mb-5 mt-4">
        <summary className="cursor-pointer py-2 text-sm font-semibold">{t(details ? 'moreDetails' : 'addNote')}</summary>
        <div className="mt-1 space-y-5">
          {details}
          <label className="block">
            <span className={details ? 'field-label' : 'sr-only'}>{t('addNote')}</span>
            <textarea {...typing('note')} rows={3} maxLength={1000} aria-describedby="note-hint" className="field resize-y" />
            <span id="note-hint" className="mt-1 block text-sm text-[var(--text-muted)]">{t('noteHint')}</span>
          </label>
        </div>
      </details>

      {error && <p role="alert" className="mb-4 rounded-md border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm">{error}</p>}

      {scheduling && (
        <label className="mb-4 block max-w-xs">
          <span className="field-label">{t('publishAt')}</span>
          <input type="datetime-local" value={publishAt} min={toLocalInput(new Date())} onChange={(event) => setPublishAt(event.target.value)} className="field" />
        </label>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button disabled={busy} className="btn-primary px-6 py-3">{busy ? t('saving') : t(scheduling ? 'schedule' : status === 'published' ? 'saveChanges' : 'publishNow')}</button>
        {/* As a draft, a published chapter would vanish for its readers. The list of chapters can do that. */}
        {status !== 'published' && <button type="button" disabled={busy} onClick={() => submit('draft')} className="btn-secondary py-3">{t('saveDraft')}</button>}
        {status !== 'published' && (
          <label className="ml-1 flex min-h-11 items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={scheduling} onChange={(event) => setWantsTime(event.target.checked)} className="h-5 w-5 accent-brand-600" /> {t('schedule')}
          </label>
        )}
      </div>
    </form>
  );
}
