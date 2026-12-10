/**
 * Main-thread side of PDF export: prepares the logo as PNG/JPEG bytes, sends
 * the laid-out sheet to the worker, and saves the result. Nothing leaves the
 * device; the only requests are for the app's own font files.
 */
import { config, type FontKey } from '~/billfold.config';
import type { PdfRequest, PdfResponse } from './pdf.worker';
import type { Sheet } from './sheet-types';

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (b: ArrayBuffer) => void; reject: (e: Error) => void }>();

/**
 * Starts the worker and fetches the PDF fonts ahead of the first export. Run
 * once the service worker controls the page, so both are cached for offline use.
 */
export function prewarmPdf() {
  getWorker();
  // Only fonts not cached yet: after the first visit this requests nothing.
  for (const f of new Set(Object.values(config.fonts.invoice).map((x) => x.file))) {
    const url = `/fonts/${f}.ttf`;
    void caches
      .match(url, { ignoreVary: true })
      .then((hit) => hit ?? fetch(url))
      .catch(() => undefined);
  }
}

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./pdf.worker.ts', import.meta.url), { type: 'module', name: 'billfold-pdf' });
    worker.onmessage = (e: MessageEvent<PdfResponse>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if ('error' in e.data) p.reject(new Error(e.data.error));
      else p.resolve(e.data.bytes);
    };
    worker.onerror = (e) => {
      for (const p of pending.values()) p.reject(new Error(e.message || 'The PDF worker stopped'));
      pending.clear();
      worker?.terminate();
      worker = null;
    };
  }
  return worker;
}

function dataUrlBytes(href: string): { bytes: ArrayBuffer; mime: string } | null {
  const m = /^data:([^;,]+)(;[^,]*)?,(.*)$/s.exec(href);
  if (!m) return null;
  const isBase64 = (m[2] ?? '').includes('base64');
  if (isBase64) {
    const bin = atob(m[3]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes: bytes.buffer, mime: m[1] };
  }
  return { bytes: new TextEncoder().encode(decodeURIComponent(m[3])).buffer as ArrayBuffer, mime: m[1] };
}

/** SVG, WebP, and GIF logos become a crisp PNG for the PDF. */
async function rasterize(href: string, w: number, h: number): Promise<ArrayBuffer> {
  const img = new Image();
  img.decoding = 'async';
  img.src = href;
  await img.decode();
  const scale = Math.min(2400 / Math.max(w, h), Math.max(4, 900 / Math.max(w, h)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Couldn’t prepare the logo'))), 'image/png')
  );
  return blob.arrayBuffer();
}

export async function renderPdf(sheet: Sheet): Promise<Blob> {
  const used = new Set<FontKey>();
  const imageOps = new Map<string, { w: number; h: number }>();
  for (const page of sheet.pages)
    for (const op of page.ops) {
      if (op.t === 'text') used.add(op.font);
      if (op.t === 'image') imageOps.set(op.href, { w: op.w, h: op.h });
    }
  const fonts: PdfRequest['fonts'] = {};
  for (const key of used) fonts[key] = new URL(`/fonts/${config.fonts.invoice[key].file}.ttf`, location.origin).href;

  const images: PdfRequest['images'] = {};
  for (const [href, size] of imageOps) {
    const parsed = dataUrlBytes(href);
    if (parsed && parsed.mime === 'image/png') images[href] = { bytes: parsed.bytes, type: 'png' };
    else if (parsed && (parsed.mime === 'image/jpeg' || parsed.mime === 'image/jpg'))
      images[href] = { bytes: parsed.bytes, type: 'jpg' };
    else images[href] = { bytes: await rasterize(href, size.w, size.h), type: 'png' };
  }

  const id = nextId++;
  const w = getWorker();
  const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ id, sheet, fonts, images, creator: config.name } satisfies PdfRequest);
  });
  return new Blob([bytes], { type: 'application/pdf' });
}

export function pdfFileName(title: string): string {
  const clean = title
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.\s]+$/, '');
  return `${clean || 'invoice'}.pdf`;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
