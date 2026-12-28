'use client';

import { useRef, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { LOCALE_NAMES, LOCALES } from '@/lib/i18n';
import { shrinkPicture } from '@/lib/picture';
import type { NovelLanguage } from '@/lib/types';
import { genreName, warningName } from '@/lib/utils';
import { Cover } from './Cover';
import { useI18n } from './I18nProvider';
import { useLoad } from './useLoad';

// What writers say about a work. The form for a novel and the page for a short story or a
// poem ask for the same things in a different order.

interface Field<T> {
  value: T;
  onChange: (value: T) => void;
}

export function LanguageField({ value, onChange }: Field<NovelLanguage>) {
  const { t } = useI18n();
  return (
    <label className="block">
      <span className="field-label">{t('storyLanguage')}</span>
      <select value={value} onChange={(event) => onChange(event.target.value as NovelLanguage)} className="field">
        {LOCALES.map((code) => <option key={code} value={code}>{LOCALE_NAMES[code]}</option>)}
        <option value="bilingual">{t('bilingual')}</option>
      </select>
    </label>
  );
}

export function DescriptionField({ value, onChange }: Field<string>) {
  const { t } = useI18n();
  return (
    <label className="block">
      <span className="field-label">{t('description')}</span>
      <textarea rows={5} maxLength={5000} value={value} onChange={(event) => onChange(event.target.value)} aria-describedby="description-hint" className="field resize-y" />
      <span id="description-hint" className="mt-1 block text-sm text-[var(--text-muted)]">{t('descriptionHint')}</span>
    </label>
  );
}

interface ChipsProps<Item> extends Field<string[]> {
  label: string;
  load: () => Promise<{ data: Item[] | null }>;
  name: (item: Item) => string;
  /** Said about what is chosen. */
  note?: (chosen: Item[]) => ReactNode;
}

function Chips<Item extends { id: string }>({ label, load, name, note, value, onChange }: ChipsProps<Item>) {
  const { t } = useI18n();
  const { data: items, error, reload } = useLoad(label, async () => (await load()).data ?? []);
  const isOn = (item: Item) => value.includes(item.id);
  return (
    <fieldset>
      <legend className="field-label">{label}</legend>
      {!items && !!error && <p className="text-sm text-[var(--text-muted)]">{t('noConnection')} <button type="button" onClick={reload} className="link">{t('tryAgain')}</button></p>}
      <div className="flex flex-wrap gap-2">
        {items?.map((item) => (
          <button key={item.id} type="button" aria-pressed={isOn(item)} onClick={() => onChange(isOn(item) ? value.filter((id) => id !== item.id) : [...value, item.id])} className={`touch-compact chip ${isOn(item) ? 'chip-on' : ''}`}>{name(item)}</button>
        ))}
      </div>
      {note?.(items?.filter(isOn) ?? [])}
    </fieldset>
  );
}

export function GenreField(field: Field<string[]>) {
  const { t, locale } = useI18n();
  return <Chips {...field} label={t('genre')} load={api.getGenres} name={(genre) => genreName(genre, locale)} />;
}

/** A question, because nobody answers a heading. */
export function WarningField({ forChallenge = false, ...field }: Field<string[]> & { forChallenge?: boolean }) {
  const { t, locale } = useI18n();
  return (
    <Chips {...field} label={t('warningsAsk')} load={api.getContentWarnings} name={(warning) => warningName(warning, locale)}
      note={(chosen) => chosen.some(({ slug }) => slug === 'sexual-content') && <p role="status" className="mt-2 text-sm text-[var(--text-secondary)]">{t('adultWriterHint')} {forChallenge && t('entryAdult')}</p>} />
  );
}

/** Written as one line; `splitTags` makes the list. */
export function TagsField({ value, onChange }: Field<string>) {
  const { t } = useI18n();
  return (
    <label className="block">
      <span className="field-label">{t('tags')}</span>
      <input value={value} onChange={(event) => onChange(event.target.value)} aria-describedby="tags-hint" className="field" />
      <span id="tags-hint" className="mt-1 block text-sm text-[var(--text-muted)]">{t('tagsHint')}</span>
    </label>
  );
}

export const splitTags = (text: string) => text.split(/[,#\n]/).map((tag) => tag.trim()).filter(Boolean).slice(0, 10);

export function CoverField({ title, author, value, onChange }: Field<string> & { title: string; author: string }) {
  const { t } = useI18n();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const upload = async (file?: File) => {
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      onChange((await api.uploadCover(await shrinkPicture(file, 1200, 1600))).cover_url);
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div>
      <span className="field-label">{t('cover')}</span>
      <Cover title={title || t('title')} author={author} src={value} className="w-40 md:w-52" />
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" aria-label={t('uploadCover')} onChange={(event) => upload(event.target.files?.[0])} className="sr-only" tabIndex={-1} />
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="btn-secondary text-sm">{t(busy ? 'uploading' : 'uploadCover')}</button>
        {value && <button type="button" onClick={() => onChange('')} className="btn-secondary text-sm">{t('remove')}</button>}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-[var(--accent)]">{error}</p>}
      <p className="mt-2 text-sm text-[var(--text-muted)]">{t('coverHint')}</p>
    </div>
  );
}

/** Several fields kept together: `field('tags')` gives the one for the tags its value, and takes the next. */
export function useFields<T extends object>(first: T) {
  const [values, setValues] = useState(first);
  const field = <K extends keyof T>(key: K) => ({ value: values[key], onChange: (value: T[K]) => setValues((old) => ({ ...old, [key]: value })) });
  return [values, field] as const;
}
