import { expect, test } from '@playwright/test';
import { caller, demoStory, newVisitor, register, signIn } from './helpers';

test('from the end of a story, a reader finds the other works of its writer', async ({ page }) => {
  const { novels } = await (await page.request.get('/api/users/demo_writer')).json();
  await page.goto(`${await demoStory(page, 'en')}/2`);
  await page.getByRole('link', { name: `More by Aetha Demo Writer (${novels.length - 1})` }).click();
  await expect(page).toHaveURL('/user/demo_writer');

  // By kind, the newest first, or the most read first.
  const stories = page.locator('#short_story').getByRole('heading', { level: 3 });
  const titles = (list: { title: string; novel_type: string }[]) => list.filter((novel) => novel.novel_type === 'short_story').map((novel) => novel.title);
  await expect(stories).toHaveText(titles(novels));
  await page.getByRole('link', { name: 'Most viewed' }).click();
  await expect(page).toHaveURL('/user/demo_writer?sort=popular');
  await expect(stories).toHaveText(titles([...novels].sort((a: { views: number }, b: { views: number }) => b.views - a.views)));
  await expect(page.getByRole('link', { name: 'Edit profile' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('demo_writer');
  await expect(page.getByRole('dialog').getByRole('link').first()).toHaveText(new RegExp(`Aetha Demo Writer.*${novels.length} works`));
});

test('a reader writes the own profile, and others see only what is meant for them', async ({ page, browser }) => {
  const { username } = await register(page, 'reader', '/library');
  await page.goto(`/user/${username}`);
  await expect(page.getByText('Your public lists, your reviews and what you publish will appear here.')).toBeVisible();
  await page.getByRole('link', { name: 'Edit profile' }).click();
  const profile = page.locator('#profile');
  await profile.getByLabel('Your name, in any language').fill('නිපුණි');
  await profile.getByLabel('A few words about you').fill('I read on the bus.');
  await profile.getByRole('button', { name: 'Save changes' }).click();
  await expect(profile.locator('summary')).toContainText('නිපුණි');

  const call = await caller(page);
  const story = await demoStory(page, 'en');
  const slug = story.split('/').pop();
  const review = `Better than the real train ${Date.now()}`;
  await page.goto(`${story}/1`);
  await expect.poll(async () => (await (await page.request.get(`/api/novels/${slug}/reviews/mine`)).json()).has_read).toBe(true);
  await call('post', `/api/novels/${slug}/reviews`, { rating: 5, body: review });
  for (const name of ['Rainy days', 'Only for me']) {
    const { id } = await call('post', '/api/user/lists', { name });
    await call('put', `/api/user/lists/${id}/novels/${slug}`);
  }
  await page.goto('/library#saved');
  await page.getByRole('button', { name: /^Rainy days/ }).click();
  await page.getByRole('button', { name: 'Make public' }).click();
  await expect(page.getByText('open to anyone with the link')).toBeVisible();

  const visitor = await newVisitor(browser);
  await visitor.goto(`/user/${username}`);
  await expect(visitor.getByRole('heading', { level: 1, name: 'නිපුණි' })).toBeVisible();
  await expect(visitor.getByText('I read on the bus.')).toBeVisible();
  await expect(visitor.getByText(review)).toBeVisible();
  await expect(visitor.getByRole('link', { name: /Rainy days/ })).toBeVisible();
  await expect(visitor.getByText('Only for me')).toHaveCount(0);
  await expect(visitor.getByRole('link', { name: 'Edit profile' })).toHaveCount(0);
  await expect(visitor.getByRole('button', { name: 'Follow writer' })).toHaveCount(0); // nothing published
  await visitor.goto(`${story}#reviews`);
  await visitor.getByRole('listitem').filter({ hasText: review }).getByRole('link', { name: 'නිපුණි' }).click();
  await expect(visitor).toHaveURL(`/user/${username}`);
  await call('delete', `/api/novels/${slug}/reviews/mine`);
});

test('a mistyped email address is put right in the settings', async ({ page, browser }) => {
  const user = await register(page, 'reader');
  const email = `right-${user.email}`;
  await page.goto('/settings#email');
  const row = page.locator('#email');
  await row.getByLabel('New email').fill(email);
  await row.getByLabel('Password', { exact: true }).fill('not the password');
  await row.getByRole('button', { name: 'Change email' }).click();
  await expect(row.getByRole('alert')).toBeVisible();
  await row.getByLabel('Password', { exact: true }).fill(user.password);
  await row.getByRole('button', { name: 'Change email' }).click();
  await expect(row.locator('summary')).toContainText(email);

  const phone = await newVisitor(browser);
  await signIn(phone, { ...user, email });
  expect((await phone.request.post('/api/auth/login', { data: { email: user.email, password: user.password } })).status()).toBe(401);
});
