'use client';

import { useEffect, useState } from 'react';
import { useI18n } from './I18nProvider';

interface Saved { path: string; title: string }

/** Lists the chapters stored on this device. Plain links: without a connection only full page loads work. */
export function OfflineChapters() {
  const { t } = useI18n();
  const [saved, setSaved] = useState<Saved[] | null>(null);

  useEffect(() => {
    (async () => {
      const cache = await caches.open('aetha-chapters-v1');
      const list = await Promise.all((await cache.keys()).map(async (request) => {
        const html = await (await cache.match(request))?.text();
        // Only the title is read: a slow phone would need seconds to make sense of 200 pages.
        const { title } = new DOMParser().parseFromString(/<title>[^<]*<\/title>/.exec(html ?? '')?.[0] ?? '', 'text/html');
        return { path: new URL(request.url).pathname, title: title.replace(/ \| [^|]*$/, '') };
      }));
      setSaved(list.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true })));
    })().catch(() => setSaved([]));
  }, []);

  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="font-display text-3xl font-extrabold">{t('offlineTitle')}</h1>
      {saved && <p className="mb-5 mt-2 text-[var(--text-secondary)]">{t(saved.length ? 'offlineBody' : 'offlineNone')}</p>}
      <ul className="border-t border-[var(--border-color)]">
        {saved?.map(({ path, title }) => <li key={path}><a href={path} className="block border-b border-[var(--border-color)] py-3 font-semibold hover:text-[var(--accent)]">{title || path}</a></li>)}
      </ul>
      <button onClick={() => window.location.reload()} className="btn-secondary mt-6">{t('tryAgain')}</button>
    </div>
  );
}
