import type { LanguageCode, LayoutId, PaperId } from '~/billfold.config';

export type DocKind = 'invoice' | 'estimate';
export type InvoiceStatus = 'draft' | 'sent' | 'partial' | 'paid' | 'void';
export type EstimateStatus = 'draft' | 'sent' | 'accepted' | 'declined';
export type DocStatus = InvoiceStatus | EstimateStatus;
/** What the list and the sheet show: the stored status, or "overdue". */
export type DisplayStatus = DocStatus | 'overdue';

export type TermsId = 'receipt' | 'net7' | 'net15' | 'net30' | 'net60' | 'date';

/** A date without a time or zone, `YYYY-MM-DD`. */
export type ISODate = string;

export interface Logo {
  /** A data URL (PNG, JPEG, WebP, or SVG). */
  dataUrl: string;
  width: number;
  height: number;
}

export interface Business {
  id: string;
  name: string;
  email: string;
  phone: string;
  /** Free text; one line per address line. */
  address: string;
  taxId: string;
  /** Printed before the tax ID exactly as typed, like "EIN" or "VAT no.". */
  taxIdLabel: string;
  website: string;
  logo: Logo | null;
  /**
   * Logos that sent documents still print, by key (see `logoKey`). A sent
   * invoice keeps the logo it was sent with after the logo changes.
   */
  logoArchive?: Record<string, Logo>;
  /** The accent ("ink") color for this business's invoices and interface. */
  accent: string;
  /** Free text printed on every invoice, like bank details. */
  paymentInstructions: string;
  currency: string;
  layout: LayoutId;
  paper: PaperId;
  invoicePattern: string;
  estimatePattern: string;
  terms: TermsId;
  notes: string;
  /** Default terms for new invoices. */
  termsText: string;
  /** Default terms for new estimates, which have no due date. */
  estimateTermsText: string;
  createdAt: string;
  updatedAt: string;
}

export interface Client {
  id: string;
  name: string;
  /** Person to address, like "Attn: Mara Lind". */
  contact: string;
  email: string;
  address: string;
  taxId: string;
  /** Printed before the tax ID exactly as typed, like "NIF" or "VAT no.". */
  taxIdLabel: string;
  language: LanguageCode;
  currency: string;
  createdAt: string;
  updatedAt: string;
}

export interface Service {
  id: string;
  name: string;
  unit: string;
  /** Rate as a decimal string in major units, like "125" or "89.50". */
  rate: string;
  createdAt: string;
  updatedAt: string;
}

export interface LineItem {
  id: string;
  description: string;
  /** Decimal string, like "1.5". */
  quantity: string;
  unit: string;
  /** Integer minor units of the document currency. */
  rate: number;
  /** Ids of the document taxes that apply to this line. */
  taxIds: string[];
}

export interface TaxDef {
  id: string;
  name: string;
  /** Percent as a decimal string, like "8.875". */
  rate: string;
  /** Inclusive taxes are already inside the line prices. */
  inclusive: boolean;
}

export interface Discount {
  kind: 'none' | 'percent' | 'amount';
  /** Percent as a decimal string. */
  percent: string;
  /** Integer minor units. */
  amount: number;
}

export interface Payment {
  id: string;
  date: ISODate;
  /** Integer minor units. */
  amount: number;
  method: string;
}

/** The business details a sent document keeps, whatever changes later. */
export interface FrozenBusiness {
  name: string;
  email: string;
  phone: string;
  address: string;
  taxId: string;
  taxIdLabel: string;
  website: string;
  accent: string;
  paymentInstructions: string;
  /** Key into the business's `logoArchive`, or null for no logo. */
  logoKey: string | null;
}

/** The client details a sent document keeps. */
export interface FrozenClient {
  name: string;
  contact: string;
  email: string;
  address: string;
  taxId: string;
  taxIdLabel: string;
}

export interface Doc {
  id: string;
  kind: DocKind;
  businessId: string;
  clientId: string | null;
  number: string;
  status: DocStatus;
  issueDate: ISODate;
  terms: TermsId;
  dueDate: ISODate;
  poNumber: string;
  currency: string;
  language: LanguageCode;
  layout: LayoutId;
  paper: PaperId;
  items: LineItem[];
  taxes: TaxDef[];
  discount: Discount;
  /** Integer minor units. */
  shipping: number;
  notes: string;
  termsText: string;
  payments: Payment[];
  /** For an invoice made from an estimate. */
  sourceEstimateId: string | null;
  /** For an estimate converted to an invoice. */
  convertedInvoiceId: string | null;
  /**
   * Set once the document leaves draft: the business and client details it
   * was sent with. Drafts (null) follow the live business and client.
   */
  frozen: { business: FrozenBusiness; client: FrozenClient | null } | null;
  createdAt: string;
  updatedAt: string;
}

export interface Settings {
  activeBusinessId: string;
  currentDocId: string | null;
  /** Last sequence number used, by `${businessId}:${kind}:${scope}`. */
  counters: Record<string, number>;
  /** The visitor chose to keep exploring the sample (hides the first-run banner). */
  sampleDismissed?: boolean;
}

/** Everything Billfold stores, as written to a JSON backup. */
export interface Dataset {
  businesses: Business[];
  clients: Client[];
  services: Service[];
  docs: Doc[];
  settings: Settings;
}
