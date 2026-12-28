import type { MetadataRoute } from 'next';
import { api } from '@/lib/api';
import { NOVEL_TYPES } from '@/lib/types';
import { isOnePart, siteUrl, storyPath } from '@/lib/utils';

export const dynamic = 'force-dynamic';

// One sitemap file may hold 50,000 addresses; newest stories come first.
const MAX_URLS = 45_000;
const PER_PAGE = 50;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const entries: MetadataRoute.Sitemap = ['', '/browse', '/rankings', '/challenges', '/write', '/about'].map((path) => ({ url: base + path }));
  const [genres, challenges] = await Promise.all([api.getGenres(), api.getChallenges()]);
  for (const type of NOVEL_TYPES) entries.push({ url: `${base}/browse?type=${type}` });
  for (const genre of genres.data) entries.push({ url: `${base}/browse?genre=${genre.slug}` });
  for (const challenge of challenges.data) entries.push({ url: `${base}/challenges/${challenge.slug}` });

  for (let page = 1; entries.length < MAX_URLS; page++) {
    const { data, total_pages: pages } = await api.getNovels({ sort: 'updated', per_page: PER_PAGE, page });
    for (const novel of data) {
      const lastModified = novel.last_chapter_at ?? novel.updated_at;
      entries.push({ url: base + storyPath(novel), lastModified });
      if (isOnePart(novel)) continue;
      // Chapters are numbered from one without gaps unless an author deletes one.
      for (let n = 1; n <= novel.chapter_count && entries.length < MAX_URLS; n++) entries.push({ url: `${base}/novel/${novel.slug}/${n}` });
    }
    if (page >= pages) break;
  }
  return entries;
}
