/**
 * Rules from the review: one-page samples, no page of notes alone, dates on
 * one line, credits instead of negative balances, tax ID labels as typed,
 * sent documents keeping their details, and estimate terms.
 */
import { describe, expect, it } from 'vitest';
import { config } from '~/billfold.config';
import { invoiceLabels } from '~/invoice/languages';
import { layoutSheet } from '~/invoice/layout';
import { textWidth } from '~/invoice/measure';
import type { Op, Sheet } from '~/invoice/sheet-types';
import { computeTotals } from '~/lib/calc';
import { formatDate } from '~/lib/dates';
import { convertEstimate, createDoc, freshDataset } from '~/lib/docs';
import { docClientName, normalizeDataset, syncFrozen } from '~/lib/parties';
import { createSampleData } from '~/lib/seed';
import type { Doc } from '~/lib/types';
import { doc, item } from './helpers';

const today = '2026-12-10';
const data = createSampleData(today);
const business = data.businesses[0];
const clientOf = (d: Doc) => data.clients.find((c) => c.id === d.clientId) ?? null;
const LAYOUTS = config.layouts.map((l) => l.id);
const PAPERS = ['letter', 'a4'] as const;
type TextOp = Extract<Op, { t: 'text' }>;
const texts = (sheet: Sheet) => sheet.pages.flatMap((p) => p.ops.filter((o): o is TextOp => o.t === 'text'));
const allText = (sheet: Sheet) => texts(sheet).map((o) => o.text);

describe('pages', () => {
  it('every sample document fits on one page in every layout and paper', () => {
    for (const d of data.docs)
      for (const layout of LAYOUTS)
        for (const paper of PAPERS) {
          const sheet = layoutSheet({ doc: { ...d, layout, paper }, business, client: clientOf(d) });
          expect(sheet.pages.length, `${d.number} ${layout} ${paper}`).toBe(1);
        }
  });

  it('a 120-line invoice never ends on a page of payment, notes, and terms alone', () => {
    const base = data.docs.find((d) => d.id === 'ff-inv-12')!;
    for (const layout of LAYOUTS)
      for (const paper of PAPERS) {
        const items = Array.from({ length: 120 }, (_, i) =>
          item('1', 10000, [], i % 7 === 0 ? `Item ${i + 1}\nWith a second line of detail that wraps across the column on purpose` : `Item ${i + 1}`)
        );
        const sheet = layoutSheet({ doc: { ...base, layout, paper, items }, business, client: clientOf(base) });
        const last = sheet.pages.at(-1)!;
        const fields = new Set(last.ops.map((o) => ('field' in o ? o.field : undefined)));
        expect([...fields].some((f) => f?.startsWith('item:')), `${layout} ${paper}`).toBe(true);
        expect(fields.has('total'), `${layout} ${paper}`).toBe(true);
      }
  });

  it('never leaves the totals or the last page without line items, for 1 to 60 lines', () => {
    const base = data.docs.find((d) => d.id === 'ff-inv-12')!;
    const short = (i: number) => item('1', 10000, [], `Item ${i + 1}`);
    const sample = (i: number) => ({ ...base.items[i % base.items.length], id: `s${i}` });
    const problems: string[] = [];
    for (const make of [short, sample])
      for (const layout of LAYOUTS)
        for (const paper of PAPERS)
          for (let n = 1; n <= 60; n++) {
            const items = Array.from({ length: n }, (_, i) => make(i));
            const sheet = layoutSheet({ doc: { ...base, layout, paper, items }, business, client: clientOf(base) });
            sheet.pages.forEach((page, i) => {
              const fields = page.ops.map((o) => ('field' in o ? o.field : undefined));
              const rows = fields.filter((f) => f?.startsWith('item:')).length;
              const last = i === sheet.pages.length - 1;
              if ((fields.includes('total') || last) && rows === 0) problems.push(`${make.name} ${layout} ${paper} ${n} lines: page ${i + 1}`);
            });
          }
    expect(problems).toEqual([]);
  });

  it('sets payment beside the totals and notes and terms side by side, each breaking on its own', () => {
    const long = Array.from({ length: 60 }, (_, i) => `Term ${i + 1}: a sentence long enough to wrap onto a line of its own.`).join('\n');
    const base = { ...data.docs.find((d) => d.id === 'ff-inv-12')!, notes: 'Short note.', termsText: long };
    for (const layout of LAYOUTS) {
      const sheet = layoutSheet({ doc: { ...base, layout }, business, client: clientOf(base) });
      const first = sheet.pages[0].ops.filter((o): o is TextOp => o.t === 'text');
      const head = (f: string) => first.find((o) => o.field === f && o.text === o.text.toUpperCase());
      const [pay, notes, terms] = ['business.paymentInstructions', 'notes', 'termsText'].map(head);
      expect(pay && notes && terms, layout).toBeTruthy();
      // Payment sits left of the totals, level with them.
      const subtotal = first.find((o) => o.field === 'subtotal')!;
      expect(pay!.x, layout).toBeLessThan(subtotal.x);
      expect(Math.abs(pay!.y - subtotal.y), layout).toBeLessThan(20);
      // Notes and terms share a baseline, in columns, below.
      expect(notes!.y).toBe(terms!.y);
      expect(terms!.x).toBeGreaterThan(notes!.x);
      expect(notes!.y).toBeGreaterThan(pay!.y);
      // Only the long terms continue on the next page.
      const later = sheet.pages.slice(1).flatMap((p) => p.ops.filter((o): o is TextOp => o.t === 'text'));
      expect(later.some((o) => o.field === 'termsText')).toBe(true);
      expect(later.some((o) => o.field === 'notes')).toBe(false);
    }
  });

  it('a 3-line invoice stays on one page with payments recorded, paid or overpaid', () => {
    const base = data.docs.find((d) => d.id === 'ff-inv-12')!;
    const total = computeTotals(base).total;
    for (const amount of [100000, total, total + 50000])
      for (const layout of LAYOUTS)
        for (const paper of PAPERS) {
          const d = { ...base, layout, paper, status: 'partial' as const, payments: [{ id: 'p', date: today, amount, method: '' }] };
          expect(layoutSheet({ doc: d, business, client: clientOf(base) }).pages.length, `${amount} ${layout} ${paper}`).toBe(1);
        }
  });
});

describe('dates', () => {
  it('stay on one line, without overlapping, in every language and layout', () => {
    const base = data.docs.find((d) => d.id === 'ff-inv-12')!;
    for (const language of config.languages.map((l) => l.code))
      for (const layout of LAYOUTS)
        for (const paper of PAPERS) {
          const sheet = layoutSheet({
            doc: { ...base, language, layout, paper, issueDate: '2026-12-10', dueDate: '2026-12-25', terms: 'net15' },
            business,
            client: clientOf(base)
          });
          const ops = texts(sheet);
          for (const field of ['issueDate', 'dueDate']) {
            const values = ops.filter((o) => o.field === field);
            const ys = new Set(values.map((o) => o.y));
            // Each date's label and value share their lines; no value runs on to a second line.
            const year = values.filter((o) => /2026/.test(o.text));
            expect(year.length, `${language} ${layout} ${paper} ${field}`).toBeGreaterThan(0);
            for (const o of year) expect(o.text, `${language} ${layout} ${paper}`).toMatch(/\d.*2026|2026.*\d/);
            expect(values.every((o) => !/^\s*2026\s*$/.test(o.text)), `${language} ${layout} ${paper} ${field}: year alone`).toBe(true);
            expect(ys.size).toBeGreaterThan(0);
          }
          // No two texts on one baseline overlap.
          const byLine = new Map<string, TextOp[]>();
          sheet.pages.forEach((page, pi) =>
            page.ops.forEach((o) => {
              if (o.t !== 'text') return;
              const k = `${pi}:${o.y.toFixed(2)}`;
              byLine.set(k, [...(byLine.get(k) ?? []), o]);
            })
          );
          for (const line of byLine.values()) {
            const spans = line
              .map((o) => {
                const w = textWidth(o.text, o.font, o.size, o.ls ?? 0);
                return [o.x, o.x + w, o.text] as const;
              })
              .sort((a, b) => a[0] - b[0]);
            for (let i = 1; i < spans.length; i++) {
              expect(spans[i][0], `${language} ${layout} ${paper}: "${spans[i - 1][2]}" overlaps "${spans[i][2]}"`).toBeGreaterThanOrEqual(spans[i - 1][1] - 0.5);
            }
          }
        }
  });
});

describe('one date format per document', () => {
  it('every date on a sheet uses the same format, in every language, layout, and paper', () => {
    const base = data.docs.find((d) => d.id === 'ff-inv-12')!;
    const problems: string[] = [];
    for (const language of config.languages.map((l) => l.code))
      for (const layout of LAYOUTS)
        for (const paper of PAPERS)
          for (const [issueDate, dueDate] of [['2026-12-09', '2027-01-08'], ['2026-12-14', '2026-12-14'], ['2026-09-30', '2026-10-30']]) {
            const dated = { ...base, language, layout, paper, issueDate, dueDate, terms: 'date' as const };
            const locale = config.languages.find((l) => l.code === language)!.locale;
            const words = texts(layoutSheet({ doc: dated, business, client: clientOf(base) })).filter(
              (o) => (o.field === 'issueDate' || o.field === 'dueDate') && /\d/.test(o.text)
            );
            const styles = (['long', 'medium', 'numeric'] as const).filter((style) =>
              words.every((o) => o.text.includes(formatDate(o.field === 'issueDate' ? issueDate : dueDate, locale, style)))
            );
            if (words.length < 2) problems.push(`${language} ${layout} ${paper}: dates missing`);
            if (!styles.length) problems.push(`${language} ${layout} ${paper} ${issueDate}: ${words.map((o) => o.text).join(' | ')}`);
          }
    expect(problems).toEqual([]);
  });
});

describe('detail labels', () => {
  it('wrap between words, never inside one', () => {
    const base = data.docs.find((d) => d.id === 'ff-inv-12')!;
    for (const language of config.languages.map((l) => l.code))
      for (const layout of LAYOUTS)
        for (const paper of PAPERS) {
          const sheet = layoutSheet({ doc: { ...base, language, layout, paper }, business, client: clientOf(base) });
          const label = invoiceLabels[language].poNumber;
          const words = new Set(label.split(/\s+/).flatMap((w) => [w, w.toUpperCase()]));
          const parts = texts(sheet).filter((o) => o.field === 'poNumber' && o.text !== base.poNumber);
          for (const o of parts)
            for (const w of o.text.split(/\s+/)) expect(words.has(w), `${language} ${layout} ${paper}: "${o.text}"`).toBe(true);
        }
  });
});

describe('overpayment', () => {
  it('shows the excess as a credit, never a negative balance or payment', () => {
    const d = doc({ items: [item('1', 100000)], payments: [{ id: 'p', date: '2026-01-11', amount: 150000, method: '' }], status: 'paid' });
    const t = computeTotals(d);
    expect(t.balance).toBe(0);
    expect(t.credit).toBe(50000);
    expect(t.paid).toBe(150000);
    for (const layout of LAYOUTS) {
      const words = allText(layoutSheet({ doc: { ...d, layout }, business, client: null }));
      expect(words).toContain('Credit');
      expect(words).toContain('$500.00');
      expect(words.filter((w) => /^-|^−/.test(w) && /\d/.test(w))).toEqual([]);
    }
  });
});

describe('tax ID labels', () => {
  it('print as typed in every language', () => {
    const base = data.docs.find((d) => d.id === 'ff-inv-12')!;
    for (const language of config.languages.map((l) => l.code)) {
      const words = allText(layoutSheet({ doc: { ...base, language }, business, client: clientOf(base) }));
      expect(words.some((w) => w.includes('EIN 93-4417206')), language).toBe(true);
      expect(words.some((w) => /NIF 93|USt-IdNr/.test(w)), language).toBe(false);
    }
  });
});

describe('sent documents keep their details', () => {
  it('a renamed business or edited client leaves sent invoices as they were; drafts follow', () => {
    const paid = data.docs.find((d) => d.id === 'ff-inv-01')!;
    expect(paid.status).not.toBe('draft');
    expect(paid.frozen?.business.name).toBe(business.name);
    const renamed = { ...business, name: 'Fern Studio LLC', address: '1 New Street' };
    const client = clientOf(paid)!;
    const moved = { ...client, name: 'Halcyon Holdings' };
    const words = allText(layoutSheet({ doc: paid, business: renamed, client: moved }));
    expect(words).toContain(business.name);
    expect(words).not.toContain('Fern Studio LLC');
    expect(words).toContain(client.name);
    expect(docClientName(paid, [moved])).toBe(client.name);

    const draft = { ...paid, status: 'draft' as const, frozen: null };
    const draftWords = allText(layoutSheet({ doc: draft, business: renamed, client: moved }));
    expect(draftWords).toContain('Fern Studio LLC');
    expect(draftWords).toContain('Halcyon Holdings');
  });

  it('freezes when a draft is sent and thaws when set back to draft', () => {
    const d = doc({ businessId: business.id });
    const fresh = { ...business, logoArchive: undefined };
    const sent = syncFrozen({ ...d, status: 'sent' }, fresh, null);
    expect(sent.doc.frozen?.business.name).toBe(business.name);
    expect(sent.business?.logoArchive).toBeTruthy(); // the logo is kept for the copy
    expect(syncFrozen({ ...sent.doc, status: 'draft' }, fresh, null).doc.frozen).toBeNull();
  });

  it('fills details for data saved before this existed', () => {
    const old = structuredClone(data);
    for (const d of old.docs) delete (d as Partial<Doc>).frozen;
    // oxlint-disable-next-line typescript/no-explicit-any
    for (const b of old.businesses) delete (b as any).taxIdLabel;
    const fixed = normalizeDataset(old);
    expect(fixed.businesses[0].taxIdLabel).toBe('Tax ID');
    expect(fixed.docs.filter((d) => d.status !== 'draft').every((d) => d.frozen)).toBe(true);
    expect(fixed.docs.filter((d) => d.status === 'draft').every((d) => d.frozen === null)).toBe(true);
  });
});

describe('estimate terms', () => {
  it('new estimates take the estimate terms; invoices made from them take the invoice terms', () => {
    const est = createDoc(data, 'estimate', today).doc;
    expect(est.termsText).toBe(business.estimateTermsText);
    expect(est.termsText).not.toMatch(/due date/i);
    const inv = createDoc(data, 'invoice', today).doc;
    expect(inv.termsText).toBe(business.termsText);
    const converted = convertEstimate({ ...data, docs: [...data.docs, est] }, est, today);
    expect(converted.invoice.termsText).toBe(business.termsText);
  });
});

describe('start fresh', () => {
  it('leaves one empty business with one blank draft, INV-2026-001', () => {
    const fresh = freshDataset(today);
    expect(fresh.businesses).toHaveLength(1);
    expect(fresh.clients).toEqual([]);
    expect(fresh.services).toEqual([]);
    expect(fresh.docs.map((d) => [d.number, d.status])).toEqual([['INV-2026-001', 'draft']]);
    expect(fresh.settings.currentDocId).toBe(fresh.docs[0].id);
    expect(createDoc(fresh, 'invoice', today).doc.number).toBe('INV-2026-002');
    expect(createDoc(fresh, 'estimate', today).doc.number).toBe('EST-2026-001');
  });
});

describe('PDF and print title', () => {
  it('names the document and client', () => {
    const d = data.docs.find((x) => x.id === 'ff-inv-12')!;
    expect(layoutSheet({ doc: d, business, client: clientOf(d) }).meta.title).toBe('Invoice FF-2026-012 — Halcyon Tea Co.');
  });
});
