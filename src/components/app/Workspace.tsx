import { useNavigate } from '@tanstack/react-router';
import { ArrowRightLeft, Copy, FilePlus2, MoreHorizontal, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { config } from '~/billfold.config';
import { SheetView } from '~/components/sheet/SheetView';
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '~/components/ui/dropdown-menu';
import { layoutSheet } from '~/invoice/layout';
import { downloadBlob, pdfFileName, renderPdf } from '~/invoice/pdf';
import type { Sheet } from '~/invoice/sheet-types';
import { computeTotals } from '~/lib/calc';
import { displayStatus } from '~/lib/status';
import {
  activeBusiness,
  convertEstimate,
  createDoc,
  createFirstDoc,
  deleteDoc,
  duplicateDoc,
  flush,
  openDoc,
  updateDoc,
  useStore
} from '~/lib/store';
import type { PaperId } from '~/billfold.config';
import type { Doc } from '~/lib/types';
import { openSettings, useUi } from '~/lib/ui';
import { useSkeleton } from '~/lib/use-skeleton';
import { cn } from '~/lib/utils';
import { Segmented } from './fields';
import { FormPanel } from './FormPanel';
import { StatusBadge } from './StatusBadge';

/** Sheet fields that have no input of their own map to the nearest one. */
const FIELD_FALLBACK: Record<string, string> = {
  'business.taxIdLabel': 'business.taxId'
};

export function Workspace({ presetDocId, heading, lede }: { presetDocId?: string; heading: string; lede: string }) {
  const load = useStore((s) => s.load);
  const data = useStore((s) => s.data);
  const skeleton = useSkeleton();
  const applied = useRef(false);
  const [tab, setTab] = useState<'edit' | 'preview'>('edit');
  const [activeField, setActiveField] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Template pages open their sample document once data has loaded.
  useEffect(() => {
    if (load === 'loading' || applied.current) return;
    applied.current = true;
    if (presetDocId && data.docs.some((d) => d.id === presetDocId)) openDoc(presetDocId);
  }, [load, presetDocId, data.docs]);

  const docId = load === 'loading' && presetDocId ? presetDocId : data.settings.currentDocId;
  const doc = data.docs.find((d) => d.id === docId) ?? null;

  // No current document (deleted, or a new business): open the latest or start one.
  useEffect(() => {
    if (load === 'loading' || doc) return;
    // Read live state: in development React runs effects twice with this closure.
    const live = useStore.getState().data;
    if (live.docs.some((d) => d.id === live.settings.currentDocId)) return;
    const biz = activeBusiness(live);
    const latest = live.docs
      .filter((d) => d.businessId === biz.id)
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0];
    if (latest) openDoc(latest.id);
    else void createFirstDoc();
  }, [load, doc]);

  // A newly opened document starts at the top of the form, with its number and client in view.
  const openId = doc?.id;
  const shownId = useRef(openId);
  useEffect(() => {
    if (!openId || shownId.current === openId) return;
    const first = shownId.current === undefined;
    shownId.current = openId;
    if (first) return;
    panelRef.current?.scrollTo({ top: 0 });
    if (window.scrollY > 0) window.scrollTo({ top: 0 });
  }, [openId]);

  const business = doc ? data.businesses.find((b) => b.id === doc.businessId) ?? activeBusiness(data) : null;
  const client = doc?.clientId ? data.clients.find((c) => c.id === doc.clientId) ?? null : null;

  const sheet = useMemo(
    () => (doc && business ? layoutSheet({ doc, business, client }) : null),
    [doc, business, client]
  );

  const focusField = useCallback((field: string) => {
    const panel = panelRef.current;
    if (!panel) return;
    const find = (f: string) => panel.querySelector<HTMLElement>(`[data-field="${CSS.escape(f)}"]`);
    let el = find(field) ?? (FIELD_FALLBACK[field] ? find(FIELD_FALLBACK[field]) : null);
    if (!el && field.startsWith('item:')) el = find(field.replace(/:(tax|rate)$/, ':rate'));
    if (!el) return;
    setTab('edit');
    requestAnimationFrame(() => {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el!.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
      el!.focus({ preventScroll: true });
      el!.classList.remove('field-flash');
      void el!.offsetWidth;
      el!.classList.add('field-flash');
    });
  }, []);

  if (skeleton) return <WorkspaceSkeleton paper={skeleton.paper} heading={heading} lede={lede} />;
  if (!doc || !business || !sheet) {
    return <div className='h-[calc(100dvh-var(--chrome,52px))] bg-[var(--desk)]' aria-busy='true' />;
  }

  return (
    <div className='flex flex-col lg:h-[calc(100dvh-var(--chrome,52px))] lg:flex-row'>
      {/* Mobile switch between the form and the sheet */}
      <div className='sticky top-[52px] z-20 flex border-b border-border bg-background px-4 py-2 lg:hidden'>
        <Segmented
          label='View'
          value={tab}
          onChange={setTab}
          className='w-full [&>button]:flex-1'
          options={[
            { value: 'edit', label: 'Edit' },
            { value: 'preview', label: 'Preview' }
          ]}
        />
      </div>
      <div
        ref={panelRef}
        data-scroll-pane
        // `relative` keeps visually hidden and absolutely placed elements
        // inside this scroll area rather than stretching the page.
        className={cn(
          'relative w-full shrink-0 border-border bg-background lg:block lg:w-[420px] lg:overflow-y-auto lg:border-r xl:w-[440px]',
          tab === 'edit' ? 'block' : 'hidden'
        )}
        // Until saved data has loaded, edits would be overwritten.
        inert={load === 'loading'}
        onFocus={(e) => setActiveField((e.target as HTMLElement).closest('[data-field]')?.getAttribute('data-field') ?? null)}
        onBlur={() => setActiveField(null)}
      >
        <div className='border-b border-border px-5 pt-6 pb-5 sm:px-6'>
          <h1 className='font-serif-display text-[25px] leading-[1.15] tracking-[-0.01em]'>{heading}</h1>
          <p className='mt-1.5 text-[13px] leading-relaxed text-muted-foreground'>{lede}</p>
        </div>
        <FormPanel doc={doc} business={business} client={client} onOpenSettings={openSettings} />
      </div>
      <main
        className={cn(
          'desk-pane relative min-w-0 flex-1 bg-[var(--desk)] lg:block lg:overflow-y-auto',
          tab === 'preview' ? 'block' : 'hidden'
        )}
        aria-label={`${doc.kind === 'invoice' ? 'Invoice' : 'Estimate'} preview`}
        inert={load === 'loading'}
      >
        <DocToolbar doc={doc} sheet={sheet} />
        <div className='px-3 pt-4 pb-16 sm:px-8 sm:pt-8 lg:px-10'>
          <SheetView sheet={sheet} activeField={activeField} onFieldClick={focusField} />
        </div>
      </main>
      <PrintPortal sheet={sheet} />
    </div>
  );
}

/** The sheet again, outside the app's scroll areas, shown only when printing. */
const noopSubscribe = () => () => {};

function PrintPortal({ sheet }: { sheet: Sheet }) {
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (!mounted) return null;
  return createPortal(
    <div className='print-root' aria-hidden>
      <SheetView sheet={sheet} interactive={false} />
    </div>,
    document.body
  );
}

function DocToolbar({ doc, sheet }: { doc: Doc; sheet: Sheet }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const totals = computeTotals(doc);
  const today = useStore((s) => s.today);
  const status = displayStatus(doc, today, totals.balance);
  const kindLabel = doc.kind === 'invoice' ? 'Invoice' : 'Estimate';
  const set = (patch: Partial<Doc>) => updateDoc(doc.id, (d) => ({ ...d, ...patch }));

  // The browser suggests the page title as the PDF's name when printing.
  const print = useCallback(() => {
    void flush();
    window.print();
  }, []);
  const title = sheet.meta.title;
  useEffect(() => {
    let before = document.title;
    const showDocTitle = () => {
      before = document.title;
      document.title = title;
    };
    const restore = () => {
      if (document.title === title) document.title = before;
    };
    window.addEventListener('beforeprint', showDocTitle);
    window.addEventListener('afterprint', restore);
    return () => {
      window.removeEventListener('beforeprint', showDocTitle);
      window.removeEventListener('afterprint', restore);
    };
  }, [title]);

  const download = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      void flush();
      const blob = await renderPdf(sheet);
      const name = pdfFileName(sheet.meta.title);
      downloadBlob(blob, name);
      toast.success(`Downloaded ${name}`);
    } catch (error) {
      console.error(error);
      toast.error('The PDF couldn’t be made. Check your connection to load fonts the first time, then try again.');
    } finally {
      setBusy(false);
    }
  }, [busy, sheet]);

  useEffect(() => {
    useUi.setState({ editor: { print, download: () => void download() } });
    return () => useUi.setState({ editor: null });
  }, [print, download]);

  return (
    <div className='sticky top-0 z-10 border-b border-[#d9d5ce] bg-[var(--desk)] max-lg:top-[101px]'>
      <div className='flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 sm:px-8 lg:px-10'>
        <div className='flex min-w-0 items-center gap-2.5'>
          <p className='truncate text-[14px] font-semibold'>
            <span className='font-normal text-muted-foreground'>{kindLabel} </span>
            <span className='tabular-nums'>{doc.number}</span>
          </p>
          <StatusBadge status={status} />
        </div>
        <div className='ml-auto flex flex-wrap items-center gap-2'>
          <Segmented
            label='Layout'
            value={doc.layout}
            onChange={(layout) => set({ layout })}
            options={config.layouts.map((l) => ({ value: l.id, label: l.label }))}
          />
          <Segmented
            label='Paper size'
            value={doc.paper}
            onChange={(paper) => set({ paper })}
            options={[
              { value: 'a4', label: 'A4' },
              { value: 'letter', label: 'Letter' }
            ]}
          />
          {doc.kind === 'estimate' && !doc.convertedInvoiceId && (
            <button
              type='button'
              onClick={async () => {
                const inv = await convertEstimate(doc.id);
                if (inv) toast.success(`Created invoice ${inv.number} from ${doc.number}`);
              }}
              className='h-8 rounded-[6px] border border-[color-mix(in_srgb,var(--ink)_45%,white)] bg-white px-3 text-[13px] font-medium text-[var(--ink)] hover:bg-[color-mix(in_srgb,var(--ink)_6%,white)]'
            >
              Convert to invoice
            </button>
          )}
          <button
            type='button'
            onClick={print}
            className='h-8 rounded-[6px] border border-input bg-white px-3 text-[13px] font-medium hover:bg-muted'
          >
            Print
          </button>
          <button
            type='button'
            onClick={() => void download()}
            disabled={busy}
            aria-busy={busy}
            className='h-8 min-w-[118px] rounded-[6px] bg-[var(--ink)] px-3 text-[13px] font-medium text-white hover:bg-[color-mix(in_srgb,var(--ink)_88%,black)] disabled:opacity-80'
          >
            {busy ? 'Making PDF…' : 'Download PDF'}
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type='button'
                aria-label='More actions'
                className='flex size-8 items-center justify-center rounded-[6px] border border-input bg-white hover:bg-muted'
              >
                <MoreHorizontal className='size-4' aria-hidden />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end' className='w-56'>
              <DropdownMenuItem
                onSelect={async () => {
                  const copy = await duplicateDoc(doc.id);
                  if (copy) toast.success(`Duplicated as ${copy.number}, a new draft dated today`);
                }}
              >
                <Copy aria-hidden /> Duplicate as new draft
              </DropdownMenuItem>
              {doc.kind === 'estimate' && doc.convertedInvoiceId && (
                <DropdownMenuItem onSelect={() => openDoc(doc.convertedInvoiceId!)}>
                  <ArrowRightLeft aria-hidden /> Open converted invoice
                </DropdownMenuItem>
              )}
              {doc.kind === 'invoice' && doc.sourceEstimateId && (
                <DropdownMenuItem onSelect={() => openDoc(doc.sourceEstimateId!)}>
                  <ArrowRightLeft aria-hidden /> Open source estimate
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => void createDoc(doc.kind)}>
                <FilePlus2 aria-hidden /> New {kindLabel.toLowerCase()}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant='destructive' onSelect={() => setConfirmDelete(true)}>
                <Trash2 aria-hidden /> Delete {kindLabel.toLowerCase()}…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {kindLabel.toLowerCase()} {doc.number}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              It will be removed from this device. Its number won’t be reused. Export a backup first if you might need it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className='bg-destructive text-white hover:bg-destructive/90'
              onClick={() => {
                deleteDoc(doc.id);
                toast(`Deleted ${doc.number}`);
                void navigate({ to: '/invoices' });
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/**
 * What a returning visitor sees until their own data loads: the page's
 * heading, then neutral placeholders shaped like the form and the sheet,
 * never someone else's (sample) invoice.
 */
function WorkspaceSkeleton({ paper, heading, lede }: { paper: PaperId; heading: string; lede: string }) {
  const size = config.papers[paper];
  const bar = 'rounded-full bg-[#ebe8e2]';
  return (
    // On phones the loaded form runs past the bottom of the window; so does
    // the skeleton, so the footer doesn't show and then jump away.
    <div className='flex flex-col max-lg:min-h-dvh lg:h-[calc(100dvh-var(--chrome,52px))] lg:flex-row' aria-busy='true'>
      {/* The same Edit/Preview switch as the loaded page, so nothing below it moves. */}
      <div className='sticky top-[52px] z-20 flex border-b border-border bg-background px-4 py-2 lg:hidden' inert>
        <Segmented
          label='View'
          value='edit'
          onChange={() => {}}
          className='w-full [&>button]:flex-1'
          options={[
            { value: 'edit', label: 'Edit' },
            { value: 'preview', label: 'Preview' }
          ]}
        />
      </div>
      <div className='relative w-full shrink-0 border-border bg-background lg:w-[420px] lg:overflow-hidden lg:border-r xl:w-[440px]'>
        <div className='border-b border-border px-5 pt-6 pb-5 sm:px-6'>
          <h1 className='font-serif-display text-[25px] leading-[1.15] tracking-[-0.01em]'>{heading}</h1>
          <p className='mt-1.5 text-[13px] leading-relaxed text-muted-foreground'>{lede}</p>
        </div>
        <p className='sr-only' role='status'>
          Loading your invoices…
        </p>
        {[4, 6, 2].map((rows, s) => (
          <div key={s} className='border-b border-border px-5 py-5 sm:px-6' aria-hidden>
            <div className={cn(bar, 'mb-4 h-2.5 w-20')} />
            <div className='grid grid-cols-2 gap-x-3 gap-y-4'>
              {Array.from({ length: rows }, (_, i) => (
                <div key={i} className='flex flex-col gap-1.5'>
                  <div className={cn(bar, 'h-2 w-16')} />
                  <div className='h-8 rounded-[5px] border border-[#ebe8e2] bg-white' />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className='relative min-w-0 flex-1 bg-[var(--desk)] max-lg:hidden' aria-hidden>
        <div className='flex h-[53px] items-center gap-3 border-b border-[#d9d5ce] px-10'>
          <div className={cn(bar, 'h-3 w-36 bg-[#e2ded6]')} />
          <div className='ml-auto h-8 w-64 rounded-[6px] bg-[#e2ded6]' />
        </div>
        <div className='px-10 pt-8 pb-16'>
          <div
            className='sheet-page mx-auto flex flex-col gap-[3%] bg-white p-[7%]'
            style={{ width: `${size.width}pt`, maxWidth: '100%', aspectRatio: `${size.width} / ${size.height}` }}
          >
            <div className='flex justify-between'>
              <div className={cn(bar, 'h-4 w-1/4')} />
              <div className={cn(bar, 'h-4 w-1/5')} />
            </div>
            <div className='mt-[4%] flex flex-col gap-2'>
              <div className={cn(bar, 'h-2 w-1/3')} />
              <div className={cn(bar, 'h-2 w-1/4')} />
              <div className={cn(bar, 'h-2 w-1/5')} />
            </div>
            <div className='mt-[6%] flex flex-col gap-3'>
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className='flex justify-between border-b border-[#f0ede8] pb-3'>
                  <div className={cn(bar, 'h-2 w-2/5')} />
                  <div className={cn(bar, 'h-2 w-[12%]')} />
                </div>
              ))}
            </div>
            <div className='mt-[2%] ml-auto flex w-1/3 flex-col gap-2'>
              <div className={cn(bar, 'h-2')} />
              <div className={cn(bar, 'h-3')} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
