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

/** The banner's frame: a fixed height, so the skeleton and the loaded page match. */
const bannerFrame =
  'flex h-[73px] flex-col justify-center gap-2 border-b border-[#e2ddd4] bg-[#f3f1ec] px-3 sm:h-[45px] sm:flex-row sm:items-center sm:gap-4 sm:px-5';

/**
 * First visit: the editor shows a sample business until the visitor chooses.
 * With `placeholder`, the same frame without text, for the returning-visitor
 * skeleton before data loads.
 */
export function SampleBanner({ placeholder = false }: { placeholder?: boolean }) {
  const counts = useCounts();
  if (placeholder) {
    return (
      <div className={bannerFrame} aria-hidden>
        <div className='h-2.5 w-56 max-w-full rounded-full bg-[#e2ddd4] sm:flex-1 sm:max-w-80' />
        <div className='flex gap-1.5 sm:ml-auto'>
          <div className='h-7 w-[92px] rounded-[5px] bg-[#e2ddd4]' />
          <div className='h-7 w-[118px] rounded-[5px] bg-[#e8e4dc]' />
        </div>
      </div>
    );
  }
  return (
    <section aria-label='Sample data' className={bannerFrame}>
      <p className='min-w-0 truncate text-[13px] leading-5 text-[#3d3a35] sm:flex-1'>
        <span className='font-medium text-foreground'>You’re looking at sample data</span>
        <span className='max-sm:hidden'>: {counts}. Try anything, then start fresh with your own business.</span>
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
