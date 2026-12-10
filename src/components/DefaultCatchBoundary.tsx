import { Link, useRouter } from '@tanstack/react-router';
import type { ErrorComponentProps } from '@tanstack/react-router';
import { useEffect } from 'react';
import { config } from '~/billfold.config';
import { primaryLink, secondaryLink, StaticShell } from '~/components/StaticShell';

export const ERROR_TITLE = `Something went wrong · ${config.name}`;

export function DefaultCatchBoundary({ error }: ErrorComponentProps) {
  const router = useRouter();
  useEffect(() => {
    console.error(error);
    document.title = ERROR_TITLE;
  }, [error]);
  const message = error instanceof Error ? error.message : String(error);

  return (
    <StaticShell>
      <p className='text-[12px] font-semibold tracking-[0.08em] text-muted-foreground uppercase'>Error</p>
      <h1 className='mt-2 font-serif-display text-[38px] leading-[1.1] tracking-[-0.015em]'>Something went wrong</h1>
      <p className='mt-3 text-[15px] leading-relaxed text-[#3d3a35]'>
        This page hit a problem it couldn’t recover from. What you’ve saved is still in this browser. Try again, or go back to
        the editor.
      </p>
      {message && (
        <details className='mt-4 text-[13px] text-muted-foreground'>
          <summary className='cursor-pointer w-fit rounded-[4px]'>Details</summary>
          <pre className='mt-2 overflow-x-auto rounded-[6px] bg-white p-3 text-[12px] whitespace-pre-wrap ring-1 ring-border'>{message}</pre>
        </details>
      )}
      <div className='mt-7 flex flex-wrap gap-2'>
        <button type='button' onClick={() => void router.invalidate()} className={primaryLink}>
          Try again
        </button>
        <Link to='/' className={secondaryLink}>
          Open the editor
        </Link>
        <Link to='/invoices' className={secondaryLink}>
          See your invoices
        </Link>
      </div>
    </StaticShell>
  );
}
