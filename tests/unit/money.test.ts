import { describe, expect, it } from 'vitest';
import { config } from '~/billfold.config';
import {
  convertMinorDecimals,
  formatMoney,
  lineAmount,
  minorToInput,
  parseDecimal,
  percentToPpm,
  roundHalfEven,
  toMinor
} from '~/lib/money';

describe('roundHalfEven', () => {
  it('rounds ties to the even neighbor', () => {
    expect(roundHalfEven(5n, 2n)).toBe(2n); // 2.5 → 2
    expect(roundHalfEven(7n, 2n)).toBe(4n); // 3.5 → 4
    expect(roundHalfEven(-5n, 2n)).toBe(-2n); // -2.5 → -2
    expect(roundHalfEven(-7n, 2n)).toBe(-4n);
  });
  it('rounds non-ties to the nearest', () => {
    expect(roundHalfEven(26n, 10n)).toBe(3n);
    expect(roundHalfEven(24n, 10n)).toBe(2n);
    expect(roundHalfEven(-26n, 10n)).toBe(-3n);
  });
});

describe('parsing what people type', () => {
  it('reads decimal points and commas', () => {
    expect(parseDecimal('1.5')).toEqual({ n: 15n, scale: 1 });
    expect(parseDecimal('1,5')).toEqual({ n: 15n, scale: 1 });
    expect(parseDecimal('1,234.50')).toEqual({ n: 123450n, scale: 2 });
    expect(parseDecimal('1.234,50')).toEqual({ n: 123450n, scale: 2 });
    expect(parseDecimal('1,234')).toEqual({ n: 1234n, scale: 0 });
    expect(parseDecimal('-20')).toEqual({ n: -20n, scale: 0 });
    expect(parseDecimal('abc')).toBeNull();
    expect(parseDecimal('')).toBeNull();
  });
  it('converts to minor units with half-even rounding', () => {
    expect(toMinor('12.345', 2)).toBe(1234); // tie → even
    expect(toMinor('12.355', 2)).toBe(1236);
    expect(toMinor('1999', 0)).toBe(1999);
    expect(toMinor('1999.5', 0)).toBe(2000); // JPY tie → even
    expect(toMinor('1998.5', 0)).toBe(1998);
    expect(minorToInput(123450, 2)).toBe('1234.50');
    expect(minorToInput(5, 2)).toBe('0.05');
    expect(minorToInput(-5, 2)).toBe('-0.05');
    expect(minorToInput(1500, 0)).toBe('1500');
  });
  it('reads percents as parts per million', () => {
    expect(percentToPpm('8.875')).toBe(88_750n);
    expect(percentToPpm('20')).toBe(200_000n);
    expect(percentToPpm('')).toBe(0n);
  });
});

describe('line amounts', () => {
  it('multiplies decimal quantities exactly and rounds once', () => {
    expect(lineAmount('9.5', 13500)).toBe(128250);
    expect(lineAmount('0.333', 1000)).toBe(333);
    expect(lineAmount('0.125', 100)).toBe(12); // 12.5 → 12 (even)
    expect(lineAmount('0.375', 100)).toBe(38); // 37.5 → 38 (even)
    expect(lineAmount('3', 7)).toBe(21);
    expect(lineAmount('', 100)).toBe(0);
  });
});

describe('currencies', () => {
  it('has 30 currencies whose decimals match Intl', () => {
    expect(config.currencies).toHaveLength(30);
    for (const c of config.currencies) {
      const intl = new Intl.NumberFormat('en-US', { style: 'currency', currency: c.code }).resolvedOptions();
      expect(intl.maximumFractionDigits, c.code).toBe(c.decimals);
    }
  });
  it('formats zero-decimal currencies without decimals', () => {
    expect(formatMoney(1500, 'JPY')).toBe('¥1,500');
    expect(formatMoney(123456, 'USD')).toBe('$1,234.56');
    expect(formatMoney(123456, 'EUR', 'de-DE')).toBe('1.234,56 €');
  });
  it('falls back to the ISO code when a symbol can’t be drawn', () => {
    expect(formatMoney(100, 'THB', 'fr-FR', (t) => !t.includes('฿'))).toMatch(/THB/);
  });
  it('keeps the major value when a document changes currency', () => {
    expect(convertMinorDecimals(12550, 2, 0)).toBe(126); // 125.50 → ¥126 (even)
    expect(convertMinorDecimals(12450, 2, 0)).toBe(124); // 124.50 → ¥124 (even)
    expect(convertMinorDecimals(126, 0, 2)).toBe(12600);
  });
});
