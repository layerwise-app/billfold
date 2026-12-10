import { computeTotals } from '~/lib/calc';
import type { DisplayStatus, Doc, ISODate } from '~/lib/types';

/**
 * Overdue is never stored: an invoice is overdue when it has been sent (or
 * partly paid), still has a balance, and its due date is before today.
 */
export function isOverdue(doc: Doc, today: ISODate, balance?: number): boolean {
  if (doc.kind !== 'invoice') return false;
  if (doc.status !== 'sent' && doc.status !== 'partial') return false;
  const due = balance ?? computeTotals(doc).balance;
  return due > 0 && doc.dueDate < today;
}

export function displayStatus(doc: Doc, today: ISODate, balance?: number): DisplayStatus {
  return isOverdue(doc, today, balance) ? 'overdue' : doc.status;
}

export const STATUS_LABELS: Record<DisplayStatus, string> = {
  draft: 'Draft',
  sent: 'Sent',
  partial: 'Partially paid',
  paid: 'Paid',
  void: 'Void',
  overdue: 'Overdue',
  accepted: 'Accepted',
  declined: 'Declined'
};

export const INVOICE_STATUSES = ['draft', 'sent', 'partial', 'paid', 'void'] as const;
export const ESTIMATE_STATUSES = ['draft', 'sent', 'accepted', 'declined'] as const;
