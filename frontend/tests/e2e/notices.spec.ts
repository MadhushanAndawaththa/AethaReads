import { expect, test } from '@playwright/test';

// The small browser that tests usually run in cannot show notices. The full one can.
test.use({ channel: 'chromium' });

test('a message from the server shows up as a notice', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['notifications'], { origin: baseURL });
  const cdp = await context.newCDPSession(page);
  const registered = new Promise<string>((resolve) => {
    cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => { if (registrations[0]) resolve(registrations[0].registrationId); });
  });
  await cdp.send('ServiceWorker.enable');
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => null));
  const message = { title: 'අන්තිම බස් එක', body: '3 වන පරිච්ඡේදය', url: '/novel/example/3', tag: 'example' };
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: baseURL!, registrationId: await registered, data: JSON.stringify(message) });
  await expect.poll(() => page.evaluate(async () => {
    const notices = await (await navigator.serviceWorker.ready).getNotifications();
    return notices.map(({ title, body, tag, data }) => ({ title, body, url: data.url, tag }));
  })).toEqual([message]);
});
