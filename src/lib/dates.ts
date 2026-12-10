import type { ISODate, TermsId } from '~/lib/types';

/** Today's date on this device, as YYYY-MM-DD. */
export function todayISO(now = new Date()): ISODate {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function addDays(iso: ISODate, days: number): ISODate {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function addMonths(iso: ISODate, months: number): ISODate {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

/** Whole days from a to b (b − a). */
export function daysBetween(a: ISODate, b: ISODate): number {
  return Math.round(
    (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000
  );
}

export const TERMS: { id: TermsId; days: number | null; label: string }[] = [
  { id: 'receipt', days: 0, label: 'Due on receipt' },
  { id: 'net7', days: 7, label: 'Net 7' },
  { id: 'net15', days: 15, label: 'Net 15' },
  { id: 'net30', days: 30, label: 'Net 30' },
  { id: 'net60', days: 60, label: 'Net 60' },
  { id: 'date', days: null, label: 'On a date' }
];

/** The due date for terms; "date" keeps the chosen date. */
export function dueDateFor(issue: ISODate, terms: TermsId, current: ISODate): ISODate {
  const t = TERMS.find((x) => x.id === terms);
  if (!t || t.days === null) return current && current >= issue ? current : issue;
  return addDays(issue, t.days);
}

const dateFormatters = new Map<string, Intl.DateTimeFormat>();

/** A date for people, like "January 9, 2027", in the given locale. */
export function formatDate(
  iso: ISODate,
  locale = 'en-US',
  style: 'long' | 'medium' | 'short' | 'numeric' = 'long'
): string {
  if (!isISODate(iso)) return '';
  const key = `${locale}|${style}`;
  let f = dateFormatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, {
      timeZone: 'UTC',
      ...(style === 'short'
        ? { month: 'short', day: 'numeric' }
        : style === 'numeric'
          ? { year: 'numeric', month: '2-digit', day: '2-digit' }
        : { year: 'numeric', month: style === 'long' ? 'long' : 'short', day: 'numeric' })
    });
    dateFormatters.set(key, f);
  }
  return f.format(new Date(`${iso}T00:00:00Z`)).replace(/[\u00a0\u202f]/g, ' ');
}
