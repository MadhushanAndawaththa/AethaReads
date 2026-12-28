'use client';

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { api } from '@/lib/api';
import { LOCALE_NAMES, type Locale } from '@/lib/i18n';
import { lines } from '@/lib/paragraphs';
import { languageOf, loadVoices, pickVoice, speechPieces } from '@/lib/speech';
import { Dialog } from './Dialog';
import { Icon } from './Icon';
import { useI18n } from './I18nProvider';

const SPEEDS = [0.8, 1, 1.2, 1.5];
const SPEED_KEY = 'aetha-listen-speed';
const TOP_BAR = 64;
const BOTTOM_BAR = 96;

interface Props {
  text: RefObject<HTMLElement | null>;
  title: string;
  /** Language of the text on the screen; undefined for mixed stories. */
  language?: Locale;
  /** Starts at the title instead of at the paragraph on the screen. */
  fromTop: boolean;
  /** The chapter has been read to its end. */
  onEnd: () => void;
  onClose: () => void;
}

/** Reads the chapter aloud, marks the paragraph or line being read and keeps it in view. */
export function ListenBar({ text, title, language, fromTop, onEnd, onClose }: Props) {
  const { t } = useI18n();
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [missing, setMissing] = useState<Locale | null>(null);
  const [done, setDone] = useState(0);
  const at = useRef({ block: 0, piece: 0 });
  // Stopping a voice also makes it report that it finished. A report from an earlier
  // round than the present one means nothing.
  const round = useRef(0);
  const spoken = useRef<SpeechSynthesisUtterance[]>([]);
  const endRef = useRef(onEnd);
  useEffect(() => { endRef.current = onEnd; });

  const mark = useCallback((block?: HTMLElement) => {
    text.current?.querySelectorAll('.being-read').forEach((old) => old.classList.remove('being-read'));
    if (!block) return;
    block.classList.add('being-read');
    const { top, bottom, height } = block.getBoundingClientRect();
    const end = window.innerHeight - BOTTOM_BAR;
    if (top < TOP_BAR || bottom > end) block.scrollIntoView({ block: height > end - TOP_BAR ? 'start' : 'center', behavior: 'smooth' });
  }, [text]);

  const stop = useCallback(() => {
    round.current++;
    speechSynthesis.cancel();
    spoken.current = [];
  }, []);

  const play = useCallback(async (rate: number) => {
    const root = text.current;
    if (!root) return;
    const interrupted = speechSynthesis.speaking || speechSynthesis.pending;
    stop();
    const mine = round.current;
    const voices = await loadVoices();
    // Straight after a stop, some browsers swallow what comes next.
    if (interrupted) await new Promise((resolve) => { setTimeout(resolve, 80); });
    if (mine !== round.current) return;

    const blocks = lines(root);
    const main = language ?? languageOf(root.textContent ?? '') ?? 'en';
    const voice = pickVoice(voices, main);
    if (!voice && voices.length) {
      setMissing(main);
      return;
    }
    setPlaying(true);

    const queue: SpeechSynthesisUtterance[] = [];
    const say = (words: string, block: number, piece: number) => {
      const utterance = new SpeechSynthesisUtterance(words);
      // A line in another language gets its own voice, if the device has one.
      const own = languageOf(words) ?? main;
      utterance.voice = (own !== main && pickVoice(voices, own)) || voice;
      utterance.lang = utterance.voice?.lang ?? { en: 'en-GB', si: 'si-LK', ta: 'ta-LK' }[own];
      utterance.rate = rate;
      utterance.onstart = () => {
        if (mine !== round.current) return;
        at.current = { block, piece };
        setDone(blocks.length ? ((block + 1) / blocks.length) * 100 : 0);
        if (piece <= 0) mark(blocks[block]);
      };
      queue.push(utterance);
    };
    if (at.current.block < 0) say(title, -1, 0);
    blocks.forEach((block, i) => {
      if (i < at.current.block) return;
      speechPieces(block.textContent ?? '').forEach((words, j) => {
        if (i > at.current.block || j >= at.current.piece) say(words, i, j);
      });
    });

    const last = queue[queue.length - 1];
    if (!last) return onClose();
    last.onend = () => {
      if (mine !== round.current) return;
      setPlaying(false);
      mark();
      endRef.current();
    };
    queue.forEach((utterance) => {
      utterance.onerror = (event) => {
        if (mine !== round.current) return;
        stop();
        setPlaying(false);
        // The voice is on the list, but its data was never downloaded.
        if (event.error !== 'not-allowed') setMissing(main);
      };
      speechSynthesis.speak(utterance);
    });
    spoken.current = queue; // some browsers forget an utterance nobody holds, and with it its end
  }, [text, title, language, mark, stop, onClose]);

  useEffect(() => {
    let rate = 1;
    try { rate = SPEEDS.find((value) => String(value) === localStorage.getItem(SPEED_KEY)) ?? 1; } catch {}
    setSpeed(rate);
    const blocks = text.current ? lines(text.current) : [];
    const visible = blocks.findIndex((block) => block.getBoundingClientRect().bottom > TOP_BAR);
    at.current = { block: fromTop || visible <= 0 ? -1 : visible, piece: 0 };
    play(rate);
    return () => { stop(); mark(); };
    // Runs once: the bar is mounted anew for every chapter and every language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A press on a paragraph reads on from there.
  useEffect(() => {
    const root = text.current;
    if (!root) return;
    const jump = (event: MouseEvent) => {
      if (!window.getSelection()?.isCollapsed) return;
      const block = lines(root).findIndex((item) => item.contains(event.target as Node));
      if (block < 0) return;
      at.current = { block, piece: 0 };
      play(speed);
    };
    root.addEventListener('click', jump);
    return () => root.removeEventListener('click', jump);
  }, [text, play, speed]);

  // A phone that locks itself goes quiet, so its screen stays on while it reads.
  useEffect(() => {
    if (!playing || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    const keep = () => {
      if (document.visibilityState === 'visible') navigator.wakeLock.request('screen').then((sentinel) => { lock = sentinel; }).catch(() => {});
    };
    keep();
    document.addEventListener('visibilitychange', keep);
    return () => {
      document.removeEventListener('visibilitychange', keep);
      lock?.release().catch(() => {});
    };
  }, [playing]);

  // Counted once each time somebody opens the player, not for every chapter it goes on to.
  useEffect(() => { if (!fromTop) api.countUse('listen'); }, [fromTop]);

  const toggle = () => {
    if (!playing) return play(speed);
    stop();
    setPlaying(false);
  };

  const faster = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    setSpeed(next);
    try { localStorage.setItem(SPEED_KEY, String(next)); } catch {}
    if (playing) play(next);
  };

  if (missing) {
    const name = LOCALE_NAMES[missing];
    return (
      <Dialog title={t('noVoiceTitle', { language: name })} onClose={onClose}>
        <p className="mb-3 leading-relaxed text-[var(--text-secondary)]">{t('noVoiceAndroid', { language: name })}</p>
        <p className="mb-5 leading-relaxed text-[var(--text-secondary)]">{t('noVoiceComputer')}</p>
        <button onClick={onClose} className="btn-primary w-full">{t('done')}</button>
      </Dialog>
    );
  }

  return (
    <div role="region" aria-label={t('listen')} className="safe-area-bottom fixed inset-x-0 bottom-0 z-[45] border-t border-[var(--border-color)] bg-[var(--bg-card)] shadow-2xl md:inset-x-auto md:bottom-4 md:left-1/2 md:w-96 md:-translate-x-1/2 md:rounded-lg md:border">
      <div className="h-0.5 bg-brand-600 transition-[width]" style={{ width: `${done}%` }} />
      <div className="flex h-16 items-center gap-2 px-3">
        <button onClick={toggle} aria-label={t(playing ? 'pause' : 'play')} className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-600 text-white hover:bg-brand-700"><Icon name={playing ? 'pause' : 'play'} filled={!playing} /></button>
        <span className="min-w-0 flex-1 truncate px-2 text-sm font-semibold">{title}</span>
        <button onClick={faster} aria-label={`${t('speed')} ${speed}×`} className="flex h-11 min-w-14 items-center justify-center rounded-md font-bold tabular-nums hover:bg-[var(--bg-hover)]">{speed}×</button>
        <button onClick={onClose} aria-label={t('stopListening')} className="flex h-11 w-11 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"><Icon name="close" /></button>
      </div>
    </div>
  );
}
