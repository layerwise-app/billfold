import { Link } from '@tanstack/react-router';
import type * as React from 'react';
import { config } from '~/billfold.config';
import { BillfoldMark } from '~/components/app/BillfoldMark';
import { Footer } from '~/components/app/Footer';

/**
 * The header and footer around pages that aren't the app: not found and
 * errors. It doesn't touch stored data, so it renders even when the app can't.
 */
export function StaticShell({ children }: { children: React.ReactNode }) {
  return (
    <div className='flex min-h-dvh flex-col bg-background' style={{ '--ink': config.colors.ink } as React.CSSProperties}>
      <header className='h-[52px] border-b border-border bg-background'>
        <div className='flex h-full items-center gap-3 px-3 sm:gap-5 sm:px-5'>
          <Link to='/' className='flex shrink-0 items-center gap-2 rounded-[6px]' aria-label={`${config.name} home`}>
            <BillfoldMark className='size-7' />
            <span className='font-serif-display text-[21px] leading-none tracking-[-0.01em]'>{config.name}</span>
          </Link>
          <nav aria-label='Main' className='ml-auto flex items-center gap-4 text-[13.5px] font-medium'>
            <Link to='/' className='text-muted-foreground hover:text-foreground'>
              Editor
            </Link>
            <Link to='/invoices' className='text-muted-foreground hover:text-foreground'>
              Invoices
            </Link>
          </nav>
        </div>
      </header>
      <main id='main' className='flex flex-1 items-center bg-[var(--desk)]'>
        <div className='mx-auto w-full max-w-[560px] px-5 py-16 sm:px-8 sm:py-24'>{children}</div>
      </main>
      <Footer />
    </div>
  );
}

/** Buttons in Billfold's style for the static pages. */
export const primaryLink =
  'inline-flex h-9 items-center rounded-[6px] bg-[var(--ink)] px-3.5 text-[13.5px] font-medium text-white hover:bg-[color-mix(in_srgb,var(--ink)_88%,black)]';
export const secondaryLink =
  'inline-flex h-9 items-center rounded-[6px] border border-input bg-white px-3.5 text-[13.5px] font-medium hover:bg-muted';
