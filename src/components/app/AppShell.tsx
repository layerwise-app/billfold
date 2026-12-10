import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import { Check, ChevronDown, Keyboard, Menu, Plus, Search } from 'lucide-react';
import { useEffect } from 'react';
import type * as React from 'react';
import { toast } from 'sonner';
import { config } from '~/billfold.config';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger
} from '~/components/ui/dropdown-menu';
import { prewarmPdf } from '~/invoice/pdf';
import { activeBusiness, createDoc, flush, setActiveBusiness, showsSampleBanner, useLoadStore, useStore } from '~/lib/store';
import type { DocKind } from '~/lib/types';
import { openSettings, useUi } from '~/lib/ui';
import { useSkeleton } from '~/lib/use-skeleton';
import { cn } from '~/lib/utils';
import { BillfoldMark } from './BillfoldMark';
import { SettingsSheet } from './SettingsSheet';
import { ShortcutsDialog } from './ShortcutsDialog';
import { SampleBanner, StartFreshDialog } from './StartFresh';

const EDITOR_PATHS = ['/', '/invoice-template', '/estimate-template', '/freelance-invoice'];

function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || !!el.closest('[role="dialog"],[role="menu"],[role="listbox"]');
}

export function AppShell({ children }: { children: React.ReactNode }) {
  useLoadStore();
  const skeleton = useSkeleton();
  const storedAccent = useStore((s) => activeBusiness(s.data).accent);
  // Until a returning visitor's data loads, the skeleton takes the accent and
  // banner they had last time (from the cookie), so nothing changes on load.
  const accent = skeleton ? (skeleton.accent ?? config.colors.ink) : storedAccent;
  const sampleBanner = useStore((s) => showsSampleBanner(s.data));
  const banner = skeleton ? skeleton.banner : sampleBanner;
  const load = useStore((s) => s.load);
  const message = useStore((s) => s.storageMessage);
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const onEditor = EDITOR_PATHS.includes(pathname);

  // Offline support in production builds (the dev server serves modules live).
  useEffect(() => {
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      const sw = navigator.serviceWorker;
      // Start the PDF worker when idle so its script is cached for offline exports.
      const warm = () => (window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 1500)))(() => prewarmPdf());
      sw.register('/sw.js')
        .then(() => {
          if (sw.controller) warm();
          else sw.addEventListener('controllerchange', warm, { once: true });
        })
        .catch((error) => console.warn('Offline support unavailable', error));
    }
  }, []);

  // A marker for scripts and tests: "loading", "ready", or "unavailable".
  useEffect(() => {
    document.documentElement.dataset.billfold = load;
  }, [load]);

  // Portaled dialogs and sheets read the ink color from the root element.
  useEffect(() => {
    document.documentElement.style.setProperty('--ink', accent);
  }, [accent]);

  useEffect(() => {
    const newDoc = async (kind: DocKind) => {
      if (!onEditor) void navigate({ to: '/' });
      const doc = await createDoc(kind);
      toast(`New ${kind} ${doc.number}`);
    };
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && !e.shiftKey && key === 's') {
        e.preventDefault();
        void flush().then(() => toast.success('Saved on this device'));
        return;
      }
      if (mod && !e.shiftKey && key === 'p') {
        const editor = useUi.getState().editor;
        if (editor) {
          e.preventDefault();
          editor.print();
        }
        return;
      }
      if (mod && e.shiftKey && key === 'd') {
        e.preventDefault();
        const editor = useUi.getState().editor;
        if (editor) editor.download();
        else toast('Open an invoice to download its PDF');
        return;
      }
      if (mod || e.altKey || isTyping(e.target) || e.defaultPrevented) return;
      if (key === 'n') {
        e.preventDefault();
        void newDoc('invoice');
      } else if (key === 'e') {
        e.preventDefault();
        void newDoc('estimate');
      } else if (e.key === '/') {
        e.preventDefault();
        useUi.setState((s) => ({ focusSearch: s.focusSearch + 1 }));
        if (pathname !== '/invoices') void navigate({ to: '/invoices' });
      } else if (e.key === '?') {
        e.preventDefault();
        useUi.setState({ shortcutsOpen: true });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate, onEditor, pathname]);

  return (
    <div
      // --chrome is the height above the editor, which fills the rest of the window.
      style={{ '--ink': accent, '--chrome': banner ? '97px' : '52px' } as React.CSSProperties}
      className='min-h-dvh bg-background'
    >
      <a
        href='#main'
        className='sr-only z-50 rounded bg-white px-3 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:top-2 focus:left-2'
      >
        Skip to content
      </a>
      <TopBar onEditor={onEditor} skeleton={!!skeleton} />
      {banner && <SampleBanner placeholder={!!skeleton} />}
      {load === 'unavailable' && (
        <div role='alert' className='border-b border-[#ebc9c6] bg-[#fbefee] px-5 py-2.5 text-[13px] text-[#7a221d]'>
          {message}
        </div>
      )}
      <div id='main'>{children}</div>
      <ShortcutsDialog />
      <SettingsSheet />
      <StartFreshDialog />
    </div>
  );
}

function TopBar({ onEditor, skeleton }: { onEditor: boolean; skeleton: boolean }) {
  const data = useStore((s) => s.data);
  const business = activeBusiness(data);
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const newDoc = (kind: DocKind) => {
    void createDoc(kind);
    if (!onEditor) void navigate({ to: '/' });
  };
  const tab = (active: boolean) =>
    cn(
      'relative flex h-[52px] items-center px-1 text-[13.5px] font-medium transition-colors',
      active
        ? 'text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-[var(--ink)]'
        : 'text-muted-foreground hover:text-foreground'
    );

  return (
    <header className='sticky top-0 z-30 h-[52px] border-b border-border bg-background'>
      <div className='flex h-full items-center gap-3 px-3 sm:gap-5 sm:px-5'>
        <Link to='/' className='flex shrink-0 items-center gap-2 rounded-[6px]' aria-label={`${config.name} home`}>
          <BillfoldMark className='size-7' />
          <span className='font-serif-display text-[21px] leading-none tracking-[-0.01em] max-sm:hidden'>{config.name}</span>
        </Link>
        <span className='h-5 w-px bg-border max-md:hidden' aria-hidden />
        {skeleton ? (
          <span className='flex h-8 w-[200px] items-center px-2 max-md:hidden' aria-hidden>
            <span className='h-3 w-32 rounded-full bg-[#ebe8e2]' />
          </span>
        ) : (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type='button'
              // A fixed width, so the tabs beside it don't move when the name loads.
              className='flex h-8 w-[200px] min-w-0 items-center gap-1.5 rounded-[6px] px-2 text-[13.5px] font-medium hover:bg-muted max-md:hidden'
              aria-label={`Business: ${business.name || 'Untitled business'}. Switch business`}
            >
              <span className='size-2.5 shrink-0 rounded-full' style={{ background: business.accent }} aria-hidden />
              <span className='truncate'>{business.name || 'Untitled business'}</span>
              <ChevronDown className='size-3.5 shrink-0 text-muted-foreground' aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align='start' className='w-64'>
            <DropdownMenuLabel className='text-[12px] text-muted-foreground'>Businesses on this device</DropdownMenuLabel>
            {data.businesses.map((b) => (
              <DropdownMenuItem key={b.id} onSelect={() => setActiveBusiness(b.id)}>
                <span className='size-2.5 rounded-full' style={{ background: b.accent }} aria-hidden />
                <span className='truncate'>{b.name || 'Untitled business'}</span>
                {b.id === business.id && <Check className='ml-auto size-3.5' aria-label='Current' />}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => openSettings('business')}>Manage businesses…</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        )}
        <nav aria-label='Main' className='flex items-center gap-4'>
          <Link to='/' className={tab(onEditor)}>
            Editor
          </Link>
          <Link to='/invoices' className={tab(pathname === '/invoices')}>
            Invoices
          </Link>
        </nav>
        <div className='ml-auto flex items-center gap-1.5'>
          <button
            type='button'
            onClick={() => {
              useUi.setState((s) => ({ focusSearch: s.focusSearch + 1 }));
              if (pathname !== '/invoices') void navigate({ to: '/invoices' });
            }}
            className='flex h-8 items-center gap-2 rounded-[6px] border border-input bg-white pr-1.5 pl-2.5 text-[13px] text-muted-foreground hover:text-foreground max-md:hidden'
          >
            <Search className='size-3.5' aria-hidden />
            Search
            <kbd className='ml-3 inline-flex h-5 min-w-5 items-center justify-center rounded-[3px] border border-input px-1 font-sans text-[11px]'>/</kbd>
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type='button'
                className='flex h-8 items-center gap-1 rounded-[6px] bg-[var(--ink)] pr-2 pl-2.5 text-[13px] font-medium text-white hover:bg-[color-mix(in_srgb,var(--ink)_88%,black)]'
              >
                <Plus className='size-3.5' aria-hidden />
                New
                <ChevronDown className='size-3.5 opacity-80' aria-hidden />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end' className='w-52'>
              <DropdownMenuItem onSelect={() => newDoc('invoice')}>
                New invoice <DropdownMenuShortcut>N</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => newDoc('estimate')}>
                New estimate <DropdownMenuShortcut>E</DropdownMenuShortcut>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <button
            type='button'
            onClick={() => useUi.setState({ shortcutsOpen: true })}
            className='flex size-8 items-center justify-center rounded-[6px] text-muted-foreground hover:bg-muted hover:text-foreground max-sm:hidden'
            aria-label='Keyboard shortcuts'
            title='Keyboard shortcuts (?)'
          >
            <Keyboard className='size-4' aria-hidden />
          </button>
          <button
            type='button'
            onClick={() => openSettings('business')}
            className='h-8 rounded-[6px] px-2.5 text-[13px] font-medium text-[#3d3a35] hover:bg-muted max-sm:hidden'
          >
            Settings
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type='button'
                className='flex size-8 items-center justify-center rounded-[6px] hover:bg-muted sm:hidden'
                aria-label='Menu'
              >
                <Menu className='size-4' aria-hidden />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end' className='w-56'>
              <DropdownMenuLabel className='truncate text-[12px] text-muted-foreground'>{business.name}</DropdownMenuLabel>
              <DropdownMenuItem onSelect={() => openSettings('business')}>Business and settings</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => openSettings('clients')}>Clients</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => openSettings('services')}>Services</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => openSettings('data')}>Backup and export</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => useUi.setState({ shortcutsOpen: true })}>Keyboard shortcuts</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
