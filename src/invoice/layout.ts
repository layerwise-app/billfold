/**
 * The invoice layout engine. `layoutSheet()` turns a document into pages of
 * positioned text, rules, and images (see sheet-types.ts). It runs on the
 * server for the first render, in the browser for the live preview, and its
 * output is what the PDF worker draws, so all three are the same sheet.
 *
 * Each layout (Classic, Modern, Compact) supplies a first-page header and a
 * few style tokens; the line-item table, totals, notes, and page breaks are
 * shared. Line items never split across pages and the table header repeats
 * on every page the table continues to.
 */
import { config, languageLocale } from '~/billfold.config';
import type { FontKey, LayoutId } from '~/billfold.config';
import { computeTotals, type Totals } from '~/lib/calc';
import { formatDate } from '~/lib/dates';
import { formatMoney, formatNumber, percentToPpm } from '~/lib/money';
import { docParties } from '~/lib/parties';
import type { Business, Client, Doc } from '~/lib/types';
import { invoiceLabels, type InvoiceLabels } from './languages';
import { ascent, canRender, capHeight, descent, textWidth, truncate, wrapText } from './measure';
import type { FieldBox, Op, Sheet, SheetPage } from './sheet-types';

export interface LayoutInput {
  doc: Doc;
  business: Business;
  client: Client | null;
}

const INK = config.colors.sheet;

interface Ctx {
  doc: Doc;
  business: Business;
  client: Client | null;
  totals: Totals;
  L: InvoiceLabels;
  locale: string;
  accent: string;
  tint: string;
  estimate: boolean;
  title: string;
  money: (minor: number) => string;
  /** Every date on the document, in one format (see `dateStyle`). */
  date: (iso: string) => string;
  dateStyle: DateStyle;
  /** Set when a date doesn't fit on one line in this style; the sheet is laid out again shorter. */
  fit: { datesTooLong: boolean };
  qty: (q: string) => string;
  /** Show a tax column when lines carry different taxes. */
  taxColumn: boolean;
  /**
   * Start a new page before this many last item rows, so they go with the
   * totals and notes (set when the notes would otherwise be alone on the last page).
   */
  keepTail: number;
}

type DateStyle = 'long' | 'medium' | 'numeric';

function buildCtx({ doc, business, client }: LayoutInput, dateStyle: DateStyle = 'long'): Ctx {
  const L = invoiceLabels[doc.language] ?? invoiceLabels.en;
  const locale = languageLocale(doc.language);
  const accent = /^#[0-9a-f]{6}$/i.test(business.accent) ? business.accent : config.colors.ink;
  const taxIds = doc.taxes.map((t) => t.id);
  const visibleItems = doc.items.filter(isVisibleItem);
  const taxColumn =
    doc.taxes.length > 0 &&
    visibleItems.some((i) => i.taxIds.some((id) => taxIds.includes(id))) &&
    visibleItems.some((i) => taxIds.some((id) => !i.taxIds.includes(id)));
  return {
    doc,
    business,
    client,
    totals: computeTotals(doc),
    L,
    locale,
    accent,
    tint: mix(accent, '#ffffff', 0.07),
    estimate: doc.kind === 'estimate',
    title: doc.kind === 'estimate' ? L.estimate : L.invoice,
    money: (minor) => formatMoney(minor, doc.currency, locale, (t) => canRender(t, 'sans')),
    date: (iso) => formatDate(iso, locale, dateStyle),
    dateStyle,
    fit: { datesTooLong: false },
    qty: (q) => formatNumber(q, locale),
    taxColumn,
    keepTail: 0
  };
}

export function isVisibleItem(item: Doc['items'][number]): boolean {
  return item.description.trim() !== '' || item.rate !== 0;
}

// ─── Pager ──────────────────────────────────────────────────────────────────

interface Margins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

type Align = 'left' | 'right' | 'center';

class Pager {
  pages: SheetPage[] = [];
  page!: SheetPage;
  y = 0;
  /** Where content starts on the current page, below any running header. */
  contentTop = 0;
  /** Where content starts on each page. */
  tops: number[] = [];
  /** Called when a page is added during the table (to repeat its header). */
  onBreak: (() => void) | null = null;

  constructor(
    readonly W: number,
    readonly H: number,
    readonly m: Margins,
    private runningHeader: (p: Pager) => void
  ) {
    this.addPage();
  }

  get left() {
    return this.m.left;
  }
  get right() {
    return this.W - this.m.right;
  }
  get width() {
    return this.right - this.left;
  }
  get bottom() {
    return this.H - this.m.bottom;
  }

  addPage() {
    this.page = { width: this.W, height: this.H, ops: [], fields: [] };
    this.pages.push(this.page);
    this.y = this.m.top;
    if (this.pages.length > 1) this.runningHeader(this);
    this.contentTop = this.y;
    this.tops.push(this.y);
    this.onBreak?.();
  }

  /** Starts a new page unless `h` fits (or we're already at the top). */
  ensure(h: number): boolean {
    if (this.y + h <= this.bottom || this.y <= this.contentTop + 0.5) return false;
    this.addPage();
    return true;
  }

  text(
    s: string,
    x: number,
    y: number,
    font: FontKey,
    size: number,
    color: string,
    o: { align?: Align; field?: string; ls?: number } = {}
  ): number {
    if (!s) return 0;
    const w = textWidth(s, font, size, o.ls ?? 0);
    const left = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x;
    this.page.ops.push({ t: 'text', x: left, y, text: s, font, size, color, ls: o.ls, field: o.field });
    return w;
  }

  line(x1: number, y1: number, x2: number, y2: number, color: string, w = 0.5) {
    this.page.ops.push({ t: 'line', x1, y1, x2, y2, color, w });
  }

  rect(x: number, y: number, w: number, h: number, o: { fill?: string; stroke?: string; sw?: number; field?: string }) {
    this.page.ops.push({ t: 'rect', x, y, w, h, ...o });
  }

  image(href: string, x: number, y: number, w: number, h: number, field?: string) {
    this.page.ops.push({ t: 'image', x, y, w, h, href, field });
  }

  /** Draws wrapped lines; returns the number of lines. */
  lines(
    ls: string[],
    x: number,
    firstBaseline: number,
    lead: number,
    font: FontKey,
    size: number,
    color: string,
    o: { align?: Align; field?: string } = {}
  ) {
    ls.forEach((l, i) => this.text(l, x, firstBaseline + i * lead, font, size, color, o));
    return ls.length;
  }
}

// ─── Shared blocks ──────────────────────────────────────────────────────────

const caps = (s: string) => s.toLocaleUpperCase();

function businessLines(c: Ctx): { text: string; field: string }[] {
  const b = c.business;
  const out: { text: string; field: string }[] = [];
  for (const l of b.address.split('\n')) if (l.trim()) out.push({ text: l.trim(), field: 'business.address' });
  const contact = [b.email, b.phone].filter(Boolean).join('  ·  ');
  if (contact) out.push({ text: contact, field: 'business.email' });
  if (b.website) out.push({ text: b.website, field: 'business.website' });
  if (b.taxId) out.push({ text: taxIdText(b.taxIdLabel, b.taxId), field: 'business.taxId' });
  return out;
}

function clientLines(c: Ctx): { text: string; field: string }[] {
  const cl = c.client;
  if (!cl) return [];
  const out: { text: string; field: string }[] = [];
  if (cl.contact) out.push({ text: cl.contact, field: 'client' });
  for (const l of cl.address.split('\n')) if (l.trim()) out.push({ text: l.trim(), field: 'client' });
  if (cl.email) out.push({ text: cl.email, field: 'client' });
  if (cl.taxId) out.push({ text: taxIdText(cl.taxIdLabel, cl.taxId), field: 'client' });
  return out;
}

/**
 * A tax ID with the label its owner typed ("EIN 93-4417206"). Tax IDs are legal
 * identifiers, so the label is never translated.
 */
function taxIdText(label: string | undefined, id: string): string {
  const l = (label ?? '').trim();
  return l ? `${l} ${id}` : id;
}

/** "Due January 7, 2027", or the medium date form when the long one is wider than `width`. */
function dueText(c: Ctx, width = Infinity, size = 9): string {
  if (!c.estimate && c.doc.terms === 'receipt') return c.L.dueOnReceipt;
  const make = (d: string) => (c.estimate ? c.L.validOn(d) : c.L.dueOn(d));
  const text = make(c.date(c.doc.dueDate));
  if (textWidth(text, 'sans', size) > width) c.fit.datesTooLong = true;
  return text;
}

function termsText(c: Ctx): string {
  const t = c.doc.terms;
  if (t === 'receipt') return c.L.dueOnReceipt;
  if (t === 'date') return '';
  return c.L.net(Number(t.slice(3)));
}

interface Pair {
  label: string;
  value: string;
  field: string;
}

const isDateField = (field: string) => field === 'issueDate' || field === 'dueDate';

function detailPairs(c: Ctx): Pair[] {
  const receipt = !c.estimate && c.doc.terms === 'receipt';
  const pairs: Pair[] = [
    { label: c.L.issueDate, value: c.date(c.doc.issueDate), field: 'issueDate' },
    {
      label: c.estimate ? c.L.validUntil : c.L.dueDate,
      value: receipt ? c.L.dueOnReceipt : c.date(c.doc.dueDate),
      field: 'dueDate'
    }
  ];
  const terms = termsText(c);
  if (!c.estimate && terms && c.doc.terms !== 'receipt') pairs.push({ label: c.L.terms, value: terms, field: 'terms' });
  if (c.doc.poNumber) pairs.push({ label: c.L.poNumber, value: c.doc.poNumber, field: 'poNumber' });
  return pairs;
}

/** The headline figure: balance due for invoices, total for estimates. */
function headlineAmount(c: Ctx): { label: string; value: string } {
  if (c.estimate) return { label: c.L.estimateTotal, value: c.money(c.totals.total) };
  return { label: c.L.amountDue, value: c.money(Math.max(0, c.totals.balance)) };
}

function statusTag(p: Pager, c: Ctx, xRight: number, yTop: number): number {
  const label =
    c.doc.kind === 'invoice' && c.doc.status === 'void'
      ? c.L.void
      : c.doc.kind === 'invoice' && c.doc.status === 'paid'
        ? c.L.paidInFull
        : '';
  if (!label) return 0;
  const text = caps(label);
  const w = textWidth(text, 'sans-strong', 6.5, 0.6) + 12;
  p.rect(xRight - w, yTop, w, 15, { stroke: c.accent, sw: 0.75, field: 'status' });
  p.text(text, xRight - w / 2, yTop + 10, 'sans-strong', 6.5, c.accent, { align: 'center', ls: 0.6, field: 'status' });
  return 15;
}

function fitLogo(c: Ctx, maxW: number, maxH: number) {
  const logo = c.business.logo;
  if (!logo || !logo.width || !logo.height) return null;
  const s = Math.min(maxW / logo.width, maxH / logo.height);
  return { href: logo.dataUrl, w: logo.width * s, h: logo.height * s };
}

interface TableStyle {
  size: number;
  lead: number;
  padTop: number;
  padBottom: number;
  headSize: number;
  headH: number;
  headTint: boolean;
  headColor: string;
  ruleUnderHead: string;
  rowRule: string;
}

function itemsTable(p: Pager, c: Ctx, s: TableStyle) {
  const items = c.doc.items.filter(isVisibleItem);
  const amountW = 84;
  const rateW = 76;
  const qtyW = 66;
  const taxW = c.taxColumn ? 64 : 0;
  const gap = 14;
  const right = p.right;
  const amountX = right;
  const rateX = amountX - amountW - gap;
  const qtyX = rateX - rateW - gap;
  const taxX = qtyX - qtyW - gap; // left edge of tax column
  const descW = (c.taxColumn ? taxX - taxW : qtyX - qtyW) - gap - p.left;
  const padX = s.headTint ? 14 : 0;

  const drawHead = () => {
    const top = p.y;
    if (s.headTint) p.rect(p.left - padX, top, p.width + padX * 2, s.headH, { fill: c.tint });
    const base = top + s.headH / 2 + capHeight('sans-medium', s.headSize) / 2;
    const opts = { ls: 0.45 };
    p.text(caps(c.L.description), p.left, base, 'sans-medium', s.headSize, s.headColor, opts);
    if (c.taxColumn) p.text(caps(c.L.tax), taxX - taxW, base, 'sans-medium', s.headSize, s.headColor, opts);
    p.text(caps(c.L.quantity), qtyX, base, 'sans-medium', s.headSize, s.headColor, { ...opts, align: 'right' });
    p.text(caps(c.L.rate), rateX, base, 'sans-medium', s.headSize, s.headColor, { ...opts, align: 'right' });
    p.text(caps(c.L.amount), amountX, base, 'sans-medium', s.headSize, s.headColor, { ...opts, align: 'right' });
    p.y = top + s.headH;
    if (s.ruleUnderHead) p.line(p.left - padX, p.y, p.right + padX, p.y, s.ruleUnderHead, 0.75);
  };

  drawHead();
  p.onBreak = drawHead;

  const totals = new Map(c.totals.lines.map((l) => [l.id, l.amount]));
  const cap = capHeight('sans', s.size);
  items.forEach((item, index) => {
    const [first, ...rest] = item.description.split('\n');
    const titleLines = wrapText(first ?? '', 'sans-medium', s.size, descW);
    const detailLines = rest.length ? wrapText(rest.join('\n'), 'sans', s.size - 0.5, descW) : [];
    const qtyText = [c.qty(item.quantity), item.unit].filter(Boolean).join(' ');
    const qtyLines = wrapText(qtyText, 'sans', s.size, qtyW);
    const taxText = c.taxColumn
      ? c.doc.taxes.filter((t) => item.taxIds.includes(t.id)).map((t) => t.name || c.L.tax).join(', ') || '—'
      : '';
    const taxLines = c.taxColumn ? wrapText(taxText, 'sans', s.size - 1, taxW) : [];
    const n = Math.max(titleLines.length + detailLines.length, qtyLines.length, taxLines.length, 1);
    const rowH = s.padTop + cap + (n - 1) * s.lead + s.padBottom;

    if (c.keepTail && index > 0 && index === items.length - c.keepTail && p.y > p.tops[p.tops.length - 1] + 1) p.addPage();
    p.ensure(rowH);
    const top = p.y;
    const base = top + s.padTop + cap;
    const f = (k: string) => `item:${item.id}:${k}`;
    p.lines(titleLines, p.left, base, s.lead, 'sans-medium', s.size, INK.text, { field: f('description') });
    p.lines(detailLines, p.left, base + titleLines.length * s.lead, s.lead, 'sans', s.size - 0.5, INK.muted, {
      field: f('description')
    });
    if (c.taxColumn) p.lines(taxLines, taxX - taxW, base, s.lead, 'sans', s.size - 1, INK.muted, { field: f('tax') });
    p.lines(qtyLines, qtyX, base, s.lead, 'sans', s.size, INK.text, { align: 'right', field: f('quantity') });
    p.text(c.money(item.rate), rateX, base, 'sans', s.size, INK.text, { align: 'right', field: f('rate') });
    p.text(c.money(totals.get(item.id) ?? 0), amountX, base, 'sans', s.size, INK.text, {
      align: 'right',
      field: f('rate')
    });
    p.y = top + rowH;
    if (s.rowRule && index < items.length - 1) p.line(p.left - padX, p.y, p.right + padX, p.y, s.rowRule, 0.5);
  });
  p.onBreak = null;
  if (items.length && s.ruleUnderHead) p.line(p.left - padX, p.y, p.right + padX, p.y, s.ruleUnderHead, 0.75);
}

interface TotalsStyle {
  size: number;
  lead: number;
  width: number;
  strongFont: FontKey;
  strongSize: number;
  tintBalance: boolean;
}

/** Where the totals sit, so the payment block can go beside them. */
interface TotalsPlace {
  page: number;
  top: number;
  /** Width to the left of the totals. */
  freeWidth: number;
}

function totalsBlock(p: Pager, c: Ctx, s: TotalsStyle): TotalsPlace {
  const t = c.totals;
  type Row = { label: string; value: string; kind: 'normal' | 'strong' | 'muted' | 'balance'; field: string };
  const rows: Row[] = [];
  const showSub = t.discount || t.taxAdded || t.shipping || t.taxIncluded;
  if (showSub) rows.push({ label: c.L.subtotal, value: c.money(t.subtotal), kind: 'normal', field: 'subtotal' });
  if (t.discount) {
    const pct = c.doc.discount.kind === 'percent' ? ` (${formatNumber(c.doc.discount.percent, c.locale)}%)` : '';
    rows.push({ label: c.L.discount + pct, value: c.money(-t.discount), kind: 'normal', field: 'discount' });
  }
  for (const tax of t.taxes)
    if (!tax.inclusive && percentToPpm(tax.rate) !== 0n && tax.base !== 0)
      rows.push({
        label: `${tax.name || c.L.tax} (${formatNumber(tax.rate, c.locale)}%)`,
        value: c.money(tax.amount),
        kind: 'normal',
        field: `tax:${tax.id}`
      });
  if (t.shipping) rows.push({ label: c.L.shipping, value: c.money(t.shipping), kind: 'normal', field: 'shipping' });
  rows.push({ label: c.L.total, value: c.money(t.total), kind: t.paid && !c.estimate ? 'normal' : 'strong', field: 'total' });
  for (const tax of t.taxes)
    if (tax.inclusive && percentToPpm(tax.rate) !== 0n && tax.base !== 0)
      rows.push({
        label: `${c.L.includes} ${tax.name || c.L.tax} (${formatNumber(tax.rate, c.locale)}%)`,
        value: c.money(tax.amount),
        kind: 'muted',
        field: `tax:${tax.id}`
      });
  if (!c.estimate && t.paid) {
    rows.push({ label: c.L.amountPaid, value: c.money(t.paid), kind: 'normal', field: 'payments' });
    if (t.credit) rows.push({ label: c.L.credit, value: c.money(t.credit), kind: 'normal', field: 'payments' });
    rows.push({ label: c.L.balanceDue, value: c.money(t.balance), kind: 'balance', field: 'payments' });
  }

  const strongLead = s.strongSize + 12;
  const height = rows.reduce((h, r) => h + (r.kind === 'strong' || r.kind === 'balance' ? strongLead + 6 : s.lead), 0) + 8;
  p.ensure(height + 14);
  p.y += 14;
  const x0 = p.right - s.width;
  let y = p.y;
  const place: TotalsPlace = { page: p.pages.length - 1, top: y, freeWidth: x0 - 28 - p.left };
  for (const r of rows) {
    if (r.kind === 'strong' || r.kind === 'balance') {
      y += 6;
      const top = y;
      if (r.kind === 'balance' && s.tintBalance) p.rect(x0 - 8, top, s.width + 16, strongLead, { fill: c.tint });
      else p.line(x0, top, p.right, top, INK.text, 0.75);
      const base = top + strongLead / 2 + capHeight(s.strongFont, s.strongSize) / 2;
      const color = r.kind === 'balance' ? c.accent : INK.text;
      p.text(r.label, x0, base, s.strongFont, s.strongSize, color, { field: r.field });
      p.text(r.value, p.right, base, s.strongFont, s.strongSize, color, { align: 'right', field: r.field });
      y = top + strongLead;
    } else {
      const base = y + s.lead - (s.lead - capHeight('sans', s.size)) / 2;
      const color = r.kind === 'muted' ? INK.muted : INK.text;
      const size = r.kind === 'muted' ? s.size - 0.5 : s.size;
      const label = truncate(r.label, 'sans', size, s.width - textWidth(r.value, 'sans', size) - 12);
      p.text(label, x0, base, 'sans', size, r.kind === 'muted' ? INK.muted : INK.muted, { field: r.field });
      p.text(r.value, p.right, base, 'sans', size, color, { align: 'right', field: r.field });
      y += s.lead;
    }
  }
  p.y = y + 8;
  return place;
}

interface SectionsStyle {
  size: number;
  lead: number;
  headSize: number;
  headColor: string;
  /** Width of a lone section; two or three sections share the full width. */
  maxWidth: number;
  gapBefore: number;
}

/**
 * Payment, Notes, and Terms. Two or three sections sit side by side; each
 * column breaks onto the next page on its own, line by line, so a long block
 * never drags the others (or a short one) onto a page of their own.
 */
function textSections(p: Pager, c: Ctx, s: SectionsStyle, totals?: TotalsPlace) {
  let sections = [
    { heading: c.L.payment, text: c.doc.kind === 'invoice' ? c.business.paymentInstructions : '', field: 'business.paymentInstructions' },
    { heading: c.L.notes, text: c.doc.notes, field: 'notes' },
    { heading: c.L.termsHeading, text: c.doc.termsText, field: 'termsText' }
  ].filter((x) => x.text.trim());
  if (!sections.length) return;
  const headGap = s.headSize + 9;

  // Payment instructions go in the space beside the totals when they fit there.
  const pay = sections[0];
  if (totals && pay.field === 'business.paymentInstructions' && totals.page === p.pages.length - 1 && totals.freeWidth >= 160) {
    const width = Math.min(totals.freeWidth, s.maxWidth);
    const lines = wrapText(pay.text, 'sans', s.size, width);
    const bottom = totals.top + headGap + lines.length * s.lead;
    if (bottom <= p.bottom) {
      p.text(caps(pay.heading), p.left, totals.top + capHeight('sans-medium', s.headSize), 'sans-medium', s.headSize, s.headColor, {
        ls: 0.45,
        field: pay.field
      });
      p.lines(lines, p.left, totals.top + headGap + capHeight('sans', s.size), s.lead, 'sans', s.size, INK.text, { field: pay.field });
      p.y = Math.max(p.y, bottom);
      sections = sections.slice(1);
      if (!sections.length) return;
    }
  }
  const gap = 24;
  const n = sections.length;
  const colW = n === 1 ? s.maxWidth : (p.width - gap * (n - 1)) / n;
  const wrapped = sections.map((x) => wrapText(x.text, 'sans', s.size, colW));

  // Start here if every heading fits with its first lines; otherwise on a new page.
  p.y += s.gapBefore;
  p.ensure(headGap + Math.min(2, Math.max(...wrapped.map((w) => w.length))) * s.lead);
  const startPage = p.pages.length - 1;
  const startY = p.y;
  let endPage = startPage;
  let endY = startY;

  sections.forEach((x, i) => {
    const left = p.left + i * (colW + gap);
    let page = startPage;
    let y = startY;
    p.page = p.pages[page];
    p.text(caps(x.heading), left, y + capHeight('sans-medium', s.headSize), 'sans-medium', s.headSize, s.headColor, {
      ls: 0.45,
      field: x.field
    });
    y += headGap;
    for (const line of wrapped[i]) {
      if (y + s.lead > p.bottom) {
        page += 1;
        if (page >= p.pages.length) p.addPage();
        p.page = p.pages[page];
        y = p.tops[page];
      }
      p.text(line, left, y + capHeight('sans', s.size), 'sans', s.size, INK.text, { field: x.field });
      y += s.lead;
    }
    if (page > endPage || (page === endPage && y > endY)) {
      endPage = page;
      endY = y;
    }
  });
  p.page = p.pages[p.pages.length - 1];
  p.y = endPage === p.pages.length - 1 ? endY : p.tops[p.pages.length - 1];
}

function continuationHeader(c: Ctx, size: number) {
  return (p: Pager) => {
    const base = p.m.top + capHeight('serif-strong', size + 1);
    p.text(truncate(c.business.name, 'serif-strong', size + 1, p.width / 2), p.left, base, 'serif-strong', size + 1, INK.text, {
      field: 'business.name'
    });
    p.text(`${c.title} ${c.doc.number} · ${c.L.continued}`, p.right, base, 'sans', size, INK.muted, {
      align: 'right',
      field: 'number'
    });
    p.y = base + 12;
    p.line(p.left, p.y, p.right, p.y, INK.rule, 0.5);
    p.y += 16;
  };
}

function footers(p: Pager, c: Ctx, size: number) {
  const n = p.pages.length;
  p.pages.forEach((page, i) => {
    const y = p.H - p.m.bottom / 2 + 2;
    const left = [c.business.name, `${c.title} ${c.doc.number}`].filter(Boolean).join('  ·  ');
    page.ops.push({ t: 'text', x: p.left, y, text: truncate(left, 'sans', size, p.width * 0.6), font: 'sans', size, color: INK.faint });
    const right = c.L.page(i + 1, n);
    page.ops.push({ t: 'text', x: p.right - textWidth(right, 'sans', size), y, text: right, font: 'sans', size, color: INK.faint });
  });
}

/** The label column width of a pairs block. */
/**
 * Label/value rows fitted to a column: the label column is as wide as the
 * longest label, unless that would wrap a value (dates first switch to their
 * short form); then labels wrap instead.
 */
function fitPairs(pairs: Pair[], width: number, size: number, fit: Ctx['fit']) {
  // Dates must stay on one line; other values (a long PO number) may wrap.
  const valueNeed = Math.max(0, ...pairs.filter((pr) => isDateField(pr.field)).map((pr) => textWidth(pr.value, 'sans', size)));
  const labelNeed = Math.max(0, ...pairs.map((pr) => textWidth(pr.label, 'sans', size))) + 12;
  // Labels may wrap between words ("Bon de / commande") but never inside one ("Bestellnummer").
  const longestWord = Math.max(0, ...pairs.flatMap((pr) => pr.label.split(/\s+/).map((w) => textWidth(w, 'sans', size)))) + 12;
  const lw = Math.max(width * 0.3, longestWord, Math.min(labelNeed, width - valueNeed - 1));
  const rows = pairs.map((pr) => {
    if (isDateField(pr.field) && textWidth(pr.value, 'sans', size) > width - lw) fit.datesTooLong = true;
    return { pr, labels: wrapText(pr.label, 'sans', size, lw - 8), lines: wrapText(pr.value, 'sans', size, width - lw) };
  });
  return { lw, rows, lineCount: rows.reduce((n, r) => n + Math.max(r.labels.length, r.lines.length), 0) };
}

/** Label/value rows; values wrap within the column. Returns the bottom y. */
function pairsBlock(p: Pager, c: Ctx, pairs: Pair[], x: number, y: number, width: number, size: number, lead: number): number {
  const { lw, rows } = fitPairs(pairs, width, size, c.fit);
  for (const { pr, labels, lines } of rows) {
    p.lines(labels, x, y, lead - 1.5, 'sans', size, INK.muted, { field: pr.field });
    p.lines(lines, x + lw, y, lead - 1.5, 'sans', size, INK.text, { field: pr.field });
    y += lead + (Math.max(lines.length, labels.length) - 1) * (lead - 1.5);
  }
  return y;
}

/** The largest size up to `max` at which text fits a width. */
function fitSize(text: string, font: FontKey, max: number, width: number, min = max * 0.6): number {
  const w = textWidth(text, font, max);
  return w <= width ? max : Math.max(min, (max * width) / w);
}

/** Joins segments with a separator, breaking lines only between segments. */
function wrapSegments(segments: string[], sep: string, font: FontKey, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const seg of segments) {
    const next = line ? line + sep + seg : seg;
    if (!line || textWidth(next, font, size) <= width) line = next;
    else {
      lines.push(line);
      line = seg;
    }
  }
  if (line) lines.push(line);
  return lines.flatMap((l) => wrapText(l, font, size, width));
}

// ─── Layouts ────────────────────────────────────────────────────────────────

function capsLabel(p: Pager, text: string, x: number, y: number, size: number, color: string, align: Align = 'left') {
  p.text(caps(text), x, y, 'sans-medium', size, color, { ls: 0.45, align });
}

/** Classic: letterhead, a hairline, three columns of details, quiet table. */
function classic(c: Ctx, W: number, H: number): Pager {
  const p = new Pager(W, H, { top: 58, right: 60, bottom: 62, left: 60 }, continuationHeader(c, 8.5));
  const top = p.y;

  // Letterhead (left)
  let ly = top;
  const logo = fitLogo(c, 150, 46);
  if (logo) {
    p.image(logo.href, p.left, ly, logo.w, logo.h, 'logo');
    ly += logo.h + 14;
  }
  const nameLines = wrapText(c.business.name || ' ', 'serif-display', 19, p.width * 0.55);
  ly += capHeight('serif-display', 19);
  p.lines(nameLines, p.left, ly, 22, 'serif-display', 19, INK.text, { field: 'business.name' });
  ly += (nameLines.length - 1) * 22 + 15;
  for (const l of businessLines(c)) {
    p.text(l.text, p.left, ly, 'sans', 8.5, INK.muted, { field: l.field });
    ly += 12;
  }

  // Title (right)
  let ry = top + capHeight('serif-display', 32);
  p.text(c.title, p.right, ry, 'serif-display', 32, c.accent, { align: 'right', field: 'kind' });
  ry += 20;
  p.text(`${c.L.number} ${c.doc.number}`, p.right, ry, 'sans-medium', 9.5, INK.text, { align: 'right', field: 'number' });
  ry += 10;
  const tag = statusTag(p, c, p.right, ry);
  if (tag) ry += tag + 4;

  p.y = Math.max(ly - 12 + descent('sans', 8.5), ry) + 26;
  p.line(p.left, p.y, p.right, p.y, INK.rule, 0.75);
  p.y += 24;

  // Billed to | Details | Amount due
  const colGap = 22;
  const w1 = p.width * 0.34;
  const w3 = p.width * 0.27;
  const w2 = p.width - w1 - w3 - colGap * 2;
  const x2 = p.left + w1 + colGap;
  const x3 = p.right;
  const headBase = p.y + capHeight('sans-medium', 7);
  capsLabel(p, c.L.billTo, p.left, headBase, 7, INK.muted);
  capsLabel(p, c.estimate ? c.L.estimate : c.L.invoice, x2, headBase, 7, INK.muted);
  const head = headlineAmount(c);
  capsLabel(p, head.label, x3, headBase, 7, INK.muted, 'right');
  let y1 = headBase + 17;
  if (c.client) {
    for (const l of wrapText(c.client.name, 'sans-strong', 10, w1)) {
      p.text(l, p.left, y1, 'sans-strong', 10, INK.text, { field: 'client' });
      y1 += 14;
    }
    for (const l of clientLines(c))
      for (const wl of wrapText(l.text, 'sans', 9, w1)) {
        p.text(wl, p.left, y1, 'sans', 9, INK.muted, { field: l.field });
        y1 += 13;
      }
  } else {
    p.text('—', p.left, y1, 'sans', 10, INK.faint, { field: 'client' });
    y1 += 14;
  }
  const y2 = pairsBlock(p, c, detailPairs(c), x2, headBase + 17, w2, 9, 14);
  let y3 = headBase + 10 + capHeight('serif-display', 24);
  p.text(head.value, x3, y3, 'serif-display', fitSize(head.value, 'serif-display', 24, w3), c.accent, {
    align: 'right',
    field: 'total'
  });
  y3 += 17;
  p.text(dueText(c, w3), x3, y3, 'sans', 9, INK.muted, { align: 'right', field: 'dueDate' });
  p.y = Math.max(y1, y2, y3) + 22;

  itemsTable(p, c, {
    size: 9,
    lead: 12.5,
    padTop: 9,
    padBottom: 9,
    headSize: 6.8,
    headH: 22,
    headTint: false,
    headColor: INK.muted,
    ruleUnderHead: INK.text,
    rowRule: INK.hairline
  });
  const totalsAt = totalsBlock(p, c, { size: 9, lead: 17, width: 232, strongFont: 'serif-strong', strongSize: 12.5, tintBalance: false });
  textSections(p, c, {
    size: 8.5,
    lead: 12.5,
    headSize: 6.8,
    headColor: INK.muted,
    maxWidth: p.width * 0.64,
    gapBefore: 26
  }, totalsAt);
  footers(p, c, 7.5);
  return p;
}

/** Modern: big serif title, a tinted summary band, and a tinted table head. */
function modern(c: Ctx, W: number, H: number): Pager {
  const p = new Pager(W, H, { top: 54, right: 54, bottom: 60, left: 54 }, continuationHeader(c, 8.5));
  const top = p.y;

  // Business (left), logo (right)
  const logo = fitLogo(c, 120, 40);
  let ly = top + capHeight('sans-strong', 9.5);
  p.text(c.business.name, p.left, ly, 'sans-strong', 9.5, INK.text, { field: 'business.name' });
  ly += 13;
  for (const l of businessLines(c)) {
    p.text(l.text, p.left, ly, 'sans', 8, INK.muted, { field: l.field });
    ly += 11.5;
  }
  if (logo) p.image(logo.href, p.right - logo.w, top, logo.w, logo.h, 'logo');
  p.y = Math.max(ly, top + (logo?.h ?? 0)) + 30;

  // Title row
  const titleBase = p.y + capHeight('serif-display', 46);
  p.text(c.title, p.left, titleBase, 'serif-display', 46, INK.text, { field: 'kind' });
  p.text(c.doc.number, p.right, titleBase, 'sans-medium', 10, INK.text, { align: 'right', field: 'number' });
  statusTag(p, c, p.right, titleBase - 34);
  p.y = titleBase + 22;

  // Summary band
  const bandTop = p.y;
  const pad = 18;
  const colGap = 20;
  const inner = p.width;
  const wA = inner * 0.3;
  const wB = inner * 0.31;
  const xA = p.left;
  const xB = xA + wA + colGap;
  const xC = xB + wB + colGap;
  const wC = p.right - xC;
  // Measure heights first so the band can be drawn behind the text.
  const cLines = c.client ? [c.client.name, ...clientLines(c).map((l) => l.text)] : ['—'];
  const wrappedClient = cLines.flatMap((l, i) => wrapText(l, i === 0 ? 'sans-strong' : 'sans', 9, wB).map((t) => ({ t, first: i === 0 })));
  const pairs = detailPairs(c);
  const pairCount = fitPairs(pairs, wC, 9, c.fit).lineCount;
  const contentH = Math.max(14 + 34 + 16, 14 + wrappedClient.length * 13, 14 + pairCount * 13.5);
  const bandH = pad + contentH + pad - 4;
  p.rect(p.left - 14, bandTop, p.width + 28, bandH, { fill: c.tint });
  const headBase = bandTop + pad + capHeight('sans-medium', 6.8);
  const head = headlineAmount(c);
  capsLabel(p, head.label, xA, headBase, 6.8, c.accent);
  capsLabel(p, c.L.billTo, xB, headBase, 6.8, c.accent);
  capsLabel(p, c.estimate ? c.L.estimate : c.L.invoice, xC, headBase, 6.8, c.accent);
  const amtBase = headBase + 12 + capHeight('serif-display', 27);
  p.text(head.value, xA, amtBase, 'serif-display', fitSize(head.value, 'serif-display', 27, wA), INK.text, { field: 'total' });
  p.text(dueText(c, wA), xA, amtBase + 17, 'sans', 9, INK.muted, { field: 'dueDate' });
  let yB = headBase + 18;
  for (const l of wrappedClient) {
    p.text(l.t, xB, yB, l.first ? 'sans-strong' : 'sans', 9, l.first ? INK.text : INK.muted, { field: 'client' });
    yB += 13;
  }
  pairsBlock(p, c, pairs, xC, headBase + 18, wC, 9, 14);
  p.y = bandTop + bandH + 26;

  itemsTable(p, c, {
    size: 9,
    lead: 12.5,
    padTop: 10,
    padBottom: 9,
    headSize: 6.8,
    headH: 24,
    headTint: true,
    headColor: c.accent,
    ruleUnderHead: '',
    rowRule: INK.hairline
  });
  p.line(p.left - 14, p.y, p.right + 14, p.y, INK.rule, 0.5);
  const totalsAt = totalsBlock(p, c, { size: 9, lead: 17, width: 240, strongFont: 'serif-strong', strongSize: 13, tintBalance: true });
  textSections(p, c, {
    size: 8.5,
    lead: 12.5,
    headSize: 6.8,
    headColor: c.accent,
    maxWidth: p.width * 0.66,
    gapBefore: 28
  }, totalsAt);
  footers(p, c, 7.5);
  return p;
}

/** Compact: one-line masthead, a details strip, small type, more rows per page. */
function compact(c: Ctx, W: number, H: number): Pager {
  const p = new Pager(W, H, { top: 40, right: 42, bottom: 48, left: 42 }, continuationHeader(c, 8));
  const top = p.y;
  const logo = fitLogo(c, 90, 30);
  let x = p.left;
  if (logo) {
    p.image(logo.href, x, top, logo.w, logo.h, 'logo');
    x += logo.w + 12;
  }
  const nameBase = top + capHeight('serif-strong', 14) + (logo ? Math.max(0, (logo.h - 26) / 2) : 0);
  p.text(c.business.name, x, nameBase, 'serif-strong', 14, INK.text, { field: 'business.name' });
  const addr = businessLines(c);
  const addrLines = wrapSegments(addr.map((l) => l.text), '  ·  ', 'sans', 7.5, p.right - x - 150);
  p.lines(addrLines, x, nameBase + 13, 10, 'sans', 7.5, INK.muted, { field: 'business.address' });
  capsLabel(p, c.title, p.right, top + capHeight('sans-medium', 7.5), 7.5, c.accent, 'right');
  p.text(c.doc.number, p.right, top + 12 + capHeight('serif-strong', 13), 'serif-strong', 13, INK.text, { align: 'right', field: 'number' });
  statusTag(p, c, p.right, nameBase + 12);
  p.y = Math.max(nameBase + 13 + (addrLines.length - 1) * 10 + 4, top + (logo?.h ?? 0), nameBase + 28) + 14;
  p.line(p.left, p.y, p.right, p.y, INK.text, 0.75);
  p.y += 14;

  // Details strip
  const head = headlineAmount(c);
  // Compact starts from medium dates (see layoutSheet); the whole document
  // goes numeric (10/12/2026) if a column is still too narrow.
  const pairs = detailPairs(c);
  // Each detail column is as wide as its label or value needs (dates stay on
  // one line), sharing what's left; it may borrow from "Bill to" if it must.
  const valueW = (pr: Pair) => textWidth(pr.value, 'sans', 8.5);
  const need = pairs.map((pr) => Math.max(textWidth(caps(pr.label), 'sans-medium', 6.3, 0.45), valueW(pr)) + 12);
  const needed = need.reduce((a, b) => a + b, 0);
  const pairArea = Math.min(Math.max(p.width * 0.5, needed), p.width * 0.58);
  const slack = pairArea - needed;
  const pairW = need.map((n) => (slack >= 0 ? n + slack / need.length : (n * pairArea) / needed));
  const cols = [
    { label: c.L.billTo, w: 0.8 - pairArea / p.width },
    ...pairs.map((pr, i) => ({ label: pr.label, w: pairW[i] / p.width })),
    { label: head.label, w: 0.2 }
  ];
  let cx = p.left;
  const hb = p.y + capHeight('sans-medium', 6.3);
  const vb = hb + 13;
  let maxY = vb;
  cols.forEach((col, i) => {
    const w = p.width * col.w;
    const last = i === cols.length - 1;
    capsLabel(p, col.label, last ? p.right : cx, hb, 6.3, INK.muted, last ? 'right' : 'left');
    if (i === 0) {
      let yy = vb;
      const lines = c.client ? [c.client.name, ...clientLines(c).map((l) => l.text)] : ['—'];
      lines.forEach((l, k) => {
        for (const wl of wrapText(l, k === 0 ? 'sans-strong' : 'sans', 8.5, w - 14)) {
          p.text(wl, cx, yy, k === 0 ? 'sans-strong' : 'sans', 8.5, k === 0 ? INK.text : INK.muted, { field: 'client' });
          yy += 11.5;
        }
      });
      maxY = Math.max(maxY, yy);
    } else if (last) {
      p.text(head.value, p.right, vb + 3, 'serif-strong', fitSize(head.value, 'serif-strong', 13, w), c.accent, {
        align: 'right',
        field: 'total'
      });
    } else {
      const pr = pairs[i - 1];
      if (isDateField(pr.field) && valueW(pr) > w - 8) c.fit.datesTooLong = true;
      const lines = wrapText(pr.value, 'sans', 8.5, w - 8);
      p.lines(lines, cx, vb, 11.5, 'sans', 8.5, INK.text, { field: pr.field });
      maxY = Math.max(maxY, vb + lines.length * 11.5);
    }
    cx += w;
  });
  p.y = Math.max(maxY, vb + 12) + 12;

  itemsTable(p, c, {
    size: 8.2,
    lead: 11,
    padTop: 6,
    padBottom: 6,
    headSize: 6.3,
    headH: 18,
    headTint: false,
    headColor: INK.muted,
    ruleUnderHead: INK.text,
    rowRule: INK.hairline
  });
  const totalsAt = totalsBlock(p, c, { size: 8.5, lead: 14.5, width: 210, strongFont: 'serif-strong', strongSize: 11.5, tintBalance: false });
  textSections(p, c, {
    size: 8,
    lead: 11.5,
    headSize: 6.3,
    headColor: INK.muted,
    maxWidth: p.width,
    gapBefore: 18
  }, totalsAt);
  footers(p, c, 7);
  return p;
}

const layouts: Record<LayoutId, (c: Ctx, W: number, H: number) => Pager> = { classic, modern, compact };

// ─── Entry ──────────────────────────────────────────────────────────────────

/** Whether a page has no line items: only the totals, payment, notes, or terms (and the running header). */
function lacksRows(page: SheetPage): boolean {
  return !page.ops.some((op) => 'field' in op && op.field?.startsWith('item:'));
}

export function layoutSheet(raw: LayoutInput): Sheet {
  const input = { doc: raw.doc, ...docParties(raw.doc, raw.business, raw.client) };
  const paper = config.papers[input.doc.paper] ?? config.papers.letter;
  const build = layouts[input.doc.layout] ?? classic;
  // One date format for the whole document: the longest whose dates all fit
  // on one line (Compact starts at the medium form).
  const styles: DateStyle[] = input.doc.layout === 'compact' ? ['medium', 'numeric'] : ['long', 'medium', 'numeric'];
  let c = buildCtx(input, styles[0]);
  let p = build(c, paper.width, paper.height);
  for (const style of styles.slice(1)) {
    if (!c.fit.datesTooLong) break;
    c = buildCtx(input, style);
    p = build(c, paper.width, paper.height);
  }
  // Never end on a page without line items (the totals, payment, notes, or
  // terms alone): carry the last rows over with them, at least two where there
  // are, as long as that doesn't add a page.
  const rows = input.doc.items.filter(isVisibleItem).length;
  if (p.pages.length > 1 && lacksRows(p.pages[p.pages.length - 1])) {
    for (let keep = Math.min(2, rows - 1); keep >= 1 && keep <= Math.min(12, rows - 1); keep++) {
      const q = build({ ...c, keepTail: keep }, paper.width, paper.height);
      if (q.pages.length <= p.pages.length && !lacksRows(q.pages[q.pages.length - 1])) {
        p = q;
        break;
      }
    }
  }
  for (const page of p.pages) page.fields = fieldBoxes(page.ops);
  const clientName = input.client?.name ?? '';
  return {
    paper: input.doc.paper,
    pages: p.pages,
    meta: {
      title: `${c.title} ${input.doc.number}${clientName ? ` — ${clientName}` : ''}`,
      author: input.business.name,
      subject: `${c.title} ${input.doc.number} · ${headlineAmount(c).value}`,
      lang: c.locale,
      keywords: [c.title, input.doc.number, clientName, input.doc.currency].filter(Boolean)
    }
  };
}

/** Click targets: the area each field's ink covers, merged when adjacent. */
/**
 * Sheet fields with no input of their own: computed figures and the document
 * title. They aren't clickable (subtotal and total follow from the lines,
 * discount, taxes, and shipping, which are).
 */
const DERIVED_FIELDS = new Set(['subtotal', 'total', 'kind']);

function fieldBoxes(ops: Op[]): FieldBox[] {
  const boxes: FieldBox[] = [];
  for (const op of ops) {
    if (!('field' in op) || !op.field || DERIVED_FIELDS.has(op.field)) continue;
    let b: FieldBox;
    if (op.t === 'text') {
      const w = textWidth(op.text, op.font, op.size, op.ls ?? 0);
      const a = ascent(op.font, op.size) * 0.82;
      b = { field: op.field, x: op.x - 3, y: op.y - a - 2, w: w + 6, h: a + descent(op.font, op.size) * 0.7 + 4 };
    } else if (op.t === 'rect' || op.t === 'image') {
      b = { field: op.field, x: op.x - 2, y: op.y - 2, w: op.w + 4, h: op.h + 4 };
    } else continue;
    const near = boxes.find(
      (o) =>
        o.field === b.field &&
        b.y <= o.y + o.h + 6 &&
        o.y <= b.y + b.h + 6 &&
        b.x <= o.x + o.w + 24 &&
        o.x <= b.x + b.w + 24
    );
    if (near) {
      const x = Math.min(near.x, b.x);
      const y = Math.min(near.y, b.y);
      near.w = Math.max(near.x + near.w, b.x + b.w) - x;
      near.h = Math.max(near.y + near.h, b.y + b.h) - y;
      near.x = x;
      near.y = y;
    } else boxes.push(b);
  }
  return boxes;
}

/** Mixes two hex colors; `amount` is the share of `a`. */
export function mix(a: string, b: string, amount: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number) =>
    Math.round(((pa >> shift) & 255) * amount + ((pb >> shift) & 255) * (1 - amount));
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}

