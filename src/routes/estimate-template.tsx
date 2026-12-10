import { createFileRoute } from '@tanstack/react-router';
import { config } from '~/billfold.config';
import { faqJsonLd, softwareJsonLd, WorkspacePage, type PageCopy } from '~/components/app/WorkspacePage';
import { SAMPLE_DOC_FOR_PAGE } from '~/lib/seed';
import { seo } from '~/utils/seo';

const path = '/estimate-template';
const image = '/og/estimate-template.png';
const title = `Estimate Template: Write a Quote, Download PDF · ${config.name}`;
const description =
  'A free estimate and quote template. Price the work line by line, set how long the quote is valid, then turn it into an invoice in one click.';

const copy: PageCopy = {
  heading: 'Estimate template',
  lede: 'Quote the work before you start. When the client says yes, convert the estimate to an invoice in one click.',
  howTo: {
    title: 'How to write an estimate',
    steps: [
      'Add your business details and choose the client the estimate is for.',
      'List the work as line items with quantities and rates. Type “/” in a description to reuse a saved service.',
      'Set how long the estimate is valid, and add any discount, taxes, or notes about scope.',
      'Download the PDF to send it, then mark it sent so you can track it.',
      'When the client accepts, choose “Convert to invoice”. The new invoice keeps a link back to the estimate.'
    ]
  },
  faqs: [
    {
      q: 'What’s the difference between an estimate and an invoice?',
      a: 'An estimate proposes a price before the work; an invoice asks for payment after it. Estimates here have their own numbering so they never collide with invoices.'
    },
    {
      q: 'Can I change an estimate after converting it?',
      a: 'Yes. The invoice is a separate copy, so you can adjust either one. Each links to the other so you can always find the original quote.'
    },
    {
      q: 'Do I need an account to save estimates?',
      a: 'No. Estimates are saved in this browser automatically and are still there when you come back.'
    }
  ]
};

export const Route = createFileRoute('/estimate-template')({
  head: () =>
    seo({
      title,
      description,
      path,
      image,
      imageAlt: 'An estimate for a festival identity project',
      jsonLd: [softwareJsonLd(path, `${config.name} estimate template`, description, image), faqJsonLd(copy.faqs!)]
    }),
  component: () => <WorkspacePage presetDocId={SAMPLE_DOC_FOR_PAGE.estimateTemplate} copy={copy} />
});
