/**
 * IndexedDB storage. Everything stays on this device; nothing is sent to the
 * server. One object store per collection plus `meta` for settings.
 *
 * Several tabs can be open at once. Writes merge field by field with what is
 * stored (see sync.ts), and new document numbers are taken inside one
 * read-write transaction, which IndexedDB runs one at a time across tabs, so
 * two tabs never take the same number.
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { mergeRecord, mergeSettings } from '~/lib/sync';
import type { Business, Client, Dataset, Doc, Service, Settings } from '~/lib/types';

export const DB_NAME = 'billfold';
const DB_VERSION = 1;

interface BillfoldDB extends DBSchema {
  businesses: { key: string; value: Business };
  clients: { key: string; value: Client };
  services: { key: string; value: Service };
  docs: { key: string; value: Doc };
  meta: { key: string; value: { key: string; value: Settings } };
}

export type Collection = 'businesses' | 'clients' | 'services' | 'docs';
export const COLLECTIONS: Collection[] = ['businesses', 'clients', 'services', 'docs'];
type StoreName = Collection | 'meta';
const ALL: StoreName[] = [...COLLECTIONS, 'meta'];

export type AnyRecord = Business | Client | Service | Doc;

let dbPromise: Promise<IDBPDatabase<BillfoldDB>> | null = null;
/** The open database, once opened, for writes that must start synchronously. */
let opened: IDBPDatabase<BillfoldDB> | null = null;

export function openDatabase(): Promise<IDBPDatabase<BillfoldDB>> {
  dbPromise ??= openDB<BillfoldDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      for (const name of COLLECTIONS) db.createObjectStore(name, { keyPath: 'id' });
      db.createObjectStore('meta', { keyPath: 'key' });
    },
    blocking() {
      // Another tab needs a newer version: let it.
      opened?.close();
      opened = null;
      dbPromise = null;
    }
  }).then(
    (db) => (opened = db),
    (error) => {
      dbPromise = null;
      throw error;
    }
  );
  return dbPromise;
}

/** Everything stored, or null on a first visit. */
export async function loadDataset(): Promise<Dataset | null> {
  const db = await openDatabase();
  const tx = db.transaction(ALL, 'readonly');
  const meta = await tx.objectStore('meta').get('settings');
  if (!meta) return null;
  const [businesses, clients, services, docs] = await Promise.all(COLLECTIONS.map((c) => tx.objectStore(c).getAll()));
  return {
    businesses: businesses as Business[],
    clients: clients as Client[],
    services: services as Service[],
    docs: docs as Doc[],
    settings: meta.value
  };
}

/** Replaces everything in one transaction. */
export async function writeDataset(data: Dataset): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(ALL, 'readwrite');
  for (const name of COLLECTIONS) {
    const store = tx.objectStore(name);
    await store.clear();
    for (const record of data[name]) await store.put(record as never);
  }
  await tx.objectStore('meta').put({ key: 'settings', value: data.settings });
  await tx.done;
}

export interface Write {
  /** `base` is the last stored copy this tab saw, or undefined for a new record. */
  puts: { store: Collection; value: AnyRecord; base?: AnyRecord }[];
  deletes: { store: Collection; id: string }[];
  settings?: Settings;
}

export interface Written {
  puts: { store: Collection; value: AnyRecord }[];
  deletes: { store: Collection; id: string }[];
  settings?: Settings;
}

/**
 * Writes this tab's changes on top of what is stored now, field by field, and
 * returns what was stored.
 */
export async function applyWrites(w: Write): Promise<Written> {
  // With the database open, the transaction starts before this returns, so
  // writes run in the order they were made.
  const db = opened ?? (await openDatabase());
  const tx = db.transaction(ALL, 'readwrite');
  const out: Written = { puts: [], deletes: w.deletes };
  for (const p of w.puts) {
    const store = tx.objectStore(p.store);
    const stored = (await store.get(p.value.id)) as AnyRecord | undefined;
    const value = mergeRecord(stored, p.base, p.value);
    await store.put(value as never);
    out.puts.push({ store: p.store, value });
  }
  for (const d of w.deletes) await tx.objectStore(d.store).delete(d.id);
  if (w.settings) {
    const meta = tx.objectStore('meta');
    const stored = await meta.get('settings');
    out.settings = mergeSettings(stored?.value, w.settings);
    await meta.put({ key: 'settings', value: out.settings });
  }
  await tx.done;
  return out;
}

/**
 * Writes now, for a page that is being hidden or unloaded: the transaction and
 * every request start before this returns, and it is committed at once, so
 * the browser finishes it even if the page goes away. Returns false if the
 * database isn't open yet.
 */
export function writeNow(w: Written): boolean {
  if (!opened) return false;
  try {
    const tx = opened.transaction(ALL, 'readwrite');
    for (const p of w.puts) void tx.objectStore(p.store).put(p.value as never);
    for (const d of w.deletes) void tx.objectStore(d.store).delete(d.id);
    if (w.settings) void tx.objectStore('meta').put({ key: 'settings', value: w.settings });
    tx.commit?.();
    tx.done.catch((error) => console.error(error));
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
}

/**
 * Runs `take` on the stored documents and settings inside one read-write
 * transaction and stores the documents and counters it returns. Two tabs
 * calling this at once run one after the other, so the second sees the first's
 * number.
 */
export async function numberingTransaction<R extends { docs: Doc[]; counters: Record<string, number> }>(
  take: (stored: { docs: Doc[]; settings: Settings | undefined }) => R
): Promise<R> {
  const db = opened ?? (await openDatabase());
  const tx = db.transaction(['docs', 'meta'], 'readwrite');
  const docs = tx.objectStore('docs');
  const meta = tx.objectStore('meta');
  const [stored, settings] = await Promise.all([docs.getAll(), meta.get('settings')]);
  const out = take({ docs: stored, settings: settings?.value });
  for (const d of out.docs) await docs.put(d);
  if (settings) await meta.put({ key: 'settings', value: { ...settings.value, counters: out.counters } });
  await tx.done;
  return out;
}
