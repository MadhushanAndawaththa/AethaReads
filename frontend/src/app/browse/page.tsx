import type { Metadata } from 'next';
import Link from 'next/link';
import { Filters } from '@/components/Filters';
import { StoryLanguages } from '@/components/Languages';
import { Empty, NovelRow, PoemCard } from '@/components/novels';
import { adultAllowed } from '@/lib/adult-server';
import { api } from '@/lib/api';
import { browseUrl, kindUrl, type FilterValues } from '@/lib/browse';
import { isStoryLanguage } from '@/lib/i18n';
import { getI18n, storyLanguage } from '@/lib/i18n-server';
import { NOVEL_TYPES } from '@/lib/types';
import { genreName } from '@/lib/utils';

type Search = Promise<Record<string, string | string[] | undefined>>;
const KEYS = ['sort', 'status', 'genre', 'language', 'type', 'length', 'tag'] as const;

async function readValues(searchParams: Search) {
  const params = await searchParams;
  const one = (key: string) => (Array.isArray(params[key]) ? params[key][0] : params[key]);
  const values: FilterValues = {};
  for (const key of KEYS) if (one(key)) values[key] = one(key);
  // A tag leads to its stories in every language. Otherwise the story it was pressed on could be missing.
  if (values.tag || !isStoryLanguage(values.language)) delete values.language;
  return { values, kind: NOVEL_TYPES.find((name) => name === values.type), page: Math.max(1, Number.parseInt(one('page') ?? '1', 10) || 1) };
}

export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const { t } = await getI18n();
  const { values, kind, page } = await readValues(searchParams);
  // Search engines should index the pages for genres and kinds, not every combination of filters.
  const only = Object.keys(values).filter((key) => key !== 'language');
  const canonical = only.length === 1 && (values.genre || kind) ? browseUrl({ ...values, language: undefined }) : '/browse';
  return { title: values.tag ? `#${values.tag}` : t(kind ? `types_${kind}` : 'browse'), alternates: { canonical }, robots: page > 1 ? { index: false } : undefined };
}

export default async function BrowsePage({ searchParams }: { searchParams: Search }) {
  const { t, locale } = await getI18n();
  const { values, kind, page } = await readValues(searchParams);
  const language = values.tag ? 'all' : await storyLanguage(values.language);
  const adult = await adultAllowed();
  const [result, genres] = await Promise.all([api.getNovels({ ...values, language, adult, page, per_page: 20 }), api.getGenres()]);
  const genre = genres.data.find((item) => item.slug === values.genre);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-4 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-extrabold">{values.tag ? `#${values.tag}` : genre ? genreName(genre, locale) : t(kind ? `types_${kind}` : 'browse')}</h1>
          <p className="text-sm text-[var(--text-muted)]">{t('results', { n: result.total })}</p>
        </div>
        {!values.tag && <StoryLanguages on={language} path={browseUrl({ ...values, language: undefined })} />}
      </div>
      <nav aria-label={t('type')} className="mb-6 flex flex-wrap gap-2">
        {[undefined, ...NOVEL_TYPES].map((type) => (
          <Link key={type ?? 'all'} href={kindUrl(values, type)} aria-current={type === kind ? 'page' : undefined} className={`chip ${type === kind ? 'chip-on' : ''}`}>{t(type ? `types_${type}` : 'all')}</Link>
        ))}
      </nav>
      <div className="gap-10 lg:grid lg:grid-cols-[14rem_minmax(0,1fr)]">
        <aside className="mb-4 lg:sticky lg:top-20 lg:self-start"><Filters values={values} genres={genres.data} adult={adult} /></aside>
        <div>
          {result.data.length === 0
            ? (
              <Empty title={t('noResults')}>
                <div className="flex flex-wrap justify-center gap-2">
                  {language !== 'all' && <Link href={browseUrl({ ...values, language: 'all' })} className="btn-secondary">{t('allLanguages')}</Link>}
                  {Object.keys(values).some((key) => key !== 'language') && <Link href={browseUrl({ language: values.language })} className="btn-secondary">{t('clear')}</Link>}
                </div>
              </Empty>
            )
            : kind === 'poetry'
              ? <div className="grid gap-4 sm:grid-cols-2">{result.data.map((novel) => <PoemCard key={novel.id} novel={novel} t={t} />)}</div>
              : <div className="border-t border-[var(--border-color)]">{result.data.map((novel) => <NovelRow key={novel.id} novel={novel} t={t} />)}</div>}
          {result.total_pages > 1 && (
            <div className="mt-6 flex items-center justify-between gap-4 text-sm">
              {page > 1 ? <Link href={browseUrl(values, page - 1)} className="btn-secondary" rel="prev">{t('previous')}</Link> : <span />}
              <span className="text-[var(--text-muted)]">{t('pageOf', { a: page, b: result.total_pages })}</span>
              {page < result.total_pages ? <Link href={browseUrl(values, page + 1)} className="btn-secondary" rel="next">{t('next')}</Link> : <span />}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
