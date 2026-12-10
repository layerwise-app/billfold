import type { Discount, Doc, LineItem, TaxDef } from '~/lib/types';

let n = 0;
export function item(quantity: string, rate: number, taxIds: string[] = [], description = 'Work'): LineItem {
  return { id: `i${++n}`, description, quantity, unit: '', rate, taxIds };
}

export function tax(id: string, rate: string, inclusive = false, name = id): TaxDef {
  return { id, name, rate, inclusive };
}

export function doc(partial: Partial<Doc> = {}): Doc {
  const none: Discount = { kind: 'none', percent: '', amount: 0 };
  return {
    id: 'd1',
    kind: 'invoice',
    businessId: 'b1',
    clientId: null,
    number: 'INV-1',
    status: 'draft',
    issueDate: '2026-01-10',
    terms: 'net30',
    dueDate: '2026-02-09',
    poNumber: '',
    currency: 'USD',
    language: 'en',
    layout: 'classic',
    paper: 'letter',
    items: [],
    taxes: [],
    discount: none,
    shipping: 0,
    notes: '',
    termsText: '',
    payments: [],
    sourceEstimateId: null,
    convertedInvoiceId: null,
    frozen: null,
    createdAt: '2026-01-10T00:00:00.000Z',
    updatedAt: '2026-01-10T00:00:00.000Z',
    ...partial
  };
}
