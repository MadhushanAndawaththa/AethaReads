// Offline reading. Chapters saved with "Save for offline", and those opened as a page of
// their own, stay on the device. Nothing personal is stored: only /novel/... pages, covers
// and static files.
const CHAPTERS = 'aetha-chapters-v1';
const ASSETS = 'aetha-assets-v1';
const COVERS = 'aetha-covers-v1';
const MAX_CHAPTERS = 200;
const MAX_ASSETS = 300;
const MAX_COVERS = 100;
const PATIENCE_MS = 4_000;
const AT_ONCE = 3;
const CHAPTER_PATH = /^\/novel\/[^/]+\/\d+$/;

self.addEventListener('install', (event) => {
  event.waitUntil(storePage(ASSETS, '/offline').then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (![CHAPTERS, ASSETS, COVERS].includes(name)) await caches.delete(name);
    await self.clients.claim();
  })());
});

/** Drops the oldest entries. */
async function trim(cache, limit) {
  const keys = await cache.keys();
  for (const request of keys.slice(0, Math.max(0, keys.length - limit))) await cache.delete(request);
}

const filesIn = (html) => new Set(html.match(/\/_next\/static\/[^"'\\\s)]+/g) ?? []);

// Every new version of the site brings files of its own. The old ones go, except those that
// a stored page still needs: without them it would open as bare text. At most once each time
// the browser starts this worker, because it means reading every stored page.
let tidied = false;
async function dropOldFiles() {
  const assets = await caches.open(ASSETS);
  const files = (await assets.keys()).filter((request) => new URL(request.url).pathname.startsWith('/_next/static/'));
  if (tidied || files.length <= MAX_ASSETS) return;
  tidied = true;
  const chapters = await caches.open(CHAPTERS);
  const pages = [assets.match('/offline'), ...(await chapters.keys()).map((request) => chapters.match(request))];
  const needed = new Set();
  for (const page of pages) for (const file of filesIn(await (await page)?.text() ?? '')) needed.add(file);
  for (const request of files) if (!needed.has(new URL(request.url).pathname)) await assets.delete(request);
}

async function keepChapter(pathname, response) {
  const cache = await caches.open(CHAPTERS);
  await cache.delete(pathname); // re-adding moves it to the newest place
  await cache.put(pathname, response);
}

// Saves a page together with the scripts, styles and fonts it needs to open.
async function storePage(cacheName, path) {
  const response = await fetch(path, { credentials: 'same-origin' });
  if (!response.ok || response.redirected) throw new Error(`cannot save ${path}`);
  const assets = await caches.open(ASSETS);
  await Promise.all([...filesIn(await response.clone().text())].map(async (file) => {
    if (!(await assets.match(file))) await assets.add(file).catch(() => {});
  }));
  if (cacheName === CHAPTERS) await keepChapter(path, response);
  else await (await caches.open(cacheName)).put(path, response);
}

/** The page for times without a connection, in the language that the site has now. */
async function keepOfflinePage(language) {
  const page = await (await caches.open(ASSETS)).match('/offline');
  if (page && !(await page.text()).includes(`<html lang="${language}"`)) await storePage(ASSETS, '/offline');
}

self.addEventListener('message', (event) => {
  if (event.data?.type === 'language') event.waitUntil(keepOfflinePage(event.data.language).catch(() => {}));
  if (event.data?.type !== 'save') return;
  const [port] = event.ports;
  const paths = event.data.paths.filter((path) => CHAPTER_PATH.test(path));
  const work = async () => {
    for (let path = paths.shift(); path; path = paths.shift()) {
      const saved = await storePage(CHAPTERS, path).then(() => true, () => false);
      if (saved) port?.postMessage({ path });
    }
  };
  event.waitUntil(Promise.all(Array.from({ length: AT_ONCE }, work)).then(async () => {
    await trim(await caches.open(CHAPTERS), MAX_CHAPTERS);
    port?.postMessage({ done: true });
  }));
});

// Pages come from the site. A chapter that is stored here steps in when there is no
// connection, when it is too slow to wait for, and when the site has trouble.
async function openPage(request, event) {
  const { pathname } = new URL(request.url);
  const isChapter = CHAPTER_PATH.test(pathname);
  const stored = isChapter ? await (await caches.open(CHAPTERS)).match(pathname) : undefined;

  const online = fetch(request).then((response) => {
    if (isChapter && response.ok) event.waitUntil(keepChapter(pathname, response.clone()).then(async () => trim(await caches.open(CHAPTERS), MAX_CHAPTERS)));
    // Taken away by its writer or by the site, so it leaves this device too.
    if (stored && (response.status === 404 || response.type === 'opaqueredirect')) event.waitUntil(caches.open(CHAPTERS).then((cache) => cache.delete(pathname)));
    return response;
  });
  event.waitUntil(online.catch(() => {})); // an answer that comes too late is there the next time

  const enough = stored && new Promise((resolve) => { setTimeout(resolve, PATIENCE_MS); });
  const answer = await Promise.race([online, ...(enough ? [enough] : [])]).catch(() => {});
  if (answer && (answer.status < 500 || !stored)) return answer;
  return stored ?? (await (await caches.open(ASSETS)).match('/offline')) ?? Response.error();
}

async function cacheFirst(name, request, event) {
  const cache = await caches.open(name);
  const known = await cache.match(request);
  if (known) return known;
  const response = await fetch(request);
  if (response.ok) {
    const copy = response.clone();
    event.waitUntil(cache.put(request, copy).then(() => (name === COVERS ? trim(cache, MAX_COVERS) : dropOldFiles())));
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') event.respondWith(openPage(request, event));
  // These file names change whenever their content does, so a stored copy is never stale.
  else if (/^\/(_next\/static|fonts)\//.test(url.pathname)) event.respondWith(cacheFirst(ASSETS, request, event));
  else if (url.pathname.startsWith('/uploads/covers/')) event.respondWith(cacheFirst(COVERS, request, event));
});

// ── Notices about new chapters, for people who asked for them ──
self.addEventListener('push', (event) => {
  let notice = {};
  try { notice = event.data?.json() ?? {}; } catch { /* a notice without details still says that there is news */ }
  event.waitUntil(self.registration.showNotification(notice.title || 'Aetha', {
    body: notice.body, tag: notice.tag || undefined, data: { url: notice.url || '/library' }, icon: '/icon-192.png',
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin);
  if (url.origin !== self.location.origin) return;
  // Uses the tab that shows the page already, and never replaces one with something else in it.
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then((tabs) => {
    const open = tabs.find((tab) => new URL(tab.url).pathname === url.pathname);
    return open ? open.focus() : self.clients.openWindow(url.href);
  }));
});
