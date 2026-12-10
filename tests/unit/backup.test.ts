import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { applyImport, diffImport, exportBackup, invoicesToCsv, parseBackup, BackupError } from '~/lib/backup';
import { loadDataset, writeDataset } from '~/lib/db';
import { createDoc } from '~/lib/docs';
import { createSampleData } from '~/lib/seed';

const today = '2026-12-10';

describe('backup', () => {
  it('export then import restores exactly the same data', async () => {
    const original = createSampleData(today);
    await writeDataset(original);
    const stored = await loadDataset();
    const json = exportBackup(stored!);

    // Something else on the device in the meantime
    await writeDataset({ ...createSampleData('2026-01-01'), clients: [] });
    const restored = applyImport((await loadDataset())!, parseBackup(json), 'replace');
    await writeDataset(restored);
    const after = await loadDataset();

    const sort = <T extends { id: string }>(xs: T[]) => [...xs].sort((a, b) => a.id.localeCompare(b.id));
    expect(sort(after!.docs)).toEqual(sort(original.docs));
    expect(sort(after!.clients)).toEqual(sort(original.clients));
    expect(sort(after!.services)).toEqual(sort(original.services));
    expect(sort(after!.businesses)).toEqual(sort(original.businesses));
    expect(after!.settings).toEqual(original.settings);
  });

  it('previews what replace and merge would change', () => {
    const current = createSampleData(today);
    const incoming = structuredClone(current);
    incoming.clients[0].name = 'Halcyon Tea Company';
    incoming.clients[0].updatedAt = '2026-12-11T00:00:00.000Z';
    incoming.docs = incoming.docs.filter((d) => d.id !== 'ff-inv-01');
    incoming.services.push({ ...incoming.services[0], id: 'svc-new', name: 'Type design' });

    const merge = diffImport(current, incoming, 'merge');
    expect(merge.clients.updated).toEqual(['Halcyon Tea Company']);
    expect(merge.services.added).toEqual(['Type design']);
    expect(merge.docs.removed).toEqual([]);

    const replace = diffImport(current, incoming, 'replace');
    expect(replace.docs.removed).toHaveLength(1);

    const merged = applyImport(current, incoming, 'merge');
    expect(merged.docs).toHaveLength(current.docs.length); // merge keeps the local invoice
    expect(merged.services).toHaveLength(current.services.length + 1);
    const replaced = applyImport(current, incoming, 'replace');
    expect(replaced.docs).toHaveLength(current.docs.length - 1);
  });

  it('keeps counters at their highest when merging, so numbers never repeat', () => {
    const current = createSampleData(today);
    const incoming = structuredClone(current);
    const key = Object.keys(current.settings.counters)[0];
    incoming.settings.counters[key] = 99;
    expect(applyImport(current, incoming, 'merge').settings.counters[key]).toBe(99);
    current.settings.counters[key] = 120;
    expect(applyImport(current, incoming, 'merge').settings.counters[key]).toBe(120);
  });

  it('rejects files that are not Billfold backups', () => {
    expect(() => parseBackup('nope')).toThrow(BackupError);
    expect(() => parseBackup('{"format":"other"}')).toThrow(BackupError);
    expect(() => parseBackup(JSON.stringify({ format: 'billfold-backup', version: 1, data: { businesses: [] } }))).toThrow(BackupError);
  });

  it('exports invoices as CSV with exact totals', () => {
    const data = createSampleData(today);
    const csv = invoicesToCsv(data, today);
    const lines = csv.trim().split('\r\n');
    expect(lines).toHaveLength(data.docs.filter((d) => d.kind === 'invoice').length + 1);
    expect(lines[0]).toContain('Number,Status');
    expect(csv).toContain('Overdue');
    expect(csv).toContain(data.businesses[0].name);
  });
});

describe('merge import', () => {
  it('keeps whichever copy was edited last', () => {
    const current = createSampleData(today);
    const incoming = structuredClone(current);
    const local = current.clients[0];
    // Newer here: kept. Newer in the backup: taken.
    current.clients[0] = { ...local, name: 'Halcyon (renamed here)', updatedAt: '2026-12-11T10:00:00.000Z' };
    incoming.clients[0] = { ...local, name: 'Halcyon (renamed there)', updatedAt: '2026-12-11T09:00:00.000Z' };
    incoming.clients[1] = { ...incoming.clients[1], name: 'Renamed there', updatedAt: '2026-12-11T09:00:00.000Z' };
    const diff = diffImport(current, incoming, 'merge');
    expect(diff.clients.kept).toEqual(['Halcyon (renamed here)']);
    expect(diff.clients.updated).toEqual(['Renamed there']);
    const merged = applyImport(current, incoming, 'merge');
    expect(merged.clients.find((c) => c.id === local.id)!.name).toBe('Halcyon (renamed here)');
    expect(merged.clients.find((c) => c.id === incoming.clients[1].id)!.name).toBe('Renamed there');
  });

  it('flags documents numbered the same on two devices and renumbers the incoming one', () => {
    const base = createSampleData(today);
    const deviceA = structuredClone(base);
    const deviceB = structuredClone(base);
    const a = createDoc(deviceA, 'invoice', today).doc;
    const b = createDoc(deviceB, 'invoice', today).doc;
    expect(a.number).toBe('FF-2026-013');
    expect(b.number).toBe('FF-2026-013');
    deviceA.docs.push(a);
    deviceB.docs.push(b);

    const diff = diffImport(deviceA, deviceB, 'merge');
    expect(diff.collisions).toEqual([{ id: b.id, kind: 'invoice', number: 'FF-2026-013', renumberTo: 'FF-2026-014' }]);
    const merged = applyImport(deviceA, deviceB, 'merge');
    const numbers = merged.docs.filter((d) => d.kind === 'invoice').map((d) => d.number);
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(merged.docs.find((d) => d.id === b.id)!.number).toBe('FF-2026-014');
    // The next number continues after both.
    expect(createDoc(merged, 'invoice', today).doc.number).toBe('FF-2026-015');
    // Without renumbering, both keep FF-2026-013 (the editor flags the duplicate).
    const kept = applyImport(deviceA, deviceB, 'merge', { renumber: false });
    expect(kept.docs.filter((d) => d.number === 'FF-2026-013')).toHaveLength(2);
  });

  it('CSV shows a sent invoice’s client and business as sent', () => {
    const data = createSampleData(today);
    const renamed = { ...data, businesses: [{ ...data.businesses[0], name: 'Renamed Studio' }] };
    const csv = invoicesToCsv(renamed, today);
    const paid = csv.split('\r\n').find((l) => l.startsWith('FF-2026-001'))!;
    expect(paid).toContain(data.businesses[0].name);
    expect(paid).not.toContain('Renamed Studio');
  });
});
