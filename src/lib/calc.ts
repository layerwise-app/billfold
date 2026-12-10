/**
 * Invoice totals. Every figure is integer minor units and the printed rows
 * always add up: subtotal − discount + exclusive taxes + shipping = total.
 *
 * - Line amount = quantity × rate, rounded half to even.
 * - A discount is split across lines in proportion to their amounts
 *   (largest remainder), so per-line taxes apply to discounted amounts.
 * - Each tax is rounded once, on the sum of the lines it applies to.
 * - Inclusive taxes are already inside the prices: they're reported, not
 *   added. Exclusive taxes apply to the line amount net of inclusive taxes.
 */
import { lineAmount, percentToPpm, roundHalfEven } from '~/lib/money';
import type { Doc, Payment } from '~/lib/types';

export interface TaxTotal {
  id: string;
  name: string;
  rate: string;
  inclusive: boolean;
  /** Line amounts (after discount) the tax applies to. */
  base: number;
  amount: number;
}

export interface Totals {
  lines: { id: string; amount: number }[];
  subtotal: number;
  discount: number;
  taxes: TaxTotal[];
  /** Sum of exclusive taxes (added to the total). */
  taxAdded: number;
  /** Sum of inclusive taxes (already inside the subtotal). */
  taxIncluded: number;
  shipping: number;
  total: number;
  paid: number;
  /** What is still owed; never negative. */
  balance: number;
  /** Paid beyond the total (an overpayment), shown as a credit; never negative. */
  credit: number;
}

const MILLION = 1_000_000n;

type TotalsInput = Pick<Doc, 'items' | 'taxes' | 'discount' | 'shipping'> & {
  payments?: Payment[];
};

export function computeTotals(doc: TotalsInput): Totals {
  const lines = doc.items.map((item) => ({
    id: item.id,
    amount: lineAmount(item.quantity, item.rate)
  }));
  const subtotal = lines.reduce((sum, l) => sum + l.amount, 0);

  // Discount
  let discount = 0;
  if (doc.discount.kind === 'percent') {
    const ppm = percentToPpm(doc.discount.percent);
    discount = Number(roundHalfEven(BigInt(subtotal) * ppm, MILLION));
  } else if (doc.discount.kind === 'amount') {
    discount = Math.trunc(doc.discount.amount) || 0;
  }
  discount = Math.max(0, Math.min(discount, Math.max(0, subtotal)));
  const allocations = allocate(
    discount,
    lines.map((l) => Math.max(0, l.amount))
  );
  const bases = lines.map((l, i) => l.amount - allocations[i]);

  // Taxes
  const taxes = doc.taxes.slice(0, 3);
  const ppmById = new Map(taxes.map((t) => [t.id, percentToPpm(t.rate)]));
  const inclusiveRate = doc.items.map((item) =>
    taxes
      .filter((t) => t.inclusive && item.taxIds.includes(t.id))
      .reduce((sum, t) => sum + (ppmById.get(t.id) ?? 0n), 0n)
  );

  const taxTotals: TaxTotal[] = taxes.map((tax) => {
    const ppm = ppmById.get(tax.id) ?? 0n;
    // Group bases by the line's combined inclusive rate R, then sum
    // B × ppm / (1e6 + R) exactly over a common denominator.
    const groups = new Map<bigint, bigint>();
    let base = 0;
    doc.items.forEach((item, i) => {
      if (!item.taxIds.includes(tax.id)) return;
      base += bases[i];
      const r = inclusiveRate[i];
      groups.set(r, (groups.get(r) ?? 0n) + BigInt(bases[i]));
    });
    let num = 0n;
    let den = 1n;
    for (const [r, b] of groups) {
      // Inclusive: B × ppm / (1e6 + R). Exclusive: (B × 1e6 / (1e6 + R)) × ppm / 1e6.
      const n = b * ppm;
      const d = MILLION + r;
      num = num * d + n * den;
      den = den * d;
    }
    const amount = groups.size ? Number(roundHalfEven(num, den)) : 0;
    return { id: tax.id, name: tax.name, rate: tax.rate, inclusive: tax.inclusive, base, amount };
  });

  const taxAdded = taxTotals.filter((t) => !t.inclusive).reduce((s, t) => s + t.amount, 0);
  const taxIncluded = taxTotals.filter((t) => t.inclusive).reduce((s, t) => s + t.amount, 0);
  const shipping = Math.trunc(doc.shipping) || 0;
  const total = subtotal - discount + taxAdded + shipping;
  const paid = (doc.payments ?? []).reduce((s, p) => s + (Math.trunc(p.amount) || 0), 0);

  return {
    lines,
    subtotal,
    discount,
    taxes: taxTotals,
    taxAdded,
    taxIncluded,
    shipping,
    total,
    paid,
    balance: Math.max(0, total - paid),
    credit: Math.max(0, paid - Math.max(0, total))
  };
}

/**
 * Splits `total` across `weights` in proportion, as integers that sum to
 * exactly `total` (largest remainder; ties go to the earlier line).
 */
export function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((s, w) => s + w, 0);
  if (total === 0 || sum <= 0) return weights.map(() => 0);
  const T = BigInt(total);
  const S = BigInt(sum);
  const parts = weights.map((w, i) => {
    const exact = T * BigInt(w);
    return { i, floor: exact / S, rem: exact % S };
  });
  let left = total - parts.reduce((s, p) => s + Number(p.floor), 0);
  const order = [...parts].sort((a, b) =>
    a.rem === b.rem ? a.i - b.i : a.rem > b.rem ? -1 : 1
  );
  const result = parts.map((p) => Number(p.floor));
  for (const p of order) {
    if (left <= 0) break;
    if (weights[p.i] <= 0) continue;
    result[p.i] += 1;
    left -= 1;
  }
  return result;
}
