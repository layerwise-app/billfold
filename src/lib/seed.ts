/**
 * The sample business a first-time visitor sees: Fern & Fathom Studio, a
 * two-person design studio in Portland, Oregon. Dates are relative to today so
 * the sample always spans the last six months. Replace this file to ship a
 * different sample (see the README).
 */
import { normalizeDataset } from '~/lib/parties';
import { config } from '~/billfold.config';
import type { LanguageCode, LayoutId } from '~/billfold.config';
import { computeTotals } from '~/lib/calc';
import { addDays } from '~/lib/dates';
import { counterKey, formatDocNumber, numberScope } from '~/lib/numbering';
import { sampleLogoDataUrl } from '~/lib/sample-logo';
import type {
  Business,
  Client,
  Dataset,
  Discount,
  Doc,
  DocStatus,
  ISODate,
  LineItem,
  Payment,
  Service,
  TaxDef,
  TermsId
} from '~/lib/types';

export const SAMPLE_BUSINESS_ID = 'biz-fern-fathom';
/** The draft invoice the home page opens on a first visit. */
export const SAMPLE_CURRENT_DOC_ID = 'ff-inv-12';
/** Documents the template pages open. */
export const SAMPLE_DOC_FOR_PAGE = {
  home: 'ff-inv-12',
  invoiceTemplate: 'ff-inv-09',
  estimateTemplate: 'ff-est-01',
  freelanceInvoice: 'ff-inv-08'
} as const;

const stamp = (d: ISODate) => `${d}T17:00:00.000Z`;

export function createSampleData(today: ISODate): Dataset {
  const day = (offset: number) => addDays(today, offset);
  const created = stamp(day(-180));

  const business: Business = {
    id: SAMPLE_BUSINESS_ID,
    name: 'Fern & Fathom Studio',
    email: 'hello@fernandfathom.studio',
    phone: '(503) 555-0148',
    address: '1127 SE Alder Street, Studio 4\nPortland, OR 97214',
    taxId: '93-4417206',
    taxIdLabel: 'EIN',
    website: 'fernandfathom.studio',
    logo: { dataUrl: sampleLogoDataUrl, width: 240, height: 240 },
    accent: '#1f4b43',
    paymentInstructions:
      'ACH or wire transfer to Fern & Fathom Studio LLC, Riverbend Credit Union, account ending 2208. Checks payable to Fern & Fathom Studio LLC. Please include the invoice number with your payment.',
    currency: 'USD',
    layout: 'classic',
    paper: 'letter',
    invoicePattern: 'FF-{YYYY}-{###}',
    estimatePattern: 'FF-EST-{YY}{##}',
    terms: 'net30',
    notes: 'Thank you. It is a pleasure making things with you.',
    termsText:
      'A late fee of 1.5% per month applies to balances unpaid 15 days after the due date. Final files are released on payment in full.',
    estimateTermsText:
      'Prices hold for the period above. On acceptance we invoice half to begin and the rest on delivery. Two rounds of revisions are included.',
    createdAt: created,
    updatedAt: created
  };

  const client = (
    id: string,
    name: string,
    contact: string,
    email: string,
    address: string,
    language: LanguageCode,
    currency: string,
    taxId = '',
    taxIdLabel = 'Tax ID'
  ): Client => ({ id, name, contact, email, address, taxId, taxIdLabel, language, currency, createdAt: created, updatedAt: created });

  const clients: Client[] = [
    client(
      'cl-halcyon',
      'Halcyon Tea Co.',
      'Attn: Mara Lindqvist',
      'accounts@halcyontea.co',
      '418 Western Avenue, Suite 210\nSeattle, WA 98101',
      'en',
      'USD'
    ),
    client(
      'cl-northlight',
      'Northlight Climbing Gym',
      'Attn: Theo Okafor',
      'theo@northlightclimbing.com',
      '2250 NE Division Street\nBend, OR 97701',
      'en',
      'USD'
    ),
    client(
      'cl-varga',
      'Dr. Ines Varga',
      'Clínica Dental Varga',
      'consulta@clinicavarga.es',
      'Calle de Fuencarral 96, 2.º\n28004 Madrid\nEspaña',
      'es',
      'EUR',
      'X4471220K',
      'NIF'
    ),
    client(
      'cl-copperline',
      'Copperline Bikes',
      'À l’attention de Juliette Arsenault',
      'comptes@copperlinebikes.ca',
      '5340, boulevard Saint-Laurent\nMontréal (Québec) H2T 1S1\nCanada',
      'fr',
      'USD'
    ),
    client(
      'cl-marigold',
      'Marigold Arts Festival',
      'Attn: Priya Raman, Festival Director',
      'priya@marigoldarts.org',
      'PO Box 14402\nPortland, OR 97293',
      'en',
      'USD'
    )
  ];

  const service = (id: string, name: string, unit: string, rate: string): Service => ({
    id,
    name,
    unit,
    rate,
    createdAt: created,
    updatedAt: created
  });
  const services: Service[] = [
    service('svc-identity', 'Brand identity system', 'project', '4800'),
    service('svc-direction', 'Design & art direction', 'hr', '135'),
    service('svc-illustration', 'Illustration', 'hr', '115'),
    service('svc-packaging', 'Packaging design', 'SKU', '950'),
    service('svc-web', 'Web page design', 'page', '650'),
    service('svc-production', 'Print production', 'hr', '95'),
    service('svc-proofs', 'Printed label proofs', 'set', '85'),
    service('svc-photo', 'Photo shoot art direction', 'day', '1100')
  ];

  const waTax: TaxDef = { id: 'tax-wa', name: 'WA sales tax', rate: '10.35', inclusive: false };
  let itemSeq = 0;
  const item = (description: string, quantity: string, unit: string, rate: number, taxIds: string[] = []): LineItem => ({
    id: `it-${String(++itemSeq).padStart(3, '0')}`,
    description,
    quantity,
    unit,
    rate,
    taxIds
  });
  const noDiscount: Discount = { kind: 'none', percent: '', amount: 0 };
  const tenPercent: Discount = { kind: 'percent', percent: '10', amount: 0 };

  interface Spec {
    id: string;
    kind?: Doc['kind'];
    clientId: string;
    issue: number;
    terms: TermsId;
    status: DocStatus;
    items: LineItem[];
    taxes?: TaxDef[];
    discount?: Discount;
    shipping?: number;
    payments?: Payment[];
    notes?: string;
    po?: string;
    layout?: LayoutId;
    sourceEstimateId?: string;
    convertedInvoiceId?: string;
  }

  const termDays: Record<TermsId, number> = { receipt: 0, net7: 7, net15: 15, net30: 30, net60: 60, date: 30 };
  const pay = (id: string, offset: number, amount: number, method: string): Payment => ({
    id,
    date: day(offset),
    amount,
    method
  });

  const specs: Spec[] = [
    {
      id: 'ff-inv-01',
      clientId: 'cl-halcyon',
      issue: -170,
      terms: 'net30',
      status: 'paid',
      items: [
        item('Brand identity system\nDiscovery workshop, logo suite, color and type system, brand guidelines', '1', 'project', 480000),
        item('Tea tin packaging direction', '12', 'hr', 13500)
      ],
      payments: [pay('pay-01', -146, 642000, 'ACH transfer')]
    },
    {
      id: 'ff-inv-02',
      clientId: 'cl-northlight',
      issue: -158,
      terms: 'net15',
      status: 'paid',
      items: [
        item('Wayfinding signage design\nLobby, bouldering cave, and locker rooms', '1', 'project', 320000),
        item('Print production', '6', 'hr', 9500)
      ],
      payments: [pay('pay-02', -147, 377000, 'Check')]
    },
    {
      id: 'ff-inv-03',
      clientId: 'cl-marigold',
      issue: -146,
      terms: 'net30',
      status: 'paid',
      discount: tenPercent,
      notes: 'Nonprofit rate: 10% off design services.',
      items: [item('Festival poster series', '3', 'poster', 120000), item('Illustration', '14', 'hr', 11500)],
      payments: [pay('pay-03a', -130, 200000, 'ACH transfer'), pay('pay-03b', -112, 158900, 'ACH transfer')]
    },
    {
      id: 'ff-inv-04',
      clientId: 'cl-copperline',
      issue: -127,
      terms: 'net30',
      status: 'paid',
      layout: 'compact',
      items: [
        item('Mise en page du catalogue printemps\n48 pages, édition bilingue', '48', 'page', 8500),
        item('Direction artistique, séance photo', '1', 'jour', 110000)
      ],
      payments: [pay('pay-04', -101, 518000, 'Virement bancaire')]
    },
    {
      id: 'ff-inv-05',
      clientId: 'cl-varga',
      issue: -109,
      terms: 'net30',
      status: 'paid',
      notes: 'Gracias por confiar en nosotros.',
      items: [
        item('Identidad visual para la clínica\nLogotipo, papelería y señalética', '1', 'proyecto', 360000),
        item('Diseño de página web', '4', 'página', 52000)
      ],
      payments: [pay('pay-05', -90, 568000, 'Transferencia SEPA')]
    },
    {
      id: 'ff-inv-06',
      clientId: 'cl-halcyon',
      issue: -90,
      terms: 'net30',
      status: 'paid',
      taxes: [waTax],
      shipping: 2800,
      items: [
        item('Packaging design\nWinter Solstice, Ember Oolong, Harbor Fog', '3', 'SKU', 95000),
        item('Printed label proofs\nMatte stock, three rounds', '3', 'set', 8500, ['tax-wa'])
      ],
      payments: [pay('pay-06', -61, 316194, 'ACH transfer')]
    },
    {
      id: 'ff-inv-07',
      clientId: 'cl-northlight',
      issue: -74,
      terms: 'net15',
      status: 'void',
      notes: 'Voided: the campaign scope changed. A revised invoice follows.',
      items: [item('Membership campaign\nPosters and social media kit', '1', 'project', 240000)]
    },
    {
      id: 'ff-inv-08',
      clientId: 'cl-northlight',
      issue: -72,
      terms: 'net15',
      status: 'partial',
      items: [
        item('Membership campaign, revised scope\nPosters, social media kit, and email header set', '1', 'project', 290000),
        item('Design & art direction', '4.5', 'hr', 13500)
      ],
      payments: [pay('pay-08', -60, 100000, 'Card')]
    },
    {
      id: 'ff-inv-09',
      clientId: 'cl-marigold',
      issue: -54,
      terms: 'net30',
      status: 'sent',
      layout: 'modern',
      discount: tenPercent,
      po: 'MAF-26-117',
      notes: 'Nonprofit rate: 10% off design services.',
      items: [
        item('Program booklet design\n32 pages, saddle-stitched', '32', 'page', 7500),
        item('Print production', '8', 'hr', 9500)
      ]
    },
    {
      id: 'ff-inv-10',
      clientId: 'cl-copperline',
      issue: -27,
      terms: 'net30',
      status: 'sent',
      sourceEstimateId: 'ff-est-02',
      items: [
        item('Refonte de la boutique en ligne\nGabarits des pages produits', '6', 'page', 65000),
        item('Photographie de produits, direction artistique', '2', 'jour', 110000)
      ]
    },
    {
      id: 'ff-inv-11',
      clientId: 'cl-varga',
      issue: -12,
      terms: 'net15',
      status: 'partial',
      notes: 'Anticipo del 50 % recibido. Gracias.',
      items: [item('Serie de ilustraciones para la sala de espera', '6', 'ilustración', 34000)],
      payments: [pay('pay-11', -10, 102000, 'Transferencia SEPA')]
    },
    {
      id: SAMPLE_CURRENT_DOC_ID,
      clientId: 'cl-halcyon',
      issue: -2,
      terms: 'net30',
      status: 'draft',
      taxes: [waTax],
      shipping: 2400,
      po: 'HT-4471',
      items: [
        item('Winter blend launch, packaging refresh\nTwo new tin wraps built on the existing system', '2', 'SKU', 95000),
        item('Design & art direction', '9.5', 'hr', 13500),
        item('Printed label proofs', '2', 'set', 8500, ['tax-wa'])
      ]
    },
    {
      id: 'ff-est-01',
      kind: 'estimate',
      clientId: 'cl-marigold',
      issue: -19,
      terms: 'net30',
      status: 'sent',
      layout: 'modern',
      discount: tenPercent,
      notes: 'Nonprofit rate: 10% off design services. Valid for 30 days.',
      items: [
        item('Festival identity 2027\nIdentity refresh, hero poster, and wayfinding kit', '1', 'project', 640000),
        item('Illustration', '20', 'hr', 11500)
      ]
    },
    {
      id: 'ff-est-02',
      kind: 'estimate',
      clientId: 'cl-copperline',
      issue: -41,
      terms: 'net30',
      status: 'accepted',
      convertedInvoiceId: 'ff-inv-10',
      items: [
        item('Refonte de la boutique en ligne\nGabarits des pages produits', '6', 'page', 65000),
        item('Photographie de produits, direction artistique', '2', 'jour', 110000)
      ]
    }
  ];

  // Number documents in issue-date order, the way the app would have.
  const counters: Record<string, number> = {};
  const ordered = [...specs].sort((a, b) => a.issue - b.issue);
  const numbers = new Map<string, string>();
  for (const s of ordered) {
    const kind = s.kind ?? 'invoice';
    const pattern = kind === 'invoice' ? business.invoicePattern : business.estimatePattern;
    const issueDate = day(s.issue);
    const key = counterKey(business.id, kind, numberScope(pattern, issueDate));
    counters[key] = (counters[key] ?? 0) + 1;
    numbers.set(s.id, formatDocNumber(pattern, issueDate, counters[key]));
  }

  const clientById = new Map(clients.map((c) => [c.id, c]));
  const docs: Doc[] = specs.map((s) => {
    // Paid invoices: the last payment settles the exact balance.
    if (s.status === 'paid' && s.payments?.length) {
      const total = computeTotals({
        items: s.items,
        taxes: s.taxes ?? [],
        discount: s.discount ?? noDiscount,
        shipping: s.shipping ?? 0
      }).total;
      const earlier = s.payments.slice(0, -1).reduce((sum, p) => sum + p.amount, 0);
      s.payments[s.payments.length - 1].amount = total - earlier;
    }
    const cl = clientById.get(s.clientId)!;
    const issueDate = day(s.issue);
    return {
      id: s.id,
      kind: s.kind ?? 'invoice',
      businessId: business.id,
      clientId: s.clientId,
      number: numbers.get(s.id)!,
      status: s.status,
      issueDate,
      terms: s.terms,
      dueDate: addDays(issueDate, termDays[s.terms]),
      poNumber: s.po ?? '',
      currency: cl.currency,
      language: cl.language,
      layout: s.layout ?? business.layout,
      paper: cl.currency === 'USD' || cl.currency === 'CAD' ? 'letter' : 'a4',
      items: s.items,
      taxes: s.taxes ?? [],
      discount: s.discount ?? noDiscount,
      shipping: s.shipping ?? 0,
      notes: s.notes ?? (cl.language === 'en' ? business.notes : ''),
      termsText: cl.language !== 'en' ? '' : (s.kind ?? 'invoice') === 'estimate' ? business.estimateTermsText : business.termsText,
      payments: s.payments ?? [],
      sourceEstimateId: s.sourceEstimateId ?? null,
      convertedInvoiceId: s.convertedInvoiceId ?? null,
      frozen: null,
      createdAt: stamp(issueDate),
      updatedAt: stamp(issueDate)
    };
  });

  // Sent, paid, and void documents keep the details they were sent with.
  return normalizeDataset({
    businesses: [business],
    clients,
    services,
    docs,
    settings: { activeBusinessId: business.id, currentDocId: SAMPLE_CURRENT_DOC_ID, counters }
  });
}

/** A blank business for "Add business" and for a fresh start. */
export function blankBusiness(id: string, now: string): Business {
  return {
    id,
    name: '',
    email: '',
    phone: '',
    address: '',
    taxId: '',
    taxIdLabel: 'Tax ID',
    website: '',
    logo: null,
    accent: config.colors.ink,
    paymentInstructions: '',
    currency: config.defaults.currency,
    layout: config.defaults.layout,
    paper: config.defaults.paper,
    invoicePattern: config.defaults.invoicePattern,
    estimatePattern: config.defaults.estimatePattern,
    terms: config.defaults.terms,
    notes: '',
    termsText: '',
    estimateTermsText: '',
    createdAt: now,
    updatedAt: now
  };
}
