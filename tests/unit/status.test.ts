import { describe, expect, it } from 'vitest';
import { displayStatus, isOverdue } from '~/lib/status';
import { doc, item } from './helpers';

const today = '2026-03-01';
const unpaid = { items: [item('1', 10000)], dueDate: '2026-02-28' };

describe('overdue is derived, never stored', () => {
  it('marks sent and partially paid invoices past due with a balance', () => {
    expect(displayStatus(doc({ ...unpaid, status: 'sent' }), today)).toBe('overdue');
    expect(
      displayStatus(doc({ ...unpaid, status: 'partial', payments: [{ id: 'p', date: '2026-02-01', amount: 4000, method: '' }] }), today)
    ).toBe('overdue');
  });
  it('is not overdue on the due date itself', () => {
    expect(isOverdue(doc({ ...unpaid, status: 'sent', dueDate: today }), today)).toBe(false);
  });
  it('ignores drafts, paid, void, settled balances, and estimates', () => {
    expect(displayStatus(doc({ ...unpaid, status: 'draft' }), today)).toBe('draft');
    expect(displayStatus(doc({ ...unpaid, status: 'paid' }), today)).toBe('paid');
    expect(displayStatus(doc({ ...unpaid, status: 'void' }), today)).toBe('void');
    expect(
      displayStatus(doc({ ...unpaid, status: 'sent', payments: [{ id: 'p', date: '2026-02-01', amount: 10000, method: '' }] }), today)
    ).toBe('sent');
    expect(displayStatus(doc({ ...unpaid, kind: 'estimate', status: 'sent' }), today)).toBe('sent');
  });
});
