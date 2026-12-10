import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { applyWrites, loadDataset, numberingTransaction, writeDataset } from '~/lib/db';
import { createDoc } from '~/lib/docs';
import { createSampleData } from '~/lib/seed';
import { changedFields, maxCounters, mergeRecord, mergeSettings } from '~/lib/sync';
import type { Dataset } from '~/lib/types';

const today = '2026-12-10';

/** What a tab does to take a number: its (possibly stale) memory plus what is stored. */
function takeFrom(memory: Dataset) {
  return numberingTransaction(({ docs, settings }) => {
    const view: Dataset = {
      ...memory,
      docs: [...memory.docs, ...docs],
      settings: { ...memory.settings, counters: maxCounters(settings?.counters, memory.settings.counters) }
    };
    const { doc, counters } = createDoc(view, 'invoice', today);
    return { docs: [doc], counters, doc };
  });
}

describe('several tabs', () => {
  it('never give two tabs the same number, even from the same stale copy', async () => {
    const data = createSampleData(today);
    await writeDataset(data);
    // Tabs A and B both loaded the same data, then both press N at once.
    const tabA = structuredClone(data);
    const tabB = structuredClone(data);
    const [a, b] = await Promise.all([takeFrom(tabA), takeFrom(tabB)]);
    expect(a.doc.number).toBe('FF-2026-013');
    expect(b.doc.number).toBe('FF-2026-014');
    const stored = (await loadDataset())!;
    expect(stored.docs.filter((d) => d.number === 'FF-2026-013')).toHaveLength(1);
    expect(stored.docs.filter((d) => d.number === 'FF-2026-014')).toHaveLength(1);
    // A third tab that never heard of either still continues after them.
    const c = await takeFrom(structuredClone(data));
    expect(c.doc.number).toBe('FF-2026-015');
  });

  it('keep another tab’s edit to a field this tab didn’t change', async () => {
    const data = createSampleData(today);
    await writeDataset(data);
    const base = data.businesses[0];
    // Tab A renames the business.
    await applyWrites({ puts: [{ store: 'businesses', value: { ...base, name: 'Fern Studio' }, base }], deletes: [] });
    // Tab B, still holding the old copy, changes the email.
    const written = await applyWrites({
      puts: [{ store: 'businesses', value: { ...base, email: 'new@fern.example' }, base }],
      deletes: []
    });
    const stored = (await loadDataset())!.businesses[0];
    expect(stored.name).toBe('Fern Studio');
    expect(stored.email).toBe('new@fern.example');
    expect(written.puts[0].value).toEqual(stored);
  });

  it('merge settings: counters only go up; the open document is the writer’s', () => {
    const stored = { activeBusinessId: 'a', currentDocId: 'x', counters: { k: 14, j: 2 } };
    const local = { activeBusinessId: 'a', currentDocId: 'y', counters: { k: 13, m: 1 } };
    expect(mergeSettings(stored, local)).toMatchObject({ currentDocId: 'y', counters: { k: 14, j: 2, m: 1 } });
  });

  it('merge records field by field', () => {
    const base = { id: '1', a: 1, b: [1], c: 'x' };
    expect(changedFields({ ...base, b: [1, 2] }, base)).toEqual({ b: [1, 2] });
    expect(mergeRecord({ ...base, a: 2 }, base, { ...base, c: 'y' })).toEqual({ id: '1', a: 2, b: [1], c: 'y' });
    expect(mergeRecord(undefined, undefined, base)).toBe(base);
    expect(mergeRecord(base, base, { ...base, a: 3 })).toEqual({ ...base, a: 3 });
  });
});
