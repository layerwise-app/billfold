/**
 * JSON backup (everything) and CSV export (invoices). Importing shows what
 * will change before anything is written, then replaces or merges.
 */
import { config } from '~/billfold.config';
import { computeTotals } from '~/lib/calc';
import { minorToInput } from '~/lib/money';
import { currencyDecimals } from '~/billfold.config';
import { bumpCounterFor, nextDocNumber } from '~/lib/numbering';
import { docBusinessName, docClientName, normalizeDataset } from '~/lib/parties';
import { displayStatus, STATUS_LABELS } from '~/lib/status';
import { isSoundDoc } from '~/lib/validate';
import type { Business, Client, Dataset, Doc, ISODate, Service } from '~/lib/types';

export const BACKUP_FORMAT = 'billfold-backup';
export const BACKUP_VERSION = 1;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  app: string;
  data: Dataset;
}

export function exportBackup(data: Dataset, now = new Date().toISOString()): string {
  const file: BackupFile = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now,
    app: config.name,
    data
  };
  return JSON.stringify(file, null, 2);
}

export class BackupError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const hasId = (v: unknown): v is { id: string } => isObj(v) && typeof v.id === 'string' && v.id.length > 0;

/** Reads a backup file; throws BackupError with a readable message. */
export function parseBackup(text: string): Dataset {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError('This file isn’t valid JSON.');
  }
  if (!isObj(raw) || raw.format !== BACKUP_FORMAT || !isObj(raw.data)) {
    throw new BackupError('This isn’t a Billfold backup file.');
  }
  if (typeof raw.version !== 'number' || raw.version > BACKUP_VERSION) {
    throw new BackupError('This backup was made by a newer version of Billfold.');
  }
  const d = raw.data;
  const list = <T>(key: string): T[] => {
    const v = d[key];
    if (!Array.isArray(v) || !v.every(hasId)) throw new BackupError(`The backup’s ${key} list is damaged.`);
    return v as T[];
  };
  const businesses = list<Business>('businesses');
  const clients = list<Client>('clients');
  const services = list<Service>('services');
  const docs = list<Doc>('docs');
  if (!businesses.length) throw new BackupError('The backup has no business profile.');
  if (businesses.length > config.limits.businesses) {
    throw new BackupError(`The backup has more than ${config.limits.businesses} businesses.`);
  }
  for (const doc of docs) {
    if (doc.kind !== 'invoice' && doc.kind !== 'estimate') throw new BackupError('The backup has a document of an unknown kind.');
    // Every line item, payment, and tax with the field types the app reads.
    if (!isSoundDoc(doc)) throw new BackupError(`Document ${typeof doc.number === 'string' && doc.number ? doc.number : doc.id} is damaged.`);
  }
  const s = isObj(d.settings) ? d.settings : {};
  const settings = {
    activeBusinessId:
      typeof s.activeBusinessId === 'string' && businesses.some((b) => b.id === s.activeBusinessId)
        ? s.activeBusinessId
        : businesses[0].id,
    currentDocId: typeof s.currentDocId === 'string' ? s.currentDocId : null,
    counters: isObj(s.counters)
      ? Object.fromEntries(Object.entries(s.counters).filter(([, v]) => typeof v === 'number')) as Record<string, number>
      : {},
    ...(s.sampleDismissed === true ? { sampleDismissed: true } : {})
  };
  // Backups from before tax ID labels, estimate terms, and frozen details.
  return normalizeDataset({ businesses, clients, services, docs, settings });
}

export type ImportMode = 'replace' | 'merge';

export interface ImportOptions {
  /**
   * Merge only: give incoming documents whose number is already used here by
   * another document the next free number. On by default.
   */
  renumber?: boolean;
}

export interface CollectionDiff {
  added: string[];
  /** The backup's copy is newer and replaces the one here. */
  updated: string[];
  /** Merge only: the copy here is newer than the backup's and is kept. */
  kept: string[];
  unchanged: number;
  removed: string[];
}

export interface NumberCollision {
  /** The incoming document's id. */
  id: string;
  kind: Doc['kind'];
  number: string;
  /** The number it gets when renumbering. */
  renumberTo: string;
}

export type ImportDiff = Record<'businesses' | 'clients' | 'services' | 'docs', CollectionDiff> & {
  /** Merge only: incoming documents whose number another document here already has. */
  collisions: NumberCollision[];
};

const COLLECTION_KEYS = ['businesses', 'clients', 'services', 'docs'] as const;

const labelOf = (key: (typeof COLLECTION_KEYS)[number], r: { id: string } & Record<string, unknown>) =>
  key === 'docs' ? String(r.number ?? r.id) : String(r.name || r.id);

const numberKey = (d: Pick<Doc, 'businessId' | 'kind' | 'number'>) => `${d.businessId}\u0000${d.kind}\u0000${d.number.trim().toLowerCase()}`;

/**
 * Works out an import: the resulting dataset and what changes. Merge keeps
 * whichever copy of a record was edited last (by `updatedAt`), keeps local
 * records the backup lacks, and flags incoming documents whose number is
 * already taken here; with `renumber` they get the next free number.
 */
export function planImport(
  current: Dataset,
  incoming: Dataset,
  mode: ImportMode,
  options: ImportOptions = {}
): { data: Dataset; diff: ImportDiff } {
  const diff = { collisions: [] } as unknown as ImportDiff;
  for (const key of COLLECTION_KEYS) {
    const cur = new Map<string, { id: string; updatedAt?: string }>(current[key].map((r) => [r.id, r]));
    const d: CollectionDiff = { added: [], updated: [], kept: [], unchanged: 0, removed: [] };
    for (const r of incoming[key] as { id: string; updatedAt?: string }[]) {
      const existing = cur.get(r.id);
      if (!existing) d.added.push(labelOf(key, r as never));
      else if (JSON.stringify(existing) === JSON.stringify(r)) d.unchanged += 1;
      else if (mode === 'replace' || (r.updatedAt ?? '') > (existing.updatedAt ?? '')) d.updated.push(labelOf(key, r as never));
      else d.kept.push(labelOf(key, existing as never));
    }
    if (mode === 'replace') {
      const inc = new Set(incoming[key].map((r) => r.id));
      for (const r of current[key]) if (!inc.has(r.id)) d.removed.push(labelOf(key, r as never));
    }
    diff[key] = d;
  }
  if (mode === 'replace') return { data: structuredClone(incoming), diff };

  const newer = <T extends { id: string; updatedAt: string }>(a: T[], b: T[]): T[] => {
    const map = new Map(a.map((r) => [r.id, r]));
    for (const r of b) {
      const here = map.get(r.id);
      if (!here || r.updatedAt > here.updatedAt) map.set(r.id, r);
    }
    return [...map.values()];
  };
  const businesses = newer(current.businesses, incoming.businesses).slice(0, config.limits.businesses);
  let counters = { ...current.settings.counters };
  for (const [k, v] of Object.entries(incoming.settings.counters)) counters[k] = Math.max(counters[k] ?? 0, v);

  // Incoming documents new to this device whose number a local one already has.
  const localIds = new Set(current.docs.map((d) => d.id));
  const localNumbers = new Set(current.docs.map(numberKey));
  let docs = newer(current.docs, incoming.docs);
  for (const doc of incoming.docs) {
    if (localIds.has(doc.id) || !localNumbers.has(numberKey(doc))) continue;
    const business = businesses.find((b) => b.id === doc.businessId);
    if (!business) continue;
    const next = nextDocNumber({
      businessId: business.id,
      kind: doc.kind,
      pattern: doc.kind === 'invoice' ? business.invoicePattern : business.estimatePattern,
      date: doc.issueDate,
      counters,
      existing: docs.filter((d) => d.businessId === business.id && d.kind === doc.kind).map((d) => d.number)
    });
    diff.collisions.push({ id: doc.id, kind: doc.kind, number: doc.number, renumberTo: next.number });
    if (options.renumber ?? true) {
      counters = { ...counters, [next.key]: next.seq };
      docs = docs.map((d) => (d.id === doc.id ? { ...d, number: next.number } : d));
    }
  }
  // Keep counters past every number now on the device.
  for (const doc of docs) {
    const business = businesses.find((b) => b.id === doc.businessId);
    if (business) counters = bumpCounterFor(doc.number, doc.kind === 'invoice' ? business.invoicePattern : business.estimatePattern, doc.issueDate, counters, business.id, doc.kind);
  }
  return {
    data: structuredClone({
      businesses,
      clients: newer(current.clients, incoming.clients),
      services: newer(current.services, incoming.services),
      docs,
      settings: { ...current.settings, counters }
    }),
    diff
  };
}

/** What importing would do, per collection, with names for the preview. */
export function diffImport(current: Dataset, incoming: Dataset, mode: ImportMode, options?: ImportOptions): ImportDiff {
  return planImport(current, incoming, mode, options).diff;
}

/** The dataset after importing. */
export function applyImport(current: Dataset, incoming: Dataset, mode: ImportMode, options?: ImportOptions): Dataset {
  return planImport(current, incoming, mode, options).data;
}

const csvCell = (v: string | number) => {
  let s = String(v);
  // Keep spreadsheets from reading text as a formula; numbers stay numbers.
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** One row per invoice, amounts as plain decimals in each invoice's currency. */
export function invoicesToCsv(data: Dataset, today: ISODate, docs = data.docs.filter((d) => d.kind === 'invoice')): string {
  const clients = new Map(data.clients.map((c) => [c.id, c]));
  const header = [
    'Number',
    'Status',
    'Business',
    'Client',
    'Issue date',
    'Due date',
    'PO number',
    'Currency',
    'Subtotal',
    'Discount',
    'Tax',
    'Shipping',
    'Total',
    'Paid',
    'Balance'
  ];
  const rows = docs
    .slice()
    .sort((a, b) => (a.issueDate < b.issueDate ? -1 : a.issueDate > b.issueDate ? 1 : a.number.localeCompare(b.number)))
    .map((d) => {
      const t = computeTotals(d);
      const dec = currencyDecimals(d.currency);
      const m = (v: number) => minorToInput(v, dec);
      return [
        d.number,
        STATUS_LABELS[displayStatus(d, today, t.balance)],
        docBusinessName(d, data.businesses),
        docClientName(d, clients),
        d.issueDate,
        d.dueDate,
        d.poNumber,
        d.currency,
        m(t.subtotal),
        m(t.discount),
        m(t.taxAdded + t.taxIncluded),
        m(t.shipping),
        m(t.total),
        m(t.paid),
        m(t.balance)
      ];
    });
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
