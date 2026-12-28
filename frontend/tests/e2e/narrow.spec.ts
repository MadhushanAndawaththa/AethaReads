import { expect, test, type Page } from '@playwright/test';
import { ADMIN, publishStory, signIn } from './helpers';

const phone = { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true };
test.use(phone);

// One part that is too wide makes a phone shrink the whole page. Sinhala and Tamil words are
// longer than English ones, and a title without a single space is the hardest to fit.
test('every page fits the narrowest phones, whatever the language and the title', async ({ page, browser }) => {
  test.setTimeout(100_000);
  await signIn(page, ADMIN);
  const long = 'Llanfairpwllgwyngyll'.repeat(10);
  const { id, path, remove } = await publishStory(page, { title: long, chapters: [`https://example.com/${long}\n\n> ${long}\n\n## ${long}`] });
  const guest = await (await browser.newContext(phone)).newPage();

  const tooWide: string[] = [];
  const measure = async (who: Page, language: string, addresses: string[]) => {
    if (language) await who.context().addCookies([{ name: 'aetha_lang', value: language, url: new URL(page.url()).origin }]);
    for (const address of addresses) {
      await who.goto(address);
      await expect(who.locator('main .animate-pulse'), address).toHaveCount(0);
      const width = await who.evaluate(async () => {
        document.querySelectorAll('main details').forEach((fold) => { (fold as HTMLDetailsElement).open = true; });
        await document.fonts.ready;
        return document.documentElement.scrollWidth;
      });
      if (width > phone.viewport.width) tooWide.push(`${address} in ${language || 'a new browser'}: ${width}`);
    }
  };
  await measure(guest, '', ['/']); // where the site still asks for a language
  for (const language of ['si', 'ta']) {
    await Promise.all([
      measure(guest, language, ['/?language=all', '/browse?language=all', '/browse?type=poetry', '/rankings?language=all', '/challenges', '/write', '/about', '/auth/login', '/user/demo_writer', path, `${path}/1`]),
      measure(page, language, ['/user/demo_admin', '/library', '/settings', '/dashboard', '/dashboard/novel/new', '/dashboard/novel/new?type=web_novel', `/dashboard/novel/${id}`, `/dashboard/novel/${id}#statistics`]),
    ]);
  }
  await remove();
  expect(tooWide).toEqual([]);
});
