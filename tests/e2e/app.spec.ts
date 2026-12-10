import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

const sheet = (page: Page) => page.locator('main .sheet-svg').first();
const field = (page: Page, name: string) => page.locator(`form [data-field="${name}"]`).first();

async function ready(page: Page, path = '/') {
  await page.goto(path);
  await page.waitForSelector('html[data-billfold="ready"]', { state: 'attached' });
  await page.waitForFunction(() => !!document.querySelector('main .sheet-svg text'));
}

async function sheetTexts(page: Page, pageIndex = 0) {
  return page.$$eval(
    `main .sheet-page:nth-child(${pageIndex + 2}) svg text`,
    (els) => els.map((e) => ({ t: e.textContent ?? '', x: Number(e.getAttribute('x')), y: Number(e.getAttribute('y')) }))
  );
}

async function downloadPdf(page: Page) {
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 60_000 }),
    page.getByRole('button', { name: 'Download PDF' }).click()
  ]);
  return new Uint8Array(fs.readFileSync((await dl.path())!));
}

async function pdfText(bytes: Uint8Array) {
  const doc = await pdfjs.getDocument({ data: bytes, useSystemFonts: false }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i);
    const { height } = p.getViewport({ scale: 1 });
    const content = await p.getTextContent();
    pages.push(
      content.items
        .filter((it): it is typeof it & { str: string; transform: number[] } => 'str' in it && it.str.trim() !== '')
        .map((it) => ({ t: it.str, x: it.transform[4], y: height - it.transform[5] }))
    );
  }
  const meta = await doc.getMetadata();
  return { numPages: doc.numPages, pages, info: meta.info as Record<string, string> };
}

test.describe('no accounts', () => {
  for (const path of ['/sign-in', '/sign-up', '/dashboard', '/api/auth/session'])
    test(`${path} returns 404`, async ({ request }) => {
      const res = await request.get(path);
      expect(res.status()).toBe(404);
    });
});

test('the live sheet updates as you type and a sheet click focuses the matching input', async ({ page }) => {
  await ready(page);
  await field(page, 'business.name').fill('Quiet Harbor Press');
  await expect(sheet(page).locator('text', { hasText: 'Quiet Harbor Press' }).first()).toBeVisible();

  // Change a rate: the line amount and the totals follow.
  const rate = page.locator('form input[aria-label="Line 2 rate"]');
  await rate.fill('250');
  await expect(sheet(page).locator('text', { hasText: '$2,375.00' }).first()).toBeVisible(); // 9.5 × 250
  // 1,900 + 2,375 + 170 + tax 17.60 (17.595, half to even) + shipping 24
  await expect(page.locator('form dl').getByText('$4,486.60')).toBeVisible();

  // Click the client on the sheet: the client picker is focused.
  await page.locator('main rect.sheet-field[data-field="client"]').first().click();
  await expect(field(page, 'client')).toBeFocused();
  await page.locator('main rect.sheet-field[data-field="poNumber"]').first().click();
  await expect(field(page, 'poNumber')).toBeFocused();
});

test('line items: Tab order, Enter adds a row, "/" picks a saved service', async ({ page }) => {
  await ready(page);
  const desc = page.locator('form textarea[aria-label="Line 3 description"]');
  await desc.click();
  await page.keyboard.press('Tab');
  await expect(page.locator('form input[aria-label="Line 3 quantity"]')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('form input[aria-label="Line 3 unit"]')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('form input[aria-label="Line 3 rate"]')).toBeFocused();
  await page.keyboard.press('Enter');
  const line4 = page.locator('form textarea[aria-label="Line 4 description"]');
  await expect(line4).toBeFocused();
  await page.keyboard.type('/illus');
  await expect(page.getByRole('option', { name: /Illustration/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(line4).toHaveValue('Illustration');
  await expect(page.locator('form input[aria-label="Line 4 rate"]')).toHaveValue('115.00');
  await expect(page.locator('form input[aria-label="Line 4 unit"]')).toHaveValue('hr');
  await expect(sheet(page).locator('text', { hasText: 'Illustration' })).toBeVisible();

  // Keyboard reorder: Alt+ArrowUp moves the line up.
  await line4.focus();
  await page.keyboard.press('Alt+ArrowUp');
  await expect(page.locator('form textarea[aria-label="Line 3 description"]')).toHaveValue('Illustration');
});

test('shortcuts: N, E, Cmd/Ctrl-S, and ? work', async ({ page }) => {
  await ready(page);
  await page.locator('body').click({ position: { x: 5, y: 300 } });
  await page.keyboard.press('n');
  await expect(page.locator('main p', { hasText: 'Invoice FF-' })).not.toContainText('-012');
  await page.keyboard.press('e');
  await expect(page.locator('main p', { hasText: 'Estimate' })).toBeVisible();
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.getByText('Saved on this device')).toBeVisible();
  await page.keyboard.press('Shift+?');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
});

test('an estimate converts to an invoice in one click, linked both ways', async ({ page }) => {
  await ready(page, '/estimate-template');
  await page.getByRole('button', { name: 'Convert to invoice' }).click();
  await expect(page.locator('main p', { hasText: 'Invoice FF-' })).toBeVisible();
  await expect(page.getByText('Made from estimate')).toBeVisible();
  await page.getByText('Made from estimate').getByRole('button').click();
  await expect(page.getByText('Converted to invoice')).toBeVisible();
});

test('data survives a reload, and no invoice data leaves the device', async ({ page }) => {
  const outgoing: { url: string; method: string; body: string }[] = [];
  page.on('request', (r) => outgoing.push({ url: r.url(), method: r.method(), body: r.postData() ?? '' }));
  await ready(page);
  const marker = 'Zephyr Kettle Works 7741';
  await field(page, 'business.name').fill(marker);
  await page.locator('form textarea[aria-label="Line 1 description"]').fill('Secret line item 7741');
  await page.keyboard.press('ControlOrMeta+s');
  await downloadPdf(page);
  await page.reload();
  await page.waitForSelector('html[data-billfold="ready"]', { state: 'attached' });
  await expect(field(page, 'business.name')).toHaveValue(marker);
  await expect(sheet(page).locator('text', { hasText: 'Secret line item 7741' })).toBeVisible();

  const origin = new URL(page.url()).origin;
  for (const r of outgoing) {
    expect(r.url, 'no request carries invoice text').not.toContain('7741');
    expect(r.body, 'no request body carries invoice text').not.toContain('7741');
    expect(['GET', 'HEAD'], `${r.method} ${r.url}`).toContain(r.method);
    const host = new URL(r.url).origin;
    if (host !== origin) expect(['https://layerwise.app'], r.url).toContain(host);
  }
});

test('each layout’s PDF matches its preview: same pages, same text at the same positions', async ({ page }) => {
  await ready(page);
  for (const layout of ['Classic', 'Modern', 'Compact']) {
    await page.getByRole('radio', { name: layout }).click();
    await page.waitForTimeout(200);
    const previewPages = await page.locator('main .sheet-page').count();
    const bytes = await downloadPdf(page);
    const pdf = await pdfText(bytes);
    expect(pdf.numPages, layout).toBe(previewPages);
    expect(pdf.info.Title).toContain('FF-2026-012');
    expect(pdf.info.Author).toBe('Fern & Fathom Studio');
    for (let p = 0; p < previewPages; p++) {
      const svg = await sheetTexts(page, p);
      expect(pdf.pages[p].length, `${layout} page ${p + 1} has selectable text`).toBeGreaterThan(5);
      for (const t of svg) {
        // pdf.js splits a run at wide gaps, so compare the start of the run.
        const norm = (v: string) => v.replace(/\s+/g, ' ').trim();
        const match = pdf.pages[p].find(
          (x) => Math.abs(x.x - t.x) < 0.6 && Math.abs(x.y - t.y) < 0.6 && norm(t.t).startsWith(norm(x.t))
        );
        expect(match, `${layout} p${p + 1}: “${t.t}” at ${t.x.toFixed(1)},${t.y.toFixed(1)}`).toBeTruthy();
      }
    }
  }
});

test('120 line items break across pages in the PDF and in print without splitting a row', async ({ page }) => {
  await ready(page);
  // Build the long invoice through the editor's own backup import.
  const backup = await page.evaluate(async () => {
    const req = indexedDB.open('billfold');
    const db: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
    const all = (s: string) =>
      new Promise<unknown[]>((r) => {
        const q = db.transaction(s).objectStore(s).getAll();
        q.onsuccess = () => r(q.result);
      });
    const docs = (await all('docs')) as { id: string; items: unknown[] }[];
    const meta = (await all('meta')) as { value: unknown }[];
    const d = docs.find((x) => x.id === 'ff-inv-12')!;
    d.items = Array.from({ length: 120 }, (_, i) => ({
      id: `long-${i}`,
      description: i % 9 === 0 ? `Row ${i + 1}\nA second line of detail for this row` : `Row ${i + 1}`,
      quantity: '1',
      unit: 'hr',
      rate: 10000 + i,
      taxIds: []
    }));
    return {
      format: 'billfold-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      app: 'Billfold',
      data: { businesses: await all('businesses'), clients: await all('clients'), services: await all('services'), docs, settings: meta[0].value }
    };
  });
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Backup' }).click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Choose a backup file…' }).click()]);
  await chooser.setFiles({ name: 'long.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await expect(page.getByText('Invoices and estimates')).toBeVisible();
  await page.getByRole('radio', { name: 'Replace everything' }).click();
  await page.getByRole('button', { name: 'Replace with this backup' }).click();
  await page.keyboard.press('Escape');

  await expect(page.locator('main .sheet-page').nth(2)).toBeVisible();
  const previewPages = await page.locator('main .sheet-page').count();
  expect(previewPages).toBeGreaterThanOrEqual(3);

  // PDF: same number of pages, each row once, header repeated.
  const pdfBytes = await downloadPdf(page);
  if (process.env.E2E_ARTIFACTS) fs.writeFileSync(`${process.env.E2E_ARTIFACTS}/long-invoice.pdf`, pdfBytes);
  const pdf = await pdfText(pdfBytes);
  expect(pdf.numPages).toBe(previewPages);
  const seen = new Map<string, number>();
  pdf.pages.forEach((items, p) => {
    for (const it of items) if (/^Row \d+$/.test(it.t)) seen.set(it.t, (seen.get(it.t) ?? 0) + 1);
    if (items.some((it) => /^Row \d+$/.test(it.t))) expect(items.some((it) => it.t === 'DESCRIPTION'), `header on page ${p + 1}`).toBe(true);
  });
  expect(seen.size).toBe(120);
  for (const [, n] of seen) expect(n).toBe(1);
  // A row's detail line lands on the same page as its title.
  pdf.pages.forEach((items) => {
    for (const it of items) {
      const m = /^Row (\d+)$/.exec(it.t);
      if (m && (Number(m[1]) - 1) % 9 === 0) expect(items.some((x) => x.t === 'A second line of detail for this row' && x.y > it.y && x.y - it.y < 20)).toBe(true);
    }
  });

  // Print: the print stylesheet produces one printed page per sheet page.
  await page.emulateMedia({ media: 'print' });
  const printed = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  if (process.env.E2E_ARTIFACTS) fs.writeFileSync(`${process.env.E2E_ARTIFACTS}/long-invoice-print.pdf`, printed);
  const printedText = await pdfText(new Uint8Array(printed));
  expect(printedText.numPages).toBe(previewPages);
  const printedRows = new Set(printedText.pages.flat().filter((x) => /^Row \d+$/.test(x.t)).map((x) => x.t));
  expect(printedRows.size).toBe(120);
  printedText.pages.forEach((items, p) => {
    const rows = items.filter((x) => /^Row \d+$/.test(x.t)).map((x) => x.t);
    const pdfRows = pdf.pages[p].filter((x) => /^Row \d+$/.test(x.t)).map((x) => x.t);
    expect(rows, `print page ${p + 1} has the same rows as the PDF`).toEqual(pdfRows);
  });
});

// The server renders in UTC. At any hour one of these zones is on a different
// date, which used to make the sample's dates and statuses differ between the
// server's HTML and the browser's first render.
for (const timezoneId of ['Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
  test.describe(`visitor in ${timezoneId}`, () => {
    test.use({ timezoneId, serviceWorkers: 'block' });
    test('pages hydrate without mismatches', async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error' && /hydrat/i.test(m.text())) errors.push(m.text());
      });
      for (const path of ['/', '/invoices', '/invoice-template', '/estimate-template', '/freelance-invoice']) {
        await page.goto(path, { waitUntil: 'networkidle' });
        await page.waitForSelector('html[data-billfold="ready"]', { state: 'attached' });
      }
      expect(errors).toEqual([]);
    });
  });
}
