import { describe, expect, it } from 'vitest';
import { allocate, computeTotals } from '~/lib/calc';
import { doc, item, tax } from './helpers';

const identity = (t: ReturnType<typeof computeTotals>) => {
  expect(t.lines.reduce((s, l) => s + l.amount, 0)).toBe(t.subtotal);
  expect(t.subtotal - t.discount + t.taxAdded + t.shipping).toBe(t.total);
  expect(t.total - t.paid).toBe(t.balance);
};

describe('totals', () => {
  it('adds lines, shipping, and payments', () => {
    const t = computeTotals(
      doc({ items: [item('2', 95000), item('9.5', 13500)], shipping: 2400, payments: [{ id: 'p', date: '2026-01-11', amount: 100000, method: '' }] })
    );
    expect(t.subtotal).toBe(190000 + 128250);
    expect(t.total).toBe(318250 + 2400);
    expect(t.balance).toBe(320650 - 100000);
    identity(t);
  });

  it('applies a percent discount and splits it across lines exactly', () => {
    const t = computeTotals(doc({ items: [item('1', 1001), item('1', 1001), item('1', 1001)], discount: { kind: 'percent', percent: '10', amount: 0 } }));
    expect(t.subtotal).toBe(3003);
    expect(t.discount).toBe(300); // 300.3 → 300
    expect(allocate(300, [1001, 1001, 1001])).toEqual([100, 100, 100]);
    expect(allocate(301, [1001, 1001, 1001])).toEqual([101, 100, 100]);
    identity(t);
  });

  it('caps an amount discount at the subtotal', () => {
    const t = computeTotals(doc({ items: [item('1', 5000)], discount: { kind: 'amount', percent: '', amount: 9000 } }));
    expect(t.discount).toBe(5000);
    expect(t.total).toBe(0);
    identity(t);
  });

  it('taxes only the lines a tax applies to, after the discount', () => {
    const wa = tax('wa', '10.35');
    const t = computeTotals(
      doc({
        taxes: [wa],
        items: [item('2', 95000), item('2', 8500, ['wa'])],
        discount: { kind: 'percent', percent: '10', amount: 0 }
      })
    );
    // subtotal 2070.00, discount 207.00 → proofs line 170.00 gets 17.00 of it
    expect(t.discount).toBe(20700);
    expect(t.taxes[0].base).toBe(17000 - 1700);
    expect(t.taxes[0].amount).toBe(1584); // 153.00 × 10.35% = 15.8355 → 15.84
    identity(t);
  });

  it('rounds each tax once, half to even', () => {
    // 0.125 × 2 lines at 10% … build a tie: base 125 at 10% = 12.5 → 12
    const t = computeTotals(doc({ taxes: [tax('t', '10')], items: [item('1', 125, ['t'])] }));
    expect(t.taxes[0].amount).toBe(12);
    const u = computeTotals(doc({ taxes: [tax('t', '10')], items: [item('1', 135, ['t'])] }));
    expect(u.taxes[0].amount).toBe(14); // 13.5 → 14
  });

  it('reports inclusive tax without adding it', () => {
    const vat = tax('vat', '20', true);
    const t = computeTotals(doc({ currency: 'GBP', taxes: [vat], items: [item('1', 12000, ['vat'])] }));
    expect(t.total).toBe(12000);
    expect(t.taxIncluded).toBe(2000); // 120 includes 20 VAT
    expect(t.taxAdded).toBe(0);
    identity(t);
  });

  it('computes exclusive tax on the net of inclusive tax when both apply', () => {
    const t = computeTotals(
      doc({ taxes: [tax('inc', '10', true), tax('exc', '5')], items: [item('1', 11000, ['inc', 'exc'])] })
    );
    expect(t.taxes[0].amount).toBe(1000); // 110 includes 10
    expect(t.taxes[1].amount).toBe(500); // 5% of the 100 net
    expect(t.total).toBe(11500);
    identity(t);
  });

  it('handles zero-decimal currencies in whole units', () => {
    const t = computeTotals(
      doc({
        currency: 'JPY',
        taxes: [tax('ct', '10')],
        items: [item('3', 333, ['ct']), item('1', 1001, ['ct'])],
        discount: { kind: 'percent', percent: '5', amount: 0 }
      })
    );
    expect(t.subtotal).toBe(2000);
    expect(t.discount).toBe(100);
    expect(t.taxes[0].amount).toBe(190);
    expect(t.total).toBe(2090);
    identity(t);
  });

  it('keeps every printed row adding up for many random documents', () => {
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 300; k++) {
      const taxes = [tax('a', String(Math.round(rand() * 2500) / 100), rand() < 0.3), tax('b', String(Math.round(rand() * 1000) / 100))];
      const items = Array.from({ length: 1 + Math.floor(rand() * 8) }, () =>
        item(String(Math.round(rand() * 1000) / 100), Math.floor(rand() * 100000), taxes.filter(() => rand() < 0.6).map((t) => t.id))
      );
      const t = computeTotals(
        doc({
          taxes,
          items,
          shipping: Math.floor(rand() * 3000),
          discount: rand() < 0.5 ? { kind: 'percent', percent: String(Math.round(rand() * 300) / 10), amount: 0 } : { kind: 'amount', percent: '', amount: Math.floor(rand() * 5000) }
        })
      );
      identity(t);
      expect(Number.isInteger(t.total)).toBe(true);
      for (const x of t.taxes) expect(Number.isInteger(x.amount)).toBe(true);
    }
  });
});
