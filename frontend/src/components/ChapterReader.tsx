'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { LOCALE_NAMES } from '@/lib/i18n';
import { holdPlace } from '@/lib/paragraphs';
import { countRead } from '@/lib/readCount';
import { canSpeak } from '@/lib/speech';
import { translateHtml, translationTargets, type TranslationLang } from '@/lib/translate';
import { fitsPicture } from '@/lib/quote';
import type { ChapterReadResponse, ReadingSettings, ReadingTheme } from '@/lib/types';
import { DEFAULT_READING_SETTINGS, getReadingSettingsFromStorage, readingTime, saveReadingSettings, warningName } from '@/lib/utils';
import { useAuth } from './AuthProvider';
import { CommentSection } from './CommentSection';
import { EndOfStory } from './EndOfStory';
import { Choice, Option } from './Header';
import { HeartButton } from './HeartButton';
import { Icon } from './Icon';
import { useI18n } from './I18nProvider';
import { ListenBar } from './ListenBar';
import { LoadFailed } from './LoadFailed';
import { QuoteDialog } from './QuoteDialog';
import { ReportButton } from './ReportButton';
import { SaveButton } from './SaveButton';
import { SelectionBar } from './SelectionBar';
import { ShareButton } from './ShareButton';
import { useTheme } from './ThemeProvider';
import { useToast } from './Toast';
import { useLoad } from './useLoad';
import { useReadingPosition } from './useReadingPosition';
import { WriterCard } from './WriterCard';

const READ_AFTER_MS = 10_000;
const TOP_BAR = 64;
const translationKey = (slug: string) => `aetha-translation-${slug}`;

// Set when listening goes on from one chapter to the next, which is a new page.
let keepListening = false;

// Mounted with key={chapter.id}, so every chapter starts from fresh state.
export function ChapterReader({ data }: { data: ChapterReadResponse }) {
  const { chapter, novel_title: novelTitle, novel_slug: slug, novel_language: language, prev_chapter: prev, next_chapter: next, total_chapters: total } = data;
  const number = chapter.chapter_number;
  // One text that is a whole work goes by the title of the work, and there is nowhere to turn to.
  const { one_part: onePart, author, author_username: username } = data;
  const title = onePart ? novelTitle : chapter.title;
  const path = `/novel/${slug}/${number}`;
  const { user } = useAuth();
  const mine = !!user && user.username === username;
  const { t, locale } = useI18n();
  const { theme, setTheme } = useTheme();
  const { toast } = useToast();
  const router = useRouter();

  const [settings, setSettings] = useState<ReadingSettings>(DEFAULT_READING_SETTINGS);
  const [bars, setBars] = useState(true);
  const [panel, setPanel] = useState<'settings' | 'chapters' | null>(null);
  const [showComments, setShowComments] = useState(false);
  const [html, setHtml] = useState(chapter.content);
  const [shown, setShown] = useState<TranslationLang>('original');
  const [translating, setTranslating] = useState(false);
  const [speaks, setSpeaks] = useState(false);
  const [listening, setListening] = useState<'here' | 'top' | null>(null);
  const [picture, setPicture] = useState('');
  const textRef = useRef<HTMLDivElement>(null);
  const commentsRef = useRef<HTMLDivElement>(null);
  const done = useReadingPosition(textRef, data);
  // The same object as long as the text is the same. With a new one, React writes the whole
  // text again, which drops what the reader has selected and the mark of the paragraph being read.
  const markup = useMemo(() => ({ __html: html }), [html]);
  const textLanguage = shown !== 'original' ? shown : language === 'bilingual' ? undefined : language;

  useEffect(() => {
    setSettings(getReadingSettingsFromStorage());
    setSpeaks(canSpeak());
    if (window.location.hash === '#comments') setShowComments(true);
    if (keepListening) {
      keepListening = false;
      setListening('top');
    }
  }, []);

  const change = (partial: Partial<ReadingSettings>) => setSettings((old) => {
    const updated = { ...old, ...partial };
    saveReadingSettings(updated);
    return updated;
  });

  // ── Translation ──────────────────────────────────────────
  // Another choice, or leaving the page, makes a translation that is on its way worthless.
  const round = useRef(0);
  useEffect(() => () => { round.current += 1; }, []);
  const backToPlace = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    backToPlace.current?.();
    backToPlace.current = null;
  }, [html]);

  const translate = useCallback(async (target: TranslationLang) => {
    const mine = ++round.current;
    setTranslating(target !== 'original');
    try {
      const text = target === 'original' ? chapter.content : await translateHtml(chapter.content, language, target);
      if (mine !== round.current) return;
      if (textRef.current) backToPlace.current = holdPlace(textRef.current, TOP_BAR);
      setHtml(text);
      setShown(target);
      try { localStorage.setItem(translationKey(slug), target); } catch {}
    } catch {
      if (mine === round.current) toast(t('translateFailed'), 'error');
    } finally {
      if (mine === round.current) setTranslating(false);
    }
  }, [slug, chapter.content, language, toast, t]);

  // Someone reading a translation keeps it in the next chapter.
  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(translationKey(slug)); } catch {}
    const target = translationTargets(language).find((code) => code === saved);
    if (target) translate(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Count a read once somebody has really had the chapter in front of them for a while. It
  // may have been opened in another tab, to be read later.
  const guest = !user;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const watch = () => {
      clearTimeout(timer);
      if (document.visibilityState !== 'visible') return;
      timer = setTimeout(() => {
        document.removeEventListener('visibilitychange', watch);
        countRead(chapter.id, slug, number, guest);
      }, READ_AFTER_MS);
    };
    watch();
    document.addEventListener('visibilitychange', watch);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', watch);
    };
  }, [chapter.id, slug, number, guest]);

  // ── Controls ─────────────────────────────────────────────
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 8) return;
      setBars(y < last || y < 80);
      last = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest('input, textarea, select, dialog') || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key === 'Escape') setPanel(null);
      if (event.key === 'ArrowLeft' && prev) router.push(`/novel/${slug}/${prev}`);
      if (event.key === 'ArrowRight' && next) router.push(`/novel/${slug}/${next}`);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prev, next, slug, router]);

  const stopListening = useCallback(() => setListening(null), []);
  const chapterHeard = useCallback(() => {
    setListening(null);
    if (!next) return;
    keepListening = true;
    router.push(`/novel/${slug}/${next}`);
  }, [next, slug, router]);

  const openComments = () => {
    setShowComments(!showComments);
    if (!showComments) requestAnimationFrame(() => commentsRef.current?.scrollIntoView({ behavior: 'smooth' }));
  };

  const slider = (label: string, key: 'fontSize' | 'lineHeight' | 'maxWidth', min: number, max: number, step: number, className = '') => (
    <label className={`block px-3 py-2 ${className}`}>
      <span className="mb-1.5 flex justify-between text-xs text-[var(--text-muted)]"><span>{label}</span><span>{settings[key]}</span></span>
      <input type="range" min={min} max={max} step={step} value={settings[key]} onChange={(event) => change({ [key]: Number(event.target.value) })} className="w-full accent-brand-600" />
    </label>
  );

  const translations = (
    <Choice label={t(translating ? 'translating' : 'translate')}>
      {(['original', ...translationTargets(language)] as TranslationLang[]).map((code) => (
        <Option key={code} on={shown === code} lang={code === 'original' ? undefined : code} disabled={translating && code !== 'original'} onClick={() => {
          if (code === shown && !translating) return;
          if (code !== 'original') api.countUse('translate');
          translate(code);
        }}>{code === 'original' ? t('original') : LOCALE_NAMES[code]}</Option>
      ))}
    </Choice>
  );

  // Poems travel as pictures, so that comes first where the whole poem fits on one. The link is there too.
  const share = (look = 'btn-secondary') => (data.novel_type === 'poetry' && shown === 'original' && fitsPicture(html)
    ? <button onClick={() => setPicture(textRef.current?.innerText ?? '')} className={look}><Icon name="share" className="h-4 w-4" /> {t('share')}</button>
    : <ShareButton path={path} title={onePart ? `${title} – ${author}` : `${novelTitle}: ${title}`} className={look} />);

  const barStyle = 'fixed inset-x-0 z-40 bg-[var(--bg-primary)] border-[var(--border-color)] transition-transform duration-200';
  const iconButton = 'flex h-11 w-11 items-center justify-center rounded-md hover:bg-[var(--bg-hover)]';

  return (
    <>
      <div className={`${barStyle} top-0 border-b ${bars || panel ? '' : '-translate-y-full'}`}>
        <div className="mx-auto flex h-14 max-w-4xl items-center gap-1 px-2">
          <Link href={`/novel/${slug}`} className="flex min-w-0 flex-1 items-center gap-2 px-2 text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
            <Icon name="back" /> <span className="truncate">{novelTitle}</span>
          </Link>
          {speaks && <button onClick={() => { setPanel(null); setListening(listening ? null : 'here'); }} aria-pressed={!!listening} aria-label={t('listen')} title={t('listen')} className={`${iconButton} ${listening ? 'text-[var(--accent)]' : ''}`}><Icon name="listen" /></button>}
          {total > 1 && <button onClick={() => setPanel(panel === 'chapters' ? null : 'chapters')} aria-expanded={panel === 'chapters'} aria-label={t('chapters')} title={t('chapters')} className={iconButton}><Icon name="list" /></button>}
          <button onClick={() => setPanel(panel === 'settings' ? null : 'settings')} aria-expanded={panel === 'settings'} aria-label={t('readingSettings')} title={t('readingSettings')} className={iconButton}><Icon name="text" /></button>
        </div>
        <div className="h-0.5 bg-brand-600" style={{ width: `${done}%` }} />
      </div>

      {panel && (
        <>
          <div className="fixed inset-0 z-40 bg-black/30" onClick={() => setPanel(null)} />
          <div role="dialog" aria-label={t(panel === 'settings' ? 'readingSettings' : 'chapters')} className="card animate-slide-up safe-area-bottom fixed inset-x-0 bottom-0 z-50 max-h-[75vh] overflow-y-auto rounded-b-none p-2 shadow-xl md:inset-x-auto md:bottom-auto md:right-[max(1rem,calc(50vw-28rem))] md:top-16 md:w-80 md:rounded-b-lg">
            {panel === 'settings' ? (
              <>
                <Choice label={t('theme')}>
                  {([['light', 'themeLight'], ['dark', 'themeDark'], ['sepia', 'themeSepia']] as const).map(([name, key]) => (
                    <Option key={name} on={theme === name} onClick={() => setTheme(name as ReadingTheme)}>{t(key)}</Option>
                  ))}
                </Choice>
                {slider(t('textSize'), 'fontSize', 14, 32, 1)}
                {slider(t('lineSpacing'), 'lineHeight', 1.4, 2.4, 0.1)}
                {slider(t('width'), 'maxWidth', 520, 960, 20, 'hidden md:block')}
                <Choice label={t('font')}>
                  <Option on={settings.fontFamily === 'serif'} onClick={() => change({ fontFamily: 'serif' })}>{t('serif')}</Option>
                  <Option on={settings.fontFamily === 'sans'} onClick={() => change({ fontFamily: 'sans' })}>{t('sans')}</Option>
                </Choice>
                {translations}
              </>
            ) : <Contents slug={slug} current={number} />}
          </div>
        </>
      )}

      <article className="mx-auto px-5 pb-10 pt-24" style={{ maxWidth: settings.maxWidth }}>
        {mine && <WriterCard chapter={chapter} onePart={!!onePart} share={share('btn-primary text-sm')} />}
        <header className="mb-10">
          {!onePart && <p className="mb-1 text-sm text-[var(--text-muted)]">{t('chapterN', { n: number })} / {total} · {readingTime(chapter.word_count, t)}</p>}
          <h1 className="font-display text-3xl font-extrabold leading-tight md:text-4xl">{title}</h1>
          {onePart && (
            <>
              {chapter.title !== title && <p className="mt-1 text-lg font-semibold text-[var(--text-secondary)]">{chapter.title}</p>}
              <p className="mt-2 text-[var(--text-secondary)]">
                {username ? <Link href={`/user/${username}`} className="link">{author}</Link> : author}
                <span className="text-sm text-[var(--text-muted)]"> · {readingTime(chapter.word_count, t)}</span>
              </p>
              {!!data.warnings?.length && <p className="mt-2 text-sm text-[var(--text-secondary)]"><strong>{t('contentWarnings')}:</strong> {data.warnings.map((warning) => warningName(warning, locale)).join(', ')}</p>}
            </>
          )}
          {/* Offered where it is likely to be needed: the story is not in the language of the menus. */}
          {(language !== locale || shown !== 'original') && <div className="-mx-3 mt-3 max-w-sm" aria-busy={translating}>{translations}</div>}
          {shown !== 'original' && <p className="mt-2 text-sm text-[var(--text-muted)]">{t('machineNote')}</p>}
        </header>

        {/* The backend renders Markdown and strips every unsafe tag before storing this. */}
        <div
          ref={textRef}
          id="chapter-content"
          lang={textLanguage}
          onClick={() => { if (!listening && window.getSelection()?.isCollapsed !== false) setBars((on) => !on); }}
          className={`reader-content ${settings.fontFamily === 'serif' ? 'font-reading' : 'font-sans'}`}
          style={{ fontSize: settings.fontSize, lineHeight: settings.lineHeight }}
          dangerouslySetInnerHTML={markup}
        />
      </article>

      <div className="mx-auto max-w-[680px] px-5 pb-28 md:pb-16">
        {chapter.author_note && (
          <aside className="mb-6 rounded-lg bg-[var(--bg-secondary)] px-5 py-4">
            <h2 className="mb-1 text-sm font-semibold text-[var(--text-muted)]">{t('authorNote')}</h2>
            <p className="whitespace-pre-line break-words leading-relaxed">{chapter.author_note}</p>
          </aside>
        )}
        <div className="actions mb-6">
          <HeartButton chapterId={chapter.id} count={chapter.like_count} />
          <button onClick={openComments} aria-expanded={showComments} className="btn-secondary"><Icon name="comment" className="h-4 w-4" /> <span>{t('comments')}{data.comment_count > 0 && <span className="ml-1.5 tabular-nums opacity-80">{data.comment_count}</span>}</span></button>
          {share()}
          {/* A story has it on its own page, which readers of a single text do not pass. */}
          {onePart && <SaveButton slug={slug} />}
        </div>
        <div className="flex gap-3">
          {/* Phones have it in the bar at the bottom of the screen. */}
          {prev && <Link href={`/novel/${slug}/${prev}`} rel="prev" className="btn-secondary hidden flex-1 py-3 md:inline-flex"><Icon name="back" className="h-4 w-4" /> {t('previous')}</Link>}
          {next && <Link href={`/novel/${slug}/${next}`} rel="next" className="btn-primary flex-[2] py-3">{t('chapterN', { n: next })} <Icon name="forward" className="h-4 w-4" /></Link>}
        </div>
        {/* Right below the button that opens them, and before what leads on to other stories. */}
        <div ref={commentsRef} id="comments" className="scroll-mt-20">{showComments && <CommentSection chapterId={chapter.id} authorUsername={username} />}</div>
        {!next && <EndOfStory data={data} />}
        <p className="mt-10 text-center"><ReportButton targetType="chapter" targetId={chapter.id} /></p>
      </div>

      {total > 1 && (
        <div className={`${barStyle} safe-area-bottom bottom-0 border-t md:hidden ${bars ? '' : 'translate-y-full'}`}>
          <div className="flex h-14 items-stretch text-sm font-semibold">
            {prev ? <Link href={`/novel/${slug}/${prev}`} className="flex flex-1 items-center justify-center gap-1 text-[var(--text-secondary)]"><Icon name="back" className="h-4 w-4" /> {t('previous')}</Link> : <span className="flex-1" />}
            <button onClick={() => setPanel('chapters')} className="px-4 tabular-nums text-[var(--text-muted)]">{number} / {total}</button>
            {next ? <Link href={`/novel/${slug}/${next}`} className="flex flex-1 items-center justify-center gap-1 text-[var(--accent)]">{t('next')} <Icon name="forward" className="h-4 w-4" /></Link> : <span className="flex-1" />}
          </div>
        </div>
      )}

      {listening && <ListenBar key={shown} text={textRef} title={title} language={textLanguage} fromTop={listening === 'top'} onEnd={chapterHeard} onClose={stopListening} />}
      <SelectionBar text={textRef} chapterId={chapter.id} path={path} novelTitle={novelTitle} author={author} canCorrect={shown === 'original' && !!username && !mine} />
      {picture && <QuoteDialog quote={picture} title={title} author={author} path={path} text={textRef} onClose={() => setPicture('')} />}
    </>
  );
}

function Contents({ slug, current }: { slug: string; current: number }) {
  const { t } = useI18n();
  const { data: chapters, error, reload } = useLoad(slug, async () => (await api.getNovelBySlug(slug)).chapters ?? []);
  const currentRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => currentRef.current?.scrollIntoView({ block: 'center' }), [chapters]);

  return (
    <div className="min-h-40">
      <p className="px-3 py-2 font-semibold">{t('chapters')}</p>
      {!chapters && !!error && <LoadFailed onRetry={reload} />}
      {chapters?.map(({ id, chapter_number: n, title }) => (
        <Link key={id} ref={n === current ? currentRef : undefined} href={`/novel/${slug}/${n}`} prefetch={false} aria-current={n === current ? 'page' : undefined}
          className={`flex gap-3 rounded px-3 py-2.5 text-sm hover:bg-[var(--bg-hover)] ${n === current ? 'font-semibold text-[var(--accent)]' : ''}`}>
          <span className="w-6 text-right tabular-nums text-[var(--text-muted)]">{n}</span><span className="min-w-0 flex-1">{title}</span>
        </Link>
      ))}
    </div>
  );
}
