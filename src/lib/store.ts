/**
 * App state. The whole dataset lives in memory and every change is written
 * through to IndexedDB (debounced while typing; Cmd/Ctrl-S, leaving a field,
 * and hiding or leaving the page write at once). The server renders the
 * sample data, so the first paint is the real editor.
 *
 * Several tabs can be open. Each tab tells the others what it stored over a
 * BroadcastChannel, writes merge field by field with what is stored, and new
 * numbers are taken in one IndexedDB transaction (see db.ts and sync.ts).
 */
import { useEffect, useSyncExternalStore } from 'react';
import { createStore } from 'zustand/vanilla';
import { config } from '~/billfold.config';
import { applyImport, type ImportMode, type ImportOptions } from '~/lib/backup';
import { computeTotals } from '~/lib/calc';
import {
  applyWrites,
  loadDataset,
  numberingTransaction,
  writeDataset,
  writeNow,
  type AnyRecord,
  type Collection,
  type Write,
  type Written
} from '~/lib/db';
import {
  bumpCountersForDoc,
  convertEstimate as convertEstimatePure,
  createDoc as createDocPure,
  duplicateDoc as duplicateDocPure,
  freshDataset,
  newId
} from '~/lib/docs';
import { todayISO } from '~/lib/dates';
import { archiveLogo, normalizeDataset, syncFrozen } from '~/lib/parties';
import { setReturningCookie } from '~/lib/returning';
import { blankBusiness, createSampleData, SAMPLE_BUSINESS_ID } from '~/lib/seed';
import { maxCounters, mergeRecord } from '~/lib/sync';
import type { Business, Client, Dataset, Doc, DocKind, ISODate, Payment, Service, Settings } from '~/lib/types';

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

const keyOf = (store: Collection, id: string) => `${store}:${id}`;

/** The last stored copy of each record this tab knows about. */
const baseline = new Map<string, AnyRecord>();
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
  pendingDeletes.delete(keyOf(store, id));
  pendingPuts.set(keyOf(store, id), { store, id });
}
function queueDelete(store: Collection, id: string) {
  pendingPuts.delete(keyOf(store, id));
  pendingDeletes.set(keyOf(store, id), { store, id });
}

function findRecord(data: Dataset, store: Collection, id: string): AnyRecord | undefined {
  return (data[store] as AnyRecord[]).find((r) => r.id === id);
}

/** Takes everything pending, with each record's current value and baseline. */
function takePending(): Write | null {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!pendingPuts.size && !pendingDeletes.size && !pendingSettings) return null;
  const data = get().data;
  const puts: Write['puts'] = [];
  for (const { store, id } of pendingPuts.values()) {
    const value = findRecord(data, store, id);
    if (value) puts.push({ store, value, base: baseline.get(keyOf(store, id)) });
  }
  const w: Write = { puts, deletes: [...pendingDeletes.values()], settings: pendingSettings ? data.settings : undefined };
  pendingPuts.clear();
  pendingDeletes.clear();
  pendingSettings = false;
  return w;
}

/** Puts pending changes back, after a failed write. */
function requeue(w: Write) {
  for (const p of w.puts) if (!pendingDeletes.has(keyOf(p.store, p.value.id))) queuePut(p.store, p.value.id);
  for (const d of w.deletes) if (!pendingPuts.has(keyOf(d.store, d.id))) queueDelete(d.store, d.id);
  if (w.settings) pendingSettings = true;
}

/**
 * Takes what was stored as the new baseline. Where the stored copy picked up
 * another tab's fields, adopts them, keeping anything edited here since.
 */
function adoptStored(written: Written, sent?: Write) {
  const sentById = new Map(sent?.puts.map((p) => [keyOf(p.store, p.value.id), p.value]));
  let data = get().data;
  let changed = false;
  for (const { store, value } of written.puts) {
    const key = keyOf(store, value.id);
    const local = findRecord(data, store, value.id);
    const base = sentById.get(key) ?? baseline.get(key);
    baseline.set(key, value);
    const next = local ? mergeRecord(value, base, local) : value;
    if (next !== local) {
      data = { ...data, [store]: local ? (data[store] as AnyRecord[]).map((r) => (r.id === value.id ? next : r)) : [...data[store], next] };
      changed = true;
    }
  }
  for (const { store, id } of written.deletes) {
    const key = keyOf(store, id);
    baseline.delete(key);
    pendingPuts.delete(key);
    pendingDeletes.delete(key);
    if (findRecord(data, store, id)) {
      data = { ...data, [store]: (data[store] as AnyRecord[]).filter((r) => r.id !== id) };
      // Another tab deleted the open document: move to one that exists.
      if (store === 'docs' && data.settings.currentDocId === id) {
        const next = fallbackDoc(data);
        const businessId = data.docs.find((d) => d.id === next)?.businessId ?? data.settings.activeBusinessId;
        data = { ...data, settings: { ...data.settings, currentDocId: next, activeBusinessId: businessId } };
      }
      changed = true;
    }
  }
  if (written.settings) {
    const counters = maxCounters(data.settings.counters, written.settings.counters);
    const sampleDismissed = data.settings.sampleDismissed || written.settings.sampleDismissed;
    if (JSON.stringify(counters) !== JSON.stringify(data.settings.counters) || sampleDismissed !== data.settings.sampleDismissed) {
      data = { ...data, settings: { ...data.settings, counters, sampleDismissed } };
      changed = true;
    }
  }
  if (changed) useStore.setState({ data });
}

// ─── Other tabs ─────────────────────────────────────────────────────────────

type Message = { type: 'stored'; written: Written } | { type: 'reload' };

let channel: BroadcastChannel | null = null;

function tell(message: Message) {
  try {
    channel?.postMessage(message);
  } catch (error) {
    console.error(error);
  }
}

function onMessage(message: Message) {
  if (get().load !== 'ready') return;
  if (message.type === 'stored') adoptStored(message.written);
  else void reloadFromStorage();
}

/** Another tab replaced everything (start fresh, import): read it again. */
async function reloadFromStorage() {
  const stored = await loadDataset();
  if (!stored) return;
  pendingPuts.clear();
  pendingDeletes.clear();
  pendingSettings = false;
  if (timer) clearTimeout(timer);
  timer = null;
  setBaseline(stored);
  const keep = get().data.settings;
  const data = normalizeDataset(stored);
  // Keep this tab's document if it still exists; otherwise open the stored
  // one (after "Start fresh", its single draft), never start another.
  const activeBusinessId = data.businesses.some((b) => b.id === keep.activeBusinessId) ? keep.activeBusinessId : data.settings.activeBusinessId;
  const next = { ...data, settings: { ...data.settings, activeBusinessId } };
  const currentDocId = [keep.currentDocId, data.settings.currentDocId].find((id) => data.docs.some((d) => d.id === id)) ?? fallbackDoc(next);
  const doc = data.docs.find((d) => d.id === currentDocId);
  useStore.setState({
    data: { ...next, settings: { ...next.settings, currentDocId, activeBusinessId: doc?.businessId ?? activeBusinessId } },
    save: 'saved'
  });
}

/** The most recently edited document, preferring the active business; null if there are none. */
function fallbackDoc(data: Dataset): string | null {
  const byLatest = (a: Doc, b: Doc) => (a.updatedAt < b.updatedAt ? 1 : -1);
  const here = data.docs.filter((d) => d.businessId === data.settings.activeBusinessId).sort(byLatest)[0];
  return (here ?? [...data.docs].sort(byLatest)[0])?.id ?? null;
}

function setBaseline(data: Dataset) {
  baseline.clear();
  for (const store of ['businesses', 'clients', 'services', 'docs'] as const) {
    for (const r of data[store]) baseline.set(keyOf(store, r.id), r);
  }
}

// ─── Flushing ───────────────────────────────────────────────────────────────

let flushing: Promise<void> | null = null;

/** Writes everything pending now. */
export async function flush(): Promise<void> {
  if (get().load !== 'ready') return;
  if (flushing) await flushing;
  const w = takePending();
  if (!w) {
    if (get().save === 'pending') useStore.setState({ save: 'saved', savedAt: Date.now() });
    return;
  }
  const run = (async () => {
    try {
      const written = await applyWrites(w);
      adoptStored(written, w);
      tell({ type: 'stored', written });
      rememberVisit();
      useStore.setState({ save: pendingPuts.size || pendingDeletes.size || pendingSettings ? 'pending' : 'saved', savedAt: Date.now() });
    } catch (error) {
      console.error(error);
      requeue(w);
      useStore.setState({ save: 'error' });
    }
  })();
  flushing = run;
  await run;
  if (flushing === run) flushing = null;
}

/**
 * Writes pending changes before the page is hidden or unloaded. The
 * IndexedDB transaction starts and is committed before this returns.
 */
export function flushNow() {
  if (get().load !== 'ready') return;
  const w = takePending();
  if (!w) return;
  const written: Written = { puts: w.puts.map(({ store, value }) => ({ store, value })), deletes: w.deletes, settings: w.settings };
  if (!writeNow(written)) {
    requeue(w);
    void flush();
    return;
  }
  for (const p of written.puts) baseline.set(keyOf(p.store, p.value.id), p.value);
  tell({ type: 'stored', written });
  useStore.setState({ save: 'saved', savedAt: Date.now() });
}

function setData(fn: (d: Dataset) => Dataset) {
  useStore.setState((s) => ({ data: fn(s.data) }));
}

/** Tells the server this browser has its own data (see returning.ts). */
function rememberVisit() {
  if (get().load !== 'ready') return;
  const data = get().data;
  const doc = data.docs.find((d) => d.id === data.settings.currentDocId);
  const business = activeBusiness(data);
  setReturningCookie({ paper: doc?.paper ?? business.paper, banner: showsSampleBanner(data), accent: business.accent });
}

// ─── Loading ────────────────────────────────────────────────────────────────

let started = false;
let settle: () => void = () => {};
/** Resolves when stored data has loaded (or storage turned out unavailable). */
const settled = new Promise<void>((resolve) => (settle = resolve));

/** Fills fields added since records were stored, and stores the result. */
async function storeNormalized(raw: Dataset, normalized: Dataset) {
  const puts: Write['puts'] = [];
  for (const store of ['businesses', 'clients', 'services', 'docs'] as const) {
    const before = new Map<string, AnyRecord>(raw[store].map((r) => [r.id, r]));
    for (const r of normalized[store] as AnyRecord[]) {
      const base = before.get(r.id);
      if (!base || JSON.stringify(base) !== JSON.stringify(r)) puts.push({ store, value: r, base });
    }
  }
  if (!puts.length) return;
  const written = await applyWrites({ puts, deletes: [] });
  adoptStored(written, { puts, deletes: [] });
}

export function useLoadStore() {
  useEffect(() => {
    if (started) return;
    started = true;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('billfold');
      channel.onmessage = (e: MessageEvent<Message>) => onMessage(e.data);
    }
    void (async () => {
      try {
        let raw = await loadDataset();
        if (!raw) {
          raw = createSampleData(todayISO());
          await writeDataset(raw);
        }
        setBaseline(raw);
        const data = normalizeDataset(raw);
        useStore.setState({ data, load: 'ready', save: 'saved', today: todayISO() });
        await storeNormalized(raw, data);
        rememberVisit();
      } catch (error) {
        console.error(error);
        useStore.setState({
          load: 'unavailable',
          today: todayISO(),
          storageMessage:
            'This browser isn’t letting Billfold save on this device (private browsing can block storage). You can keep working, but changes will be lost when you close the tab.'
        });
      } finally {
        settle();
      }
    })();
    window.addEventListener('pagehide', flushNow);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushNow();
    });
    // Leaving a field writes at once rather than after the typing pause.
    document.addEventListener('focusout', () => {
      if (pendingPuts.size || pendingDeletes.size || pendingSettings) schedule(0);
    });
    // The next visit's skeleton follows the open document's paper, the
    // banner, and the accent (the cookie is rewritten only when they change).
    useStore.subscribe(rememberVisit);
  }, []);
}

// ─── Selectors ──────────────────────────────────────────────────────────────

export function activeBusiness(d: Dataset): Business {
  return d.businesses.find((b) => b.id === d.settings.activeBusinessId) ?? d.businesses[0];
}

export const useData = () => useStore((s) => s.data);
export const useActiveBusiness = () => useStore((s) => activeBusiness(s.data));

/** The sample is still here and the visitor hasn't chosen to keep it. */
export function showsSampleBanner(d: Dataset): boolean {
  return !d.settings.sampleDismissed && d.businesses.some((b) => b.id === SAMPLE_BUSINESS_ID);
}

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

interface Taken {
  docs: Doc[];
  counters: Record<string, number>;
  business?: Business;
  open: Doc;
}

/**
 * Takes a new number and stores the documents `make` returns, atomically
 * across tabs: the numbering sees every document stored by any tab, and the
 * highest counters from storage and memory.
 */
async function takeNumbered(make: (data: Dataset) => Taken | null): Promise<Doc | null> {
  await settled;
  let out: Taken | null;
  if (get().load === 'ready') {
    out = await numberingTransaction(({ docs, settings }) => {
      const mem = get().data;
      const view: Dataset = {
        ...mem,
        docs: [...mem.docs, ...docs],
        settings: { ...mem.settings, counters: maxCounters(settings?.counters, mem.settings.counters) }
      };
      const made = make(view);
      if (!made) return { docs: [], counters: view.settings.counters, none: true as const };
      const stored = new Map(docs.map((d) => [d.id, d]));
      const merged = made.docs.map((d) => mergeRecord<Doc>(stored.get(d.id), baseline.get(keyOf('docs', d.id)) as Doc | undefined, d));
      return { ...made, docs: merged };
    }).then((r): Taken | null => ('none' in r ? null : r));
    if (out) {
      const counters = out.counters;
      adoptStored({ puts: out.docs.map((value) => ({ store: 'docs' as const, value })), deletes: [] });
      tell({ type: 'stored', written: { puts: out.docs.map((value) => ({ store: 'docs' as const, value })), deletes: [], settings: { ...get().data.settings, counters } } });
      setData((d) => ({ ...d, settings: { ...d.settings, counters: maxCounters(d.settings.counters, counters) } }));
    }
  } else {
    out = make(get().data);
    if (out) {
      const made = out;
      setData((d) => {
        const ids = new Set(made.docs.map((x) => x.id));
        return { ...d, docs: [...d.docs.filter((x) => !ids.has(x.id)), ...made.docs], settings: { ...d.settings, counters: made.counters } };
      });
    }
  }
  if (!out) return null;
  const open = out.docs.find((d) => d.id === out.open.id) ?? out.open;
  if (out.business) {
    const business = out.business;
    setData((d) => ({ ...d, businesses: d.businesses.map((b) => (b.id === business.id ? business : b)) }));
    queuePut('businesses', business.id);
  }
  setData((d) => ({ ...d, settings: { ...d.settings, currentDocId: open.id, activeBusinessId: open.businessId } }));
  pendingSettings = true;
  schedule(0);
  return open;
}

export function createDoc(kind: DocKind, clientId?: string | null): Promise<Doc> {
  return takeNumbered((data) => {
    const { doc, counters } = createDocPure(data, kind, todayISO(), { clientId });
    return { docs: [doc], counters, open: doc };
  }) as Promise<Doc>;
}

let firstDoc: Promise<Doc> | null = null;
/** Starts a first document once, however many times it's asked for at once. */
export function createFirstDoc(): Promise<Doc> {
  firstDoc ??= createDoc('invoice').finally(() => (firstDoc = null));
  return firstDoc;
}

export function updateDoc(id: string, fn: (doc: Doc) => Doc) {
  let grown: Business | undefined;
  setData((d) => ({
    ...d,
    docs: d.docs.map((doc) => {
      if (doc.id !== id) return doc;
      const next = { ...fn(doc), updatedAt: nowIso() };
      if (next.status === doc.status && next.frozen === doc.frozen) return next;
      // Leaving draft keeps a copy of who it's from and to; back to draft follows live details.
      const business = d.businesses.find((b) => b.id === next.businessId);
      const client = next.clientId ? d.clients.find((c) => c.id === next.clientId) ?? null : null;
      const r = syncFrozen(next, business, client);
      grown = r.business;
      return r.doc;
    })
  }));
  if (grown) {
    const b = grown;
    setData((d) => ({ ...d, businesses: d.businesses.map((x) => (x.id === b.id ? b : x)) }));
    queuePut('businesses', b.id);
  }
  queuePut('docs', id);
  schedule();
}

/** Replaces a sent document's copy of the business and client with their current details. */
export function refreshFrozen(id: string) {
  updateDoc(id, (doc) => {
    const d = get().data;
    const business = d.businesses.find((b) => b.id === doc.businessId);
    const client = doc.clientId ? d.clients.find((c) => c.id === doc.clientId) ?? null : null;
    // syncFrozen freezes a document without a copy; updateDoc stores a grown logo archive.
    return syncFrozen({ ...doc, frozen: null }, business, client).doc;
  });
  const d = get().data;
  const doc = d.docs.find((x) => x.id === id);
  const business = doc && d.businesses.find((b) => b.id === doc.businessId);
  if (business) {
    const archived = archiveLogo(business);
    if (archived !== business) updateBusiness(business.id, { logoArchive: archived.logoArchive });
  }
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

export function duplicateDoc(id: string): Promise<Doc | null> {
  return takeNumbered((data) => {
    const source = data.docs.find((d) => d.id === id);
    if (!source) return null;
    const { doc, counters } = duplicateDocPure(data, source, todayISO());
    return { docs: [doc], counters, open: doc };
  });
}

export async function convertEstimate(id: string): Promise<Doc | null> {
  const est = get().data.docs.find((d) => d.id === id);
  if (!est || est.kind !== 'estimate') return null;
  if (est.convertedInvoiceId && get().data.docs.some((d) => d.id === est.convertedInvoiceId)) {
    openDoc(est.convertedInvoiceId);
    return get().data.docs.find((d) => d.id === est.convertedInvoiceId) ?? null;
  }
  return takeNumbered((data) => {
    const current = get().data.docs.find((d) => d.id === id);
    if (!current) return null;
    const r = convertEstimatePure(data, current, todayISO());
    return { docs: r.created ? [r.estimate, r.invoice] : [], counters: r.counters, business: r.business, open: r.invoice };
  });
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
    if (status === 'paid' || status === 'partial') {
      const t = computeTotals({ ...doc, payments });
      status = !payments.length ? 'sent' : t.balance <= 0 ? 'paid' : 'partial';
    }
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
    taxIdLabel: 'Tax ID',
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

// ─── Replacing everything ───────────────────────────────────────────────────

async function replaceAll(next: Dataset) {
  await settled;
  if (timer) clearTimeout(timer);
  timer = null;
  pendingPuts.clear();
  pendingDeletes.clear();
  pendingSettings = false;
  if (flushing) await flushing;
  if (get().load === 'ready') {
    await writeDataset(next);
    setBaseline(next);
    tell({ type: 'reload' });
  }
  useStore.setState({ data: next, save: 'saved', savedAt: Date.now() });
}

export async function importDataset(incoming: Dataset, mode: ImportMode, options?: ImportOptions) {
  await replaceAll(normalizeDataset(applyImport(get().data, normalizeDataset(incoming), mode, options)));
}

/** Replaces the sample (or anything else) with one empty business, numbering from 001. */
export async function startFresh() {
  await replaceAll(freshDataset(todayISO(), nowIso()));
}

/** Keeps the sample and hides the first-run banner, in every tab. */
export function keepSample() {
  setData((d) => ({ ...d, settings: { ...d.settings, sampleDismissed: true } }));
  pendingSettings = true;
  schedule(0);
}

export type { Settings };
