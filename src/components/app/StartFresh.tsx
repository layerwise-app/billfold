import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '~/components/ui/alert-dialog';
import { SAMPLE_BUSINESS_ID } from '~/lib/seed';
import { keepSample, startFresh, useStore } from '~/lib/store';
import { useUi } from '~/lib/ui';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What's on this device, in words: "12 invoices, 2 estimates, 5 clients, and 8 services". */
function useCounts() {
  const data = useStore((s) => s.data);
  const parts = [
    plural(data.docs.filter((d) => d.kind === 'invoice').length, 'invoice'),
    plural(data.docs.filter((d) => d.kind === 'estimate').length, 'estimate'),
    plural(data.clients.length, 'client'),
    plural(data.services.length, 'service')
  ];
  return `${parts.slice(0, -1).join(', ')}, and ${parts.at(-1)}`;
}

/** First visit: the editor shows a sample business until the visitor chooses. */
export function SampleBanner() {
  const name = useStore((s) => s.data.businesses.find((b) => b.id === SAMPLE_BUSINESS_ID)?.name ?? 'a sample business');
  const counts = useCounts();
  return (
    <section
      aria-label='Sample data'
      className='flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[#e2ddd4] bg-[#f3f1ec] px-3 py-2 sm:px-5 lg:h-11 lg:flex-nowrap lg:py-0'
    >
      <p className='min-w-0 flex-1 text-[13px] leading-snug text-[#3d3a35]'>
        <span className='font-medium text-foreground'>You’re looking at sample data</span>
        <span className='max-sm:hidden'> from {name}</span>: {counts}.
        <span className='max-sm:hidden'> Try anything, then start fresh with your own business.</span>
      </p>
      <div className='flex shrink-0 items-center gap-1.5'>
        <button
          type='button'
          onClick={() => useUi.setState({ startFreshOpen: true })}
          className='h-7 rounded-[5px] bg-[var(--ink)] px-2.5 text-[12.5px] font-medium text-white hover:bg-[color-mix(in_srgb,var(--ink)_88%,black)]'
        >
          Start fresh…
        </button>
        <button type='button' onClick={keepSample} className='h-7 rounded-[5px] px-2.5 text-[12.5px] font-medium text-[#3d3a35] hover:bg-[#e8e4dc]'>
          Keep the sample
        </button>
      </div>
    </section>
  );
}

/** "Start fresh": confirms, then leaves one empty business numbered from 001. */
export function StartFreshDialog() {
  const open = useUi((s) => s.startFreshOpen);
  const counts = useCounts();
  const businesses = useStore((s) => s.data.businesses.length);
  const navigate = useNavigate();
  return (
    <AlertDialog open={open} onOpenChange={(startFreshOpen) => useUi.setState({ startFreshOpen })}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Start fresh?</AlertDialogTitle>
          <AlertDialogDescription>
            This deletes {plural(businesses, 'business', 'businesses')}, {counts} from this browser. You’ll have one empty business,
            and numbering starts again from 001. Download a backup first (Settings → Backup) if you might want any of it.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className='bg-destructive text-white hover:bg-destructive/90'
            onClick={async () => {
              await startFresh();
              useUi.setState({ settingsOpen: false });
              await navigate({ to: '/' });
              toast.success('Started fresh. Add your business details under From.');
            }}
          >
            Delete everything and start fresh
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
