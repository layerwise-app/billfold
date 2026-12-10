/**
 * Money is stored as integer minor units (cents, or whole yen for JPY).
 * Anything that can produce a fraction of a minor unit (quantity × rate,
 * percentages, taxes) is computed exactly with BigInt and rounded once with
 * banker's rounding (half to even) to the currency's minor unit.
 */
import { currencyDecimals } from '~/billfold.config';

export interface Decimal {
  /** Value = n / 10^scale. */
  n: bigint;
  scale: number;
}

const pow10 = (k: number) => 10n ** BigInt(k);

/** Round n/d to the nearest integer, ties to even. */
export function roundHalfEven(n: bigint, d: bigint): bigint {
  if (d === 0n) throw new RangeError('Division by zero');
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  const negative = n < 0n;
  const a = negative ? -n : n;
  let q = a / d;
  const r = a - q * d;
  const twice = r * 2n;
  if (twice > d || (twice === d && q % 2n === 1n)) q += 1n;
  return negative ? -q : q;
}

/**
 * Parses what a person types: "1,234.50", "1.5", "1,5", "-20", "12 %".
 * A comma followed by exactly three digits is a thousands separator;
 * otherwise a lone comma is a decimal point.
 */
export function parseDecimal(input: string | number | null | undefined): Decimal | null {
  if (input === null || input === undefined) return null;
  let s = String(input).trim().replace(/[\s\u00a0\u202f%]/g, '');
  if (!s) return null;
  let sign = 1n;
  if (s.startsWith('-') || s.startsWith('\u2212')) {
    sign = -1n;
    s = s.slice(1);
  } else if (s.startsWith('+')) s = s.slice(1);
  if (s.includes('.') && s.includes(',')) {
    // Whichever comes last is the decimal point.
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (s.includes(',')) {
    s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  }
  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  const digits = (whole || '0') + frac;
  return { n: sign * BigInt(digits), scale: frac.length };
}

/** A decimal string in major units → integer minor units, half to even. */
export function toMinor(input: string | number, decimals: number): number | null {
  const d = parseDecimal(input);
  if (!d) return null;
  // value × 10^decimals = n × 10^decimals / 10^scale
  return Number(roundHalfEven(d.n * pow10(decimals), pow10(d.scale)));
}

/** Integer minor units → a plain decimal string for an input, like "1250.00". */
export function minorToInput(minor: number, decimals: number): string {
  const negative = minor < 0;
  const abs = Math.abs(Math.trunc(minor)).toString().padStart(decimals + 1, '0');
  const whole = decimals ? abs.slice(0, -decimals) : abs;
  const frac = decimals ? abs.slice(-decimals) : '';
  return `${negative ? '-' : ''}${whole}${frac ? '.' + frac : ''}`;
}

/** Re-expresses an amount when a document changes currency (same major value). */
export function convertMinorDecimals(minor: number, from: number, to: number): number {
  if (from === to) return minor;
  if (to > from) return minor * 10 ** (to - from);
  return Number(roundHalfEven(BigInt(minor), pow10(from - to)));
}

/** A percent string ("8.875") → parts per million of the whole (88750). */
export function percentToPpm(percent: string): bigint {
  const d = parseDecimal(percent);
  if (!d) return 0n;
  // percent/100 × 1e6 = n × 1e4 / 10^scale
  return roundHalfEven(d.n * 10_000n, pow10(d.scale));
}

/** Quantity × rate in minor units, rounded half to even. */
export function lineAmount(quantity: string, rate: number): number {
  const q = parseDecimal(quantity);
  if (!q) return 0;
  return Number(roundHalfEven(q.n * BigInt(Math.trunc(rate)), pow10(q.scale)));
}

export function isValidQuantity(quantity: string): boolean {
  return parseDecimal(quantity) !== null;
}

const formatters = new Map<string, Intl.NumberFormat>();

function formatter(currency: string, locale: string, display: 'symbol' | 'code') {
  const key = `${currency}|${locale}|${display}`;
  let f = formatters.get(key);
  if (!f) {
    const decimals = currencyDecimals(currency);
    f = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      currencyDisplay: display,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
    formatters.set(key, f);
  }
  return f;
}

/**
 * Formats minor units with Intl. `canRender` lets the invoice fall back to the
 * ISO code when its font has no glyph for a currency symbol.
 */
export function formatMoney(
  minor: number,
  currency: string,
  locale = 'en-US',
  canRender?: (text: string) => boolean
): string {
  const decimals = currencyDecimals(currency);
  const value = minor / 10 ** decimals;
  const text = normalizeSpaces(formatter(currency, locale, 'symbol').format(value));
  if (canRender && !canRender(text)) {
    return normalizeSpaces(formatter(currency, locale, 'code').format(value));
  }
  return text;
}

/** Formats a plain number (quantities, percents) for a locale. */
export function formatNumber(input: string, locale = 'en-US', maxDecimals = 4): string {
  const d = parseDecimal(input);
  if (!d) return input;
  const value = Number(d.n) / 10 ** d.scale;
  return normalizeSpaces(
    new Intl.NumberFormat(locale, { maximumFractionDigits: maxDecimals }).format(value)
  );
}

/** Intl uses narrow and no-break spaces; the invoice fonts draw a plain space. */
export function normalizeSpaces(s: string): string {
  return s.replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/\u2212/g, '-');
}
