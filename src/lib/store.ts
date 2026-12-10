/**
 * App state. The whole dataset lives in memory and every change is written
 * through to IndexedDB (debounced while typing; Cmd/Ctrl-S writes at once).
 * The server renders the sample data, so the first paint is the real editor.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { createStore } from 'zustand/vanilla';
import { config } from '~/billfold.config';
import { applyImport, type ImportMode } from '~/lib/backup';
import { computeTotals } from '~/lib/calc';
import { applyWrites, loadDataset, writeDataset, type Collection } from '~/lib/db';
import {
  bumpCountersForDoc,
  convertEstimate as convertEstimatePure,
  createDoc as createDocPure,
  duplicateDoc as duplicateDocPure,
  newId
} from '~/lib/docs';
import { todayISO } from '~/lib/dates';
import { blankBusiness, createSampleData } from '~/lib/seed';
import type { Business, Client, Dataset, Doc, DocKind, ISODate, Payment, Service } from '~/lib/types';

export type LoadState = 'loading' | 'ready' | 'unavailable';

interface State {
  load: LoadState;
  /** Why storage is unavailable, for the banner. */
  storageMessage: string;
  data: Dataset;
  save: 'idle' | 'pending' | 'saved' | 'error';
  savedAt: number;
  /**
   * The date the interface treats as today (overdue status, new documents'
   * defaults). Until stored data loads it is the server's date, so the
   * server-rendered page and the first client render agree; then it is the
   * visitor's local date.
   */
  today: ISODate;
}

const appStore = createStore<State>()(() => ({
  load: 'loading',
  storageMessage: '',
  data: createSampleData(todayISO()),
  save: 'idle',
  savedAt: 0,
  today: todayISO()
}));

/**
 * Reads the store in components. Unlike zustand's own hook, server rendering
 * and hydration read the current state rather than the initial one, so the
 * date set by primeToday reaches the first render on both sides.
 */
export const useStore = Object.assign(
  function useStore<T>(selector: (s: State) => T): T {
    const read = () => selector(appStore.getState());
    return useSyncExternalStore(appStore.subscribe, read, read);
  },
  { getState: appStore.getState, setState: appStore.setState, subscribe: appStore.subscribe }
);

/**
 * Renders the sample with the server's date until stored data loads. The root
 * route calls this with the date from its loader, before any page renders.
 */
export function primeToday(today: ISODate) {
  const s = get();
  if (s.load !== 'loading' || s.today === today) return;
  useStore.setState({ today, data: createSampleData(today) });
}

const get = () => useStore.getState();
const nowIso = () => new Date().toISOString();

// ─── Write-through persistence ──────────────────────────────────────────────

const pendingPuts = new Map<string, { store: Collection; id: string }>();
const pendingDeletes = new Map<string, { store: Collection; id: string }>();
let pendingSettings = false;
let timer: ReturnType<typeof setTimeout> | null = null;

function schedule(delay = 400) {
  if (get().load !== 'ready') return;
  useStore.setState({ save: 'pending' });
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void flush(), delay);
}

function queuePut(store: Collection, id: string) {
  pendingDeletes.delete(`${store}:${id}`);
  pendingPuts.set(`${store}:${id}`, { store, id });
}
function queueDelete(store: Collection, id: string) {
  pendingPuts.delete(`${store}:${id}`);
  pendingDeletes.set(`${store}:${id}`, { store, id });
}

/** Writes everything pending now. */
export async function flush(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  if (get().load !== 'ready') return;
  const data = get().data;
  const puts = [...pendingPuts.values()]
    .map(({ store, id }) => ({ store, value: (data[store] as { id: string }[]).find((r) => r.id === id) }))
    .filter((p): p is { store: Collection; value: Business } => !!p.value);
  const deletes = [...pendingDeletes.values()];
  const settings = pendingSettings ? data.settings : undefined;
  pendingPuts.clear();
  pendingDeletes.clear();
  pendingSettings = false;
  try {
    await applyWrites({ puts, deletes, settings });
    useStore.setState({ save: 'saved', savedAt: Date.now() });
  } catch (error) {
    console.error(error);
    useStore.setState({ save: 'error' });
  }
}

function setData(fn: (d: Dataset) => Dataset) {
  useStore.setState((s) => ({ data: fn(s.data) }));
}

// ─── Loading ────────────────────────────────────────────────────────────────

let started = false;

export function useLoadStore() {
  useEffect(() => {
    if (started) return;
    started = true;
    void (async () => {
      try {
        let data = await loadDataset();
        if (!data) {
          data = createSampleData(todayISO());
          await writeDataset(data);
        }
        useStore.setState({ data, load: 'ready', save: 'saved', today: todayISO() });
      } catch (error) {
        console.error(error);
        useStore.setState({
          load: 'unavailable',
          today: todayISO(),
          storageMessage:
            'This browser isn’t letting Billfold save on this device (private browsing can block storage). You can keep working, but changes will be lost when you close the tab.'
        });
      }
    })();
    const onHide = () => void flush();
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHide);
  }, []);
}

// ─── Selectors ──────────────────────────────────────────────────────────────

export function activeBusiness(d: Dataset): Business {
  return d.businesses.find((b) => b.id === d.settings.activeBusinessId) ?? d.businesses[0];
}

export const useData = () => useStore((s) => s.data);
export const useActiveBusiness = () => useStore((s) => activeBusiness(s.data));

// ─── Documents ──────────────────────────────────────────────────────────────

export function setCurrentDoc(id: string | null) {
  if (get().data.settings.currentDocId === id) return;
  setData((d) => ({ ...d, settings: { ...d.settings, currentDocId: id } }));
  pendingSettings = true;
  schedule();
}

/** Opens a document in the editor (and switches to its business). */
export function openDoc(id: string) {
  const doc = get().data.docs.find((d) => d.id === id);
  if (!doc) return;
  const { settings } = get().data;
  if (settings.currentDocId === id && settings.activeBusinessId === doc.businessId) return;
  setData((d) => ({ ...d, settings: { ...d.settings, currentDocId: id, activeBusinessId: doc.businessId } }));
  pendingSettings = true;
  schedule();
}

export function createDoc(kind: DocKind, clientId?: string | null): Doc {
  const { doc, counters } = createDocPure(get().data, kind, todayISO(), { clientId });
  setData((d) => ({
    ...d,
    docs: [...d.docs, doc],
    settings: { ...d.settings, counters, currentDocId: doc.id }
  }));
  queuePut('docs', doc.id);
  pendingSettings = true;
  schedule(0);
  return doc;
}

export function updateDoc(id: string, fn: (doc: Doc) => Doc) {
  setData((d) => ({
    ...d,
    docs: d.docs.map((doc) => (doc.id === id ? { ...fn(doc), updatedAt: nowIso() } : doc))
  }));
  queuePut('docs', id);
  schedule();
}

/** After a hand-edited number, keeps generated numbers from colliding. */
export function commitDocNumber(id: string) {
  const data = get().data;
  const doc = data.docs.find((d) => d.id === id);
  if (!doc) return;
  const counters = bumpCountersForDoc(data, doc);
  if (counters !== data.settings.counters) {
    setData((d) => ({ ...d, settings: { ...d.settings, counters } }));
    pendingSettings = true;
    schedule();
  }
}

export function duplicateDoc(id: string): Doc | null {
  const data = get().data;
  const source = data.docs.find((d) => d.id === id);
  if (!source) return null;
  const { doc, counters } = duplicateDocPure(data, source, todayISO());
  setData((d) => ({ ...d, docs: [...d.docs, doc], settings: { ...d.settings, counters, currentDocId: doc.id } }));
  queuePut('docs', doc.id);
  pendingSettings = true;
  schedule(0);
  return doc;
}

export function convertEstimate(id: string): Doc | null {
  const data = get().data;
  const est = data.docs.find((d) => d.id === id);
  if (!est || est.kind !== 'estimate') return null;
  const r = convertEstimatePure(data, est, todayISO());
  if (!r.created) return r.invoice;
  setData((d) => ({
    ...d,
    docs: [...d.docs.map((x) => (x.id === est.id ? r.estimate : x)), r.invoice],
    settings: { ...d.settings, counters: r.counters, currentDocId: r.invoice.id }
  }));
  queuePut('docs', r.invoice.id);
  queuePut('docs', est.id);
  pendingSettings = true;
  schedule(0);
  return r.invoice;
}

export function deleteDoc(id: string) {
  const data = get().data;
  const doc = data.docs.find((d) => d.id === id);
  if (!doc) return;
  const touched: string[] = [];
  setData((d) => ({
    ...d,
    docs: d.docs
      .filter((x) => x.id !== id)
      .map((x) => {
        if (x.convertedInvoiceId === id) {
          touched.push(x.id);
          return { ...x, convertedInvoiceId: null };
        }
        if (x.sourceEstimateId === id) {
          touched.push(x.id);
          return { ...x, sourceEstimateId: null };
        }
        return x;
      }),
    settings: { ...d.settings, currentDocId: d.settings.currentDocId === id ? null : d.settings.currentDocId }
  }));
  queueDelete('docs', id);
  for (const t of touched) queuePut('docs', t);
  pendingSettings = true;
  schedule(0);
}

/** Records a payment and moves the status to partially paid or paid. */
export function recordPayment(docId: string, payment: Omit<Payment, 'id'>) {
  updateDoc(docId, (doc) => {
    const payments = [...doc.payments, { ...payment, id: newId('pay') }];
    const t = computeTotals({ ...doc, payments });
    return { ...doc, payments, status: t.balance <= 0 ? 'paid' : 'partial' };
  });
}

export function removePayment(docId: string, paymentId: string) {
  updateDoc(docId, (doc) => {
    const payments = doc.payments.filter((p) => p.id !== paymentId);
    let status = doc.status;
    if (status === 'paid' || status === 'partial') status = payments.length ? 'partial' : 'sent';
    return { ...doc, payments, status };
  });
}

// ─── Businesses, clients, services ──────────────────────────────────────────

export function updateBusiness(id: string, patch: Partial<Business>) {
  setData((d) => ({
    ...d,
    businesses: d.businesses.map((b) => (b.id === id ? { ...b, ...patch, updatedAt: nowIso() } : b))
  }));
  queuePut('businesses', id);
  schedule();
}

export function addBusiness(): Business | null {
  if (get().data.businesses.length >= config.limits.businesses) return null;
  const b = { ...blankBusiness(newId('biz'), nowIso()), name: 'New business' };
  setData((d) => ({ ...d, businesses: [...d.businesses, b], settings: { ...d.settings, activeBusinessId: b.id, currentDocId: null } }));
  queuePut('businesses', b.id);
  pendingSettings = true;
  schedule(0);
  return b;
}

export function deleteBusiness(id: string): boolean {
  const data = get().data;
  if (data.businesses.length <= 1) return false;
  const docIds = data.docs.filter((x) => x.businessId === id).map((x) => x.id);
  setData((d) => {
    const businesses = d.businesses.filter((b) => b.id !== id);
    return {
      ...d,
      businesses,
      docs: d.docs.filter((x) => x.businessId !== id),
      settings: {
        ...d.settings,
        activeBusinessId: d.settings.activeBusinessId === id ? businesses[0].id : d.settings.activeBusinessId,
        currentDocId: docIds.includes(d.settings.currentDocId ?? '') ? null : d.settings.currentDocId
      }
    };
  });
  queueDelete('businesses', id);
  for (const docId of docIds) queueDelete('docs', docId);
  pendingSettings = true;
  schedule(0);
  return true;
}

export function setActiveBusiness(id: string) {
  setData((d) => ({ ...d, settings: { ...d.settings, activeBusinessId: id, currentDocId: null } }));
  pendingSettings = true;
  schedule(0);
}

export function upsertClient(client: Client) {
  setData((d) => {
    const exists = d.clients.some((c) => c.id === client.id);
    const next = { ...client, updatedAt: nowIso() };
    return { ...d, clients: exists ? d.clients.map((c) => (c.id === client.id ? next : c)) : [...d.clients, next] };
  });
  queuePut('clients', client.id);
  schedule();
}

export function newClient(name = ''): Client {
  const now = nowIso();
  return {
    id: newId('cl'),
    name,
    contact: '',
    email: '',
    address: '',
    taxId: '',
    language: config.defaults.language,
    currency: activeBusiness(get().data).currency,
    createdAt: now,
    updatedAt: now
  };
}

export function deleteClient(id: string) {
  const affected = get().data.docs.filter((x) => x.clientId === id).map((x) => x.id);
  setData((d) => ({
    ...d,
    clients: d.clients.filter((c) => c.id !== id),
    docs: d.docs.map((x) => (x.clientId === id ? { ...x, clientId: null } : x))
  }));
  queueDelete('clients', id);
  for (const docId of affected) queuePut('docs', docId);
  schedule(0);
}

export function upsertService(service: Service) {
  setData((d) => {
    const exists = d.services.some((s) => s.id === service.id);
    const next = { ...service, updatedAt: nowIso() };
    return { ...d, services: exists ? d.services.map((s) => (s.id === service.id ? next : s)) : [...d.services, next] };
  });
  queuePut('services', service.id);
  schedule();
}

export function newService(): Service {
  const now = nowIso();
  return { id: newId('svc'), name: '', unit: '', rate: '', createdAt: now, updatedAt: now };
}

export function deleteService(id: string) {
  setData((d) => ({ ...d, services: d.services.filter((s) => s.id !== id) }));
  queueDelete('services', id);
  schedule(0);
}

// ─── Backup ─────────────────────────────────────────────────────────────────

export async function importDataset(incoming: Dataset, mode: ImportMode) {
  const next = applyImport(get().data, incoming, mode);
  if (get().load === 'ready') await writeDataset(next);
  pendingPuts.clear();
  pendingDeletes.clear();
  pendingSettings = false;
  useStore.setState({ data: next, save: 'saved', savedAt: Date.now() });
}
