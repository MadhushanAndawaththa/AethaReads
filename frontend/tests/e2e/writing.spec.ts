import { expect, test, type Page } from '@playwright/test';
import { ADMIN, caller, join, newVisitor, publishStory, register, signIn } from './helpers';

test('a new writer publishes a Sinhala story, a visitor reads it, an admin takes it down', async ({ page, browser }) => {
  const title = `Test Story ${Date.now()}`;

  // Without an account, the first button leads to one, and from there straight on.
  await page.goto('/write');
  await page.getByRole('link', { name: 'Start writing' }).click();
  await join(page, 'writer');
  await page.getByRole('link', { name: 'Novel' }).click();
  await page.getByLabel('Title', { exact: true }).fill(title);
  await page.getByLabel('Description').fill('A short story written by an automated test.');
  await page.getByLabel('Language of the text').selectOption('si');
  await page.getByRole('button', { name: 'Drama' }).click();
  await page.getByRole('button', { name: 'On to the first chapter' }).click();

  // The first chapter, typed in English letters, with something nasty pasted in.
  await expect(page.getByRole('heading', { name: 'New chapter' })).toBeVisible();
  await page.getByLabel('Chapter title').fill('Palamu piyawara');
  await page.getByLabel('Type Sinhala with English letters').check();
  const text = page.getByRole('textbox', { name: 'Chapter text' });
  await text.pressSequentially('mama gedhara yanavaa ');
  await expect(text).toHaveValue('මම ගෙදර යනවා ');
  await page.getByLabel('Type Sinhala with English letters').uncheck();
  await text.fill('<script>window.__xss = 2</script> මම **ගෙදර** යනවා. අවසානය.');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('There is website code (HTML) in this text')).toBeVisible();
  await text.fill('මම **ගෙදර** යනවා, හෙටත් එනවා.\n\n<img src="x" onerror="window.__xss = 1">\n\nඅවසානය.');
  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(page.locator('.reader-content strong')).toHaveText('ගෙදර');
  await page.getByRole('button', { name: 'Preview' }).click();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();

  // The writer sees the chapter as its readers do, and how to send it to them.
  await expect(page.getByRole('heading', { name: 'It is out!' })).toBeVisible();
  await expect(page.locator('#chapter-content')).toContainText('අවසානය');
  await expect(page.locator('main').getByRole('link', { name: 'New chapter' })).toBeVisible();
  const story = new URL(page.url()).pathname.replace(/\/1$/, '');

  // Someone without an account.
  const visitor = await newVisitor(browser);
  await visitor.goto('/browse?language=si&sort=newest');
  await visitor.getByRole('link', { name: title }).first().click();
  await expect(visitor.getByRole('heading', { name: title, level: 1 })).toBeVisible();
  await visitor.getByRole('link', { name: 'Start reading' }).click();
  const chapter = visitor.locator('#chapter-content');
  await expect(chapter).toContainText('අවසානය');
  await expect(chapter.locator('strong')).toHaveText('ගෙදර');
  await expect(chapter.locator('script, [onerror]')).toHaveCount(0);
  expect(await visitor.evaluate(() => (window as { __xss?: number }).__xss ?? null)).toBeNull();

  const admin = await newVisitor(browser);
  await signIn(admin, ADMIN, '/admin/novels');
  await admin.getByPlaceholder('Title or author').fill(title);
  const row = admin.locator('li', { hasText: title });
  await expect(admin.getByRole('button', { name: 'Take down' })).toHaveCount(1);
  await row.getByRole('button', { name: 'Take down' }).click();
  await admin.getByRole('dialog').getByLabel('Copied from someone else').check();
  await admin.getByRole('dialog').getByRole('button', { name: 'Take down' }).click();
  await expect(row.getByRole('button', { name: 'Restore' })).toBeVisible();
  expect((await visitor.goto(`${story}/1`))?.status()).toBe(404);
  await admin.goto('/admin/audit');
  await admin.getByPlaceholder('Story, challenge or person').fill(title);
  await expect(admin.getByText(`took down “${title}” by @writer_`)).toBeVisible();

  // The writer hears of it, with the reason.
  await page.goto('/');
  await page.getByRole('button', { name: /^Notifications/ }).click();
  await page.getByRole('link', { name: /A moderator took your story down.*Copied from someone else/ }).click();
  await expect(page.getByText('Reason: Copied from someone else.')).toBeVisible();
});

test('a poem is published on one page, found in the list of poems and passed on as a picture', async ({ page, browser }) => {
  const title = `Rain ${Date.now()}`;
  await register(page, 'writer', '/dashboard/novel/new');
  await page.getByRole('link', { name: 'Poem' }).click();
  await page.getByLabel('Title', { exact: true }).fill(title);
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('වැස්ස එනකොට\nපාර තෙමෙනවා\n\nමම ඉන්නවා\nදොර ළඟ');
  await expect(page.getByLabel('Language of the text')).toHaveValue('si');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'It is out!' })).toBeVisible();
  const poem = page.url();

  const visitor = await newVisitor(browser);
  await visitor.goto('/browse?sort=newest');
  await visitor.getByRole('link', { name: 'Poems', exact: true }).click();
  await expect(visitor.getByRole('heading', { name: 'Poems', level: 1 })).toBeVisible();
  await expect(visitor.getByText(/මම ඉන්නවා\s+දොර ළඟ/).first()).toBeVisible();
  await visitor.getByRole('link', { name: title }).first().click();
  await expect(visitor).toHaveURL(poem);
  await expect(visitor.locator('#chapter-content p')).toHaveText([/^වැස්ස එනකොට\s+පාර තෙමෙනවා$/, /^මම ඉන්නවා\s+දොර ළඟ$/]);
  await expect(visitor.locator('#chapter-content br')).toHaveCount(2);
  await expect(visitor.getByText('Chapter 1')).toHaveCount(0);

  // Poems are passed on as pictures.
  await visitor.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(visitor.getByRole('dialog').getByRole('img')).toBeVisible();
  const [picture] = await Promise.all([visitor.waitForEvent('download'), visitor.getByRole('button', { name: 'Download' }).click()]);
  expect(picture.suggestedFilename()).toMatch(/\.png$/);
});

test('unsaved writing survives closing the page, and a draft stays one chapter', async ({ page }) => {
  await register(page, 'writer', '/dashboard/novel/new');
  await page.getByRole('link', { name: 'Novel' }).click();
  await page.getByLabel('Title', { exact: true }).fill(`Draft ${Date.now()}`);
  await page.getByRole('button', { name: 'On to the first chapter' }).click();
  await page.getByRole('textbox', { name: 'Chapter text' }).fill('A sentence nobody saved.');
  const url = page.url();
  await page.waitForFunction(() => Object.values(localStorage).some((value) => value.includes('nobody saved')));
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('/');
  await page.goto(url);
  await expect(page.getByRole('textbox', { name: 'Chapter text' })).toHaveValue('A sentence nobody saved.');
  await expect(page.getByText('We restored text you had not saved.')).toBeVisible();

  // Saved, it stays under the hands of its writer, and is the same chapter when the page is opened again.
  await page.getByLabel('Chapter title').fill('The start');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Saved as a draft. Only you can see it.')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Chapter text' })).toHaveValue('A sentence nobody saved.');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Edit chapter 1' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Chapter text' }).fill('A sentence that is saved now.');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.locator('#chapter-content')).toHaveText('A sentence that is saved now.');
  await expect(page.getByText('Chapter 1 / 1')).toBeVisible();
});

test('somebody without an account writes for a challenge, and hears what is missing', async ({ page, browser }) => {
  const title = `Ten Words ${Date.now()}`;
  const admin = await newVisitor(browser);
  await signIn(admin, ADMIN);
  const call = await caller(admin);
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();
  const { id, slug } = await call('post', '/api/admin/challenges', { title, description: 'Ten words are enough.', language: 'en', min_words: 10, starts_at: day(-1), ends_at: day(7) });

  await page.goto(`/challenges/${slug}`);
  await page.getByRole('link', { name: 'Write for this challenge' }).click();
  await join(page, 'writer');
  await page.getByRole('link', { name: 'Short story' }).click();
  await page.getByLabel('Title', { exact: true }).fill('The bus stop');
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('Nobody waited there any more.');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.getByRole('link', { name: `It needs 5 more words to take part in “${title}”.` }).click();
  await expect(page.getByText('“The bus stop” needs 5 more words to take part.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'The bus stop' })).toHaveCount(0);

  await page.getByRole('link', { name: '“The bus stop”' }).click();
  await page.locator('main').getByRole('link', { name: 'Edit' }).first().click();
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('Nobody waited there any more, and the bus still stopped every evening.');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText(/^Saved \d/)).toBeVisible();
  await page.goto(`/challenges/${slug}`);
  await expect(page.getByText('“The bus stop” takes part.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'The bus stop' })).toBeVisible();
  await call('delete', `/api/admin/challenges/${id}`);
});

test('a poem waits for the link in the email, and then comes out by itself', async ({ page }) => {
  // As on a server that sends mail, where a new address is not confirmed yet.
  let confirmed = false;
  await page.route(/\/api\/auth\/(register|me)$/, async (route) => {
    const response = await route.fetch();
    const answer = await response.json();
    if (answer.user) answer.user.email_verified = confirmed;
    await route.fulfill({ response, json: answer });
  });
  await page.route('**/api/author/**', (route) => (confirmed || !route.request().postData()?.includes('"status":"published"')
    ? route.fallback() : route.fulfill({ status: 403, json: { error: 'Please confirm your email address before you publish', code: 'confirm_email' } })));

  const { email } = await register(page, 'writer');
  await page.goto('/dashboard/novel/new?type=poetry');
  await page.getByLabel('Title', { exact: true }).fill('Waiting');
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('The letter is on its way.\nSo is the rain.');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Your text is saved as a draft.');
  await expect(page.getByRole('dialog')).toContainText(email);

  // Opened on a phone, while this page stays in view.
  confirmed = true;
  await expect(page.getByText('It is out!')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading', { name: 'Waiting' })).toBeVisible();
});

test('a chapter that two devices have changed waits for the writer to choose', async ({ page, browser }) => {
  const writer = await register(page, 'writer');
  const story = await publishStory(page, { title: `Two Devices ${Date.now()}`, chapters: ['The first version of this chapter.'] });
  const { data: [chapter] } = await (await page.request.get(`/api/author/novels/${story.id}/chapters`)).json();
  const edit = `/dashboard/chapter/${chapter.id}/edit`;
  const box = (device: Page) => device.getByRole('textbox', { name: 'Chapter text' });
  const save = async (device: Page) => {
    await device.getByRole('button', { name: 'Save changes' }).click();
    await expect(device.getByText(/^Saved \d/)).toBeVisible();
  };

  const phone = await newVisitor(browser);
  await signIn(phone, writer, edit);
  await expect(box(phone)).toHaveValue('The first version of this chapter.');
  await page.goto(edit);
  await box(page).fill('Written at home, and saved first.');
  await save(page);

  await box(phone).fill('Written on the bus, and saved later.');
  await phone.getByRole('button', { name: 'Save changes' }).click();
  await expect(phone.getByText('This text was also changed somewhere else')).toBeInViewport();
  await phone.getByRole('button', { name: 'See the other version' }).click();
  await expect(box(phone)).toHaveValue('Written at home, and saved first.');
  await phone.getByRole('button', { name: 'See the other version' }).click();
  await phone.getByRole('button', { name: 'Keep this one' }).click();
  await save(phone);
  await page.goto(`${story.path}/1`);
  await expect(page.locator('#chapter-content')).toHaveText('Written on the bus, and saved later.');
  await story.remove();
});

test('a reader points out a mistake and the writer repairs it with one tap', async ({ page, browser }) => {
  await register(page, 'writer');
  const story = await publishStory(page, { title: `The Corner ${Date.now()}`, chapters: ['The last bus left from *teh* corner, as always.'] });

  const reader = await newVisitor(browser);
  await register(reader, 'reader', `${story.path}/1`);
  const word = reader.locator('#chapter-content em');
  // A change around the text must not write the text again: that would drop what the reader has selected.
  const before = await word.elementHandle();
  await reader.getByRole('button', { name: 'Reading settings' }).click();
  await reader.getByRole('button', { name: 'Screen' }).click();
  await expect(reader.locator('#chapter-content')).toHaveClass(/font-sans/);
  expect(await before!.evaluate((node) => node.isConnected)).toBe(true);
  await reader.keyboard.press('Escape');
  await word.dblclick();
  await reader.getByRole('button', { name: 'Point out a mistake' }).click();
  const box = reader.getByRole('dialog').getByRole('textbox');
  await expect(box).toBeFocused();
  await box.fill('the');
  await reader.getByRole('button', { name: 'Send' }).click();
  await expect(reader.getByText('Sent to the writer.')).toBeVisible();

  await page.goto(`/dashboard/novel/${story.id}#corrections`);
  await page.getByRole('button', { name: 'Change it' }).click();
  await expect(page.getByText('All done.')).toBeVisible();
  await reader.reload();
  await expect(reader.locator('#chapter-content')).toHaveText('The last bus left from the corner, as always.');
  await expect(reader.locator('#chapter-content em')).toHaveText('the');
  await story.remove();
});

test('a story leaves as a Word file and comes back unchanged', async ({ page }, info) => {
  const { name } = await register(page, 'writer');
  const title = `Round Trip ${Date.now()}`;
  const text = 'මම **ගෙදර** යනවා.\n\n- එනවද?\n\n---\n\nதமிழ் *வணக்கம்*, 3 < 4 & 5.\n\nFirst line\nsecond line';
  const story = await publishStory(page, { title, language: 'si', chapters: [text] });

  await page.goto(`/dashboard/novel/${story.id}#settings`);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download as Word' }).click()]);
  expect(file.suggestedFilename()).toBe(`${title}.docx`);
  await file.saveAs(info.outputPath('story.docx'));

  await page.goto(`/dashboard/novel/${story.id}/chapter/new`);
  await page.getByLabel('Open Word or .txt file').setInputFiles(info.outputPath('story.docx'));
  await expect(page.getByRole('textbox', { name: 'Chapter text' })).toHaveValue(`${name}\n\n## Part 1\n\n${text}`);
  await expect(page.getByLabel('Chapter title')).toHaveValue(title);
  await story.remove();
});
