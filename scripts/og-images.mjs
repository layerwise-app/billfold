// Renders the 1200×630 share images in public/og/ from the running app, so
// they show the real sample invoice for each page.
//
//   BASE_URL=http://localhost:5173 node scripts/og-images.mjs
//
// Uses headless Chrome (Playwright, channel "chrome").
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = process.env.BASE_URL ?? 'http://localhost:5173';
const outDir = path.join(root, 'public/og');
fs.mkdirSync(outDir, { recursive: true });

const pages = [
  { file: 'home.png', path: '/', title: 'Invoice generator' },
  { file: 'invoice-template.png', path: '/invoice-template', title: 'Invoice template' },
  { file: 'estimate-template.png', path: '/estimate-template', title: 'Estimate template' },
  { file: 'freelance-invoice.png', path: '/freelance-invoice', title: 'Freelance invoice template' }
];

const { config } = await import('../src/billfold.config.ts');
const c = config.colors;

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
for (const p of pages) {
  // A fresh context shows the sample, never anyone's saved data.
  const context = await browser.newContext({ viewport: { width: 1200, height: 630 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.goto(base + p.path);
  await page.waitForSelector('html[data-billfold="ready"]', { state: 'attached' });
  await page.waitForFunction(() => document.fonts.status === 'loaded');
  const { sheet, fontCss, accent } = await page.evaluate(() => ({
    sheet: document.querySelector('main .sheet-page svg').outerHTML,
    fontCss: [...document.head.querySelectorAll('style')].map((s) => s.textContent).join('\n'),
    accent: getComputedStyle(document.documentElement).getPropertyValue('--ink').trim()
  }));
  await page.setContent(`<!doctype html><html><head><style>
${fontCss}
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 630px; overflow: hidden; background: ${c.desk}; color: ${c.text};
  font-family: '${config.fonts.ui.family}', sans-serif; position: relative; }
.copy { position: absolute; left: 72px; top: 64px; width: 470px; height: 502px; display: flex; flex-direction: column; }
.brand { display: flex; align-items: center; gap: 14px; font: 34px/1 '${config.fonts.invoice['serif-display'].family}'; }
.brand img { width: 48px; height: 48px; }
h1 { margin-top: auto; font: 68px/1.02 '${config.fonts.invoice['serif-display'].family}'; letter-spacing: -0.015em; }
p { margin-top: 22px; font-size: 25px; line-height: 1.4; color: ${c.muted}; }
.rule { width: 56px; height: 3px; background: ${accent}; margin-top: 30px; }
.sheet { position: absolute; left: 598px; top: 60px; width: 540px; background: #fff;
  box-shadow: 0 0 0 1px rgb(40 32 20 / 0.06), 0 1px 2px rgb(40 32 20 / 0.06), 0 18px 40px -14px rgb(40 32 20 / 0.22); }
.sheet svg { display: block; width: 100%; height: auto; font-kerning: none; font-variant-ligatures: none; font-variant-numeric: tabular-nums; }
</style></head><body>
<div class="copy">
  <div class="brand"><img src="/logo.svg" alt="">${config.name}</div>
  <h1>${p.title}</h1>
  <p>Free, with no sign-up. Your invoices stay in your browser.</p>
  <div class="rule"></div>
</div>
<div class="sheet">${sheet}</div>
</body></html>`);
  await page.waitForFunction(() => document.fonts.status === 'loaded' && [...document.images].every((i) => i.complete));
  await page.screenshot({ path: path.join(outDir, p.file), type: 'png' });
  await context.close();
  console.log(`public/og/${p.file}`);
}
await browser.close();
