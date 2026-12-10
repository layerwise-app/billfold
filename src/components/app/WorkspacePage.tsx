import { config } from '~/billfold.config';
import { siteUrl } from '~/lib/site';
import { AppShell } from './AppShell';
import { Footer } from './Footer';
import { Workspace } from './Workspace';

export interface PageCopy {
  /** The page's one h1, shown at the top of the form. */
  heading: string;
  lede: string;
  howTo?: { title: string; steps: string[] };
  faqs?: { q: string; a: string }[];
}

/** A public page: the editor, then an optional how-to and FAQs, then the footer. */
export function WorkspacePage({ presetDocId, copy }: { presetDocId?: string; copy: PageCopy }) {
  return (
    <AppShell>
      <Workspace presetDocId={presetDocId} heading={copy.heading} lede={copy.lede} />
      {(copy.howTo || copy.faqs) && (
        <div className='border-t border-border bg-background'>
          <div className='mx-auto grid max-w-[1180px] gap-12 px-5 py-14 sm:px-8 md:grid-cols-[1fr_1.2fr] md:gap-16'>
            {copy.howTo && (
              <section aria-labelledby='howto'>
                <h2 id='howto' className='font-serif-display text-[28px] leading-tight tracking-[-0.01em]'>
                  {copy.howTo.title}
                </h2>
                <ol className='mt-5 flex flex-col gap-3'>
                  {copy.howTo.steps.map((s, i) => (
                    <li key={i} className='grid grid-cols-[28px_1fr] gap-2 text-[14.5px] leading-relaxed text-[#3d3a35]'>
                      <span className='font-serif-display text-[19px] leading-[1.4] text-[var(--ink)] tabular-nums'>{i + 1}</span>
                      <span>{s}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}
            {copy.faqs && (
              <section aria-labelledby='faq'>
                <h2 id='faq' className='font-serif-display text-[28px] leading-tight tracking-[-0.01em]'>
                  Questions
                </h2>
                <div className='mt-4 divide-y divide-[#dcd7cf] border-y border-[#dcd7cf]'>
                  {copy.faqs.map((f) => (
                    <details key={f.q} className='group py-1' open>
                      <summary className='flex cursor-pointer list-none items-center justify-between gap-4 rounded-[4px] py-3 text-[15px] font-semibold [&::-webkit-details-marker]:hidden'>
                        {f.q}
                        <span className='text-[18px] font-normal text-muted-foreground group-open:rotate-45' aria-hidden>
                          +
                        </span>
                      </summary>
                      <p className='pb-4 text-[14.5px] leading-relaxed text-[#3d3a35]'>{f.a}</p>
                    </details>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      )}
      <Footer />
    </AppShell>
  );
}

/** schema.org data for a page that is the app itself. */
export function softwareJsonLd(path: string, name: string, description: string, image: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name,
    description,
    url: siteUrl(path),
    image: siteUrl(image),
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Any (runs in a web browser)',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    publisher: { '@type': 'Organization', name: config.name }
  };
}

export function faqJsonLd(faqs: { q: string; a: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } }))
  };
}
