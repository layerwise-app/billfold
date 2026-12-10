import { Link } from '@tanstack/react-router';
import { config } from '~/billfold.config';

export function Footer() {
  return (
    <footer className='border-t border-border bg-background'>
      <div className='mx-auto flex max-w-[1180px] flex-col gap-5 px-5 py-8 sm:px-8 md:flex-row md:items-center md:justify-between'>
        <div className='flex flex-col gap-2'>
          <p className='text-[13px] text-muted-foreground'>
            {config.name} keeps your invoices in this browser. Nothing is uploaded.
          </p>
          <nav aria-label='Templates' className='flex flex-wrap gap-x-4 gap-y-1 text-[13px]'>
            <Link to='/invoice-template' className='font-medium text-foreground hover:underline'>
              Invoice template
            </Link>
            <Link to='/estimate-template' className='font-medium text-foreground hover:underline'>
              Estimate template
            </Link>
            <Link to='/freelance-invoice' className='font-medium text-foreground hover:underline'>
              Freelance invoice
            </Link>
          </nav>
        </div>
        <a href='https://layerwise.app' target='_blank' rel='noopener noreferrer' className='w-fit shrink-0'>
          <img
            src='https://layerwise.app/powered-by.png'
            width={174}
            height={28}
            loading='lazy'
            alt='Powered by Layerwise'
            className='h-7 w-[174px]'
          />
        </a>
      </div>
    </footer>
  );
}
