import { expect, test, type Page } from '@playwright/test';
import { newVisitor, register, signIn } from './helpers';

const site = (page: Page) => page.locator('html');
const bar = (page: Page) => page.locator('.language-bar');
const chips = (page: Page) => page.getByRole('navigation', { name: /^(Language of the stories|කතාවල භාෂාව)$/ });
/** The language that a list of stories is in. */
const stories = (page: Page) => chips(page).locator('[aria-current]');

test('the first visit asks for a language, and the answer is the default from then on', async ({ page, context }) => {
  await page.goto('/');
  await expect(site(page)).toHaveAttribute('lang', 'en');
  await expect(bar(page).getByRole('button')).toHaveText(['සිංහල', 'English', 'தமிழ்']);
  await expect(chips(page)).toHaveCount(0); // the names of the languages stand there once
  await bar(page).getByRole('button', { name: 'සිංහල' }).click();
  await expect(site(page)).toHaveAttribute('lang', 'si');

  for (const list of ['/', '/browse', '/browse?type=poetry', '/rankings']) {
    await page.goto(list);
    await expect(site(page), list).toHaveAttribute('lang', 'si');
    await expect(stories(page), list).toHaveText('සිංහල');
    await expect(bar(page), list).toHaveCount(0);
  }
  const kept = (await context.cookies()).find(({ name }) => name === 'aetha_lang');
  expect(kept?.expires).toBeGreaterThan(Date.now() / 1000 + 360 * 86_400);
});

test('the stories can be in another language than the site', async ({ page }) => {
  await page.goto('/browse?status=completed');
  await bar(page).getByRole('button', { name: 'English' }).click();
  await expect(stories(page)).toHaveText('English');
  await chips(page).getByRole('link', { name: 'සිංහල' }).click();
  await expect(page).toHaveURL('/browse?status=completed&language=si');
  await expect(stories(page)).toHaveText('සිංහල');
  await expect(page.locator('main').getByText('English')).toHaveCount(1); // the chip, and not one story
  await expect(site(page)).toHaveAttribute('lang', 'en');

  // The next list starts with it, and it stays when the site changes.
  await page.goto('/rankings');
  await expect(stories(page)).toHaveText('සිංහල');
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('group', { name: 'Language', exact: true }).getByRole('button', { name: 'தமிழ்' }).click();
  await expect(site(page)).toHaveAttribute('lang', 'ta');
  await page.goto('/');
  await expect(page.locator('nav a[aria-current]').getByText('සිංහල')).toBeVisible();
  await expect(bar(page)).toHaveCount(0);

  // A tag leads to its stories in every language, so there is nothing to choose.
  await page.goto('/browse?tag=rain&language=en');
  await expect(page.locator('main nav a[href*="language="]')).toHaveCount(0);
});

test('a list without a story in one language offers the others', async ({ page }) => {
  await page.goto('/browse?language=ta&type=web_novel&status=hiatus');
  await page.locator('main').getByRole('link', { name: 'All languages' }).last().click();
  await expect(page).toHaveURL('/browse?status=hiatus&language=all&type=web_novel');
  await expect(stories(page)).toHaveText('All languages');
});

test('the account brings both languages to the next device', async ({ page, browser }) => {
  const user = await register(page, 'reader');
  await page.goto('/settings#language');
  await page.getByRole('group', { name: 'Language of the stories' }).getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('group', { name: 'Language of the stories' }).getByRole('button', { pressed: true })).toHaveText('English');
  await page.getByRole('group', { name: 'Language of the site' }).getByRole('button', { name: 'සිංහල' }).click();
  await expect(site(page)).toHaveAttribute('lang', 'si');

  const phone = await newVisitor(browser);
  await signIn(phone, user);
  await expect(site(phone)).toHaveAttribute('lang', 'si');
  await expect(stories(phone)).toHaveText('English');
  await expect(bar(phone)).toHaveCount(0);
});
