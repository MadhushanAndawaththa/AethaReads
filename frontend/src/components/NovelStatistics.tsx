'use client';

import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { NovelStats } from '@/lib/types';
import type { MessageKey } from '@/lib/i18n';
import { formatDay, formatShortDay } from '@/lib/dates';
import { formatNumber } from '@/lib/utils';
import { Icon } from './Icon';
import { useI18n } from './I18nProvider';
import { LoadFailed } from './LoadFailed';
import { Empty } from './novels';
import { useLoad } from './useLoad';

/** The few numbers a writer can act on: is anybody reading, and where do they stop? In a poem or a
 * story of one piece nobody stops between chapters, so it says how the text was received. */
export function NovelStatistics({ id, piece }: { id: string; piece: boolean }) {
  const { t } = useI18n();
  const { data: stats, error, reload } = useLoad(id, () => api.getNovelStats(id));

  if (!stats) return error ? <LoadFailed onRetry={reload} /> : <div className="h-96 animate-pulse rounded-lg bg-[var(--bg-secondary)]" />;
  const most = Math.max(...stats.chapters.map((chapter) => chapter.reads), 0);
  if (!most) return <Empty title={t('noReadsYet')} />;
  const [{ likes, comments }] = stats.chapters;
  const figures: [number, MessageKey][] = piece ? [[likes, 'likes'], [comments, 'comments'], [stats.saves, 'saves']] : [[stats.followers, 'followers'], [stats.saves, 'saves']];

  return (
    <div className="space-y-12">
      <DayChart days={stats.days} />

      {!piece && <section>
        <h2 className="text-lg font-bold">{t('readsPerChapter')}</h2>
        {stats.chapters.length > 1 && <p className="text-sm text-[var(--text-muted)]">{t('readsPerChapterHint')}</p>}
        <ol className="mt-3 border-t border-[var(--border-color)] text-sm">
          {stats.chapters.map((chapter) => (
            <li key={chapter.number} className="border-b border-[var(--border-color)] py-2.5">
              <span className="flex items-baseline gap-4">
                <span className="min-w-0 flex-1 truncate">{chapter.number}. {chapter.title}</span>
                <Count icon="heart" value={chapter.likes} label={t('likes')} />
                <Count icon="comment" value={chapter.comments} label={t('comments')} />
                <span className="w-14 text-right font-semibold tabular-nums">{formatNumber(chapter.reads)}<span className="sr-only"> {t('reads')}</span></span>
              </span>
              <span className="mt-1.5 block h-2 rounded-r bg-[var(--accent)]" style={{ width: `${(chapter.reads / most) * 100}%` }} />
            </li>
          ))}
        </ol>
      </section>}

      <dl className="flex flex-wrap gap-x-10 gap-y-4">
        {figures.map(([value, label]) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-sm text-[var(--text-muted)]">{t(label, { n: value })}</dt>
            <dd className="text-2xl font-bold">{formatNumber(value)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Count({ icon, value, label }: { icon: 'heart' | 'comment'; value: number; label: string }) {
  return (
    <span className="flex w-9 items-center gap-1 self-center tabular-nums text-[var(--text-muted)]">
      <Icon name={icon} className="h-4 w-4" /> {value}<span className="sr-only"> {label}</span>
    </span>
  );
}

/** The next round number whose half is round too: 2, 4, 6, 8, 10, 20, 40 … */
export function roundTop(value: number): number {
  const size = 10 ** Math.floor(Math.log10(Math.max(value, 1)));
  return [1, 2, 4, 6, 8, 10].map((step) => step * size).find((top) => top >= Math.max(value, 2) && top % 2 === 0) ?? 10 * size;
}

function DayChart({ days }: { days: NovelStats['days'] }) {
  const { t, locale } = useI18n();
  const plot = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const total = days.reduce((sum, { reads }) => sum + reads, 0);
  const top = roundTop(Math.max(...days.map(({ reads }) => reads)));
  const last = days.length - 1;
  const at = picked ?? last;
  const readout = `${formatDay(days[at].day, locale)}: ${t('readsN', { n: days[at].reads })}`;

  // The pointer only has to be over the day, not on its column.
  const point = (event: React.PointerEvent) => {
    const box = plot.current?.getBoundingClientRect();
    if (box) setPicked(Math.min(last, Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * days.length))));
  };
  const step = (event: React.KeyboardEvent) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!move) return;
    event.preventDefault();
    setPicked(Math.min(last, Math.max(0, at + move)));
  };

  return (
    <section>
      <h2 className="text-lg font-bold">{t('readsPerDay')}</h2>
      <p className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="text-4xl font-bold">{formatNumber(total)}</span>
        <span className="text-sm text-[var(--text-secondary)]">{picked !== null && readout}</span>
      </p>
      {table ? (
        <table className="mt-4 w-full max-w-sm text-sm">
          <thead><tr className="border-b border-[var(--border-color)] text-left text-[var(--text-muted)]"><th className="py-2 font-semibold">{t('day')}</th><th className="text-right font-semibold">{t('reads')}</th></tr></thead>
          <tbody>{[...days].reverse().map(({ day, reads }) => <tr key={day} className="border-b border-[var(--border-color)]"><td className="py-2">{formatDay(day, locale)}</td><td className="text-right tabular-nums">{reads}</td></tr>)}</tbody>
        </table>
      ) : (
        <div className="mt-4 flex gap-2 text-xs text-[var(--text-muted)]">
          <div aria-hidden="true" className="flex h-40 flex-col justify-between text-right tabular-nums leading-none"><span>{formatNumber(top)}</span><span>{formatNumber(top / 2)}</span><span>0</span></div>
          <div className="min-w-0 flex-1">
            <div
              ref={plot} role="slider" tabIndex={0} aria-label={t('readsPerDay')} aria-valuemin={0} aria-valuemax={last} aria-valuenow={at} aria-valuetext={readout}
              onPointerMove={point} onPointerDown={point} onPointerLeave={(event) => { if (event.pointerType === 'mouse') setPicked(null); }} onKeyDown={step}
              className="relative flex h-40 touch-pan-y border-b border-[var(--border-color)] before:absolute before:inset-x-0 before:top-0 before:border-t before:border-[var(--border-color)] after:absolute after:inset-x-0 after:top-1/2 after:border-t after:border-[var(--border-color)]"
            >
              {days.map(({ day, reads }, i) => (
                <span key={day} className={`relative z-10 flex flex-1 items-end justify-center px-px ${picked === i ? 'bg-[var(--bg-hover)]' : ''}`}>
                  {reads > 0 && <span className="w-full max-w-6 rounded-t bg-[var(--accent)]" style={{ height: `max(2px, ${(reads / top) * 100}%)` }} />}
                </span>
              ))}
            </div>
            <p aria-hidden="true" className="mt-1.5 flex justify-between"><span>{formatShortDay(days[0].day, locale)}</span><span>{formatShortDay(days[Math.floor(last / 2)].day, locale)}</span><span>{formatShortDay(days[last].day, locale)}</span></p>
          </div>
        </div>
      )}
      <button onClick={() => setTable(!table)} aria-pressed={table} className="link mt-2 text-sm">{t(table ? 'showChart' : 'showNumbers')}</button>
    </section>
  );
}
