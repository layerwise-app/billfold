/// <reference lib="webworker" />
/**
 * Builds the PDF off the main thread with pdf-lib. It draws the same
 * operations the preview renders: text with embedded, subsetted fonts
 * (selectable, with a ToUnicode map), vector rules, and the logo.
 */
import fontkit from '@pdf-lib/fontkit';
import {
  PDFDocument,
  type PDFFont,
  type PDFImage,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setCharacterSpacing
} from 'pdf-lib';
import type { FontKey } from '~/billfold.config';
import type { Sheet } from './sheet-types';

export interface PdfRequest {
  id: number;
  sheet: Sheet;
  /** Absolute URL of each font's TTF. */
  fonts: Partial<Record<FontKey, string>>;
  images: Record<string, { bytes: ArrayBuffer; type: 'png' | 'jpg' }>;
  creator: string;
}

export type PdfResponse = { id: number; bytes: ArrayBuffer } | { id: number; error: string };

// Same features the layout engine measured with and the sheet's CSS uses.
const FEATURES = { tnum: true, liga: false, calt: false, kern: false };

const fontCache = new Map<string, Promise<ArrayBuffer>>();
function fetchFont(url: string) {
  let p = fontCache.get(url);
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`Couldn’t load the font ${url}`);
      return r.arrayBuffer();
    });
    p.catch(() => fontCache.delete(url));
    fontCache.set(url, p);
  }
  return p;
}

const hex = (c: string) => {
  const n = parseInt(c.replace('#', ''), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

async function build(req: PdfRequest): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const { meta } = req.sheet;
  pdf.setTitle(meta.title, { showInWindowTitleBar: true });
  pdf.setAuthor(meta.author);
  pdf.setSubject(meta.subject);
  pdf.setKeywords(meta.keywords);
  pdf.setCreator(req.creator);
  pdf.setProducer(`${req.creator} (pdf-lib)`);
  pdf.setLanguage(meta.lang);
  const now = new Date();
  pdf.setCreationDate(now);
  pdf.setModificationDate(now);

  const fonts = new Map<FontKey, PDFFont>();
  for (const [key, url] of Object.entries(req.fonts) as [FontKey, string][]) {
    const bytes = await fetchFont(url);
    fonts.set(key, await pdf.embedFont(bytes, { subset: true, features: FEATURES }));
  }
  const images = new Map<string, PDFImage>();
  for (const [href, img] of Object.entries(req.images)) {
    images.set(href, img.type === 'png' ? await pdf.embedPng(img.bytes) : await pdf.embedJpg(img.bytes));
  }

  for (const sp of req.sheet.pages) {
    const page = pdf.addPage([sp.width, sp.height]);
    const H = sp.height;
    for (const op of sp.ops) {
      if (op.t === 'text') {
        const font = fonts.get(op.font);
        if (!font || !op.text) continue;
        if (op.ls) page.pushOperators(pushGraphicsState(), setCharacterSpacing(op.ls));
        page.drawText(op.text, { x: op.x, y: H - op.y, size: op.size, font, color: hex(op.color) });
        if (op.ls) page.pushOperators(popGraphicsState());
      } else if (op.t === 'line') {
        page.drawLine({
          start: { x: op.x1, y: H - op.y1 },
          end: { x: op.x2, y: H - op.y2 },
          thickness: op.w,
          color: hex(op.color)
        });
      } else if (op.t === 'rect') {
        page.drawRectangle({
          x: op.x,
          y: H - op.y - op.h,
          width: op.w,
          height: op.h,
          color: op.fill ? hex(op.fill) : undefined,
          borderColor: op.stroke ? hex(op.stroke) : undefined,
          borderWidth: op.stroke ? (op.sw ?? 0.5) : 0
        });
      } else if (op.t === 'image') {
        const img = images.get(op.href);
        if (img) page.drawImage(img, { x: op.x, y: H - op.y - op.h, width: op.w, height: op.h });
      }
    }
  }
  return pdf.save();
}

self.onmessage = async (e: MessageEvent<PdfRequest>) => {
  const { id } = e.data;
  try {
    const bytes = await build(e.data);
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    (self as unknown as DedicatedWorkerGlobalScope).postMessage({ id, bytes: buffer } satisfies PdfResponse, [buffer]);
  } catch (error) {
    (self as unknown as DedicatedWorkerGlobalScope).postMessage({
      id,
      error: error instanceof Error ? error.message : String(error)
    } satisfies PdfResponse);
  }
};
