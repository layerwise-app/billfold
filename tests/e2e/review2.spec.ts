import { expect, test, type Page } from '@playwright/test';

const field = (page: Page, name: string) => page.locator(`form [data-field="${name}"]`).first();
const docTitle = (page: Page) => page.locator('main p', { hasText: /^(Invoice|Estimate) / }).first();

async function ready(page: Page, path = '/') {
  await page.goto(path);
  await page.waitForSelector('html[data-billfold="ready"]', { state: 'attached' });
  if (path !== '/invoices') await page.waitForFunction(() => !!document.querySelector('main .sheet-svg text'));
}

async function readAll(page: Page, store: string) {
  return page.evaluate(async (s) => {
    const req = indexedDB.open('billfold');
    const db: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
    return new Promise<Record<string, unknown>[]>((r) => {
      const q = db.transaction(s).objectStore(s).getAll();
      q.onsuccess = () => r(q.result);
    });
  }, store);
}

async function backupWith(page: Page, damage: (doc: Record<string, unknown>) => void) {
  const docs = await readAll(page, 'docs');
  const doc = docs.find((d) => d.id === 'ff-inv-12')!;
  damage(doc);
  const meta = await readAll(page, 'meta');
  return {
    format: 'billfold-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    app: 'Billfold',
    data: {
      businesses: await readAll(page, 'businesses'),
      clients: await readAll(page, 'clients'),
      services: await readAll(page, 'services'),
      docs,
      settings: meta[0].value
    }
  };
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 }
]) {
  test.describe(`at ${viewport.width} px`, () => {
    test.use({ viewport });

    test('1. a damaged backup is refused, and damaged stored data still loads', async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await ready(page);
      for (const damage of [
        (d: Record<string, unknown>) => ((d.items as Record<string, unknown>[])[0].description = null),
        (d: Record<string, unknown>) => ((d.items as Record<string, unknown>[])[1].rate = '135.00'),
        (d: Record<string, unknown>) => (d.payments = [{ id: 'p1', date: '2026-12-01', amount: null, method: 'Card' }])
      ]) {
        const backup = await backupWith(page, damage);
        if (viewport.width < 640) {
          await page.getByRole('button', { name: 'Menu' }).click();
          await page.getByRole('menuitem', { name: 'Backup and export' }).click();
        } else {
          await page.getByRole('button', { name: 'Settings', exact: true }).click();
          await page.getByRole('tab', { name: 'Backup' }).click();
        }
        const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Choose a backup file…' }).click()]);
        await chooser.setFiles({ name: 'damaged.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
        await expect(page.getByRole('alert').filter({ hasText: 'Document FF-2026-012 is damaged.' })).toBeVisible();
        await expect(page.getByRole('button', { name: /with this backup|Merge this backup/ })).toHaveCount(0);
        await page.keyboard.press('Escape');
      }

      // Damage written straight into storage (an older version, another tool): the app repairs it on load.
      await page.evaluate(async () => {
        const req = indexedDB.open('billfold');
        const db: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
        const tx = db.transaction('docs', 'readwrite');
        const store = tx.objectStore('docs');
        const doc = await new Promise<Record<string, unknown>>((r) => {
          const q = store.get('ff-inv-12');
          q.onsuccess = () => r(q.result);
        });
        (doc.items as Record<string, unknown>[])[0].description = null;
        (doc.items as Record<string, unknown>[])[1].taxIds = null;
        doc.payments = [{ id: 'p1', amount: 'ten' }];
        doc.discount = null;
        store.put(doc);
        await new Promise((r) => (tx.oncomplete = r));
      });
      for (const path of ['/', '/invoices', '/invoice-template', '/estimate-template', '/freelance-invoice']) {
        await ready(page, path);
        await expect(page.getByText('Something went wrong')).toHaveCount(0);
      }
      // The repaired record is stored: an empty description, no taxes on line 2, no broken payment.
      await expect
        .poll(async () => {
          const doc = (await readAll(page, 'docs')).find((d) => d.id === 'ff-inv-12')!;
          const items = doc.items as { description: string; taxIds: string[] }[];
          return [items[0].description, items[1].taxIds, (doc.payments as unknown[]).length, (doc.discount as { kind: string }).kind];
        })
        .toEqual(['', [], 1, 'none']);
      expect(errors).toEqual([]);
    });

    test('2. start fresh with a second tab open leaves one draft, shown in both', async ({ context }) => {
      const a = await context.newPage();
      await ready(a);
      const b = await context.newPage();
      await ready(b);
      await a.getByRole('region', { name: 'Sample data' }).getByRole('button', { name: 'Start fresh…' }).click();
      await a.getByRole('alertdialog').getByRole('button', { name: 'Delete everything and start fresh' }).click();
      await expect(docTitle(a)).toHaveText(/INV-2026-001/);
      await expect(docTitle(b)).toHaveText(/INV-2026-001/);
      await a.waitForTimeout(800);
      const docs = await readAll(a, 'docs');
      expect(docs.map((d) => d.number)).toEqual(['INV-2026-001']);
      await expect(docTitle(a)).toHaveText(/INV-2026-001/);
      await expect(docTitle(b)).toHaveText(/INV-2026-001/);
    });

    test('3. the returning-visitor skeleton has the loaded page’s shape and colors', async ({ page }) => {
      await ready(page);
      await page.waitForTimeout(300);
      await page.addInitScript(() => {
        const w = window as unknown as { layoutShift: number; newButtonColors: string[] };
        w.layoutShift = 0;
        w.newButtonColors = [];
        new PerformanceObserver((list) => {
          for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
            if (!e.hadRecentInput) w.layoutShift += e.value;
        }).observe({ type: 'layout-shift', buffered: true });
        // The New button's color on every frame from first paint until a second after loading.
        const sample = () => {
          const btn = [...document.querySelectorAll('header button')].find((x) => x.textContent?.includes('New'));
          if (btn) w.newButtonColors.push(getComputedStyle(btn).backgroundColor);
          if (w.newButtonColors.length < 120) requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
      await page.reload();
      await page.waitForSelector('html[data-billfold="ready"]', { state: 'attached' });
      await page.waitForTimeout(1500);
      const { cls, bg } = await page.evaluate(() => {
        const w = window as unknown as { layoutShift: number; newButtonColors: string[] };
        return { cls: w.layoutShift, bg: w.newButtonColors };
      });
      expect(cls).toBeLessThan(0.01);
      expect(bg.length).toBeGreaterThan(10);
      expect([...new Set(bg)]).toHaveLength(1);
    });

    test('6. polish: one-tax hint, banner wording, derived figures not clickable', async ({ page }) => {
      await ready(page);
      if (viewport.width >= 1024) {
        await expect(page.getByText('Alt 1', { exact: true })).toBeVisible();
        await expect(page.getByText(/Alt 1–1/)).toHaveCount(0);
      }
      await field(page, 'business.name').fill('Renamed Studio LLC');
      await expect(page.getByRole('region', { name: 'Sample data' })).toContainText('You’re looking at sample data');
      await expect(page.getByRole('region', { name: 'Sample data' })).not.toContainText('Renamed Studio LLC');
      for (const f of ['total', 'subtotal', 'kind']) await expect(page.locator(`rect.sheet-field[data-field="${f}"]`)).toHaveCount(0);
      if (viewport.width >= 1024) {
        await page.locator('main rect.sheet-field[data-field="shipping"]').first().click();
        await expect(page.getByRole('textbox', { name: 'Shipping' })).toBeFocused();
        await page.locator('main rect.sheet-field[data-field^="tax:"]').first().click();
        await expect(page.getByRole('textbox', { name: 'Tax 1 name' })).toBeFocused();
      }
    });
  });
}
