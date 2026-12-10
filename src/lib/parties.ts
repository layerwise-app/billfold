/**
 * Who a document is from and to. Drafts follow the live business and client;
 * once a document leaves draft it keeps a frozen copy of their details, so
 * renaming the business or moving a client never rewrites a sent invoice.
 */
import { config } from '~/billfold.config';
import type { Business, Client, Dataset, Doc, FrozenBusiness, FrozenClient, Logo } from '~/lib/types';
import { repairDataset } from '~/lib/validate';

/** A short, stable key for a logo image (FNV-1a over the data URL). */
export function logoKey(logo: Logo): string {
  const s = logo.dataUrl;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `logo-${(h >>> 0).toString(36)}-${s.length.toString(36)}`;
}

export function freezeBusiness(b: Business): FrozenBusiness {
  return {
    name: b.name,
    email: b.email,
    phone: b.phone,
    address: b.address,
    taxId: b.taxId,
    taxIdLabel: b.taxIdLabel,
    website: b.website,
    accent: b.accent,
    paymentInstructions: b.paymentInstructions,
    logoKey: b.logo ? logoKey(b.logo) : null
  };
}

export function freezeClient(c: Client | null): FrozenClient | null {
  if (!c) return null;
  return { name: c.name, contact: c.contact, email: c.email, address: c.address, taxId: c.taxId, taxIdLabel: c.taxIdLabel };
}

/** Adds the business's current logo to its archive, if a frozen copy needs it. */
export function archiveLogo(b: Business): Business {
  if (!b.logo) return b;
  const key = logoKey(b.logo);
  if (b.logoArchive?.[key]) return b;
  return { ...b, logoArchive: { ...b.logoArchive, [key]: b.logo } };
}

/**
 * Freezes or thaws a document to match its status: anything past draft keeps
 * the details it has (or takes the live ones now); a draft follows live ones.
 * Returns the business too when its logo archive had to grow.
 */
export function syncFrozen(doc: Doc, business: Business | undefined, client: Client | null): { doc: Doc; business?: Business } {
  if (doc.status === 'draft') return doc.frozen ? { doc: { ...doc, frozen: null } } : { doc };
  if (doc.frozen || !business) return { doc };
  const archived = archiveLogo(business);
  return {
    doc: { ...doc, frozen: { business: freezeBusiness(business), client: freezeClient(client) } },
    business: archived === business ? undefined : archived
  };
}

/** The business and client as this document prints them. */
export function docParties(
  doc: Doc,
  business: Business,
  client: Client | null
): { business: Business; client: Client | null } {
  const f = doc.frozen;
  if (!f) return { business, client };
  const logo = f.business.logoKey
    ? (business.logoArchive?.[f.business.logoKey] ??
      (business.logo && logoKey(business.logo) === f.business.logoKey ? business.logo : null))
    : null;
  const frozenBusiness: Business = { ...business, ...f.business, logo };
  const frozenClient: Client | null = f.client
    ? {
        ...(client ?? {
          id: doc.clientId ?? 'frozen',
          language: doc.language,
          currency: doc.currency,
          createdAt: doc.createdAt,
          updatedAt: doc.updatedAt
        }),
        ...f.client
      }
    : null;
  return { business: frozenBusiness, client: frozenClient };
}

/** The client name a document shows, frozen or live. */
export function docClientName(doc: Doc, clients: Map<string, Client> | Client[]): string {
  if (doc.frozen) return doc.frozen.client?.name ?? '';
  const map = clients instanceof Map ? clients : new Map(clients.map((c) => [c.id, c]));
  return (doc.clientId && map.get(doc.clientId)?.name) || '';
}

/** The business name a document shows, frozen or live. */
export function docBusinessName(doc: Doc, businesses: Business[]): string {
  if (doc.frozen) return doc.frozen.business.name;
  return businesses.find((b) => b.id === doc.businessId)?.name ?? '';
}

/**
 * Fills fields added after a dataset was first saved (or exported): tax ID
 * labels, estimate terms, and frozen details for documents already sent.
 */
export function normalizeDataset(raw: Dataset): Dataset {
  // Mistyped or missing fields get safe defaults first (a damaged record never stops the app).
  const data = repairDataset(raw);
  let businesses = data.businesses.map((b) => ({
    ...b,
    taxIdLabel: typeof b.taxIdLabel === 'string' ? b.taxIdLabel : 'Tax ID',
    estimateTermsText: typeof b.estimateTermsText === 'string' ? b.estimateTermsText : '',
    invoicePattern: b.invoicePattern || config.defaults.invoicePattern,
    estimatePattern: b.estimatePattern || config.defaults.estimatePattern
  }));
  const clients = data.clients.map((c) => ({ ...c, taxIdLabel: typeof c.taxIdLabel === 'string' ? c.taxIdLabel : 'Tax ID' }));
  const clientById = new Map(clients.map((c) => [c.id, c]));
  const docs = data.docs.map((d) => {
    const doc: Doc = { ...d, frozen: d.frozen ?? null };
    const bi = businesses.findIndex((b) => b.id === doc.businessId);
    const r = syncFrozen(doc, businesses[bi], doc.clientId ? clientById.get(doc.clientId) ?? null : null);
    if (r.business) businesses = businesses.map((b, i) => (i === bi ? r.business! : b));
    return r.doc;
  });
  return { ...data, businesses, clients, docs };
}
