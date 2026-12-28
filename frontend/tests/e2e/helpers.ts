import { expect, type Browser, type Page } from '@playwright/test';

// Accounts that docker-compose.yml creates through SEED_DEMO.
export const ADMIN = { email: 'admin@aetha.local', password: 'aetha-demo-password' };

/** Somebody new. The site makes the username, which is the address of the profile, out of the name. */
export function createUser(prefix: string) {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  return { email: `${prefix}-${stamp}@example.test`, name: `${prefix} ${stamp}`, username: `${prefix}_${stamp}`, password: 'Password123!' };
}

/** Fills in the form for a new account, wherever somebody has come to it from. */
export async function join(page: Page, prefix: string) {
  const user = createUser(prefix);
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Your name, in any language').fill(user.name);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  return user;
}

export async function register(page: Page, prefix: string, next = '/') {
  await page.goto(`/auth/register?next=${encodeURIComponent(next)}`);
  const user = await join(page, prefix);
  await expect(page).toHaveURL((url) => url.pathname === next);
  return user;
}

export async function signIn(page: Page, { email, password }: { email: string; password: string }, next = '/') {
  await page.goto(`/auth/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.locator('form').getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL((url) => url.pathname === next);
}

/** Somebody else, on a device of their own. */
export async function newVisitor(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}

/** The public address of a story written by the demo author. */
export async function demoStory(page: Page, language: 'en' | 'si' | 'ta', status = 'completed'): Promise<string> {
  const { data } = await (await page.request.get(`/api/novels?language=${language}&status=${status}&per_page=50`)).json();
  const story = data.find((novel: { author: string; chapter_count: number }) => novel.author === 'Aetha Demo Writer' && novel.chapter_count > 1);
  return `/novel/${story.slug}`;
}

/** Asks the API for something in the name of whoever is signed in on this page. */
export async function caller(page: Page) {
  const { csrf_token: token } = await (await page.request.get('/api/auth/me')).json();
  return async (method: 'post' | 'put' | 'delete', path: string, data?: object) => {
    const response = await page.request[method](path, { data, headers: { 'X-CSRF-Token': token } });
    expect(response.ok(), `${method} ${path}: ${response.status()} ${await response.text()}`).toBe(true);
    return response.json();
  };
}

/** Publishes a small story through the API, for tests that are about something else. */
export async function publishStory(page: Page, { title, chapters, language = 'en', adult = false }: { title: string; chapters: string[]; language?: string; adult?: boolean }) {
  const call = await caller(page);
  const first = async (path: string, slug?: string) => (await (await page.request.get(path)).json()).data.find((item: { slug: string }) => !slug || item.slug === slug).id;

  const novel = await call('post', '/api/author/novels', {
    title, language, description: 'Written by an automated test.', status: 'ongoing', novel_type: 'short_story', tags: [],
    genre_ids: [await first('/api/genres')], warning_ids: adult ? [await first('/api/content-warnings', 'sexual-content')] : [],
  });
  for (const [i, text] of chapters.entries()) {
    await call('post', `/api/author/novels/${novel.id}/chapters`, { title: `Part ${i + 1}`, content_md: text, status: 'published' });
  }
  return { id: novel.id as string, path: `/novel/${novel.slug}`, remove: () => call('delete', `/api/author/novels/${novel.id}`) };
}
