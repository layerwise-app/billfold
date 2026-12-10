import { createFileRoute } from '@tanstack/react-router';
import { config } from '~/billfold.config';
import { AppShell } from '~/components/app/AppShell';
import { Footer } from '~/components/app/Footer';
import { Overview } from '~/components/app/Overview';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/invoices')({
  head: () => seo({ title: `Invoices · ${config.name}`, noindex: true }),
  component: () => (
    <AppShell>
      <Overview />
      <Footer />
    </AppShell>
  )
});
