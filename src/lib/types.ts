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
  website: string;
  logo: Logo | null;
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
  termsText: string;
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
  createdAt: string;
  updatedAt: string;
}

export interface Settings {
  activeBusinessId: string;
  currentDocId: string | null;
  /** Last sequence number used, by `${businessId}:${kind}:${scope}`. */
  counters: Record<string, number>;
}

/** Everything Billfold stores, as written to a JSON backup. */
export interface Dataset {
  businesses: Business[];
  clients: Client[];
  services: Service[];
  docs: Doc[];
  settings: Settings;
}
