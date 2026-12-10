/**
 * Shapes of stored records. Imports are checked strictly (a damaged backup is
 * refused); stored data is repaired with safe defaults, so one bad record can
 * never stop the app from loading.
 */
import { config } from '~/billfold.config';
import { TERMS } from '~/lib/dates';
import { ESTIMATE_STATUSES, INVOICE_STATUSES } from '~/lib/status';
import type { Business, Client, Dataset, Discount, Doc, LineItem, Logo, Payment, Service, TaxDef } from '~/lib/types';

type Rec = Record<string, unknown>;
const isObj = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);
const isId = (v: unknown): v is string => isStr(v) && v.length > 0;

// ─── Strict checks, for imports ─────────────────────────────────────────────

export function isLineItem(v: unknown): v is LineItem {
  return (
    isObj(v) &&
    isId(v.id) &&
    isStr(v.description) &&
    isStr(v.quantity) &&
    isStr(v.unit) &&
    isInt(v.rate) &&
    Array.isArray(v.taxIds) &&
    v.taxIds.every(isStr)
  );
}

export function isPayment(v: unknown): v is Payment {
  return isObj(v) && isId(v.id) && isStr(v.date) && isInt(v.amount) && isStr(v.method);
}

export function isTaxDef(v: unknown): v is TaxDef {
  return isObj(v) && isId(v.id) && isStr(v.name) && isStr(v.rate) && typeof v.inclusive === 'boolean';
}

function isDiscount(v: unknown): v is Discount {
  return isObj(v) && ['none', 'percent', 'amount'].includes(v.kind as string) && isStr(v.percent) && isInt(v.amount);
}

/** Whether a document from a backup has every field Billfold reads, with the right types. */
export function isSoundDoc(v: unknown): boolean {
  if (!isObj(v)) return false;
  const statuses: readonly string[] = v.kind === 'estimate' ? ESTIMATE_STATUSES : INVOICE_STATUSES;
  return (
    (v.kind === 'invoice' || v.kind === 'estimate') &&
    isId(v.id) &&
    isId(v.businessId) &&
    (v.clientId === null || v.clientId === undefined || isStr(v.clientId)) &&
    isStr(v.number) &&
    statuses.includes(v.status as string) &&
    isStr(v.issueDate) &&
    isStr(v.dueDate) &&
    isStr(v.currency) &&
    Array.isArray(v.items) &&
    v.items.every(isLineItem) &&
    Array.isArray(v.taxes) &&
    v.taxes.every(isTaxDef) &&
    Array.isArray(v.payments) &&
    v.payments.every(isPayment) &&
    (v.discount === undefined || isDiscount(v.discount)) &&
    (v.shipping === undefined || isInt(v.shipping)) &&
    ['notes', 'termsText', 'poNumber'].every((k) => v[k] === undefined || isStr(v[k]))
  );
}

// ─── Repair, for stored data ────────────────────────────────────────────────

const str = (v: unknown, fallback = '') => (isStr(v) ? v : typeof v === 'number' ? String(v) : fallback);
const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 0);
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const LAYOUTS = config.layouts.map((l) => l.id);
const PAPERS = Object.keys(config.papers) as (keyof typeof config.papers)[];
const LANGUAGES = config.languages.map((l) => l.code);
const TERM_IDS = TERMS.map((t) => t.id);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const date = (v: unknown, fallback: string) => (isStr(v) && ISO.test(v) ? v : fallback);

function repairLogo(v: unknown): Logo | null {
  return isObj(v) && isStr(v.dataUrl) && v.dataUrl.startsWith('data:image/')
    ? { dataUrl: v.dataUrl, width: int(v.width) || 1, height: int(v.height) || 1 }
    : null;
}

function repairItem(v: unknown, i: number): LineItem {
  const o = isObj(v) ? v : {};
  return {
    id: isId(o.id) ? o.id : `it-repaired-${i}`,
    description: str(o.description),
    quantity: str(o.quantity, '1'),
    unit: str(o.unit),
    rate: int(o.rate),
    taxIds: list(o.taxIds).filter(isStr)
  };
}

function repairDoc(v: Doc, today: string): Doc {
  const o = v as unknown as Rec;
  const kind = o.kind === 'estimate' ? 'estimate' : 'invoice';
  const statuses: readonly string[] = kind === 'estimate' ? ESTIMATE_STATUSES : INVOICE_STATUSES;
  const d = isObj(o.discount) ? o.discount : {};
  const issueDate = date(o.issueDate, today);
  return {
    ...v,
    kind,
    businessId: str(o.businessId),
    clientId: isId(o.clientId) ? o.clientId : null,
    number: str(o.number),
    status: (statuses.includes(o.status as string) ? o.status : 'draft') as Doc['status'],
    issueDate,
    terms: oneOf(o.terms, TERM_IDS, 'date'),
    dueDate: date(o.dueDate, issueDate),
    poNumber: str(o.poNumber),
    currency: config.currencies.some((c) => c.code === o.currency) ? (o.currency as string) : config.defaults.currency,
    language: oneOf(o.language, LANGUAGES, 'en'),
    layout: oneOf(o.layout, LAYOUTS, config.defaults.layout),
    paper: oneOf(o.paper, PAPERS, config.defaults.paper),
    items: list(o.items).map(repairItem),
    taxes: list(o.taxes)
      .filter(isObj)
      .map((t, i) => ({ id: isId(t.id) ? t.id : `tax-repaired-${i}`, name: str(t.name), rate: str(t.rate), inclusive: t.inclusive === true })),
    discount: { kind: oneOf(d.kind, ['none', 'percent', 'amount'] as const, 'none'), percent: str(d.percent), amount: int(d.amount) },
    shipping: int(o.shipping),
    notes: str(o.notes),
    termsText: str(o.termsText),
    payments: list(o.payments)
      .filter(isObj)
      .map((p, i) => ({ id: isId(p.id) ? p.id : `pay-repaired-${i}`, date: date(p.date, issueDate), amount: int(p.amount), method: str(p.method) })),
    frozen: repairFrozen(o.frozen),
    sourceEstimateId: isId(o.sourceEstimateId) ? o.sourceEstimateId : null,
    convertedInvoiceId: isId(o.convertedInvoiceId) ? o.convertedInvoiceId : null,
    createdAt: str(o.createdAt),
    updatedAt: str(o.updatedAt)
  };
}

/** A sent document's copy of its parties, or null (it is taken again from the live records). */
function repairFrozen(v: unknown): Doc['frozen'] {
  if (!isObj(v) || !isObj(v.business)) return null;
  const b = v.business;
  const c = isObj(v.client) ? v.client : null;
  const f = (o: Rec, k: string) => str(o[k]);
  return {
    business: {
      name: f(b, 'name'),
      email: f(b, 'email'),
      phone: f(b, 'phone'),
      address: f(b, 'address'),
      taxId: f(b, 'taxId'),
      taxIdLabel: f(b, 'taxIdLabel'),
      website: f(b, 'website'),
      accent: /^#[0-9a-f]{6}$/i.test(f(b, 'accent')) ? f(b, 'accent') : config.colors.ink,
      paymentInstructions: f(b, 'paymentInstructions'),
      logoKey: isStr(b.logoKey) ? b.logoKey : null
    },
    client: c
      ? { name: f(c, 'name'), contact: f(c, 'contact'), email: f(c, 'email'), address: f(c, 'address'), taxId: f(c, 'taxId'), taxIdLabel: f(c, 'taxIdLabel') }
      : null
  };
}

function repairBusiness(v: Business): Business {
  const o = v as unknown as Rec;
  const s = (k: string) => str(o[k]);
  return {
    ...v,
    name: s('name'),
    email: s('email'),
    phone: s('phone'),
    address: s('address'),
    taxId: s('taxId'),
    website: s('website'),
    logo: repairLogo(o.logo),
    accent: /^#[0-9a-f]{6}$/i.test(s('accent')) ? s('accent') : config.colors.ink,
    paymentInstructions: s('paymentInstructions'),
    currency: config.currencies.some((c) => c.code === o.currency) ? (o.currency as string) : config.defaults.currency,
    layout: oneOf(o.layout, LAYOUTS, config.defaults.layout),
    paper: oneOf(o.paper, PAPERS, config.defaults.paper),
    invoicePattern: s('invoicePattern'),
    estimatePattern: s('estimatePattern'),
    terms: oneOf(o.terms, TERM_IDS.filter((t) => t !== 'date'), 'net30'),
    notes: s('notes'),
    termsText: s('termsText'),
    createdAt: s('createdAt'),
    updatedAt: s('updatedAt')
  };
}

function repairClient(v: Client): Client {
  const o = v as unknown as Rec;
  return {
    ...v,
    name: str(o.name),
    contact: str(o.contact),
    email: str(o.email),
    address: str(o.address),
    taxId: str(o.taxId),
    language: oneOf(o.language, LANGUAGES, 'en'),
    currency: str(o.currency),
    createdAt: str(o.createdAt),
    updatedAt: str(o.updatedAt)
  };
}

function repairService(v: Service): Service {
  const o = v as unknown as Rec;
  return { ...v, name: str(o.name), unit: str(o.unit), rate: str(o.rate), createdAt: str(o.createdAt), updatedAt: str(o.updatedAt) };
}

/**
 * Every record with the field types the app reads: missing or mistyped fields
 * get safe defaults, and records without an id are dropped.
 */
export function repairDataset(data: Dataset, today = new Date().toISOString().slice(0, 10)): Dataset {
  const keep = <T>(xs: unknown): T[] => list(xs).filter((x): x is T => isObj(x) && isId(x.id));
  const s = isObj(data.settings) ? data.settings : ({} as Rec);
  const counters = isObj(s.counters)
    ? (Object.fromEntries(Object.entries(s.counters).filter(([, n]) => isInt(n))) as Record<string, number>)
    : {};
  const businesses = keep<Business>(data.businesses).map(repairBusiness);
  // The app always has a business to work in.
  if (!businesses.length) businesses.push(repairBusiness({ id: 'biz-restored' } as Business));
  const activeBusinessId = businesses.some((b) => b.id === s.activeBusinessId) ? (s.activeBusinessId as string) : businesses[0].id;
  return {
    businesses,
    clients: keep<Client>(data.clients).map(repairClient),
    services: keep<Service>(data.services).map(repairService),
    docs: keep<Doc>(data.docs).map((d) => repairDoc(d, today)),
    settings: {
      ...data.settings,
      activeBusinessId,
      currentDocId: isId(s.currentDocId) ? s.currentDocId : null,
      counters
    }
  };
}
