import { createFileRoute } from '@tanstack/react-router';
import { config } from '~/billfold.config';
import { faqJsonLd, softwareJsonLd, WorkspacePage, type PageCopy } from '~/components/app/WorkspacePage';
import { SAMPLE_DOC_FOR_PAGE } from '~/lib/seed';
import { seo } from '~/utils/seo';

const path = '/invoice-template';
const image = '/og/invoice-template.png';
const title = `Invoice Template: Fill In Online, Download PDF · ${config.name}`;
const description =
  'A free invoice template you fill in right in the browser. Add line items, taxes, and a discount, then download a print-ready PDF.';

const copy: PageCopy = {
  heading: 'Invoice template',
  lede: 'A ready-made invoice you can edit. Change anything on the left and the sheet updates as you type.',
  howTo: {
    title: 'How to fill in this invoice template',
    steps: [
      'Put your business name, address, and logo under “From”. They’re saved for every invoice after this one.',
      'Choose a client under “Bill to”, or type a new name to add one. The invoice switches to their language and currency.',
      'Add line items with a quantity, unit, and rate. Press Enter for another line, or type “/” to pick a saved service.',
      'Add a discount, shipping, or up to three taxes, then pick Classic, Modern, or Compact and your paper size.',
      'Download the PDF or print it. Mark the invoice sent, and record payments as they arrive.'
    ]
  },
  faqs: [
    {
      q: 'Is this invoice template free?',
      a: 'Yes. There’s no account, trial, or watermark. Download as many PDFs as you need.'
    },
    {
      q: 'Where are my invoices stored?',
      a: 'In your browser’s storage on this device. Nothing you type is sent to a server. Download a backup from Settings to move your data or keep a copy.'
    },
    {
      q: 'Can I add taxes that are already included in my prices?',
      a: 'Yes. Add up to three named taxes and mark any of them “Included”. The invoice then shows how much tax the total contains instead of adding it on top.'
    }
  ]
};

export const Route = createFileRoute('/invoice-template')({
  head: () =>
    seo({
      title,
      description,
      path,
      image,
      imageAlt: 'An invoice template filled in for a design studio',
      jsonLd: [softwareJsonLd(path, `${config.name} invoice template`, description, image), faqJsonLd(copy.faqs!)]
    }),
  component: () => <WorkspacePage presetDocId={SAMPLE_DOC_FOR_PAGE.invoiceTemplate} copy={copy} />
});
