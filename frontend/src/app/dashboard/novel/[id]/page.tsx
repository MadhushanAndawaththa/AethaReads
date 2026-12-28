'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { useConfirm } from '@/components/ConfirmDialog';
import { Corrections } from '@/components/Corrections';
import { Icon } from '@/components/Icon';
import { useI18n } from '@/components/I18nProvider';
import { LoadFailed } from '@/components/LoadFailed';
import { NovelForm } from '@/components/NovelForm';
import { NovelStatistics } from '@/components/NovelStatistics';
import { Empty } from '@/components/novels';
import { ShareButton } from '@/components/ShareButton';
import { useToast } from '@/components/Toast';
import { useHashTab } from '@/components/useHashTab';
import { useLoad } from '@/components/useLoad';
import { api } from '@/lib/api';
import { formatDayTime } from '@/lib/dates';
import { errorText } from '@/lib/errors';
import type { MessageKey } from '@/lib/i18n';
import type { ChapterBulkAction } from '@/lib/types';
import { moderated, storyPath } from '@/lib/utils';

const STATUS_COLOUR: Record<string, string> = { published: 'text-emerald-700 dark:text-emerald-400', scheduled: 'text-sky-700 dark:text-sky-400', draft: 'text-[var(--rating)]' };

const TABS = ['chapters', 'statistics', 'corrections', 'settings'] as const;

export default function ManageNovelPage() {
  const { id } = useParams<{ id: string }>();
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [exporting, setExporting] = useState(false);
  const [tab, setTab] = useHashTab(TABS);
  // Once opened, the settings stay on the page. A look at another tab must not empty them.
  const [settings, setSettings] = useState(false);
  if (tab === 'settings' && !settings) setSettings(true);

  const { data, error, reload, change } = useLoad(id, async () => {
    const [{ novel, pending_corrections: pending }, { data: chapters }] = await Promise.all([api.getMyNovel(id), api.getMyChapters(id)]);
    return { novel, pending, chapters: chapters ?? [] };
  });
  if (!data || !user) return error ? <LoadFailed error={error} onRetry={reload} /> : <div className="h-96 animate-pulse rounded-lg bg-[var(--bg-secondary)]" />;
  const { novel, chapters, pending } = data;
  // A poem or a short story in one piece. The word "chapter" would only confuse its writer.
  const piece = novel.status === 'completed' && chapters.length === 1;
  const all = chapters.length > 0 && selected.length === chapters.length;

  const bulk = async (action: ChapterBulkAction, label: string) => {
    if (!(await confirm({ message: `${label}: ${t('chaptersN', { n: selected.length })}?`, confirmLabel: label, cancelLabel: t('cancel'), danger: action === 'delete' }))) return;
    try {
      await api.bulkChapterAction(id, { action, chapter_ids: selected });
      setSelected([]);
      toast(t('saved'), 'success');
    } catch (err) {
      toast(errorText(err, t), 'error');
    }
    reload();
  };

  const download = async () => {
    setExporting(true);
    try {
      const url = URL.createObjectURL(await api.exportNovel(id));
      const link = Object.assign(document.createElement('a'), { href: url, download: `${novel.title}.docx` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      api.countUse('export');
    } catch (err) {
      toast(errorText(err, t), 'error');
    } finally {
      setExporting(false);
    }
  };

  const actions = selected.length > 0 && (
    <>
      <button onClick={() => bulk('publish', t('publishNow'))} className="btn-secondary px-3 py-1.5">{t('publishNow')}</button>
      <button onClick={() => bulk('draft', t('draft'))} className="btn-secondary px-3 py-1.5">{t('draft')}</button>
      <button onClick={() => bulk('delete', t('delete'))} className="btn-secondary px-3 py-1.5 !text-[var(--accent)]">{t('delete')}</button>
    </>
  );

  const removeNovel = async () => {
    if (!(await confirm({ message: `${t('delete')}: ${novel.title}?${piece ? '' : ` ${t('chaptersN', { n: chapters.length })}.`}`, confirmLabel: t('delete'), cancelLabel: t('cancel'), danger: true }))) return;
    try {
      await api.deleteNovel(id);
      router.push('/dashboard');
    } catch (err) {
      toast(errorText(err, t), 'error');
    }
  };

  return (
    <>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="min-w-0 font-display text-3xl font-extrabold leading-tight">{novel.title}</h1>
        <div className="flex shrink-0 flex-wrap gap-2">
          {novel.chapter_count > 0 && !novel.hidden && <><Link href={storyPath(novel)} className="btn-secondary text-sm">{t('view')}</Link><ShareButton path={storyPath(novel)} title={piece ? `${novel.title} – ${novel.author}` : novel.title} className="btn-secondary text-sm" /></>}
          <Link href={piece ? `/dashboard/chapter/${chapters[0].id}/edit` : `/dashboard/novel/${id}/chapter/new`} className="btn-primary text-sm"><Icon name="pen" className="h-4 w-4" /> {t(piece ? 'edit' : 'newChapter')}</Link>
        </div>
      </div>
      {novel.hidden && <p role="alert" className="mb-6 rounded-md border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm">{moderated('takenDown', novel.hidden_reason, t)}</p>}

      <div className="tabs mb-6">
        {/* Corrections take no room until a reader sends one. */}
        {TABS.filter((name) => name !== 'corrections' || pending > 0 || tab === name).map((name) => (
          <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)} className={`tab ${tab === name ? 'tab-on' : ''}`}>
            {t(piece && name === 'chapters' ? 'pieceText' : name)}{name === 'chapters' && !piece && ` (${chapters.length})`}{name === 'corrections' && pending > 0 && ` (${pending})`}
          </button>
        ))}
      </div>

      {tab === 'statistics' && <NovelStatistics id={id} piece={piece} />}
      {tab === 'corrections' && <Corrections novelId={id} piece={piece} onChange={(left) => change((shown) => ({ ...shown, pending: left }))} />}

      {tab === 'chapters' && (chapters.length === 0 ? (
        <Empty title={t('firstChapter')}><Link href={`/dashboard/novel/${id}/chapter/new`} className="btn-primary">{t('newChapter')}</Link></Empty>
      ) : (
        <>
          {chapters.length > 1 && (
            <div className="flex min-h-12 flex-wrap items-center gap-2 pb-2 text-sm">
              <label className="mr-2 flex items-center gap-3 pl-1"><input type="checkbox" checked={all} onChange={() => setSelected(all ? [] : chapters.map((chapter) => chapter.id))} className="h-5 w-5 accent-brand-600" /> {selected.length > 0 ? selected.length : t('selectAll')}</label>
              {actions}
            </div>
          )}
          <ul className="border-t border-[var(--border-color)]">
            {chapters.map((chapter) => (
              <li key={chapter.id} className="flex items-center gap-3 border-b border-[var(--border-color)] py-3 pl-1">
                <input type="checkbox" checked={selected.includes(chapter.id)} onChange={() => setSelected((old) => (old.includes(chapter.id) ? old.filter((item) => item !== chapter.id) : [...old, chapter.id]))} className="h-5 w-5 shrink-0 accent-brand-600" aria-label={t('chapterN', { n: chapter.chapter_number })} />
                <Link href={`/dashboard/chapter/${chapter.id}/edit`} className="group min-w-0 flex-1">
                  <span className="block truncate font-semibold group-hover:text-[var(--accent)]">{!piece && `${chapter.chapter_number}. `}{chapter.title}</span>
                  <span className="text-sm text-[var(--text-muted)]">
                    <span className={`font-semibold ${STATUS_COLOUR[chapter.status] ?? ''}`}>{t(chapter.status as MessageKey)}</span>
                    {chapter.status === 'scheduled' && chapter.published_at && ` ${formatDayTime(chapter.published_at, locale)}`}
                    {' · '}{t('words', { n: chapter.word_count })}{' · '}{t('viewsN', { n: chapter.views })}
                  </span>
                </Link>
                <Link href={`/dashboard/chapter/${chapter.id}/edit`} className="btn-secondary px-3 py-1.5 text-sm">{t('edit')}</Link>
              </li>
            ))}
          </ul>
          {chapters.length === 1 && actions && <div className="mt-3 flex flex-wrap gap-2 text-sm">{actions}</div>}
          {piece && novel.novel_type !== 'poetry' && <p className="mt-4 text-sm"><Link href={`/dashboard/novel/${id}/chapter/new`} className="link">{t('newChapter')}</Link></p>}
        </>
      ))}

      {settings && (
        <div hidden={tab !== 'settings'}>
          <NovelForm novel={novel} author={user.display_name || user.username} submitLabel={t('saveChanges')} onSubmit={async (values) => {
            await api.updateNovel(id, { ...values });
            toast(t('saved'), 'success');
            await reload();
          }} />
          <div className="mt-12 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--border-color)] pt-6">
            <button onClick={download} disabled={exporting || chapters.length === 0} className="btn-secondary"><Icon name="download" className="h-4 w-4" /> {t('downloadWord')}</button>
            <span className="text-sm text-[var(--text-muted)]">{t('downloadWordHint')}</span>
          </div>
          <div className="mt-6"><button onClick={removeNovel} className="btn-secondary !text-[var(--accent)]">{t('delete')}</button></div>
        </div>
      )}
    </>
  );
}
