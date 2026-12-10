import { describe, expect, it } from 'vitest';
import { computeTotals } from '~/lib/calc';
import { convertEstimate, createDoc, duplicateDoc } from '~/lib/docs';
import { createSampleData, SAMPLE_BUSINESS_ID } from '~/lib/seed';

const today = '2026-12-10';

describe('estimates', () => {
  it('convert to an invoice in one step, linked both ways', () => {
    const data = createSampleData(today);
    const est = data.docs.find((d) => d.id === 'ff-est-01')!;
    const r = convertEstimate(data, est, today);
    expect(r.created).toBe(true);
    expect(r.invoice.kind).toBe('invoice');
    expect(r.invoice.sourceEstimateId).toBe(est.id);
    expect(r.estimate.convertedInvoiceId).toBe(r.invoice.id);
    expect(r.estimate.status).toBe('accepted');
    expect(r.invoice.status).toBe('draft');
    expect(r.invoice.clientId).toBe(est.clientId);
    expect(r.invoice.items.map((i) => [i.description, i.quantity, i.rate])).toEqual(est.items.map((i) => [i.description, i.quantity, i.rate]));
    expect(computeTotals(r.invoice).total).toBe(computeTotals(est).total);
    // Invoice numbering, not estimate numbering
    expect(r.invoice.number).toMatch(/^FF-2026-\d{3}$/);
    expect(data.docs.some((d) => d.number === r.invoice.number)).toBe(false);
  });

  it('returns the existing invoice when converted again', () => {
    const data = createSampleData(today);
    const est = data.docs.find((d) => d.id === 'ff-est-02')!;
    const r = convertEstimate(data, est, today);
    expect(r.created).toBe(false);
    expect(r.invoice.id).toBe('ff-inv-10');
  });

  it('keeps per-line taxes attached through conversion', () => {
    const data = createSampleData(today);
    const est = { ...data.docs.find((d) => d.id === 'ff-est-01')! };
    est.taxes = [{ id: 'gst', name: 'GST', rate: '5', inclusive: false }];
    est.items = est.items.map((i, k) => ({ ...i, taxIds: k === 0 ? ['gst'] : [] }));
    const r = convertEstimate(data, est, today);
    expect(r.invoice.items[0].taxIds).toEqual([r.invoice.taxes[0].id]);
    expect(r.invoice.items[1].taxIds).toEqual([]);
    expect(computeTotals(r.invoice).taxAdded).toBe(computeTotals(est).taxAdded);
  });
});

describe('duplicating and creating', () => {
  it('duplicates as a new draft dated today, with a new number and no payments', () => {
    const data = createSampleData(today);
    const src = data.docs.find((d) => d.id === 'ff-inv-08')!;
    const { doc, counters } = duplicateDoc(data, src, '2026-12-12');
    expect(doc.id).not.toBe(src.id);
    expect(doc.status).toBe('draft');
    expect(doc.issueDate).toBe('2026-12-12');
    expect(doc.dueDate).toBe('2026-12-27'); // Net 15
    expect(doc.payments).toEqual([]);
    expect(doc.number).not.toBe(src.number);
    expect(data.docs.some((d) => d.number === doc.number)).toBe(false);
    expect(Object.values(counters).some((v) => v > 0)).toBe(true);
  });

  it('creates numbered documents that never repeat', () => {
    let data = createSampleData(today);
    const seen = new Set(data.docs.map((d) => `${d.kind}:${d.number}`));
    for (let i = 0; i < 25; i++) {
      const kind = i % 3 === 0 ? 'estimate' : 'invoice';
      const { doc, counters } = createDoc(data, kind, today);
      expect(seen.has(`${kind}:${doc.number}`)).toBe(false);
      seen.add(`${kind}:${doc.number}`);
      // delete every other one: numbers still never come back
      data = { ...data, docs: i % 2 ? data.docs : [...data.docs, doc], settings: { ...data.settings, counters } };
    }
    expect(data.businesses[0].id).toBe(SAMPLE_BUSINESS_ID);
  });
});

describe('sample data', () => {
  it('has the studio, 5 clients, 12 invoices in every status, 2 estimates, and 8 services', () => {
    const data = createSampleData(today);
    expect(data.businesses[0].name).toBe('Fern & Fathom Studio');
    expect(data.clients.map((c) => c.name)).toEqual([
      'Halcyon Tea Co.',
      'Northlight Climbing Gym',
      'Dr. Ines Varga',
      'Copperline Bikes',
      'Marigold Arts Festival'
    ]);
    const invoices = data.docs.filter((d) => d.kind === 'invoice');
    expect(invoices).toHaveLength(12);
    expect(new Set(invoices.map((d) => d.status))).toEqual(new Set(['draft', 'sent', 'partial', 'paid', 'void']));
    expect(data.docs.filter((d) => d.kind === 'estimate')).toHaveLength(2);
    expect(data.services).toHaveLength(8);
    for (const d of invoices) expect(d.issueDate >= '2026-06-10').toBe(true);
    for (const d of invoices.filter((x) => x.status === 'paid')) expect(computeTotals(d).balance).toBe(0);
  });
});
