// Builds the web fonts and text metrics used by the invoice layout engine.
//
//   node scripts/fonts.mjs
//
// Reads every invoice font in `src/billfold.config.ts` from `public/fonts/*.ttf`,
// writes a WOFF2 copy next to it for the browser, and writes
// `src/invoice/font-metrics.json` with each character's advance width. The
// preview, print, and PDF all position text with these widths, so they line up
// exactly. Run it again after adding or replacing a font.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fontkit from '@pdf-lib/fontkit';
import wawoff2 from 'wawoff2';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fontsDir = path.join(root, 'public/fonts');

// The invoice fonts come from the config (Node 22.18+ reads TypeScript).
const { config } = await import('../src/billfold.config.ts');
const invoiceFonts = Object.fromEntries(
  Object.entries(config.fonts.invoice).map(([key, f]) => [key, `${f.file}.ttf`])
);

// The same OpenType features the PDF embeds with and the sheet's CSS sets:
// tabular figures, no ligatures, no contextual alternates, no kerning.
export const features = { tnum: true, liga: false, calt: false, kern: false };

const metrics = {};
for (const [key, file] of Object.entries(invoiceFonts)) {
  const bytes = fs.readFileSync(path.join(fontsDir, file));
  const font = fontkit.create(bytes);
  const widths = {};
  for (const cp of font.characterSet) {
    if (cp < 0x20 || cp > 0x2fff) continue;
    const run = font.layout(String.fromCodePoint(cp), features);
    if (run.glyphs.length !== 1 || run.glyphs[0].id === 0) continue;
    widths[cp.toString(36)] = run.glyphs[0].advanceWidth;
  }
  metrics[key] = {
    file,
    unitsPerEm: font.unitsPerEm,
    ascent: font.ascent,
    descent: font.descent,
    capHeight: font.capHeight,
    xHeight: font.xHeight,
    widths
  };
  const woff2 = await wawoff2.compress(bytes);
  fs.writeFileSync(path.join(fontsDir, file.replace(/\.ttf$/, '.woff2')), woff2);
  console.log(`${file}: ${Object.keys(widths).length} characters, woff2 ${woff2.length} bytes`);
}

fs.writeFileSync(
  path.join(root, 'src/invoice/font-metrics.json'),
  JSON.stringify(metrics)
);
