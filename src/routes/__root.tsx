/// <reference types="vite/client" />
import { HeadContent, Outlet, Scripts, createRootRouteWithContext } from '@tanstack/react-router';
import type { QueryClient } from '@tanstack/react-query';
import type * as React from 'react';
import { config, cssVariables, fontFaceCss } from '~/billfold.config';
import { DefaultCatchBoundary, ERROR_TITLE } from '~/components/DefaultCatchBoundary';
import { NOT_FOUND_TITLE, NotFound } from '~/components/NotFound';
import { Toaster } from '~/components/ui/sonner';
import { TooltipProvider } from '~/components/ui/tooltip';
import { todayISO } from '~/lib/dates';
import { site } from '~/lib/site';
import { readReturning } from '~/lib/returning';
import { primeToday } from '~/lib/store';
import { seo } from '~/utils/seo';
import '~/styles/app.css';

const preloadFonts = [
  ...new Set([...Object.values(config.fonts.invoice).map((f) => f.file), ...Object.values(config.fonts.ui.files)])
].map((file) => ({
  rel: 'preload',
  href: `/fonts/${file}.woff2`,
  as: 'font',
  type: 'font/woff2',
  crossOrigin: 'anonymous' as const
}));

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient;
}>()({
  // Site-wide defaults; each page's `seo()` overrides tags with the same name.
  head: ({ matches }) => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { name: 'theme-color', content: '#f8f7f4' },
      ...(site.googleSiteVerification ? [{ name: 'google-site-verification', content: site.googleSiteVerification }] : []),
      ...seo({ title: site.name, description: site.description }).meta,
      // No page matched (404) or one failed: say so in the tab and keep it out of search.
      ...(matches.some((m) => m.status === 'error')
        ? [{ title: ERROR_TITLE }, { name: 'robots', content: 'noindex' }]
        : matches.length <= 1 || matches.some((m) => m.status === 'notFound')
          ? [{ title: NOT_FOUND_TITLE }, { name: 'robots', content: 'noindex' }]
          : [])
    ],
    links: [
      ...preloadFonts,
      { rel: 'icon', href: '/favicon.ico', sizes: '48x48' },
      { rel: 'icon', href: '/logo.svg', type: 'image/svg+xml' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      { rel: 'manifest', href: '/site.webmanifest' }
    ]
  }),
  errorComponent: (props) => (
    <RootDocument>
      <DefaultCatchBoundary {...props} />
    </RootDocument>
  ),
  // The server's date, sent with the page so the sample data and statuses
  // render the same on the server and in the browser (see primeToday), and
  // whether this browser has its own data (see returning.ts).
  loader: () => ({ today: todayISO(), returning: readReturning() }),
  notFoundComponent: () => <NotFound />,
  component: RootComponent
});

function RootComponent() {
  primeToday(Route.useLoaderData().today);
  return (
    <RootDocument>
      <Outlet />
    </RootDocument>
  );
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang='en' style={cssVariables() as React.CSSProperties}>
      <head>
        {/* oxlint-disable-next-line react/no-danger -- static CSS built from the config */}
        <style dangerouslySetInnerHTML={{ __html: fontFaceCss() }} />
        <HeadContent />
      </head>
      <body>
        <TooltipProvider>
          {children}
          <Toaster />
        </TooltipProvider>
        <Scripts />
      </body>
    </html>
  );
}
