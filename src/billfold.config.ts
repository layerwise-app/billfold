/**
 * Billfold configuration: the one file to edit when you make this template
 * your own. The README explains each section.
 */

export type LayoutId = 'classic' | 'modern' | 'compact';
export type PaperId = 'a4' | 'letter';
export type LanguageCode = 'en' | 'es' | 'fr' | 'de' | 'pt';
export type FontKey =
  | 'serif-display'
  | 'serif-strong'
  | 'sans'
  | 'sans-medium'
  | 'sans-strong';

export const config = {
  /** Product name shown in the app, page titles, and PDF metadata. */
  name: 'Billfold',
  description:
    'A free invoice generator that works in your browser with no account. Fill in a form, watch the invoice take shape, and download a PDF.',

  /**
   * Colors. The interface values become CSS variables on <html> (see
   * `cssVariables` below), `sheet` colors the invoice itself (preview, print,
   * and PDF), and `ink` is the default accent for new businesses. Each
   * business can pick its own accent from `accents` or any color with at
   * least 4.5:1 contrast on white. Keep text colors at 4.5:1 or more.
   */
  colors: {
    /** Behind the invoice sheet. */
    desk: '#e9e6e1',
    /** Form panel, pages, and dialogs. */
    panel: '#f8f7f4',
    text: '#1d1c1a',
    muted: '#5f5b55',
    border: '#e0dcd5',
    hairline: '#e8e4dd',
    ink: '#24365a',
    accents: [
      { name: 'Ink', value: '#24365a' },
      { name: 'Fern', value: '#1f4b43' },
      { name: 'Oxblood', value: '#6b2430' },
      { name: 'Aubergine', value: '#4a2a4f' },
      { name: 'Slate', value: '#33404d' },
      { name: 'Walnut', value: '#5a3e2b' }
    ],
    sheet: {
      text: '#1d1c1a',
      muted: '#625e57',
      /** Page footers and empty-value dashes. */
      faint: '#736e67',
      rule: '#d6d1c9',
      hairline: '#e8e4dd'
    }
  },

  /**
   * Fonts live in `public/fonts`. After replacing a file, run
   * `pnpm fonts` to rebuild the WOFF2 copies and the text metrics the
   * layout engine uses, and keep the file names in `scripts/fonts.mjs` in
   * sync with this list.
   */
  fonts: {
    invoice: {
      'serif-display': { family: 'BF Serif Display', file: 'newsreader-display-400' },
      'serif-strong': { family: 'BF Serif Strong', file: 'newsreader-text-600' },
      sans: { family: 'BF Sans', file: 'public-sans-400' },
      'sans-medium': { family: 'BF Sans Medium', file: 'public-sans-500' },
      'sans-strong': { family: 'BF Sans Strong', file: 'public-sans-600' }
    } satisfies Record<FontKey, { family: string; file: string }>,
    /** The interface font: its family name, fallbacks, and one file per weight. */
    ui: {
      family: 'Public Sans',
      fallback: 'ui-sans-serif, system-ui, sans-serif',
      files: { 400: 'public-sans-400', 500: 'public-sans-500', 600: 'public-sans-600' } as Record<number, string>
    },
    credits: [
      { name: 'Newsreader', by: 'Production Type', license: 'SIL Open Font License 1.1' },
      { name: 'Public Sans', by: 'USWDS', license: 'SIL Open Font License 1.1' }
    ]
  },

  /** Invoice layouts, in the order the switcher shows them. */
  layouts: [
    { id: 'classic', label: 'Classic' },
    { id: 'modern', label: 'Modern' },
    { id: 'compact', label: 'Compact' }
  ] satisfies { id: LayoutId; label: string }[],

  /** Paper sizes in PDF points (1/72 inch). */
  papers: {
    a4: { label: 'A4', width: 595.28, height: 841.89, css: 'A4' },
    letter: { label: 'US Letter', width: 612, height: 792, css: 'letter' }
  } satisfies Record<PaperId, { label: string; width: number; height: number; css: string }>,

  /**
   * Currencies offered in the editor. `decimals` is the number of minor-unit
   * digits (0 for JPY); a unit test checks them against the browser's Intl.
   */
  currencies: [
    { code: 'USD', decimals: 2 },
    { code: 'EUR', decimals: 2 },
    { code: 'GBP', decimals: 2 },
    { code: 'CAD', decimals: 2 },
    { code: 'AUD', decimals: 2 },
    { code: 'NZD', decimals: 2 },
    { code: 'JPY', decimals: 0 },
    { code: 'CHF', decimals: 2 },
    { code: 'SEK', decimals: 2 },
    { code: 'NOK', decimals: 2 },
    { code: 'DKK', decimals: 2 },
    { code: 'PLN', decimals: 2 },
    { code: 'CZK', decimals: 2 },
    { code: 'HUF', decimals: 2 },
    { code: 'MXN', decimals: 2 },
    { code: 'BRL', decimals: 2 },
    { code: 'CLP', decimals: 0 },
    { code: 'COP', decimals: 2 },
    { code: 'INR', decimals: 2 },
    { code: 'SGD', decimals: 2 },
    { code: 'HKD', decimals: 2 },
    { code: 'CNY', decimals: 2 },
    { code: 'KRW', decimals: 0 },
    { code: 'ZAR', decimals: 2 },
    { code: 'AED', decimals: 2 },
    { code: 'ILS', decimals: 2 },
    { code: 'TRY', decimals: 2 },
    { code: 'THB', decimals: 2 },
    { code: 'PHP', decimals: 2 },
    { code: 'IDR', decimals: 2 }
  ],

  /**
   * Languages for the invoice document. Labels for each live in
   * `src/invoice/languages.ts`; `locale` sets date and number formats.
   */
  languages: [
    { code: 'en', label: 'English', locale: 'en-US' },
    { code: 'es', label: 'Español', locale: 'es-ES' },
    { code: 'fr', label: 'Français', locale: 'fr-FR' },
    { code: 'de', label: 'Deutsch', locale: 'de-DE' },
    { code: 'pt', label: 'Português', locale: 'pt-BR' }
  ] satisfies { code: LanguageCode; label: string; locale: string }[],

  /** Defaults for a new business. */
  defaults: {
    currency: 'USD',
    language: 'en' as LanguageCode,
    layout: 'classic' as LayoutId,
    paper: 'letter' as PaperId,
    invoicePattern: 'INV-{YYYY}-{###}',
    estimatePattern: 'EST-{YYYY}-{###}',
    terms: 'net30' as const
  },

  limits: {
    businesses: 5,
    logoBytes: 1_000_000,
    taxes: 3,
    lineItems: 500,
    /** Longest text accepted in notes, terms, and payment instructions. */
    longText: 4000
  }
};

export type CurrencyCode = string;

export function currencyDecimals(code: string): number {
  return config.currencies.find((c) => c.code === code)?.decimals ?? 2;
}

export function languageLocale(code: LanguageCode): string {
  return config.languages.find((l) => l.code === code)?.locale ?? 'en-US';
}

/** Interface colors as CSS variables; the root route puts them on <html>. */
export function cssVariables(): Record<string, string> {
  const c = config.colors;
  return {
    '--desk': c.desk,
    '--background': c.panel,
    '--sidebar': c.panel,
    '--foreground': c.text,
    '--card-foreground': c.text,
    '--popover-foreground': c.text,
    '--muted-foreground': c.muted,
    '--border': c.border,
    '--sidebar-border': c.border,
    '--hairline': c.hairline,
    '--font-body': `'${config.fonts.ui.family}', ${config.fonts.ui.fallback}`,
    '--font-display': `'${config.fonts.invoice['serif-display'].family}', Georgia, serif`
  };
}

/**
 * @font-face rules for every configured font; the root route inlines them.
 * The invoice uses one family per file, so each run of text is drawn with
 * exactly the font its position was measured with.
 */
export function fontFaceCss(): string {
  const face = (family: string, file: string, extra: string) =>
    `@font-face{font-family:'${family}';src:url('/fonts/${file}.woff2') format('woff2');${extra}}`;
  const weights = Object.entries(config.fonts.ui.files);
  const ui = weights.map(([w, file], i) =>
    face(config.fonts.ui.family, file, `font-weight:${i === weights.length - 1 ? `${w} 900` : w};font-display:swap;`)
  );
  const invoice = Object.values(config.fonts.invoice).map((f) => face(f.family, f.file, 'font-display:block;'));
  return [...ui, ...invoice].join('\n');
}
