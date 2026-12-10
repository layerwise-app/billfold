/**
 * Pure helpers for keeping several open tabs consistent. Each tab remembers
 * the last stored copy of every record it has (its baseline). When it writes,
 * only the fields it changed since then replace the stored record, so an edit
 * made in another tab to a different field survives.
 */
import type { Settings } from '~/lib/types';

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** The fields of `local` that differ from `base`. */
export function changedFields<T extends object>(local: T, base: T): Partial<T> {
  const out: Partial<T> = {};
  const keys = new Set([...Object.keys(local), ...Object.keys(base)]) as Set<keyof T>;
  for (const k of keys) if (!same(local[k], base[k])) out[k] = local[k];
  return out;
}

/**
 * The record to store: the stored copy with this tab's changes on top. With
 * no baseline (a record this tab created) or nothing stored, the local copy.
 */
export function mergeRecord<T extends object>(stored: T | undefined, base: T | undefined, local: T): T {
  if (!stored || !base || same(stored, base)) return local;
  return { ...stored, ...changedFields(local, base) };
}

/** Counters only go up: the higher value of each. */
export function maxCounters(...sets: (Record<string, number> | undefined)[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const set of sets) {
    if (!set) continue;
    for (const [k, v] of Object.entries(set)) if (typeof v === 'number' && v > (out[k] ?? 0)) out[k] = v;
  }
  return out;
}

/**
 * Settings to store. The open document and business belong to the tab that
 * writes; counters take the highest of both; dismissing the sample sticks.
 */
export function mergeSettings(stored: Settings | undefined, local: Settings): Settings {
  if (!stored) return local;
  return {
    ...local,
    counters: maxCounters(stored.counters, local.counters),
    sampleDismissed: !!(stored.sampleDismissed || local.sampleDismissed) || undefined
  };
}

/** Every record by id, `b` replacing `a`. */
export function unionById<T extends { id: string }>(a: T[], b: T[]): T[] {
  const map = new Map(a.map((r) => [r.id, r]));
  for (const r of b) map.set(r.id, r);
  return [...map.values()];
}
