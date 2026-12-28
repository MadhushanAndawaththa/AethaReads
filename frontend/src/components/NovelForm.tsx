'use client';

import { useState } from 'react';
import { errorText } from '@/lib/errors';
import { languageOf } from '@/lib/speech';
import { NOVEL_TYPES, type NovelLanguage, type NovelType, type NovelWithGenres } from '@/lib/types';
import { useI18n } from './I18nProvider';
import { CoverField, DescriptionField, GenreField, LanguageField, splitTags, TagsField, useFields, WarningField } from './StoryFields';

export interface NovelFormValues {
  title: string;
  description: string;
  cover_url: string;
  status: string;
  language: NovelLanguage;
  novel_type: NovelType;
  genre_ids: string[];
  warning_ids: string[];
  tags: string[];
}

interface Props {
  /** Without one, the form starts a new novel. */
  novel?: NovelWithGenres;
  author: string;
  submitLabel: string;
  onSubmit: (values: NovelFormValues) => Promise<void>;
}

/** What there is to say about a work apart from its text. The title comes first, also on a phone. */
export function NovelForm({ novel, author, submitLabel, onSubmit }: Props) {
  const { t, locale } = useI18n();
  const [values, field] = useFields({
    title: novel?.title ?? '',
    description: novel?.description ?? '',
    cover_url: novel?.cover_url ?? '',
    status: novel?.status ?? 'ongoing',
    language: novel?.language,
    novel_type: novel?.novel_type ?? 'web_novel',
    genre_ids: novel?.genres?.map((genre) => genre.id) ?? [],
    warning_ids: novel?.warnings?.map((warning) => warning.id) ?? [],
    tags: novel?.tags?.join(', ') ?? '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Many people write Sinhala with English menus, so their words decide until they choose.
  const language = values.language ?? languageOf(`${values.title} ${values.description}`) ?? locale;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await onSubmit({ ...values, language, title: values.title.trim(), description: values.description.trim(), tags: splitTags(values.tags) });
      // After a new story its page opens. A second press until then would only confuse.
      if (novel) setBusy(false);
    } catch (err) {
      setError(errorText(err, t));
      setBusy(false);
    }
  };

  const select = <T extends string>(label: string, { value, onChange }: { value: T; onChange: (value: T) => void }, options: readonly (readonly [T, string])[]) => (
    <label>
      <span className="field-label">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value as T)} className="field">
        {options.map(([option, text]) => <option key={option} value={option}>{text}</option>)}
      </select>
    </label>
  );

  const tags = <TagsField {...field('tags')} />;
  const cover = <CoverField title={values.title} author={author} {...field('cover_url')} />;

  return (
    <form onSubmit={submit} className={novel ? 'grid gap-8 md:grid-cols-[minmax(0,1fr)_13rem]' : 'max-w-2xl space-y-5'}>
      <div className="space-y-5">
        <label className="block">
          <span className="field-label">{t('title')}</span>
          <input required maxLength={200} value={values.title} onChange={(event) => field('title').onChange(event.target.value)} className="field" />
        </label>
        <DescriptionField {...field('description')} />
        <div className="grid gap-4 sm:grid-cols-3">
          <LanguageField value={language} onChange={field('language').onChange} />
          {novel && <>
            {select(t('type'), field('novel_type'), NOVEL_TYPES.map((type) => [type, t(`type_${type}`)]))}
            {select(t('status'), field('status'), (['ongoing', 'completed', 'hiatus'] as const).map((status) => [status, t(status)]))}
          </>}
        </div>
        {values.novel_type !== 'poetry' && <GenreField {...field('genre_ids')} />}
        {novel && tags}
        <WarningField {...field('warning_ids')} />
      </div>

      {/* A new novel gets a cover from its title, and its first chapter matters more than the rest. */}
      {novel ? <div>{cover}</div> : (
        <details>
          <summary className="cursor-pointer py-2 text-sm font-semibold">{t('moreDetails')}</summary>
          <div className="mt-1 space-y-5">{tags}{cover}</div>
        </details>
      )}

      <div className="md:col-span-2">
        {error && <p role="alert" className="mb-3 rounded-md border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm">{error}</p>}
        <button disabled={busy} className="btn-primary px-6 py-3">{busy ? t('saving') : submitLabel}</button>
      </div>
    </form>
  );
}
