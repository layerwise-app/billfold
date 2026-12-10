import { Link } from '@tanstack/react-router';
import { useEffect } from 'react';
import { config } from '~/billfold.config';
import { primaryLink, secondaryLink, StaticShell } from '~/components/StaticShell';

export const NOT_FOUND_TITLE = `Page not found · ${config.name}`;

export function NotFound() {
  // The root route's head sets this on the server; keep it after client navigation too.
  useEffect(() => {
    document.title = NOT_FOUND_TITLE;
  }, []);
  return (
    <StaticShell>
      <p className='text-[12px] font-semibold tracking-[0.08em] text-muted-foreground uppercase'>404</p>
      <h1 className='mt-2 font-serif-display text-[38px] leading-[1.1] tracking-[-0.015em]'>This page isn’t here</h1>
      <p className='mt-3 text-[15px] leading-relaxed text-[#3d3a35]'>
        The address may be mistyped, or the page has moved. Your invoices are safe: they live in this browser, not at an address.
      </p>
      <div className='mt-7 flex flex-wrap gap-2'>
        <Link to='/' className={primaryLink}>
          Open the editor
        </Link>
        <Link to='/invoices' className={secondaryLink}>
          See your invoices
        </Link>
      </div>
    </StaticShell>
  );
}
