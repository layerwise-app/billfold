import { describe, expect, it } from 'vitest';
import { bumpCounterFor, formatDocNumber, isDuplicateNumber, nextDocNumber, normalizePattern } from '~/lib/numbering';

const base = { businessId: 'b1', kind: 'invoice' as const, pattern: 'FF-{YYYY}-{###}', date: '2026-03-04' };

describe('numbering', () => {
  it('formats patterns', () => {
    expect(formatDocNumber('FF-{YYYY}-{###}', '2026-03-04', 7)).toBe('FF-2026-007');
    expect(formatDocNumber('Q{YY}{MM}-{##}', '2026-03-04', 12)).toBe('Q2603-12');
    expect(formatDocNumber('{###}', '2026-03-04', 1234)).toBe('1234');
    expect(normalizePattern('INV-')).toBe('INV-{###}');
  });

  it('counts up and skips numbers that already exist', () => {
    const a = nextDocNumber({ ...base, counters: {}, existing: [] });
    expect(a.number).toBe('FF-2026-001');
    const b = nextDocNumber({ ...base, counters: { [a.key]: a.seq }, existing: ['FF-2026-001', 'FF-2026-002'] });
    expect(b.number).toBe('FF-2026-003');
  });

  it('never reuses a number after its document is deleted', () => {
    const counters = { 'b1:invoice:FF-2026-{###}': 5 };
    expect(nextDocNumber({ ...base, counters, existing: ['FF-2026-001'] }).number).toBe('FF-2026-006');
  });

  it('restarts the sequence for a new year scope only', () => {
    const counters = { 'b1:invoice:FF-2026-{###}': 41 };
    expect(nextDocNumber({ ...base, date: '2027-01-02', counters, existing: [] }).number).toBe('FF-2027-001');
    expect(nextDocNumber({ ...base, pattern: 'FF-{###}', counters: { 'b1:invoice:FF-{###}': 41 }, existing: [] }).number).toBe('FF-042');
  });

  it('keeps invoices and estimates on separate counters', () => {
    const counters = { 'b1:invoice:FF-2026-{###}': 9 };
    expect(nextDocNumber({ ...base, kind: 'estimate', counters, existing: [] }).number).toBe('FF-2026-001');
  });

  it('flags duplicates within a business and kind', () => {
    const docs = [
      { id: 'a', number: 'FF-2026-001', businessId: 'b1', kind: 'invoice' as const },
      { id: 'b', number: 'FF-2026-002', businessId: 'b2', kind: 'invoice' as const }
    ];
    expect(isDuplicateNumber('ff-2026-001 ', 'x', docs, 'b1', 'invoice')).toBe(true);
    expect(isDuplicateNumber('FF-2026-001', 'a', docs, 'b1', 'invoice')).toBe(false);
    expect(isDuplicateNumber('FF-2026-002', 'x', docs, 'b1', 'invoice')).toBe(false);
    expect(isDuplicateNumber('FF-2026-001', 'x', docs, 'b1', 'estimate')).toBe(false);
  });

  it('moves the counter past a hand-typed number', () => {
    const c = bumpCounterFor('FF-2026-050', 'FF-{YYYY}-{###}', '2026-05-01', {}, 'b1', 'invoice');
    expect(c['b1:invoice:FF-2026-{###}']).toBe(50);
    expect(nextDocNumber({ ...base, counters: c, existing: [] }).number).toBe('FF-2026-051');
    expect(bumpCounterFor('Custom-7', 'FF-{YYYY}-{###}', '2026-05-01', {}, 'b1', 'invoice')).toEqual({});
  });
});
