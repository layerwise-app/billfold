# Billfold

<a href="https://layerwise.app"><img src="https://layerwise.app/powered-by.png" alt="Powered by Layerwise" width="174" height="28" /></a>

Billfold is a free invoice generator that runs entirely in the browser. There is
no account and no server-side storage: businesses, clients, services, invoices,
and estimates live in the visitor's IndexedDB, and PDFs are made on the device.
After the first visit it works offline.

The home page is the editor itself, rendered on the server with a sample studio
(Fern & Fathom) so a visitor sees a finished invoice before typing anything.

## What's here

| Path | What it does |
| --- | --- |
| `src/billfold.config.ts` | **The one file to edit**: name, colors, fonts, layouts, papers, currencies, languages, defaults, limits |
| `src/lib/seed.ts`, `src/lib/sample-logo.ts` | The sample business, clients, services, invoices, and estimates |
| `src/lib/money.ts`, `src/lib/calc.ts` | Money in integer minor units, banker's rounding, discounts and taxes |
| `src/lib/numbering.ts` | Number patterns such as `FF-{YYYY}-{###}`; numbers never repeat |
| `src/lib/store.ts`, `src/lib/db.ts` | App state, written through to IndexedDB |
| `src/lib/backup.ts` | JSON backup export and import (replace or merge), CSV export |
| `src/invoice/layout.ts` | The layout engine: turns a document into positioned text, lines, and images per page |
| `src/invoice/languages.ts` | Words printed on the invoice, per language |
| `src/invoice/pdf.worker.ts` | Draws the same layout into a PDF with pdf-lib, in a Web Worker |
| `src/components/sheet/SheetView.tsx` | Draws the same layout as SVG for the preview and for printing |
| `src/components/app/` | The editor, overview, settings, and shortcuts |
| `src/routes/` | `/` (editor), `/invoices` (overview), and the SEO pages `/invoice-template`, `/estimate-template`, `/freelance-invoice` |
| `public/sw.js` | Service worker for offline use |
| `scripts/fonts.mjs` | Rebuilds web fonts and text metrics after a font change |
| `scripts/logo.mjs`, `scripts/og-images.mjs` | Generate the logo, favicons, and share images |

Because the preview, print, and PDF all come from one layout, they match: same
page breaks, same line wraps, same positions.

## Commands

```bash
pnpm dev            # development server
pnpm check-types    # TypeScript
pnpm lint           # oxlint
pnpm test           # unit tests (Vitest)
pnpm build          # production build
pnpm preview        # serve the production build
pnpm test:e2e       # browser tests (Playwright, headless Chrome); set BASE_URL to a running server
pnpm fonts          # rebuild WOFF2 files and font metrics after changing fonts
pnpm logo           # rebuild public/logo.svg, logo.png, and every favicon (scripts/logo.mjs)
pnpm og             # re-render the share images in public/og from a running server (BASE_URL)
```

The browser tests need Google Chrome installed. Run them against the dev server
or, to include the offline test, against `pnpm build && pnpm preview`:

```bash
BASE_URL=http://localhost:4173 pnpm test:e2e
```

## Changing the configuration

Everything below lives in `src/billfold.config.ts`.

- **Name and description**: `name` appears in the top bar, page titles, PDF
  metadata, and structured data; `description` is the default meta description.
  The SEO copy for each page is in its route file under `src/routes/`.
- **Colors**: `desk`, `panel`, `text`, `muted`, `border`, and `hairline` become
  CSS variables on `<html>`. `sheet` holds the invoice's own text and rule
  colors. `ink` is the accent new businesses start with; `accents` is the list of
  swatches in Settings. Keep text colors at 4.5:1 contrast or more; the accent
  picker refuses colors below 4.5:1 on white.
- **Limits**: `limits` caps businesses (5), logo size (1 MB), taxes per document
  (3), line items (500), and long text fields.
- **Defaults**: currency, invoice language, layout, paper, number patterns, and
  payment terms for a new business.
- **Currencies**: add `{ code, decimals }` with the ISO 4217 code and its number
  of minor-unit digits (0 for JPY, CLP, KRW). A unit test checks every entry
  against the browser's `Intl`.

### Fonts

Billfold self-hosts two open-license families:

- [Newsreader](https://github.com/productiontype/Newsreader) by Production Type,
  SIL Open Font License 1.1 (`public/fonts/OFL-Newsreader.txt`): invoice
  headings and page titles.
- [Public Sans](https://github.com/uswds/public-sans) by USWDS, SIL Open Font
  License 1.1 (`public/fonts/OFL-PublicSans.txt`): the interface and invoice
  body text.

To change a font:

1. Put the TTF in `public/fonts/` (static instances, not variable fonts; the
   PDF embeds them).
2. Point `fonts.invoice` (invoice text) or `fonts.ui` (interface) in the config
   at the file name without `.ttf`.
3. Run `pnpm fonts`. It writes the WOFF2 copies and
   `src/invoice/font-metrics.json`, which the layout engine measures text with.
   The `@font-face` rules are generated from the config.

Each invoice font gets its own family name so every run of text is drawn with
exactly the file it was measured with.

### Adding a layout

1. Add the id to `LayoutId` and an entry to `layouts` in the config
   (`{ id: 'ledger', label: 'Ledger' }`). The switcher shows layouts in this
   order.
2. In `src/invoice/layout.ts`, write a function with the signature of
   `classic(c, W, H)` and add it to the `layouts` record near the bottom. The
   shared helpers do the hard parts: `itemsTable` (repeating header, rows never
   split across pages), `totalsBlock`, `textSections`, and `pairsBlock`. Draw
   with `p.text`, `p.line`, and `p.rect`, and pass `{ field }` so clicking the
   sheet focuses the matching input.
3. Run `pnpm test`. `tests/unit/layout.test.ts` lays out a 120-line invoice in
   every layout on both papers and checks that no row is split across pages,
   text stays on the paper, the table header repeats, and every page is
   numbered.

### Adding an invoice language

1. Add the code to `LanguageCode` and an entry to `languages` in the config,
   with the `locale` used for dates and numbers (`{ code: 'it', label:
   'Italiano', locale: 'it-IT' }`).
2. Copy the `en` block in `src/invoice/languages.ts`, translate it, and key it
   by the new code. TypeScript reports any missing label.

The language is chosen per document and follows the client's preferred
language. The interface itself is in English.

### Replacing the sample business

The sample is generated by `createSampleData(today)` in `src/lib/seed.ts`, with
dates relative to today so it always has recent, overdue, and paid invoices.

1. Edit the `business` object in `createSampleData`: name, address, email,
   phone, website, tax ID, accent, payment instructions, and number patterns.
2. Replace the logo: put your SVG markup in `src/lib/sample-logo.ts`, or set
   `logo` to `null` and remove the `sampleLogoDataUrl` import.
3. Edit `clients`, `services`, and `specs` (one entry per invoice or estimate:
   client, issue date as days from today, terms, status, line items, and
   payments). Amounts are in minor units (`480000` is $4,800.00). Keep at least
   one invoice per status if you want the overview to show every state.
4. `SAMPLE_DOC_FOR_PAGE` picks which sample document each page opens; keep the
   ids in step if you rename them.
5. Update the sample checks in `tests/unit/docs.test.ts`, then run `pnpm test`.

6. Re-render the share images, which show the sample invoice: start the app
   (`pnpm dev`) and run `BASE_URL=http://localhost:5173 pnpm og`. It writes
   `public/og/*.png` from a fresh browser profile, so they show the new sample.

The sample is written to IndexedDB on a visitor's first visit only. To see your
change in a browser that has visited before, use "Start fresh" (Settings →
Backup) and reload, clear the site's data, or use a private window. Visitors
can replace the sample with one empty business from the first-run banner or
from Settings → Backup.

## Required by Layerwise

`wrangler.jsonc` keeps a D1 database binding named `DB`. The Layerwise app
uses it to recognize this project; without it the project shows as missing.
Billfold never reads or writes that database, so leave the entry in place and
don't build on it. A unit test (`tests/unit/routes.test.ts`) checks that the
binding is present and that no code uses it.

## Data and privacy

- Nothing a visitor types is sent anywhere. The server only renders the pages
  with the sample; there are no API routes, no server-side storage, and no
  email. A browser
  test records every request while editing and fails if any carries invoice
  data.
- Data is written to IndexedDB as you type, at once when you leave a field,
  and before the page is hidden or closed. If the browser blocks storage (some
  private modes), a banner says so and the editor keeps working in memory.
- Several tabs can be open at once. Each tells the others what it saved
  (BroadcastChannel), saves only the fields it changed on top of what is
  stored, and takes new numbers inside one IndexedDB transaction, so two tabs
  never get the same number.
- One cookie, `billfold_returning`, tells the server to render a neutral
  skeleton instead of the sample for a visitor who has their own data. It holds
  only what the skeleton needs to match the loaded page: the open document's
  paper size, whether the sample banner is showing, and the accent color (for
  example `letter.1.1f4d3a`). No names, numbers, or anything typed.
- Stored data is repaired on load: a record with a missing or mistyped field
  gets a safe default instead of stopping the app. Backups are checked
  strictly and a damaged one is refused before anything changes.
- Settings → Backup downloads everything as JSON and restores it, either
  replacing the data on the device or merging into it, after showing what will
  change. A merge keeps whichever copy of a record was edited last, and offers
  to renumber incoming documents whose number is already used here. The
  overview exports invoices as CSV.
- The service worker caches the pages, scripts, fonts, and PDF worker, so the
  app (including PDF export) works offline after the first visit.

## Decisions

- **One layout engine, three renderers.** Text is measured from the font files
  (`font-metrics.json`) with kerning and ligatures off and tabular figures on, so
  SVG, print, and PDF place every glyph at the same position.
- **Money is integer minor units.** Line amounts round half to even; percentage
  discounts are spread across lines by largest remainder; inclusive taxes are
  extracted from the gross (`amount × rate / (1 + total inclusive rate)`).
- **Sent documents keep their details.** A draft follows the business and
  client as they are now; once it is sent (any status past draft) it keeps a
  copy of both, so renaming the business or editing a client never changes an
  invoice already sent. "Use current details" in the editor updates the copy.
- **Tax ID labels are typed, not translated.** Each business and client has
  its own label (EIN, VAT no., ABN…), printed as typed in every language.
- **Overpayments become a credit.** The invoice prints the amount paid and a
  credit for the excess; the balance never goes below zero.
- **Overdue is derived.** A sent or partially paid invoice past its due date
  with a balance shows as overdue; you never set it.
- **Numbers never repeat.** Each business keeps counters per pattern; a number
  you type by hand moves the counter past it, and duplicates are flagged.
- **Server date until data loads.** The server renders in UTC; the first
  client render uses the server's date and switches to the visitor's date once
  their data loads, so the page never jumps during hydration.
