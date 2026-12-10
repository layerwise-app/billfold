/**
 * JSON backup (everything) and CSV export (invoices). Importing shows what
 * will change before anything is written, then replaces or merges.
 */
import { config } from '~/billfold.config';
import { computeTotals } from '~/lib/calc';
import { minorToInput } from '~/lib/money';
import { currencyDecimals } from '~/billfold.config';
import { displayStatus, STATUS_LABELS } from '~/lib/status';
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
    if (!Array.isArray(doc.items) || !Array.isArray(doc.payments) || !Array.isArray(doc.taxes)) {
      throw new BackupError(`Document ${doc.number || doc.id} is damaged.`);
    }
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
      : {}
  };
  return { businesses, clients, services, docs, settings };
}

export type ImportMode = 'replace' | 'merge';

export interface CollectionDiff {
  added: string[];
  updated: string[];
  unchanged: number;
  removed: string[];
}

export type ImportDiff = Record<'businesses' | 'clients' | 'services' | 'docs', CollectionDiff>;

const labelOf = (key: keyof ImportDiff, r: { id: string } & Record<string, unknown>) =>
  key === 'docs' ? String(r.number ?? r.id) : String(r.name || r.id);

/** What importing would do, per collection, with names for the preview. */
export function diffImport(current: Dataset, incoming: Dataset, mode: ImportMode): ImportDiff {
  const out = {} as ImportDiff;
  for (const key of ['businesses', 'clients', 'services', 'docs'] as const) {
    const cur = new Map<string, { id: string }>(current[key].map((r) => [r.id, r]));
    const inc = new Map<string, { id: string }>(incoming[key].map((r) => [r.id, r]));
    const diff: CollectionDiff = { added: [], updated: [], unchanged: 0, removed: [] };
    for (const [id, r] of inc) {
      const existing = cur.get(id);
      if (!existing) diff.added.push(labelOf(key, r as never));
      else if (JSON.stringify(existing) !== JSON.stringify(r)) diff.updated.push(labelOf(key, r as never));
      else diff.unchanged += 1;
    }
    if (mode === 'replace') for (const [id, r] of cur) if (!inc.has(id)) diff.removed.push(labelOf(key, r as never));
    out[key] = diff;
  }
  return out;
}

/** The dataset after importing. Merge keeps local records the backup lacks. */
export function applyImport(current: Dataset, incoming: Dataset, mode: ImportMode): Dataset {
  if (mode === 'replace') return structuredClone(incoming);
  const merge = <T extends { id: string }>(a: T[], b: T[]): T[] => {
    const map = new Map(a.map((r) => [r.id, r]));
    for (const r of b) map.set(r.id, r);
    return [...map.values()];
  };
  const businesses = merge(current.businesses, incoming.businesses).slice(0, config.limits.businesses);
  const counters = { ...current.settings.counters };
  for (const [k, v] of Object.entries(incoming.settings.counters)) counters[k] = Math.max(counters[k] ?? 0, v);
  return structuredClone({
    businesses,
    clients: merge(current.clients, incoming.clients),
    services: merge(current.services, incoming.services),
    docs: merge(current.docs, incoming.docs),
    settings: { ...current.settings, counters }
  });
}

const csvCell = (v: string | number) => {
  let s = String(v);
  // Keep spreadsheets from reading text as a formula; numbers stay numbers.
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** One row per invoice, amounts as plain decimals in each invoice's currency. */
export function invoicesToCsv(data: Dataset, today: ISODate, docs = data.docs.filter((d) => d.kind === 'invoice')): string {
  const clients = new Map(data.clients.map((c) => [c.id, c.name]));
  const businesses = new Map(data.businesses.map((b) => [b.id, b.name]));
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
        businesses.get(d.businessId) ?? '',
        (d.clientId && clients.get(d.clientId)) || '',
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
