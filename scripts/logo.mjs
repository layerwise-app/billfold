// Builds the Billfold logo and every icon from one geometry.
//
//   node scripts/logo.mjs [outDir]     (default: public)
//
// The mark is a serif "B" (Newsreader, from public/fonts) on an ink square
// whose lower-right corner is folded over, like a dog-eared bill. Writes
// logo.svg, logo.png (1024), favicon.ico (16/32/48), favicon.png and
// favicon-16x16/32x32.png, apple-touch-icon.png (180), and
// android-chrome-192x192/512x512.png. PNGs are rendered with headless Chrome
// (Playwright, channel "chrome").
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fontkit from '@pdf-lib/fontkit';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.resolve(root, process.argv[2] ?? 'public');
fs.mkdirSync(outDir, { recursive: true });

const { config } = await import('../src/billfold.config.ts');
const INK = config.colors.ink;
const PAPER = '#f8f7f4';
const FLAP = '#b9c3d6';

const S = 1024;
const R = 232; // corner radius
const C = 268; // size of the folded corner

// The "B", scaled so its cap height is 54% of the square.
const font = fontkit.create(fs.readFileSync(path.join(root, 'public/fonts/newsreader-text-600.ttf')));
const glyph = font.layout('B').glyphs[0];
const { minX, maxX, maxY } = glyph.bbox;
const scale = (S * 0.54) / maxY;
const width = (maxX - minX) * scale;
// Optically centered, nudged up and left, away from the fold.
const tx = (S - width) / 2 - minX * scale - S * 0.035;
const ty = (S + maxY * scale) / 2 - S * 0.025;
const b = glyph.path
  .scale(scale, -scale)
  .translate(tx, ty)
  .toSVG()
  .replace(/(\d+\.\d{2})\d+/g, '$1');

const k = 0.5523; // circle approximation for the rounded corners
const body = [
  `M${R} 0H${S - R}`,
  `C${S - R + R * k} 0 ${S} ${R - R * k} ${S} ${R}`,
  `V${S - C}`,
  `L${S - C} ${S}`,
  `H${R}`,
  `C${R - R * k} ${S} 0 ${S - R + R * k} 0 ${S - R}`,
  `V${R}`,
  `C0 ${R - R * k} ${R - R * k} 0 ${R} 0Z`
].join('');
const flap = `M${S - C} ${S}L${S} ${S - C}H${S - C}Z`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" role="img" aria-label="${config.name}">
  <path d="${body}" fill="${INK}"/>
  <path d="${flap}" fill="${FLAP}"/>
  <path d="${b}" fill="${PAPER}"/>
</svg>
`;
fs.writeFileSync(path.join(outDir, 'logo.svg'), svg);

// Raster sizes, rendered from the SVG.
const sizes = {
  'logo.png': 1024,
  'android-chrome-512x512.png': 512,
  'android-chrome-192x192.png': 192,
  'apple-touch-icon.png': 180,
  'favicon.png': 32,
  'favicon-32x32.png': 32,
  'favicon-16x16.png': 16
};
const icoSizes = [16, 32, 48];
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: S, height: S } });
// `opaque` draws the mark inset on the paper color, for icons that platforms
// mask themselves (iOS fills transparent corners with black).
const render = async (size, opaque = false) => {
  const mark = opaque ? Math.round(size * 0.84) : size;
  const at = (size - mark) / 2;
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}div{position:absolute;left:0;top:0;width:${size}px;height:${size}px;background:${opaque ? PAPER : 'transparent'}}svg{position:absolute;left:${at}px;top:${at}px;width:${mark}px;height:${mark}px}</style><div></div>${svg}`
  );
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
};
for (const [file, size] of Object.entries(sizes)) {
  fs.writeFileSync(path.join(outDir, file), await render(size, file === 'apple-touch-icon.png'));
}
const icoImages = [];
for (const size of icoSizes) icoImages.push({ size, png: await render(size) });
await browser.close();

// favicon.ico with PNG-compressed entries.
const header = Buffer.alloc(6 + 16 * icoImages.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(icoImages.length, 4);
let offset = header.length;
icoImages.forEach(({ size, png }, i) => {
  const e = 6 + 16 * i;
  header.writeUInt8(size % 256, e);
  header.writeUInt8(size % 256, e + 1);
  header.writeUInt16LE(1, e + 4);
  header.writeUInt16LE(32, e + 6);
  header.writeUInt32LE(png.length, e + 8);
  header.writeUInt32LE(offset, e + 12);
  offset += png.length;
});
fs.writeFileSync(path.join(outDir, 'favicon.ico'), Buffer.concat([header, ...icoImages.map((x) => x.png)]));

console.log(`Wrote logo.svg, ${Object.keys(sizes).join(', ')}, favicon.ico to ${path.relative(root, outDir) || '.'}`);
