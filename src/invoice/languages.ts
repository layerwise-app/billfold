/**
 * Labels printed on the invoice, per language. To add a language, copy the
 * `en` block, translate it, and add the code to `languages` in
 * `src/billfold.config.ts` (see the README).
 */
import type { LanguageCode } from '~/billfold.config';

export interface InvoiceLabels {
  invoice: string;
  estimate: string;
  number: string;
  issueDate: string;
  dueDate: string;
  validUntil: string;
  poNumber: string;
  terms: string;
  billTo: string;
  from: string;
  description: string;
  quantity: string;
  rate: string;
  amount: string;
  tax: string;
  subtotal: string;
  discount: string;
  shipping: string;
  total: string;
  includes: string;
  amountPaid: string;
  balanceDue: string;
  amountDue: string;
  estimateTotal: string;
  notes: string;
  termsHeading: string;
  payment: string;
  /** An overpayment carried as a credit. */
  credit: string;
  page: (n: number, of: number) => string;
  continued: string;
  dueOn: (date: string) => string;
  validOn: (date: string) => string;
  dueOnReceipt: string;
  paidInFull: string;
  void: string;
  net: (days: number) => string;
}

export const invoiceLabels: Record<LanguageCode, InvoiceLabels> = {
  en: {
    invoice: 'Invoice',
    estimate: 'Estimate',
    number: 'No.',
    issueDate: 'Issued',
    dueDate: 'Due',
    validUntil: 'Valid until',
    poNumber: 'PO number',
    terms: 'Terms',
    billTo: 'Billed to',
    from: 'From',
    description: 'Description',
    quantity: 'Qty',
    rate: 'Rate',
    amount: 'Amount',
    tax: 'Tax',
    subtotal: 'Subtotal',
    discount: 'Discount',
    shipping: 'Shipping',
    total: 'Total',
    includes: 'Includes',
    amountPaid: 'Amount paid',
    balanceDue: 'Balance due',
    amountDue: 'Amount due',
    estimateTotal: 'Estimate total',
    notes: 'Notes',
    termsHeading: 'Terms',
    payment: 'Payment',
    credit: 'Credit',
    page: (n, of) => `Page ${n} of ${of}`,
    continued: 'continued',
    dueOn: (d) => `Due ${d}`,
    validOn: (d) => `Valid until ${d}`,
    dueOnReceipt: 'Due on receipt',
    paidInFull: 'Paid in full',
    void: 'Void',
    net: (n) => `Net ${n}`
  },
  es: {
    invoice: 'Factura',
    estimate: 'Presupuesto',
    number: 'N.º',
    issueDate: 'Emitida',
    dueDate: 'Vence',
    validUntil: 'Válido hasta',
    poNumber: 'N.º de pedido',
    terms: 'Condiciones',
    billTo: 'Facturar a',
    from: 'De',
    description: 'Descripción',
    quantity: 'Cant.',
    rate: 'Precio',
    amount: 'Importe',
    tax: 'Impuesto',
    subtotal: 'Subtotal',
    discount: 'Descuento',
    shipping: 'Envío',
    total: 'Total',
    includes: 'Incluye',
    amountPaid: 'Importe pagado',
    balanceDue: 'Saldo pendiente',
    amountDue: 'Importe a pagar',
    estimateTotal: 'Total del presupuesto',
    notes: 'Notas',
    termsHeading: 'Condiciones',
    payment: 'Forma de pago',
    credit: 'Saldo a favor',
    page: (n, of) => `Página ${n} de ${of}`,
    continued: 'continuación',
    dueOn: (d) => `Vence el ${d}`,
    validOn: (d) => `Válido hasta el ${d}`,
    dueOnReceipt: 'Pago a la recepción',
    paidInFull: 'Pagada',
    void: 'Anulada',
    net: (n) => `${n} días`
  },
  fr: {
    invoice: 'Facture',
    estimate: 'Devis',
    number: 'N°',
    issueDate: 'Émise le',
    dueDate: 'Échéance',
    validUntil: "Valable jusqu'au",
    poNumber: 'Bon de commande',
    terms: 'Conditions',
    billTo: 'Facturé à',
    from: 'De',
    description: 'Description',
    quantity: 'Qté',
    rate: 'Prix unitaire',
    amount: 'Montant',
    tax: 'Taxe',
    subtotal: 'Sous-total',
    discount: 'Remise',
    shipping: 'Livraison',
    total: 'Total',
    includes: 'Dont',
    amountPaid: 'Montant réglé',
    balanceDue: 'Solde à payer',
    amountDue: 'Montant dû',
    estimateTotal: 'Total du devis',
    notes: 'Notes',
    termsHeading: 'Conditions',
    payment: 'Règlement',
    credit: 'Avoir',
    page: (n, of) => `Page ${n} sur ${of}`,
    continued: 'suite',
    dueOn: (d) => `À régler avant le ${d}`,
    validOn: (d) => `Valable jusqu'au ${d}`,
    dueOnReceipt: 'Payable à réception',
    paidInFull: 'Payée',
    void: 'Annulée',
    net: (n) => `${n} jours`
  },
  de: {
    invoice: 'Rechnung',
    estimate: 'Angebot',
    number: 'Nr.',
    issueDate: 'Datum',
    dueDate: 'Fällig',
    validUntil: 'Gültig bis',
    poNumber: 'Bestellnummer',
    terms: 'Zahlungsziel',
    billTo: 'Rechnung an',
    from: 'Von',
    description: 'Beschreibung',
    quantity: 'Menge',
    rate: 'Einzelpreis',
    amount: 'Betrag',
    tax: 'Steuer',
    subtotal: 'Zwischensumme',
    discount: 'Rabatt',
    shipping: 'Versand',
    total: 'Gesamt',
    includes: 'Enthält',
    amountPaid: 'Bezahlt',
    balanceDue: 'Offener Betrag',
    amountDue: 'Zu zahlen',
    estimateTotal: 'Angebotssumme',
    notes: 'Hinweise',
    termsHeading: 'Bedingungen',
    payment: 'Zahlung',
    credit: 'Guthaben',
    page: (n, of) => `Seite ${n} von ${of}`,
    continued: 'Fortsetzung',
    dueOn: (d) => `Fällig am ${d}`,
    validOn: (d) => `Gültig bis ${d}`,
    dueOnReceipt: 'Sofort fällig',
    paidInFull: 'Bezahlt',
    void: 'Storniert',
    net: (n) => `${n} Tage netto`
  },
  pt: {
    invoice: 'Fatura',
    estimate: 'Orçamento',
    number: 'N.º',
    issueDate: 'Emissão',
    dueDate: 'Vencimento',
    validUntil: 'Válido até',
    poNumber: 'Pedido de compra',
    terms: 'Condições',
    billTo: 'Faturar a',
    from: 'De',
    description: 'Descrição',
    quantity: 'Qtd.',
    rate: 'Preço',
    amount: 'Valor',
    tax: 'Imposto',
    subtotal: 'Subtotal',
    discount: 'Desconto',
    shipping: 'Frete',
    total: 'Total',
    includes: 'Inclui',
    amountPaid: 'Valor pago',
    balanceDue: 'Saldo devedor',
    amountDue: 'Valor a pagar',
    estimateTotal: 'Total do orçamento',
    notes: 'Observações',
    termsHeading: 'Condições',
    payment: 'Pagamento',
    credit: 'Crédito',
    page: (n, of) => `Página ${n} de ${of}`,
    continued: 'continuação',
    dueOn: (d) => `Vence em ${d}`,
    validOn: (d) => `Válido até ${d}`,
    dueOnReceipt: 'Pagamento na entrega',
    paidInFull: 'Paga',
    void: 'Cancelada',
    net: (n) => `${n} dias`
  }
};
