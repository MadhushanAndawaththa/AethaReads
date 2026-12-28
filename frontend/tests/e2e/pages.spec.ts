import { expect, test, type Page } from '@playwright/test';
import { ADMIN, caller, demoStory, newVisitor, publishStory, register, signIn } from './helpers';

/** Opens the pages one after the other. What goes wrong later, in the browser, counts too. */
async function open(page: Page, addresses: string[]) {
  const broken: string[] = [];
  page.on('pageerror', (error) => broken.push(`${page.url()}: ${error.message}`));
  for (const address of addresses) {
    const response = await page.goto(address);
    expect(response?.status(), address).toBe(200);
    await expect(page.getByRole('heading', { level: 1 }), address).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Something went wrong' }), address).toHaveCount(0);
  }
  expect(broken).toEqual([]);
}

test('every list of stories opens', async ({ page }) => {
  await open(page, [
    '/', '/browse', '/browse?type=web_novel', '/browse?type=short_story', '/browse?type=poetry', '/browse?genre=drama', '/browse?tag=rain',
    '/browse?language=si&status=completed&length=short&sort=rating', '/browse?genre=nothing&page=99', '/rankings', '/challenges',
  ]);
});

test('every page about the site and every way in opens', async ({ page }) => {
  await open(page, ['/write', '/about', '/guidelines', '/copyright', '/terms', '/privacy', '/library', '/auth/login', '/auth/register', '/auth/forgot-password']);
  for (const file of ['/sitemap.xml', '/robots.txt', '/manifest.webmanifest']) expect((await page.request.get(file)).status(), file).toBe(200);
  expect((await page.goto('/novel/there-is-no-such-story'))?.status()).toBe(404);
});

test('a story, a poem and their writer open', async ({ page }) => {
  const story = await demoStory(page, 'en');
  const { data } = await (await page.request.get('/api/novels?type=poetry&language=si&per_page=50')).json();
  const poem = `/novel/${data.find((novel: { author: string }) => novel.author === 'Aetha Demo Writer').slug}`;
  await open(page, [story, `${story}/1`, poem, `${poem}/1`, '/user/demo_writer']);
});

test('every page for members opens', async ({ page }) => {
  await signIn(page, ADMIN);
  await open(page, [
    '/user/demo_admin', '/settings', '/library', '/dashboard', '/dashboard/novel/new', '/dashboard/novel/new?type=web_novel', '/dashboard/novel/new?type=short_story', '/dashboard/novel/new?type=poetry',
  ]);
});

test('every page for the admin opens', async ({ page }) => {
  await signIn(page, ADMIN);
  await open(page, ['/admin', '/admin/reports', '/admin/novels', '/admin/users', '/admin/challenges', '/admin/usage', '/admin/audit', '/admin/health']);
});

test('a long list goes on over several pages', async ({ page }) => {
  test.slow(); // it publishes 21 poems first
  const { password } = await register(page, 'writer');
  const call = await caller(page);
  const tag = `list-${Date.now()}`;
  for (let i = 1; i <= 21; i++) {
    const id = crypto.randomUUID();
    await call('post', '/api/author/novels', { id, title: `Poem ${i}`, language: 'en', novel_type: 'poetry', status: 'completed', tags: [tag], genre_ids: [], warning_ids: [], chapter: { id, title: `Poem ${i}`, content_md: 'This poem has one single line.', status: 'published' } });
  }
  const titles = page.getByRole('heading', { name: /^Poem \d+$/ });
  await page.goto(`/browse?tag=${tag}`);
  await expect(page.getByText('21 results')).toBeVisible();
  await expect(titles).toHaveCount(20);
  await page.getByRole('link', { name: 'Next' }).click();
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  await expect(titles).toHaveCount(1);
  await page.getByRole('link', { name: 'Previous' }).click();
  await expect(titles).toHaveCount(20);
  await call('post', '/api/user/delete', { password });
});

test('somebody deletes the own account, and what they published goes with it', async ({ page, browser }) => {
  const writer = await register(page, 'writer');
  const { path } = await publishStory(page, { title: `Goodbye ${Date.now()}`, chapters: ['This was the last thing I wrote here.'] });
  await page.goto('/settings');
  const fold = page.locator('#delete');
  await fold.locator('summary').click();
  await fold.getByLabel('Password', { exact: true }).fill('not the password');
  await fold.getByRole('button', { name: 'Delete account' }).click();
  await expect(fold.getByRole('alert')).toBeVisible();
  await fold.getByLabel('Password', { exact: true }).fill(writer.password);
  await fold.getByRole('button', { name: 'Delete account' }).click();
  await expect(page.getByText('Your account is deleted.')).toBeVisible();
  await expect(page).toHaveURL('/');

  const visitor = await newVisitor(browser);
  expect((await visitor.goto(path))?.status()).toBe(404);
  await visitor.goto('/auth/login');
  await visitor.getByLabel('Email').fill(writer.email);
  await visitor.getByLabel('Password', { exact: true }).fill(writer.password);
  await visitor.locator('form').getByRole('button', { name: 'Sign in' }).click();
  await expect(visitor.getByText('The email or the password is not right.')).toBeVisible();
});
