import 'server-only';
import { cache } from 'react';
import { notFound, redirect } from 'next/navigation';
import { adultAllowed } from './adult-server';
import { api, ApiError } from './api';

/** Shows the 404 page for things that do not exist, and the error page for real failures. */
async function orNotFound<T>(request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 400)) notFound();
    throw err;
  }
}

// Cached per request, because the page and its metadata both need the data.
export const loadNovel = cache((slug: string) => orNotFound(api.getNovelBySlug(slug)));
export const loadChapter = cache((slug: string, number: number) => orNotFound(api.getChapter(slug, number).catch(async (err) => {
  if (!(err instanceof ApiError) || err.status !== 404) throw err;
  // Writers take chapters away again, and links to them live on. The story itself is the next best thing.
  await loadNovel(slug);
  redirect(`/novel/${encodeURIComponent(slug)}`);
})));
export const loadChallenge = cache((slug: string) => orNotFound(api.getChallenge(slug)));
export const loadProfile = cache(async (username: string) => orNotFound(api.getUserProfile(username, await adultAllowed())));
export const loadPublicList = cache(async (id: string) => orNotFound(api.getPublicList(id, await adultAllowed())));
