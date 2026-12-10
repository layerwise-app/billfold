import { computeTotals } from '~/lib/calc';
import { addMonths } from '~/lib/dates';
import { displayStatus } from '~/lib/status';
import type { Dataset, ISODate } from '~/lib/types';

export interface OverviewTotals {
  currency: string;
  outstanding: number;
  outstandingCount: number;
  overdue: number;
  overdueCount: number;
  paid: number;
  paidCount: number;
  /** Invoices left out because they're in another currency. */
  otherCurrencyCount: number;
}

/**
 * Last 12 months for one business, in its default currency: what's still
 * owed on sent invoices (overdue included), the overdue part, and payments
 * received. Drafts and void invoices don't count.
 */
export function overviewTotals(data: Dataset, businessId: string, today: ISODate): OverviewTotals {
  const business = data.businesses.find((b) => b.id === businessId) ?? data.businesses[0];
  const since = addMonths(today, -12);
  const out: OverviewTotals = {
    currency: business.currency,
    outstanding: 0,
    outstandingCount: 0,
    overdue: 0,
    overdueCount: 0,
    paid: 0,
    paidCount: 0,
    otherCurrencyCount: 0
  };
  for (const doc of data.docs) {
    if (doc.kind !== 'invoice' || doc.businessId !== business.id) continue;
    if (doc.status === 'draft' || doc.status === 'void') continue;
    const recentIssue = doc.issueDate >= since && doc.issueDate <= today;
    const recentPayments = doc.payments.filter((p) => p.date >= since && p.date <= today);
    if (!recentIssue && !recentPayments.length) continue;
    if (doc.currency !== business.currency) {
      out.otherCurrencyCount += 1;
      continue;
    }
    const t = computeTotals(doc);
    if (recentIssue && (doc.status === 'sent' || doc.status === 'partial') && t.balance > 0) {
      out.outstanding += t.balance;
      out.outstandingCount += 1;
      if (displayStatus(doc, today, t.balance) === 'overdue') {
        out.overdue += t.balance;
        out.overdueCount += 1;
      }
    }
    if (recentPayments.length) {
      out.paid += recentPayments.reduce((s, p) => s + p.amount, 0);
      out.paidCount += 1;
    }
  }
  return out;
}
