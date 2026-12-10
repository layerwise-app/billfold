/**
 * Document numbers follow a pattern per business and kind, like
 * "FF-{YYYY}-{###}". Tokens:
 *
 *   {YYYY} 4-digit year   {YY} 2-digit year   {MM} month
 *   {#}, {###}, … the sequence, zero-padded to the number of #
 *
 * The sequence restarts for each distinct date scope (so "{YYYY}" restarts
 * every year), is never reused (counters only go up), and skips any number
 * that already exists.
 */
import type { DocKind, ISODate } from '~/lib/types';

const SEQ = /\{(#+)\}/;

export function normalizePattern(pattern: string): string {
  const p = pattern.trim() || '{###}';
  return SEQ.test(p) ? p : `${p}{###}`;
}

function applyDate(pattern: string, date: ISODate): string {
  const [y, m] = date.split('-');
  return pattern
    .replaceAll('{YYYY}', y)
    .replaceAll('{YY}', y.slice(2))
    .replaceAll('{MM}', m);
}

/** The pattern with date tokens filled in; numbers in the same scope share a counter. */
export function numberScope(pattern: string, date: ISODate): string {
  return applyDate(normalizePattern(pattern), date);
}

export function formatDocNumber(pattern: string, date: ISODate, seq: number): string {
  return numberScope(pattern, date).replace(SEQ, (_, hashes: string) =>
    String(seq).padStart(hashes.length, '0')
  );
}

export function counterKey(businessId: string, kind: DocKind, scope: string): string {
  return `${businessId}:${kind}:${scope}`;
}

export interface NextNumber {
  number: string;
  key: string;
  seq: number;
}

/**
 * The next free number. Pass the counters and every existing number for this
 * business and kind; the caller stores `seq` under `key` when it uses it.
 */
export function nextDocNumber(opts: {
  businessId: string;
  kind: DocKind;
  pattern: string;
  date: ISODate;
  counters: Record<string, number>;
  existing: Iterable<string>;
}): NextNumber {
  const scope = numberScope(opts.pattern, opts.date);
  const key = counterKey(opts.businessId, opts.kind, scope);
  const taken = new Set([...opts.existing].map((n) => n.trim().toLowerCase()));
  let seq = (opts.counters[key] ?? 0) + 1;
  let number = formatDocNumber(opts.pattern, opts.date, seq);
  while (taken.has(number.toLowerCase())) {
    seq += 1;
    number = formatDocNumber(opts.pattern, opts.date, seq);
  }
  return { number, key, seq };
}

/** Whether a hand-edited number collides with another document's. */
export function isDuplicateNumber(
  number: string,
  docId: string,
  docs: { id: string; number: string; businessId: string; kind: DocKind }[],
  businessId: string,
  kind: DocKind
): boolean {
  const n = number.trim().toLowerCase();
  if (!n) return false;
  return docs.some(
    (d) =>
      d.id !== docId &&
      d.businessId === businessId &&
      d.kind === kind &&
      d.number.trim().toLowerCase() === n
  );
}

/**
 * After a number is typed by hand or imported, moves the counter past it if
 * it fits the pattern, so the next generated number never collides.
 */
export function bumpCounterFor(
  number: string,
  pattern: string,
  date: ISODate,
  counters: Record<string, number>,
  businessId: string,
  kind: DocKind
): Record<string, number> {
  const scope = numberScope(pattern, date);
  const [before, after] = scope.split(SEQ).filter((_, i) => i !== 1);
  if (!number.startsWith(before) || !number.endsWith(after ?? '')) return counters;
  const middle = number.slice(before.length, number.length - (after?.length ?? 0));
  if (!/^\d+$/.test(middle)) return counters;
  const seq = Number(middle);
  const key = counterKey(businessId, kind, scope);
  if ((counters[key] ?? 0) >= seq) return counters;
  return { ...counters, [key]: seq };
}
