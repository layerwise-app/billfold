import { expect, test } from '@playwright/test';

/** Needs a production build (`pnpm build && pnpm preview`); the dev server has no service worker. */
test('works offline after the first load, including PDF export', async ({ page, context }) => {
  await page.goto('/');
  const registered = await page
    .waitForFunction(() => navigator.serviceWorker?.controller !== undefined && navigator.serviceWorker.ready.then(() => true), null, { timeout: 8000 })
    .then(() => true)
    .catch(() => false);
  test.skip(!registered, 'No service worker (dev server)');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.waitForSelector('html[data-billfold="ready"]', { state: 'attached' });
  // The PDF worker starts when the page is idle; wait until its script is cached.
  await page.waitForFunction(async () => {
    const keys = await Promise.all((await caches.keys()).map(async (n) => (await caches.open(n)).keys()));
    return keys.flat().some((r) => r.url.includes('pdf.worker'));
  });
  await page.locator('form [data-field="business.name"]').fill('Offline Atelier');
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.getByText('Saved on this device')).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector('html[data-billfold="ready"]', { state: 'attached' });
  await expect(page.locator('form [data-field="business.name"]')).toHaveValue('Offline Atelier');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download PDF' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/\.pdf$/);
  await page.getByRole('banner').getByRole('link', { name: 'Invoices', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Invoices' })).toBeVisible();
  // A page never visited before also loads from the precache.
  await page.goto('/estimate-template');
  await page.waitForSelector('html[data-billfold="ready"]', { state: 'attached' });
  await expect(page.getByRole('heading', { name: 'Estimate template' })).toBeVisible();
  await context.setOffline(false);
});
