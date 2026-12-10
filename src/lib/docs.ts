/**
 * Pure document operations: creating, duplicating, and converting. The store
 * calls these and persists the result; unit tests call them directly.
 */
import { currencyDecimals } from '~/billfold.config';
import { addDays, daysBetween, dueDateFor } from '~/lib/dates';
import { convertMinorDecimals } from '~/lib/money';
import { bumpCounterFor, nextDocNumber } from '~/lib/numbering';
import { syncFrozen } from '~/lib/parties';
import { blankBusiness } from '~/lib/seed';
import type { Business, Client, Dataset, Doc, DocKind, ISODate, LineItem } from '~/lib/types';

export function newId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}-${rand}`;
}

export function blankItem(taxIds: string[] = []): LineItem {
  return { id: newId('it'), description: '', quantity: '1', unit: '', rate: 0, taxIds };
}

function patternFor(business: Business, kind: DocKind) {
  return kind === 'invoice' ? business.invoicePattern : business.estimatePattern;
}

/** Takes the next number for a business and kind and returns updated counters. */
export function takeNumber(
  data: Dataset,
  business: Business,
  kind: DocKind,
  date: ISODate
): { number: string; counters: Record<string, number> } {
  const next = nextDocNumber({
    businessId: business.id,
    kind,
    pattern: patternFor(business, kind),
    date,
    counters: data.settings.counters,
    existing: data.docs.filter((d) => d.businessId === business.id && d.kind === kind).map((d) => d.number)
  });
  return { number: next.number, counters: { ...data.settings.counters, [next.key]: next.seq } };
}

export function createDoc(
  data: Dataset,
  kind: DocKind,
  today: ISODate,
  opts: { clientId?: string | null; now?: string } = {}
): { doc: Doc; counters: Record<string, number> } {
  const business =
    data.businesses.find((b) => b.id === data.settings.activeBusinessId) ?? data.businesses[0];
  const client = opts.clientId ? data.clients.find((c) => c.id === opts.clientId) ?? null : null;
  const { number, counters } = takeNumber(data, business, kind, today);
  const now = opts.now ?? new Date().toISOString();
  const doc: Doc = {
    id: newId(kind === 'invoice' ? 'inv' : 'est'),
    kind,
    businessId: business.id,
    clientId: client?.id ?? null,
    number,
    status: 'draft',
    issueDate: today,
    terms: business.terms,
    dueDate: dueDateFor(today, business.terms, addDays(today, 30)),
    poNumber: '',
    currency: client?.currency || business.currency,
    language: client?.language ?? 'en',
    layout: business.layout,
    paper: business.paper,
    items: [blankItem()],
    taxes: [],
    discount: { kind: 'none', percent: '', amount: 0 },
    shipping: 0,
    notes: business.notes,
    termsText: kind === 'estimate' ? business.estimateTermsText ?? '' : business.termsText,
    payments: [],
    sourceEstimateId: null,
    convertedInvoiceId: null,
    frozen: null,
    createdAt: now,
    updatedAt: now
  };
  return { doc, counters };
}

/** A copy as a new draft dated today, with a fresh number and no payments. */
export function duplicateDoc(
  data: Dataset,
  source: Doc,
  today: ISODate,
  now = new Date().toISOString()
): { doc: Doc; counters: Record<string, number> } {
  const business = data.businesses.find((b) => b.id === source.businessId) ?? data.businesses[0];
  const { number, counters } = takeNumber(data, business, source.kind, today);
  const offset = Math.max(0, daysBetween(source.issueDate, source.dueDate));
  const taxMap = new Map(source.taxes.map((t) => [t.id, newId('tax')]));
  const doc: Doc = {
    ...structuredClone(source),
    id: newId(source.kind === 'invoice' ? 'inv' : 'est'),
    number,
    status: 'draft',
    issueDate: today,
    dueDate: dueDateFor(today, source.terms, addDays(today, offset)),
    taxes: source.taxes.map((t) => ({ ...t, id: taxMap.get(t.id)! })),
    items: source.items.map((i) => ({
      ...i,
      id: newId('it'),
      taxIds: i.taxIds.map((id) => taxMap.get(id)).filter((x): x is string => !!x)
    })),
    payments: [],
    sourceEstimateId: null,
    convertedInvoiceId: null,
    frozen: null,
    createdAt: now,
    updatedAt: now
  };
  return { doc, counters };
}

/**
 * Converts an estimate to an invoice, linking both ways. Converting twice
 * returns the existing invoice.
 */
export function convertEstimate(
  data: Dataset,
  estimate: Doc,
  today: ISODate,
  now = new Date().toISOString()
): { invoice: Doc; estimate: Doc; business?: Business; counters: Record<string, number>; created: boolean } {
  if (estimate.kind !== 'estimate') throw new Error('Only estimates can be converted');
  const existing = estimate.convertedInvoiceId
    ? data.docs.find((d) => d.id === estimate.convertedInvoiceId)
    : undefined;
  if (existing) return { invoice: existing, estimate, counters: data.settings.counters, created: false };

  const business = data.businesses.find((b) => b.id === estimate.businessId) ?? data.businesses[0];
  const { number, counters } = takeNumber(data, business, 'invoice', today);
  const taxMap = new Map(estimate.taxes.map((t) => [t.id, newId('tax')]));
  const invoice: Doc = {
    ...structuredClone(estimate),
    id: newId('inv'),
    kind: 'invoice',
    number,
    status: 'draft',
    issueDate: today,
    terms: business.terms,
    dueDate: dueDateFor(today, business.terms, addDays(today, 30)),
    taxes: estimate.taxes.map((t) => ({ ...t, id: taxMap.get(t.id)! })),
    items: estimate.items.map((i) => ({
      ...i,
      id: newId('it'),
      taxIds: i.taxIds.map((id) => taxMap.get(id)).filter((x): x is string => !!x)
    })),
    termsText: business.termsText,
    payments: [],
    sourceEstimateId: estimate.id,
    convertedInvoiceId: null,
    frozen: null,
    createdAt: now,
    updatedAt: now
  };
  const client = estimate.clientId ? data.clients.find((c) => c.id === estimate.clientId) ?? null : null;
  const accepted = syncFrozen({ ...estimate, status: 'accepted', convertedInvoiceId: invoice.id, updatedAt: now }, business, client);
  return { invoice, estimate: accepted.doc, business: accepted.business, counters, created: true };
}

/** Changes a document's currency, keeping amounts' major values. */
export function changeCurrency(doc: Doc, currency: string): Doc {
  const from = currencyDecimals(doc.currency);
  const to = currencyDecimals(currency);
  if (from === to) return { ...doc, currency };
  const conv = (m: number) => convertMinorDecimals(m, from, to);
  return {
    ...doc,
    currency,
    items: doc.items.map((i) => ({ ...i, rate: conv(i.rate) })),
    shipping: conv(doc.shipping),
    discount: { ...doc.discount, amount: conv(doc.discount.amount) },
    payments: doc.payments.map((p) => ({ ...p, amount: conv(p.amount) }))
  };
}

/** Applies a client to a document: language and currency follow the client. */
export function applyClient(doc: Doc, client: Client | null): Doc {
  if (!client) return { ...doc, clientId: null };
  let next: Doc = { ...doc, clientId: client.id, language: client.language };
  if (client.currency && client.currency !== doc.currency) next = changeCurrency(next, client.currency);
  return next;
}

/** Keeps counters ahead of a hand-typed number. */
export function bumpCountersForDoc(data: Dataset, doc: Doc): Record<string, number> {
  const business = data.businesses.find((b) => b.id === doc.businessId);
  if (!business) return data.settings.counters;
  return bumpCounterFor(doc.number, patternFor(business, doc.kind), doc.issueDate, data.settings.counters, business.id, doc.kind);
}

/**
 * An empty start: one blank business, no clients or services, and one blank
 * draft invoice numbered 001. "Start fresh" replaces everything with this in a
 * single write, so every open tab sees the same single draft.
 */
export function freshDataset(today: ISODate, now = new Date().toISOString()): Dataset {
  const business = blankBusiness(newId('biz'), now);
  const empty: Dataset = {
    businesses: [business],
    clients: [],
    services: [],
    docs: [],
    settings: { activeBusinessId: business.id, currentDocId: null, counters: {}, sampleDismissed: true }
  };
  const { doc, counters } = createDoc(empty, 'invoice', today, { now });
  return { ...empty, docs: [doc], settings: { ...empty.settings, currentDocId: doc.id, counters } };
}
