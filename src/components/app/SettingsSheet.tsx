import { Plus, Trash2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { config } from '~/billfold.config';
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
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '~/components/ui/sheet';
import { BackupError, diffImport, exportBackup, invoicesToCsv, parseBackup, type ImportDiff, type ImportMode } from '~/lib/backup';
import { TERMS, todayISO } from '~/lib/dates';
import { downloadBlob } from '~/invoice/pdf';
import { nextDocNumber } from '~/lib/numbering';
import {
  activeBusiness,
  addBusiness,
  deleteBusiness,
  deleteClient,
  deleteService,
  importDataset,
  newClient,
  newService,
  setActiveBusiness,
  updateBusiness,
  upsertClient,
  upsertService,
  useStore
} from '~/lib/store';
import type { Business, Client, Dataset, Service, TermsId } from '~/lib/types';
import { useUi, type SettingsTab } from '~/lib/ui';
import { cn } from '~/lib/utils';
import { Field, LabeledInput, LabeledTextarea, NativeSelect, SectionTitle, Segmented, TextInput } from './fields';
import { AccentPicker } from './pickers';

const TABS: { id: SettingsTab; label: string }[] = [
  { id: 'business', label: 'Business' },
  { id: 'clients', label: 'Clients' },
  { id: 'services', label: 'Services' },
  { id: 'data', label: 'Backup' }
];

export function SettingsSheet() {
  const open = useUi((s) => s.settingsOpen);
  const tab = useUi((s) => s.settingsTab);
  return (
    <Sheet open={open} onOpenChange={(settingsOpen) => useUi.setState({ settingsOpen })}>
      <SheetContent className='gap-0 bg-background p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[560px]'>
        <SheetHeader className='border-b border-border px-6 pt-5 pb-0'>
          <SheetTitle className='font-serif-display text-[26px] font-normal tracking-tight'>Settings</SheetTitle>
          <SheetDescription className='text-[13px]'>Stored on this device only.</SheetDescription>
          <div role='tablist' aria-label='Settings sections' className='-mb-px mt-3 flex gap-4 sm:gap-5'>
            {TABS.map((t) => (
              <button
                key={t.id}
                role='tab'
                type='button'
                id={`settings-tab-${t.id}`}
                aria-selected={tab === t.id}
                aria-controls={`settings-panel-${t.id}`}
                tabIndex={tab === t.id ? 0 : -1}
                onClick={() => useUi.setState({ settingsTab: t.id })}
                onKeyDown={(e) => {
                  const i = TABS.findIndex((x) => x.id === t.id);
                  const to =
                    e.key === 'ArrowRight' ? (i + 1) % TABS.length
                    : e.key === 'ArrowLeft' ? (i - 1 + TABS.length) % TABS.length
                    : e.key === 'Home' ? 0
                    : e.key === 'End' ? TABS.length - 1
                    : -1;
                  if (to < 0) return;
                  e.preventDefault();
                  useUi.setState({ settingsTab: TABS[to].id });
                  document.getElementById(`settings-tab-${TABS[to].id}`)?.focus();
                }}
                className={cn(
                  'h-10 border-b-2 text-[13.5px] font-medium',
                  tab === t.id ? 'border-[var(--ink)] text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </SheetHeader>
        <div
          role='tabpanel'
          id={`settings-panel-${tab}`}
          aria-labelledby={`settings-tab-${tab}`}
          className='min-h-0 flex-1 overflow-y-auto px-6 py-6'
        >
          {tab === 'business' && <BusinessTab />}
          {tab === 'clients' && <ClientsTab />}
          {tab === 'services' && <ServicesTab />}
          {tab === 'data' && <DataTab />}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function BusinessTab() {
  const data = useStore((s) => s.data);
  const business = activeBusiness(data);
  const [confirm, setConfirm] = useState<Business | null>(null);
  const set = (patch: Partial<Business>) => updateBusiness(business.id, patch);
  const today = todayISO();
  const preview = (kind: 'invoice' | 'estimate', pattern: string) =>
    nextDocNumber({
      businessId: business.id,
      kind,
      pattern,
      date: today,
      counters: data.settings.counters,
      existing: data.docs.filter((d) => d.businessId === business.id && d.kind === kind).map((d) => d.number)
    }).number;

  return (
    <div className='flex flex-col gap-8'>
      <section aria-labelledby='biz-list'>
        <SectionTitle id='biz-list'>
          Businesses · {data.businesses.length} of {config.limits.businesses}
        </SectionTitle>
        <ul className='flex flex-col divide-y divide-[var(--hairline)] rounded-[6px] bg-white ring-1 ring-border'>
          {data.businesses.map((b) => (
            <li key={b.id} className='flex items-center gap-3 px-3 py-2'>
              <span className='size-3 shrink-0 rounded-full' style={{ background: b.accent }} aria-hidden />
              <span className='min-w-0 flex-1 truncate text-[13.5px] font-medium'>{b.name || 'Untitled business'}</span>
              {b.id === business.id ? (
                <span className='text-[12px] text-muted-foreground'>In use</span>
              ) : (
                <button type='button' onClick={() => setActiveBusiness(b.id)} className='text-[12.5px] font-medium text-[var(--ink)] hover:underline'>
                  Switch to
                </button>
              )}
              {data.businesses.length > 1 && (
                <button
                  type='button'
                  aria-label={`Delete ${b.name || 'business'}`}
                  onClick={() => setConfirm(b)}
                  className='flex size-7 items-center justify-center rounded-[4px] text-[#8a857d] hover:bg-muted hover:text-destructive'
                >
                  <Trash2 className='size-3.5' aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
        <button
          type='button'
          disabled={data.businesses.length >= config.limits.businesses}
          onClick={() => addBusiness()}
          className='mt-2 inline-flex h-8 items-center gap-1.5 rounded-[5px] px-2 text-[13px] font-medium text-[var(--ink)] hover:bg-muted disabled:text-muted-foreground disabled:hover:bg-transparent'
        >
          <Plus className='size-3.5' aria-hidden /> Add a business
        </button>
      </section>

      <section aria-labelledby='biz-edit' className='flex flex-col gap-3'>
        <SectionTitle id='biz-edit'>{business.name || 'This business'}</SectionTitle>
        <LabeledInput label='Business name' value={business.name} onChange={(name) => set({ name })} />
        <LabeledTextarea label='Address' value={business.address} onChange={(address) => set({ address })} />
        <div className='grid grid-cols-2 gap-3'>
          <LabeledInput label='Email' value={business.email} onChange={(email) => set({ email })} />
          <LabeledInput label='Phone' value={business.phone} onChange={(phone) => set({ phone })} />
          <LabeledInput label='Website' className='col-span-2' value={business.website} onChange={(website) => set({ website })} />
          <LabeledInput
            label='Tax ID label'
            value={business.taxIdLabel}
            onChange={(taxIdLabel) => set({ taxIdLabel })}
            placeholder='EIN, VAT no., ABN'
            maxLength={24}
            hint='Printed as typed, in every language.'
          />
          <LabeledInput label='Tax ID' value={business.taxId} onChange={(taxId) => set({ taxId })} />
        </div>
        <AccentPicker value={business.accent} onChange={(accent) => set({ accent })} />
        <LabeledTextarea
          label='Payment instructions'
          value={business.paymentInstructions}
          onChange={(paymentInstructions) => set({ paymentInstructions })}
          hint='Free text, like bank details or accepted methods.'
        />
      </section>

      <section aria-labelledby='biz-num' className='flex flex-col gap-3'>
        <SectionTitle id='biz-num'>Numbering</SectionTitle>
        <div className='grid grid-cols-2 gap-3'>
          <LabeledInput
            label='Invoice pattern'
            value={business.invoicePattern}
            onChange={(invoicePattern) => set({ invoicePattern })}
            hint={<>Next: <span className='font-medium text-foreground tabular-nums'>{preview('invoice', business.invoicePattern)}</span></>}
          />
          <LabeledInput
            label='Estimate pattern'
            value={business.estimatePattern}
            onChange={(estimatePattern) => set({ estimatePattern })}
            hint={<>Next: <span className='font-medium text-foreground tabular-nums'>{preview('estimate', business.estimatePattern)}</span></>}
          />
        </div>
        <p className='text-[12px] text-muted-foreground'>
          Use {'{YYYY}'}, {'{YY}'}, {'{MM}'} for the date and {'{###}'} for the sequence (one # per digit). Numbers are never reused.
        </p>
      </section>

      <section aria-labelledby='biz-def' className='flex flex-col gap-3'>
        <SectionTitle id='biz-def'>Defaults for new documents</SectionTitle>
        <div className='grid grid-cols-2 gap-3'>
          <Field label='Currency'>
            <NativeSelect value={business.currency} onChange={(currency) => set({ currency })}>
              {config.currencies.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label='Payment terms'>
            <NativeSelect value={business.terms} onChange={(v) => set({ terms: v as TermsId })}>
              {TERMS.filter((t) => t.id !== 'date').map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <div className='flex flex-wrap gap-3'>
          <Segmented
            label='Default layout'
            value={business.layout}
            onChange={(layout) => set({ layout })}
            options={config.layouts.map((l) => ({ value: l.id, label: l.label }))}
          />
          <Segmented
            label='Default paper'
            value={business.paper}
            onChange={(paper) => set({ paper })}
            options={[
              { value: 'a4', label: 'A4' },
              { value: 'letter', label: 'Letter' }
            ]}
          />
        </div>
        <LabeledTextarea label='Default notes' value={business.notes} onChange={(notes) => set({ notes })} />
        <LabeledTextarea
          label='Default invoice terms'
          value={business.termsText}
          onChange={(termsText) => set({ termsText })}
          hint='Late fees, usage rights, and the like.'
        />
        <LabeledTextarea
          label='Default estimate terms'
          value={business.estimateTermsText}
          onChange={(estimateTermsText) => set({ estimateTermsText })}
          hint='Estimates have no due date: how long prices hold, deposits, revisions.'
        />
        <p className='text-[12px] text-muted-foreground'>The default currency is also the one the invoice overview totals in.</p>
      </section>

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {confirm?.name || 'this business'}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its invoices and estimates are deleted from this device too. Clients and services stay.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className='bg-destructive text-white hover:bg-destructive/90'
              onClick={() => {
                if (confirm && deleteBusiness(confirm.id)) toast(`Deleted ${confirm.name || 'business'}`);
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

function ClientsTab() {
  const clients = useStore((s) => s.data.clients);
  const docs = useStore((s) => s.data.docs);
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Client | null>(null);
  const list = clients
    .filter((c) => `${c.name} ${c.contact} ${c.email}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className='flex flex-col gap-3'>
      <div className='flex items-center gap-2'>
        <TextInput placeholder='Search clients' aria-label='Search clients' value={query} onChange={(e) => setQuery(e.target.value)} />
        <button
          type='button'
          onClick={() => {
            const c = newClient('New client');
            upsertClient(c);
            setOpenId(c.id);
            setQuery('');
          }}
          className='inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[5px] border border-input bg-white px-2.5 text-[13px] font-medium hover:bg-muted'
        >
          <Plus className='size-3.5' aria-hidden /> Add client
        </button>
      </div>
      {clients.length === 0 ? (
        <Empty title='No clients yet' body='Add one here, or from “Bill to” while you write an invoice.' />
      ) : list.length === 0 ? (
        <Empty title='No matches' body={`No client matches “${query}”.`} />
      ) : (
        <ul className='flex flex-col divide-y divide-[var(--hairline)] rounded-[6px] bg-white ring-1 ring-border'>
          {list.map((c) => {
            const count = docs.filter((d) => d.clientId === c.id).length;
            const expanded = openId === c.id;
            return (
              <li key={c.id}>
                <button
                  type='button'
                  aria-expanded={expanded}
                  onClick={() => setOpenId(expanded ? null : c.id)}
                  className='flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-[#fbfaf8]'
                >
                  <span className='min-w-0 flex-1'>
                    <span className='block truncate text-[13.5px] font-medium'>{c.name || 'Unnamed client'}</span>
                    <span className='block truncate text-[12px] text-muted-foreground'>
                      {[c.email, `${count} document${count === 1 ? '' : 's'}`, c.currency].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <span className='text-[12px] text-muted-foreground'>{expanded ? 'Close' : 'Edit'}</span>
                </button>
                {expanded && (
                  <div className='grid grid-cols-2 gap-3 border-t border-[var(--hairline)] bg-[#fbfaf8] px-3 py-3'>
                    <LabeledInput label='Name' className='col-span-2' value={c.name} onChange={(name) => upsertClient({ ...c, name })} />
                    <LabeledInput label='Attention' className='col-span-2' value={c.contact} onChange={(contact) => upsertClient({ ...c, contact })} />
                    <div className='col-span-2'>
                      <LabeledTextarea label='Address' value={c.address} onChange={(address) => upsertClient({ ...c, address })} />
                    </div>
                    <LabeledInput label='Email' className='col-span-2' value={c.email} onChange={(email) => upsertClient({ ...c, email })} />
                    <LabeledInput
                      label='Tax ID label'
                      value={c.taxIdLabel}
                      placeholder='VAT no., NIF, ABN'
                      maxLength={24}
                      onChange={(taxIdLabel) => upsertClient({ ...c, taxIdLabel })}
                    />
                    <LabeledInput label='Tax ID' value={c.taxId} onChange={(taxId) => upsertClient({ ...c, taxId })} />
                    <Field label='Invoice language'>
                      <NativeSelect value={c.language} onChange={(v) => upsertClient({ ...c, language: v as Client['language'] })}>
                        {config.languages.map((l) => (
                          <option key={l.code} value={l.code}>
                            {l.label}
                          </option>
                        ))}
                      </NativeSelect>
                    </Field>
                    <Field label='Currency'>
                      <NativeSelect value={c.currency} onChange={(currency) => upsertClient({ ...c, currency })}>
                        {config.currencies.map((x) => (
                          <option key={x.code} value={x.code}>
                            {x.code}
                          </option>
                        ))}
                      </NativeSelect>
                    </Field>
                    <button
                      type='button'
                      onClick={() => setConfirm(c)}
                      className='col-span-2 mt-1 w-fit text-[12.5px] font-medium text-destructive hover:underline'
                    >
                      Delete client
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {confirm?.name || 'this client'}?</AlertDialogTitle>
            <AlertDialogDescription>Their invoices stay, without a client attached.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep</AlertDialogCancel>
            <AlertDialogAction
              className='bg-destructive text-white hover:bg-destructive/90'
              onClick={() => confirm && deleteClient(confirm.id)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ServicesTab() {
  const services = useStore((s) => s.data.services);
  const set = (s: Service, patch: Partial<Service>) => upsertService({ ...s, ...patch });
  return (
    <div className='flex flex-col gap-3'>
      <p className='text-[13px] text-muted-foreground'>
        Type <kbd className='rounded-[3px] border border-input bg-white px-1 font-sans text-[12px]'>/</kbd> in a line
        description to insert one of these.
      </p>
      {services.length === 0 ? (
        <Empty title='No saved services' body='Save the things you bill often, with a unit and a rate.' />
      ) : (
        <div className='rounded-[6px] bg-white ring-1 ring-border'>
          <div className='grid grid-cols-[minmax(0,1fr)_72px_92px_28px] gap-2 border-b border-[var(--hairline)] px-3 py-2 text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase max-sm:hidden'>
            <span>Service</span>
            <span>Unit</span>
            <span className='text-right'>Rate</span>
            <span />
          </div>
          <ul>
            {services.map((s, i) => (
              // Phones: the name on its own row (with delete), unit and rate below.
              <li
                key={s.id}
                className='grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_28px] items-center gap-2 border-b border-[var(--hairline)] px-3 py-2 last:border-0 sm:grid-cols-[minmax(0,1fr)_72px_92px_28px]'
              >
                <TextInput
                  aria-label={`Service ${i + 1} name`}
                  placeholder='Service name'
                  className='max-sm:col-span-2'
                  value={s.name}
                  onChange={(e) => set(s, { name: e.target.value })}
                />
                <TextInput
                  aria-label={`Service ${i + 1} unit`}
                  placeholder='Unit'
                  className='max-sm:row-start-2'
                  value={s.unit}
                  onChange={(e) => set(s, { unit: e.target.value })}
                />
                <TextInput
                  aria-label={`Service ${i + 1} rate`}
                  placeholder='Rate'
                  inputMode='decimal'
                  className='text-right tabular-nums max-sm:row-start-2'
                  value={s.rate}
                  onChange={(e) => set(s, { rate: e.target.value })}
                />
                <button
                  type='button'
                  aria-label={`Delete ${s.name || 'service'}`}
                  onClick={() => deleteService(s.id)}
                  className='flex size-7 items-center justify-center rounded-[4px] text-[#8a857d] hover:bg-muted hover:text-destructive max-sm:col-start-3 max-sm:row-start-1'
                >
                  <Trash2 className='size-3.5' aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <button
        type='button'
        onClick={() => {
          const s = newService();
          upsertService(s);
          requestAnimationFrame(() =>
            document.querySelector<HTMLInputElement>(`[aria-label="Service ${services.length + 1} name"]`)?.focus()
          );
        }}
        className='inline-flex h-8 w-fit items-center gap-1.5 rounded-[5px] px-2 text-[13px] font-medium text-[var(--ink)] hover:bg-muted'
      >
        <Plus className='size-3.5' aria-hidden /> Add a service
      </button>
      <p className='text-[12px] text-muted-foreground'>Rates are in the currency of the document you add them to.</p>
    </div>
  );
}

function DataTab() {
  const data = useStore((s) => s.data);
  const fileRef = useRef<HTMLInputElement>(null);
  const [incoming, setIncoming] = useState<{ name: string; data: Dataset } | null>(null);
  const [mode, setMode] = useState<ImportMode>('merge');
  const [renumber, setRenumber] = useState(true);
  const [error, setError] = useState('');
  const diff = useMemo(
    () => (incoming ? diffImport(data, incoming.data, mode, { renumber }) : null),
    [data, incoming, mode, renumber]
  );
  const stamp = todayISO();

  return (
    <div className='flex flex-col gap-8'>
      <section aria-labelledby='data-where'>
        <SectionTitle id='data-where'>Where your data lives</SectionTitle>
        <p className='text-[13.5px] leading-relaxed text-[#3d3a35]'>
          Businesses, clients, services, invoices, and estimates are stored in this browser’s IndexedDB on this device. They
          aren’t sent anywhere. Clearing site data or switching browsers starts fresh, so export a backup now and then.
        </p>
        <p className='mt-2 text-[13px] text-muted-foreground tabular-nums'>
          {data.businesses.length} {data.businesses.length === 1 ? 'business' : 'businesses'} · {data.clients.length} clients ·{' '}
          {data.services.length} services · {data.docs.filter((d) => d.kind === 'invoice').length} invoices ·{' '}
          {data.docs.filter((d) => d.kind === 'estimate').length} estimates
        </p>
      </section>

      <section aria-labelledby='data-export' className='flex flex-col gap-2'>
        <SectionTitle id='data-export'>Export</SectionTitle>
        <div className='flex flex-wrap gap-2'>
          <button
            type='button'
            onClick={() => {
              downloadBlob(new Blob([exportBackup(data)], { type: 'application/json' }), `billfold-backup-${stamp}.json`);
              toast.success('Backup downloaded');
            }}
            className='h-8 rounded-[6px] bg-[var(--ink)] px-3 text-[13px] font-medium text-white hover:bg-[color-mix(in_srgb,var(--ink)_88%,black)]'
          >
            Download backup (JSON)
          </button>
          <button
            type='button'
            onClick={() => {
              downloadBlob(new Blob([invoicesToCsv(data, stamp)], { type: 'text/csv;charset=utf-8' }), `billfold-invoices-${stamp}.csv`);
              toast.success('Invoices exported as CSV');
            }}
            className='h-8 rounded-[6px] border border-input bg-white px-3 text-[13px] font-medium hover:bg-muted'
          >
            Export invoices (CSV)
          </button>
        </div>
        <p className='text-[12px] text-muted-foreground'>The backup holds everything, including logos. The CSV lists every invoice with its totals.</p>
      </section>

      <section aria-labelledby='data-import' className='flex flex-col gap-3'>
        <SectionTitle id='data-import'>Import a backup</SectionTitle>
        <div>
          <button
            type='button'
            onClick={() => fileRef.current?.click()}
            className='h-8 rounded-[6px] border border-input bg-white px-3 text-[13px] font-medium hover:bg-muted'
          >
            Choose a backup file…
          </button>
          <input
            ref={fileRef}
            type='file'
            accept='application/json,.json'
            className='sr-only'
            tabIndex={-1}
            aria-hidden
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              setError('');
              setIncoming(null);
              try {
                setIncoming({ name: file.name, data: parseBackup(await file.text()) });
              } catch (err) {
                setError(err instanceof BackupError ? err.message : 'That file couldn’t be read.');
              }
            }}
          />
        </div>
        {error && (
          <p role='alert' className='text-[13px] text-destructive'>
            {error}
          </p>
        )}
        {incoming && diff && (
          <div className='flex flex-col gap-3 rounded-[6px] bg-white p-4 ring-1 ring-border'>
            <p className='text-[13.5px]'>
              <span className='font-medium'>{incoming.name}</span>
            </p>
            <Segmented
              label='Import mode'
              value={mode}
              onChange={setMode}
              options={[
                { value: 'merge', label: 'Merge with what’s here' },
                { value: 'replace', label: 'Replace everything' }
              ]}
            />
            <DiffTable diff={diff} mode={mode} />
            {mode === 'merge' && diff.collisions.length > 0 && (
              <div className='flex flex-col gap-2 rounded-[5px] bg-[#fdf6e7] px-3 py-2.5 text-[13px] text-[#5c4300]'>
                <p>
                  {diff.collisions.length === 1 ? 'One document in the backup has' : `${diff.collisions.length} documents in the backup have`}{' '}
                  a number already used here by a different document.
                </p>
                <ul className='flex flex-col gap-0.5 tabular-nums'>
                  {diff.collisions.slice(0, 6).map((c) => (
                    <li key={c.id}>
                      {c.kind === 'invoice' ? 'Invoice' : 'Estimate'} {c.number}
                      {renumber && <> → {c.renumberTo}</>}
                    </li>
                  ))}
                  {diff.collisions.length > 6 && <li>and {diff.collisions.length - 6} more</li>}
                </ul>
                <label className='flex items-center gap-2 font-medium'>
                  <input
                    type='checkbox'
                    checked={renumber}
                    onChange={(e) => setRenumber(e.target.checked)}
                    className='size-3.5 accent-[var(--ink)]'
                  />
                  Give the incoming ones the next free numbers
                </label>
              </div>
            )}
            <div className='flex gap-2'>
              <button
                type='button'
                onClick={async () => {
                  await importDataset(incoming.data, mode, { renumber });
                  setIncoming(null);
                  toast.success(mode === 'replace' ? 'Backup restored' : 'Backup merged');
                }}
                className='h-8 rounded-[6px] bg-[var(--ink)] px-3 text-[13px] font-medium text-white hover:bg-[color-mix(in_srgb,var(--ink)_88%,black)]'
              >
                {mode === 'replace' ? 'Replace with this backup' : 'Merge this backup'}
              </button>
              <button type='button' onClick={() => setIncoming(null)} className='h-8 rounded-[6px] px-3 text-[13px] font-medium hover:bg-muted'>
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby='data-fresh' className='flex flex-col gap-2'>
        <SectionTitle id='data-fresh'>Start fresh</SectionTitle>
        <p className='text-[13.5px] leading-relaxed text-[#3d3a35]'>
          Removes every business, client, service, invoice, and estimate on this device, including the sample, and leaves one empty business with
          numbering from 001.
        </p>
        <button
          type='button'
          onClick={() => useUi.setState({ startFreshOpen: true })}
          className='h-8 w-fit rounded-[6px] border border-[#e3c4c1] bg-white px-3 text-[13px] font-medium text-destructive hover:bg-[#fbefee]'
        >
          Start fresh…
        </button>
      </section>
    </div>
  );
}

const DIFF_NAMES = { businesses: 'Businesses', clients: 'Clients', services: 'Services', docs: 'Invoices and estimates' } as const;

function DiffTable({ diff, mode }: { diff: ImportDiff; mode: ImportMode }) {
  const keys = Object.keys(DIFF_NAMES) as (keyof typeof DIFF_NAMES)[];
  const nothing = keys.every((k) => !diff[k].added.length && !diff[k].updated.length && !diff[k].removed.length);
  const anyKept = mode === 'merge' && keys.some((k) => diff[k].kept.length > 0);
  if (nothing && !anyKept) return <p className='text-[13px] text-muted-foreground'>This backup matches what’s here. Nothing would change.</p>;
  return (
    <div className='flex flex-col gap-2'>
      <table className='w-full text-[13px]'>
        <caption className='sr-only'>What will change</caption>
        <thead>
          <tr className='text-left text-[11px] tracking-[0.06em] text-muted-foreground uppercase'>
            <th className='py-1 font-semibold'>What changes</th>
            <th className='py-1 text-right font-semibold'>New</th>
            <th className='py-1 text-right font-semibold'>Updated</th>
            {mode === 'replace' && <th className='py-1 text-right font-semibold'>Removed</th>}
            {mode === 'merge' && <th className='py-1 text-right font-semibold'>Kept</th>}
            <th className='py-1 text-right font-semibold'>Same</th>
          </tr>
        </thead>
        <tbody>
          {keys.map((k) => {
            const d = diff[k];
            const detail = [
              ...d.added.map((x) => `+ ${x}`),
              ...d.updated.map((x) => `~ ${x}`),
              ...d.removed.map((x) => `− ${x}`),
              ...(mode === 'merge' ? d.kept.map((x) => `= ${x}`) : [])
            ].slice(0, 6);
            return (
              <tr key={k} className='border-t border-[var(--hairline)] align-top'>
                <td className='py-1.5 pr-2'>
                  {DIFF_NAMES[k]}
                  {detail.length > 0 && <span className='block truncate text-[12px] text-muted-foreground'>{detail.join(', ')}</span>}
                </td>
                <td className='py-1.5 text-right tabular-nums'>{d.added.length}</td>
                <td className='py-1.5 text-right tabular-nums'>{d.updated.length}</td>
                {mode === 'replace' && (
                  <td className={cn('py-1.5 text-right tabular-nums', d.removed.length && 'text-destructive')}>{d.removed.length}</td>
                )}
                {mode === 'merge' && <td className='py-1.5 text-right tabular-nums'>{d.kept.length}</td>}
                <td className='py-1.5 text-right text-muted-foreground tabular-nums'>{d.unchanged}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {mode === 'merge' && (
        <p className='text-[12px] text-muted-foreground'>
          Where both have the same record, the one edited last wins: “Updated” takes the backup’s newer copy, “Kept” keeps the newer
          copy here.
        </p>
      )}
    </div>
  );
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className='rounded-[6px] border border-dashed border-[#d5d0c8] px-4 py-8 text-center'>
      <p className='font-serif-display text-[19px]'>{title}</p>
      <p className='mt-1 text-[13px] text-muted-foreground'>{body}</p>
    </div>
  );
}
