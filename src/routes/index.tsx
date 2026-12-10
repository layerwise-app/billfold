import { createFileRoute } from '@tanstack/react-router';
import { config } from '~/billfold.config';
import { softwareJsonLd, WorkspacePage } from '~/components/app/WorkspacePage';
import { seo } from '~/utils/seo';

const title = `${config.name}: Free Invoice Generator, No Sign-Up`;
const description =
  'Fill in a clean form and watch a polished invoice take shape beside it. Download a PDF. No account; everything stays in your browser.';

export const Route = createFileRoute('/')({
  head: () =>
    seo({
      title,
      description,
      path: '/',
      image: '/og/home.png',
      imageAlt: 'A Billfold invoice beside its editing form',
      jsonLd: softwareJsonLd('/', config.name, description, '/og/home.png')
    }),
  component: Home
});

function Home() {
  return (
    <WorkspacePage
      copy={{
        heading: 'Invoice generator',
        lede: 'Edit the sample or start fresh. No account: your business, clients, and invoices stay in this browser.'
      }}
    />
  );
}
