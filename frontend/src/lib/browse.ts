import type { MessageKey } from './i18n';
import type { NovelType } from './types';

// The addresses of lists of stories. The page on the server and the filters in the browser both
// make them, so they cannot live in a component: a server page cannot call what a 'use client'
// file exports.

export type FilterValues = Partial<Record<'sort' | 'status' | 'genre' | 'language' | 'type' | 'length' | 'tag', string>>;

/** How a list can be ordered. Poems have no chapters and no stars. */
export const SORTS: [string, MessageKey][] = [['updated', 'sortUpdated'], ['popular', 'sortPopular'], ['rating', 'sortRating'], ['newest', 'sortNewest'], ['chapters', 'sortChapters'], ['title', 'sortTitle']];
export const POEM_SORTS: [string, MessageKey][] = [['updated', 'sortNewest'], ['popular', 'sortPopular'], ['title', 'sortTitle']];

export function browseUrl(values: FilterValues, page = 1): string {
  const params = new URLSearchParams(Object.entries(values).filter(([, value]) => value) as [string, string][]);
  if (page > 1) params.set('page', String(page));
  const text = params.toString();
  return text ? `/browse?${text}` : '/browse';
}

/** The same list with another kind of work in it. Filters that poems do not have must not go on working unseen. */
export function kindUrl({ length, status, genre, sort, ...shared }: FilterValues, type?: NovelType): string {
  if (type !== 'poetry') return browseUrl({ ...shared, length, status, genre, sort, type });
  return browseUrl({ ...shared, sort: POEM_SORTS.some(([name]) => name === sort) ? sort : undefined, type });
}
