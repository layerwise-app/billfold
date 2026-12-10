/**
 * IndexedDB storage. Everything stays on this device; nothing is sent to the
 * server. One object store per collection plus `meta` for settings.
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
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

let dbPromise: Promise<IDBPDatabase<BillfoldDB>> | null = null;

export function openDatabase(): Promise<IDBPDatabase<BillfoldDB>> {
  dbPromise ??= openDB<BillfoldDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      for (const name of COLLECTIONS) db.createObjectStore(name, { keyPath: 'id' });
      db.createObjectStore('meta', { keyPath: 'key' });
    }
  }).catch((error) => {
    dbPromise = null;
    throw error;
  });
  return dbPromise;
}

/** Everything stored, or null on a first visit. */
export async function loadDataset(): Promise<Dataset | null> {
  const db = await openDatabase();
  const meta = await db.get('meta', 'settings');
  if (!meta) return null;
  const [businesses, clients, services, docs] = await Promise.all([
    db.getAll('businesses'),
    db.getAll('clients'),
    db.getAll('services'),
    db.getAll('docs')
  ]);
  return { businesses, clients, services, docs, settings: meta.value };
}

/** Replaces everything in one transaction. */
export async function writeDataset(data: Dataset): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction([...COLLECTIONS, 'meta'] as ('meta' | Collection)[], 'readwrite');
  for (const name of COLLECTIONS) {
    const store = tx.objectStore(name);
    await store.clear();
    for (const record of data[name]) await store.put(record as never);
  }
  await tx.objectStore('meta').put({ key: 'settings', value: data.settings });
  await tx.done;
}

export interface Write {
  puts: { store: Collection; value: Business | Client | Service | Doc }[];
  deletes: { store: Collection; id: string }[];
  settings?: Settings;
}

export async function applyWrites(w: Write): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction([...COLLECTIONS, 'meta'] as ('meta' | Collection)[], 'readwrite');
  for (const p of w.puts) await tx.objectStore(p.store).put(p.value as never);
  for (const d of w.deletes) await tx.objectStore(d.store).delete(d.id);
  if (w.settings) await tx.objectStore('meta').put({ key: 'settings', value: w.settings });
  await tx.done;
}
