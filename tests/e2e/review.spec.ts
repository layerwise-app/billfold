import { expect, test, type Page } from '@playwright/test';

const sheet = (page: Page) => page.locator('main .sheet-svg').first();
const field = (page: Page, name: string) => page.locator(`form [data-field="${name}"]`).first();
const docTitle = (page: Page) => page.locator('main p', { hasText: /^(Invoice|Estimate) / }).first();

async function ready(page: Page, path = '/') {
  await page.goto(path);
  await page.waitForSelector('html[data-billfold="ready"]', { state: 'attached' });
  if (path !== '/invoices') await page.waitForFunction(() => !!document.querySelector('main .sheet-svg text'));
}

/** Focus nothing in particular, so letter shortcuts reach the page. */
async function blur(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

async function stored<T>(page: Page, store: string): Promise<T[]> {
  return page.evaluate(async (s) => {
    const req = indexedDB.open('billfold');
    const db: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
    return new Promise<unknown[]>((r) => {
      const q = db.transaction(s).objectStore(s).getAll();
      q.onsuccess = () => r(q.result);
    });
  }, store) as Promise<T[]>;
}

test.describe('at 1440 px', () => {
  test('1. two tabs never repeat a number and keep each other’s edits', async ({ context }) => {
    const a = await context.newPage();
    await ready(a);
    const b = await context.newPage();
    await ready(b);
    await blur(a);
    await blur(b);
    await Promise.all([a.keyboard.press('n'), b.keyboard.press('n')]);
    await expect(docTitle(a)).not.toContainText('FF-2026-012');
    await expect(docTitle(b)).not.toContainText('FF-2026-012');
    const numbers = [await docTitle(a).innerText(), await docTitle(b).innerText()].map((t) => t.replace(/^Invoice\s+/, ''));
    expect(numbers.sort()).toEqual(['FF-2026-013', 'FF-2026-014']);

    // Tab A renames the business; tab B, which loaded before the rename, then edits its email.
    await field(a, 'business.name').fill('Fern & Fathom Renamed');
    await a.keyboard.press('Tab');
    await expect(b.getByRole('banner')).toContainText('Fern & Fathom Renamed');
    await field(b, 'business.email').fill('studio@fern.example');
    await b.keyboard.press('Tab');
    await b.waitForTimeout(300);
    await a.reload();
    await a.waitForSelector('html[data-billfold="ready"]', { state: 'attached' });
    const [biz] = await stored<{ name: string; email: string }>(a, 'businesses');
    expect(biz.name).toBe('Fern & Fathom Renamed');
    expect(biz.email).toBe('studio@fern.example');
    const docs = await stored<{ number: string }>(a, 'docs');
    for (const n of ['FF-2026-013', 'FF-2026-014']) expect(docs.filter((d) => d.number === n)).toHaveLength(1);
    // The next number continues after both tabs'.
    await blur(b);
    await b.keyboard.press('n');
    await expect(docTitle(b)).toContainText('FF-2026-015');
  });

  test('2. start fresh leaves one empty business numbered from 001', async ({ page }) => {
    await ready(page);
    const banner = page.getByRole('region', { name: 'Sample data' });
    await expect(banner).toContainText('12 invoices, 2 estimates, 5 clients, and 8 services');
    await banner.getByRole('button', { name: 'Start fresh…' }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('12 invoices, 2 estimates, 5 clients, and 8 services');
    await dialog.getByRole('button', { name: 'Delete everything and start fresh' }).click();
    await expect(docTitle(page)).toHaveText(/Invoice\s+INV-2026-001/);
    await expect(banner).toBeHidden();
    await page.reload();
    await page.waitForSelector('html[data-billfold="ready"]', { state: 'attached' });
    await expect(docTitle(page)).toHaveText(/Invoice\s+INV-2026-001/);
    await expect(banner).toBeHidden();
    expect(await stored(page, 'businesses')).toHaveLength(1);
    expect(await stored(page, 'clients')).toHaveLength(0);
    expect(await stored(page, 'services')).toHaveLength(0);
    expect(await stored(page, 'docs')).toHaveLength(1);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('tab', { name: 'Backup' }).click();
    await expect(page.getByRole('button', { name: 'Start fresh…' })).toBeVisible();
  });

  test('2b. keeping the sample hides the banner for good', async ({ page }) => {
    await ready(page);
    await page.getByRole('button', { name: 'Keep the sample' }).click();
    await expect(page.getByRole('region', { name: 'Sample data' })).toBeHidden();
    await page.waitForTimeout(200);
    await page.reload();
    await page.waitForSelector('html[data-billfold="ready"]', { state: 'attached' });
    await expect(page.getByRole('region', { name: 'Sample data' })).toBeHidden();
  });

  test('3. returning visitors get a skeleton from the server, first-time visitors the sample', async ({ page }) => {
    const anon = await page.request.get('/');
    const sample = await anon.text();
    expect(sample).toContain('FF-2026-012');
    await ready(page);
    const back = await (await page.request.get('/')).text();
    expect(back).not.toContain('FF-2026-012');
    expect(back).not.toContain('Fern &amp; Fathom');
    expect(back).toContain('Loading your invoices');
    // Then their own data appears.
    await field(page, 'business.name').fill('Returning Studio');
    await page.keyboard.press('Tab');
    await page.waitForTimeout(200);
    await ready(page, '/');
    await expect(field(page, 'business.name')).toHaveValue('Returning Studio');
  });

  test('4. an edit made just before a reload is kept', async ({ page }) => {
    for (const delay of [100, 300]) {
      await ready(page);
      await field(page, 'notes').fill(`Typed ${delay} ms before reload`);
      await page.waitForTimeout(delay);
      await page.reload();
      await page.waitForSelector('html[data-billfold="ready"]', { state: 'attached' });
      await expect(field(page, 'notes')).toHaveValue(`Typed ${delay} ms before reload`);
    }
  });

  test('8. the editor page is the window plus the footer, with nothing below', async ({ page }) => {
    await ready(page);
    const m = await page.evaluate(() => ({
      height: document.scrollingElement!.scrollHeight,
      view: innerHeight,
      footer: document.querySelector('footer')!.getBoundingClientRect().height
    }));
    expect(m.height).toBeLessThanOrEqual(m.view + m.footer + 1);
    await page.mouse.move(700, 30);
    await page.mouse.wheel(0, 4000);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => scrollY)).toBeLessThanOrEqual(m.footer + 1);
  });

  test('9. unknown pages get a designed 404 with the header, links, and footer', async ({ page }) => {
    const res = await page.goto('/no-such-page');
    expect(res?.status()).toBe(404);
    await expect(page).toHaveTitle('Page not found · Billfold');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('This page isn’t here');
    await expect(page.getByRole('link', { name: 'Open the editor' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'See your invoices' })).toBeVisible();
    await expect(page.getByRole('contentinfo')).toBeVisible();
    await expect(page.getByText(/go back|start over/i)).toHaveCount(0);
    const bg = await page.getByRole('link', { name: 'Open the editor' }).evaluate((e) => getComputedStyle(e).backgroundColor);
    expect(bg).not.toBe('rgba(0, 0, 0, 0)');
  });

  test('10. overpaying shows a warning, then a credit, never a negative balance', async ({ page }) => {
    await ready(page);
    const amount = page.getByLabel('Amount', { exact: true });
    await amount.fill('3894.10'); // $500 more than the $3,394.10 balance
    await expect(page.getByText(/\$500\.00 more than the balance/)).toBeVisible();
    await page.getByRole('button', { name: 'Record payment' }).click();
    await expect(sheet(page).locator('text').filter({ hasText: /^Credit$/ })).toBeVisible();
    await expect(page.locator('main .sheet-page')).toHaveCount(1);
    const words = await sheet(page).locator('text').allTextContents();
    expect(words.filter((w) => /^[-−]\$/.test(w))).toEqual([]);
    expect(words).toContain('$3,894.10');
    expect(words).toContain('$500.00');
  });

  test('12. sent invoices keep the business details they were sent with', async ({ page }) => {
    await ready(page);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('dialog').getByLabel('Business name').fill('Renamed Studio');
    await page.keyboard.press('Escape');
    await page.goto('/invoices');
    await page.getByRole('row', { name: /FF-2026-001/ }).click();
    await expect(docTitle(page)).toContainText('FF-2026-001');
    const words = await sheet(page).locator('text').allTextContents();
    expect(words).toContain('Fern & Fathom Studio');
    expect(words).not.toContain('Renamed Studio');
    await expect(page.getByText('keeps the business and client details it was sent with')).toBeVisible();
  });

  test('13. the tax ID label prints as typed in every language', async ({ page }) => {
    await ready(page);
    for (const lang of ['es', 'de']) {
      await page.locator('#doc-lang').selectOption(lang);
      await expect(sheet(page).locator('text', { hasText: 'EIN 93-4417206' })).toBeVisible();
    }
  });

  test('14. Tab runs description, quantity, unit, rate, then the next line', async ({ page }) => {
    await ready(page);
    await page.locator('form textarea[aria-label="Line 1 description"]').focus();
    for (const next of ['Line 1 quantity', 'Line 1 unit', 'Line 1 rate', 'Line 2 description', 'Line 2 quantity']) {
      await page.keyboard.press('Tab');
      await expect(page.locator(`form [aria-label="${next}"]`)).toBeFocused();
    }
    // The keyboard stands in for the controls left out of the Tab order.
    await page.keyboard.press('ControlOrMeta+Shift+Backspace');
    await expect(page.locator('form [aria-label="Line 3 description"]')).toHaveCount(0);
  });

  test('15. the "/" service list stays in view at the bottom of the form', async ({ page }) => {
    await ready(page);
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Add line' }).click();
    const desc = page.locator('form textarea[aria-label="Line 6 description"]');
    // Put the line at the very bottom of the form pane.
    await desc.evaluate((el) => {
      const pane = el.closest('[data-scroll-pane]')!;
      pane.scrollTop += el.getBoundingClientRect().bottom - pane.getBoundingClientRect().bottom + 2;
    });
    await desc.focus();
    await page.keyboard.type('/');
    const list = page.getByRole('listbox', { name: 'Saved services' });
    await expect(list).toBeVisible();
    const [box, pane] = await Promise.all([
      list.boundingBox(),
      page.locator('[data-scroll-pane]').evaluate((e) => e.getBoundingClientRect().toJSON() as DOMRect)
    ]);
    expect(box!.y).toBeGreaterThanOrEqual(pane.top - 1);
    expect(box!.y + box!.height).toBeLessThanOrEqual(pane.bottom + 1);
    await expect(list).toHaveAttribute('data-placement', 'above');
  });

  test('16. printing uses the invoice’s name as the document title', async ({ page }) => {
    await ready(page);
    const before = await page.title();
    await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
    await expect(page).toHaveTitle('Invoice FF-2026-012 — Halcyon Tea Co.');
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
    await expect(page).toHaveTitle(before);
  });

  test('18. new estimates get estimate terms', async ({ page }) => {
    await ready(page);
    await blur(page);
    await page.keyboard.press('e');
    await expect(docTitle(page)).toContainText('Estimate');
    await expect(field(page, 'termsText')).toHaveValue(/Prices hold/);
    await expect(field(page, 'termsText')).not.toHaveValue(/due date/);
  });

  test('19. a new document opens at the top of the form', async ({ page }) => {
    await ready(page);
    await page.locator('[data-scroll-pane]').evaluate((e) => (e.scrollTop = e.scrollHeight));
    await blur(page);
    await page.keyboard.press('n');
    await expect(docTitle(page)).toContainText('FF-2026-013');
    await expect.poll(() => page.locator('[data-scroll-pane]').evaluate((e) => e.scrollTop)).toBe(0);
    await expect(field(page, 'number')).toBeInViewport();
  });

  test('20. shipping has a label, and deleting uses a destructive button', async ({ page }) => {
    await ready(page);
    await expect(page.getByRole('textbox', { name: 'Shipping' })).toBeVisible();
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: /Delete invoice/ }).click();
    const del = page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true });
    const [r, g, b] = (await del.evaluate((e) => getComputedStyle(e).backgroundColor)).match(/\d+/g)!.map(Number);
    expect(r).toBeGreaterThan(150);
    expect(g).toBeLessThan(100);
    expect(b).toBeLessThan(100);
  });
});

test.describe('at 390 px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('7. /invoices stacks each row: number and client, then status, due date, and amount', async ({ page }) => {
    await ready(page, '/invoices');
    const row = page.getByRole('row', { name: /FF-2026-012/ });
    await expect(row).toBeVisible();
    const noScroll = await page.locator('table').evaluate((t) => t.parentElement!.scrollWidth <= t.parentElement!.clientWidth);
    expect(noScroll).toBe(true);
    const cells = row.locator('td');
    const box = async (i: number) => (await cells.nth(i).boundingBox())!;
    const [status, number, client, due, amount] = [await box(0), await box(1), await box(2), await box(4), await box(5)];
    expect(number.x + number.width).toBeLessThanOrEqual(client.x);
    expect(status.y).toBeGreaterThan(number.y);
    expect(Math.abs(due.y - status.y)).toBeLessThan(12);
    expect(amount.x + amount.width).toBeLessThanOrEqual(390);
    await expect(cells.nth(4)).toContainText('Due');
  });

  test('17. Settings → Services gives each name a full row', async ({ page }) => {
    await ready(page);
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('menuitem', { name: 'Services' }).click();
    const name = page.getByLabel('Service 1 name');
    await expect(name).toHaveValue(/.+/);
    expect((await name.boundingBox())!.width).toBeGreaterThan(260);
  });

  test('2. the first-run banner and start fresh work on a phone', async ({ page }) => {
    await ready(page);
    await page.getByRole('region', { name: 'Sample data' }).getByRole('button', { name: 'Start fresh…' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete everything and start fresh' }).click();
    await expect(docTitle(page)).toHaveText(/INV-2026-001/);
  });

  test('9. the 404 page fits a phone', async ({ page }) => {
    await page.goto('/no-such-page');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.scrollingElement!.scrollWidth)).toBeLessThanOrEqual(390);
  });
});
