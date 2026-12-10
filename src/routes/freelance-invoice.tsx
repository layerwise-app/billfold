import { createFileRoute } from '@tanstack/react-router';
import { config } from '~/billfold.config';
import { faqJsonLd, softwareJsonLd, WorkspacePage, type PageCopy } from '~/components/app/WorkspacePage';
import { SAMPLE_DOC_FOR_PAGE } from '~/lib/seed';
import { seo } from '~/utils/seo';

const path = '/freelance-invoice';
const image = '/og/freelance-invoice.png';
const title = `Freelance Invoice Template, Free PDF · ${config.name}`;
const description =
  'Invoice clients for hourly and project work. Track partial payments and overdue balances, all in your browser with no account.';

const copy: PageCopy = {
  heading: 'Freelance invoice',
  lede: 'Bill hours and fixed-price work on one invoice, record deposits, and see what’s still owed.',
  howTo: {
    title: 'How to invoice as a freelancer',
    steps: [
      'Add your name or studio, your address, and how clients should pay you. Payment instructions print on every invoice.',
      'Pick the client and the payment terms, such as Net 15, so the due date sets itself.',
      'Bill hourly work with a quantity like 4.5 and the unit “hr”, and fixed-price work as one project.',
      'Record a deposit or partial payment; the invoice shows the amount paid and the balance due.',
      'Check the Invoices list for what’s outstanding and overdue across the last 12 months.'
    ]
  },
  faqs: [
    {
      q: 'Can I invoice international clients?',
      a: 'Yes. Choose from 30 currencies and print the invoice in English, Spanish, French, German, or Portuguese. Each client can have their own language and currency.'
    },
    {
      q: 'How do invoice numbers work?',
      a: 'Each business has a pattern like “FF-{YYYY}-{###}”. Numbers count up and are never reused, and you can edit one by hand; you’ll be warned if it’s already taken.'
    },
    {
      q: 'Will my invoice look the same when I print it?',
      a: 'Yes. The preview, the print version, and the PDF are drawn from the same layout, page breaks included.'
    }
  ]
};

export const Route = createFileRoute('/freelance-invoice')({
  head: () =>
    seo({
      title,
      description,
      path,
      image,
      imageAlt: 'A freelance invoice with a partial payment recorded',
      jsonLd: [softwareJsonLd(path, `${config.name} freelance invoice`, description, image), faqJsonLd(copy.faqs!)]
    }),
  component: () => <WorkspacePage presetDocId={SAMPLE_DOC_FOR_PAGE.freelanceInvoice} copy={copy} />
});
