import { describe, expect, it } from 'vitest';
import { config } from '~/billfold.config';
import { layoutSheet } from '~/invoice/layout';
import { textWidth } from '~/invoice/measure';
import { createSampleData } from '~/lib/seed';
import type { Doc } from '~/lib/types';

const data = createSampleData('2026-12-10');
const business = data.businesses[0];
const client = data.clients[0];
const base = data.docs.find((d) => d.id === 'ff-inv-12')!;

function longDoc(layout: Doc['layout'], paper: Doc['paper']): Doc {
  return {
    ...base,
    layout,
    paper,
    items: Array.from({ length: 120 }, (_, i) => ({
      id: `row-${i}`,
      description: i % 7 === 0 ? `Item ${i + 1}\nWith a second line of detail that wraps across the description column on purpose` : `Item ${i + 1}`,
      quantity: String((i % 5) + 1),
      unit: 'hr',
      rate: 10000 + i,
      taxIds: i % 3 ? [] : ['tax-wa']
    }))
  };
}

describe('pagination', () => {
  for (const layout of ['classic', 'modern', 'compact'] as const)
    for (const paper of ['a4', 'letter'] as const) {
      it(`${layout} on ${paper}: 120 items break across pages without splitting a row`, () => {
        const sheet = layoutSheet({ doc: longDoc(layout, paper), business, client });
        const { width, height } = config.papers[paper];
        expect(sheet.pages.length).toBeGreaterThan(1);
        const pageOf = new Map<string, Set<number>>();
        sheet.pages.forEach((page, p) => {
          expect(page.width).toBe(width);
          for (const op of page.ops) {
            if (op.t === 'text') {
              // Everything stays on the paper, inside a small margin.
              expect(op.y).toBeLessThan(height - 10);
              expect(op.y).toBeGreaterThan(10);
              expect(op.x + textWidth(op.text, op.font, op.size, op.ls ?? 0)).toBeLessThanOrEqual(width - 20);
            }
            const field = 'field' in op ? op.field : undefined;
            const m = field && /^item:(row-\d+):/.exec(field);
            if (m) {
              if (!pageOf.has(m[1])) pageOf.set(m[1], new Set());
              pageOf.get(m[1])!.add(p);
            }
          }
        });
        // Every item is drawn, each on exactly one page, in order.
        expect(pageOf.size).toBe(120);
        let last = 0;
        for (let i = 0; i < 120; i++) {
          const pages = [...pageOf.get(`row-${i}`)!];
          expect(pages).toHaveLength(1);
          expect(pages[0]).toBeGreaterThanOrEqual(last);
          last = pages[0];
        }
        // The table header repeats on every page that has rows.
        const L = 'DESCRIPTION';
        sheet.pages.forEach((page, p) => {
          const hasRows = [...pageOf.values()].some((s) => s.has(p));
          if (hasRows) expect(page.ops.some((o) => o.t === 'text' && o.text === L)).toBe(true);
        });
        // Footers number the pages.
        const n = sheet.pages.length;
        sheet.pages.forEach((page, p) =>
          expect(page.ops.some((o) => o.t === 'text' && o.text === `Page ${p + 1} of ${n}`)).toBe(true)
        );
      });
    }

  it('prints labels in the client’s language', () => {
    const es = layoutSheet({ doc: { ...base, language: 'es' }, business, client });
    const texts = es.pages[0].ops.filter((o) => o.t === 'text').map((o) => (o as { text: string }).text);
    expect(texts).toContain('Factura');
    expect(texts).toContain('DESCRIPCIÓN');
  });
});
