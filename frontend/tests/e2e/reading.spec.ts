import { createServer, request as forward } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, type Page } from '@playwright/test';
import { demoStory, join, newVisitor, publishStory, register, signIn } from './helpers';

/** The site has heard that the reader is in this chapter. */
const placeSaved = (page: Page, chapter: number) => page.waitForResponse((response) => {
  const request = response.request();
  return request.method() === 'PUT' && request.url().endsWith('/progress') && request.postDataJSON().chapter_number === chapter;
});

test('a reader follows, reads, rates and comments, and finds the story in the library', async ({ page }) => {
  const story = await demoStory(page, 'en', 'ongoing');
  await register(page, 'reader', story);
  const title = (await page.getByRole('heading', { level: 1 }).textContent()) ?? '';

  await page.getByRole('button', { name: 'Follow', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Following/ })).toBeVisible();
  const ask = page.getByRole('button', { name: 'No thanks' });
  if (await ask.isVisible()) await ask.click();
  await page.getByRole('tab', { name: 'Reviews' }).click();
  await expect(page.getByText('Read a chapter first')).toBeVisible();

  await page.goto(`${story}/1`);
  const like = page.getByRole('button', { name: /^Like/ });
  await expect(like).toHaveAttribute('aria-pressed', 'false');
  await like.click();
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /^Comments/ }).click();
  const comment = `The door! ${Date.now()}`;
  await page.getByPlaceholder('What did you think of it?').fill(comment);
  await page.getByRole('button', { name: 'Post comment' }).click();
  await expect(page.getByText(comment)).toBeVisible();
  await page.reload();
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  await like.click(); // the demo story keeps its number

  const saved = placeSaved(page, 2);
  await page.goto(`${story}/2`);
  await expect(page.locator('#chapter-content')).not.toBeEmpty();
  await saved;

  await page.goto(`${story}#reviews`);
  await page.getByRole('button', { name: '4 stars' }).click();
  await expect(page.getByRole('button', { name: '4 stars' })).toHaveAttribute('aria-pressed', 'true');
  const review = `Kept me reading ${Date.now()}`;
  await page.getByPlaceholder('Say why (optional)').fill(review);
  await page.getByRole('button', { name: 'Save', exact: true }).last().click();
  await expect(page.getByRole('listitem').filter({ hasText: review })).toBeVisible();

  await page.goto('/library');
  await expect(page.getByRole('link', { name: new RegExp(`${title}.*Chapter 2`) })).toBeVisible();
  await page.getByRole('button', { name: 'Following', exact: true }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();

  await page.goto(`${story}#reviews`);
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText(review)).toHaveCount(0);
});

test('what a visitor presses is done as soon as they have an account', async ({ page }) => {
  await register(page, 'writer');
  const story = await publishStory(page, { title: `The Well ${Date.now()}`, chapters: ['Nobody had drawn water there since the drought.'] });
  const chapter = `${story.path}/1`;
  const visitor = await newVisitor(page.context().browser()!);

  // Somebody new is asked to join, and the comment is not lost on the way.
  await visitor.goto(chapter);
  await visitor.getByRole('button', { name: /^Comments/ }).click();
  await visitor.getByPlaceholder('What did you think of it?').fill('I want to know who dug it.');
  await visitor.getByRole('button', { name: 'Post comment' }).click();
  await expect(visitor.getByText('You need an account for “Post comment”.')).toBeVisible();
  const reader = await join(visitor, 'reader');
  await expect(visitor).toHaveURL(`${chapter}#comments`);
  await expect(visitor.getByRole('listitem').getByText('I want to know who dug it.')).toBeInViewport();
  await expect(visitor.getByPlaceholder('What did you think of it?')).toHaveValue('');

  // Somebody who has signed in here before is asked to sign in.
  await visitor.getByRole('button', { name: 'Follow', exact: true }).waitFor();
  await visitor.context().clearCookies();
  await visitor.goto(story.path);
  await visitor.getByRole('button', { name: 'Follow', exact: true }).click();
  await expect(visitor.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await visitor.getByLabel('Email').fill(reader.email);
  await visitor.getByLabel('Password', { exact: true }).fill(reader.password);
  await visitor.locator('form').getByRole('button', { name: 'Sign in' }).click();
  await expect(visitor.getByRole('button', { name: 'Following' })).toBeVisible();
  await expect(visitor).toHaveURL(story.path);

  // The writer has no use for a button to follow the own story.
  await page.goto(story.path);
  await expect(page.locator('main').getByRole('link', { name: 'Edit' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Follow', exact: true })).toHaveCount(0);
  await story.remove();
});

test('a reader finds the line they left again, on another device too', async ({ page, browser }) => {
  await register(page, 'writer');
  const lines = Array.from({ length: 80 }, (_, i) => `Line ${i + 1} of a long night on the road to Badulla, with rain on the windows.`);
  const story = await publishStory(page, { title: `Long Road ${Date.now()}`, chapters: [lines.join('\n\n')] });

  const phone = await newVisitor(browser);
  const saved = placeSaved(phone, 1);
  const reader = await register(phone, 'reader', `${story.path}/1`);
  await saved;
  // Leaves at once, long before the regular save.
  await phone.getByText('Line 50 of').scrollIntoViewIfNeeded();
  await phone.goto('/library');

  const laptop = await newVisitor(browser);
  await signIn(laptop, reader, `${story.path}/1`);
  await expect(laptop.getByText('Line 50 of')).toBeInViewport();
  await expect(laptop.getByText('Line 1 of')).not.toBeInViewport();

  // The same for the last lines, when a link within the site is pressed straight away.
  const end = laptop.waitForRequest((request) => request.method() === 'PUT' && request.postDataJSON().scroll_position === 100);
  await laptop.keyboard.press('End');
  await laptop.waitForFunction(() => window.innerHeight + window.scrollY > document.documentElement.scrollHeight - 5);
  await laptop.getByRole('link', { name: /Long Road/ }).first().dispatchEvent('click');
  await end;
  await story.remove();
});

test('a visitor who looks something up in an earlier chapter keeps the place', async ({ page }) => {
  const story = await demoStory(page, 'en');
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('aetha-progress') ?? '[]')[0] ?? {});
  for (const chapter of [1, 2]) {
    await page.goto(`${story}/${chapter}`);
    await expect.poll(async () => (await saved()).chapter).toBe(chapter);
  }
  const { at } = await saved();
  await page.goto(`${story}/1`);
  await expect.poll(async () => (await saved()).at).toBeGreaterThan(at);
  await page.goto('/library');
  await expect(page.getByRole('link', { name: /Chapter 2/ })).toHaveAttribute('href', `${story}/2`);
});

test('on a slow connection, a press counts before the page knows who is here', async ({ page }) => {
  const story = await demoStory(page, 'en');
  await register(page, 'reader', story);
  await page.route('**/api/auth/me', async (route) => {
    await new Promise((resolve) => { setTimeout(resolve, 2500); });
    await route.continue();
  });
  await page.reload();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved to “Read later”')).toBeVisible();
  await page.goto(`${story}/1`);
  const like = page.getByRole('button', { name: /^Like/ });
  const answer = page.waitForResponse((response) => response.url().endsWith('/like') && response.request().method() === 'POST');
  await like.click();
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  expect((await answer).status()).toBe(200);
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  await like.click(); // the demo story keeps its number
  await expect(like).toHaveAttribute('aria-pressed', 'false');
});

test('one tap saves a story, and a list is private until its owner shares it', async ({ page, browser }) => {
  const story = await demoStory(page, 'en');
  await register(page, 'reader', story);
  const title = (await page.getByRole('heading', { level: 1 }).textContent()) ?? '';
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Choose a list' }).click();
  await page.getByLabel('New list').fill('For the bus');
  await page.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByLabel('For the bus')).toBeChecked();
  await page.getByRole('button', { name: 'Done' }).click();

  await page.goto('/library#saved');
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await page.getByRole('button', { name: 'For the bus (1)' }).click();
  await expect(page.getByText('Only you can see this list.')).toBeVisible();
  const { data: lists } = await (await page.request.get('/api/user/lists')).json();
  const address = `/list/${lists.find((list: { name: string }) => list.name === 'For the bus').id}`;
  const visitor = await newVisitor(browser);
  expect((await visitor.goto(address))?.status()).toBe(404);
  await page.getByRole('button', { name: 'Make public' }).click();
  await expect(page.getByText('open to anyone with the link')).toBeVisible();
  expect((await visitor.goto(address))?.status()).toBe(200);
  await expect(visitor.getByRole('heading', { name: 'For the bus' })).toBeVisible();
  await expect(visitor.getByRole('heading', { name: title })).toBeVisible();
});

test('a chapter is read aloud, and the next one after it', async ({ page }) => {
  // A device with a Sinhala voice that speaks very fast.
  await page.addInitScript(() => {
    const said: string[] = [];
    let queue: SpeechSynthesisUtterance[] = [];
    const next = () => {
      const now = queue[0];
      if (!now) return;
      said.push(now.text);
      now.onstart?.(new Event('start') as SpeechSynthesisEvent);
      setTimeout(() => {
        if (queue[0] !== now) return;
        queue.shift();
        now.onend?.(new Event('end') as SpeechSynthesisEvent);
        next();
      }, 40);
    };
    Object.defineProperty(window, 'said', { value: said });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class { constructor(public text: string) {} } });
    Object.defineProperty(window, 'speechSynthesis', { value: {
      speaking: false, pending: false,
      getVoices: () => [{ name: 'Sinhala', lang: 'si_LK', default: false }],
      cancel: () => { queue = []; },
      speak: (utterance: SpeechSynthesisUtterance) => { if (queue.push(utterance) === 1) next(); },
    } });
  });
  const story = await demoStory(page, 'si');
  await page.goto(`${story}/1`);
  const first = await page.getByRole('heading', { level: 1 }).textContent();
  await page.getByRole('button', { name: 'Listen' }).click();
  await expect(page.locator('#chapter-content .being-read')).toHaveCount(1);
  await expect(page).toHaveURL(`${story}/2`);
  const second = await page.getByRole('heading', { level: 1 }).textContent();
  await expect(page.getByRole('region', { name: 'Listen' })).toBeHidden(); // after the last chapter
  const said = await page.evaluate(() => (window as unknown as { said: string[] }).said);
  expect(said[0]).toBe(first);
  expect(said).toContain(second);
});

test('a story for adults stays out of sight until a visitor says they are 18', async ({ page, browser }) => {
  await register(page, 'writer');
  const title = `Night Hotel ${Date.now()}`;
  const story = await publishStory(page, { title, adult: true, chapters: ['The hotel was closed for the season, but one light was on.'] });

  const visitor = await newVisitor(browser);
  await visitor.goto('/browse?sort=newest');
  await expect(visitor.getByRole('heading', { level: 1, name: 'Browse' })).toBeVisible();
  await expect(visitor.getByRole('link', { name: title })).toHaveCount(0);
  await visitor.goto(`${story.path}/1`);
  await expect(visitor.getByRole('heading', { name: 'This story is for adults' })).toBeVisible();
  expect(await visitor.content()).not.toContain('one light was on');
  await visitor.getByRole('button', { name: 'I am 18 or older' }).click();
  await expect(visitor.locator('#chapter-content')).toContainText('one light was on');
  await visitor.goto('/browse?sort=newest');
  await expect(visitor.getByRole('link', { name: title }).first()).toBeVisible();
  await story.remove();
});

test('a translated chapter can be switched back to the original', async ({ page }) => {
  await page.route('https://translate.googleapis.com/**', async (route) => {
    // Much longer than the original, so that every paragraph ends up in another place.
    const answer = (new URLSearchParams(route.request().postData() ?? '').get('q') ?? '').split('\n').map((line) => `In English: ${line} ${line} ${line}`).join('\n');
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify([[[answer, '', null, null, 1]]]) });
  });
  await page.goto(`${await demoStory(page, 'si')}/1`);
  const first = page.locator('#chapter-content p').first();
  const original = (await first.textContent()) ?? '';
  await page.getByRole('button', { name: 'English' }).click();
  await expect(first).toContainText('In English:');
  await expect(page.getByText('Machine translation by Google.')).toBeVisible();

  // The paragraph below the bar at the top of the screen stays there.
  await page.setViewportSize({ width: 390, height: 420 }); // the demo story is short
  const fourth = page.locator('#chapter-content p').nth(3);
  const top = () => fourth.evaluate((paragraph) => paragraph.getBoundingClientRect().top);
  await fourth.evaluate((paragraph) => window.scrollBy(0, paragraph.getBoundingClientRect().top - 64));
  await expect(page.getByRole('button', { name: 'Reading settings' })).not.toBeInViewport();
  await fourth.click(); // brings the bar back
  const before = await top();
  await page.getByRole('button', { name: 'Reading settings' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Original' }).click();
  await expect(first).toHaveText(original);
  expect(Math.abs(await top() - before)).toBeLessThan(2);
});

test('saved chapters open without a connection', async ({ page, baseURL }) => {
  // Playwright's own offline switch does not reach service workers, so the site is
  // opened through a small relay that can really be cut off.
  let silent = false;
  const relay = createServer((request, response) => {
    if (silent) return;
    forward(new URL(request.url ?? '/', baseURL), { method: request.method, headers: request.headers }, (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(response);
    }).on('error', () => response.destroy()).end();
  });
  await new Promise<void>((resolve) => { relay.listen(0, '127.0.0.1', resolve); });
  const site = `http://localhost:${(relay.address() as AddressInfo).port}`;

  const story = await demoStory(page, 'si');
  await page.goto(site + story);
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Save for offline' }).click();
  await expect(page.getByRole('button', { name: 'Saved for offline' })).toBeVisible();

  // Somebody chooses another language. The page for times without a connection learns it too.
  await page.request.put('/api/language', { data: { language: 'si' } });
  await page.goto(site + story);
  const offlinePage = () => page.evaluate(async () => (await (await caches.open('aetha-assets-v1')).match('/offline'))?.text());
  await expect.poll(offlinePage).toContain('<html lang="si"');

  // A signal too weak for an answer: nobody waits longer than a few seconds.
  silent = true;
  await page.goto(`${site}${story}/1`, { waitUntil: 'commit' });
  await expect(page.locator('#chapter-content p').first()).toBeVisible();

  relay.close();
  relay.closeAllConnections();
  await page.goto(`${site}${story}/2`);
  await expect(page.locator('#chapter-content p').first()).toBeVisible();
  await page.goto(`${site}/browse`);
  await expect(page.getByRole('heading', { name: 'ඔබ නොබැඳිව සිටී' })).toBeVisible();
  await page.locator(`a[href="${story}/1"]`).click();
  await expect(page.locator('#chapter-content p').first()).toBeVisible();
});
