import { useNavigate } from '@tanstack/react-router';
import { Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { downloadBlob } from '~/invoice/pdf';
import { invoicesToCsv } from '~/lib/backup';
import { computeTotals } from '~/lib/calc';
import { formatDate } from '~/lib/dates';
import { formatMoney } from '~/lib/money';
import { docClientName } from '~/lib/parties';
import { overviewTotals } from '~/lib/overview';
import { displayStatus, STATUS_LABELS } from '~/lib/status';
import { activeBusiness, createDoc, openDoc, useStore } from '~/lib/store';
import type { DisplayStatus, DocKind } from '~/lib/types';
import { useUi } from '~/lib/ui';
import { useSkeleton } from '~/lib/use-skeleton';
import { cn } from '~/lib/utils';
import { NativeSelect, Segmented } from './fields';
import { StatusBadge } from './StatusBadge';

type StatusFilter = 'all' | DisplayStatus;

const INVOICE_FILTERS: StatusFilter[] = ['all', 'draft', 'sent', 'overdue', 'partial', 'paid', 'void'];
const ESTIMATE_FILTERS: StatusFilter[] = ['all', 'draft', 'sent', 'accepted', 'declined'];

export function Overview() {
  const load = useStore((s) => s.load);
  const data = useStore((s) => s.data);
  const skeleton = useSkeleton();
  const business = activeBusiness(data);
  const navigate = useNavigate();
  const today = useStore((s) => s.today);
  const [kind, setKind] = useState<DocKind>('invoice');
  const startNew = () => {
    void createDoc(kind);
    void navigate({ to: '/' });
  };
  const [status, setStatus] = useState<StatusFilter>('all');
  const [clientId, setClientId] = useState('all');
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const focusSearch = useUi((s) => s.focusSearch);
  const tableRef = useRef<HTMLTableSectionElement>(null);

  useEffect(() => {
    if (focusSearch) searchRef.current?.focus();
  }, [focusSearch]);

  const rows = useMemo(() => {
    const clients = new Map(data.clients.map((c) => [c.id, c]));
    return data.docs
      .filter((d) => d.businessId === business.id && d.kind === kind)
      .map((d) => {
        const t = computeTotals(d);
        // A sent document shows the client name it was sent to.
        return { doc: d, totals: t, status: displayStatus(d, today, t.balance), clientName: docClientName(d, clients) };
      })
      .sort((a, b) =>
        a.doc.issueDate === b.doc.issueDate ? b.doc.number.localeCompare(a.doc.number) : a.doc.issueDate < b.doc.issueDate ? 1 : -1
      );
  }, [data, business.id, kind, today]);

  const q = query.trim().toLowerCase();
  const filtered = rows.filter(
    (r) =>
      (status === 'all' || r.status === status) &&
      (clientId === 'all' || r.doc.clientId === clientId) &&
      (!q ||
        r.doc.number.toLowerCase().includes(q) ||
        r.clientName.toLowerCase().includes(q) ||
        r.doc.poNumber.toLowerCase().includes(q) ||
        r.doc.items.some((i) => i.description.toLowerCase().includes(q)))
  );
  const counts = new Map<StatusFilter, number>();
  for (const r of rows) counts.set(r.status, (counts.get(r.status) ?? 0) + 1);
  counts.set('all', rows.length);
  const usedClients = data.clients.filter((c) => rows.some((r) => r.doc.clientId === c.id)).sort((a, b) => a.name.localeCompare(b.name));
  const summary = overviewTotals(data, business.id, today);
  const money = (v: number) => formatMoney(v, summary.currency, 'en-US');
  const open = (id: string) => {
    openDoc(id);
    void navigate({ to: '/' });
  };
  const filtersActive = status !== 'all' || clientId !== 'all' || q !== '';

  const moveFocus = (from: HTMLElement, delta: number) => {
    const all = Array.from(tableRef.current?.querySelectorAll<HTMLElement>('tr[data-row]') ?? []);
    const i = all.indexOf(from);
    all[Math.max(0, Math.min(all.length - 1, i + delta))]?.focus();
  };

  return (
    <div className='mx-auto w-full max-w-[1180px] px-4 pt-8 pb-16 sm:px-8 sm:pt-10'>
      <div className='flex flex-wrap items-end justify-between gap-4'>
        <div>
          {skeleton ? (
            <div className='my-1 h-3 w-32 rounded-full bg-[#ebe8e2]' aria-hidden />
          ) : (
            <p className='text-[13px] text-muted-foreground'>{business.name || 'Untitled business'}</p>
          )}
          <h1 className='font-serif-display text-[34px] leading-tight tracking-[-0.01em]'>
            {kind === 'invoice' ? 'Invoices' : 'Estimates'}
          </h1>
        </div>
        <div className='flex gap-2'>
          {kind === 'invoice' && (
            <button
              type='button'
              disabled={load === 'loading' || rows.length === 0}
              onClick={() => {
                const csv = invoicesToCsv(data, today, filtered.map((r) => r.doc));
                downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `invoices-${today}.csv`);
                toast.success(`Exported ${filtered.length} invoice${filtered.length === 1 ? '' : 's'} as CSV`);
              }}
              className='h-8 rounded-[6px] border border-input bg-white px-3 text-[13px] font-medium hover:bg-muted disabled:opacity-50'
            >
              Export CSV
            </button>
          )}
          <button
            type='button'
            onClick={startNew}
            className='h-8 rounded-[6px] bg-[var(--ink)] px-3 text-[13px] font-medium text-white hover:bg-[color-mix(in_srgb,var(--ink)_88%,black)]'
          >
            New {kind}
          </button>
        </div>
      </div>

      {/* Totals */}
      <section aria-label='Last 12 months' className='mt-7 grid grid-cols-1 border-y border-[#d9d5ce] sm:grid-cols-3'>
        {[
          { label: 'Outstanding', value: summary.outstanding, n: summary.outstandingCount, tone: '' },
          { label: 'Overdue', value: summary.overdue, n: summary.overdueCount, tone: summary.overdue ? 'text-[#8d2621]' : '' },
          { label: 'Paid', value: summary.paid, n: summary.paidCount, tone: '' }
        ].map((s, i) => (
          <div key={s.label} className={cn('px-0 py-4 sm:px-5 sm:py-5', i > 0 && 'border-t border-[var(--hairline)] sm:border-t-0 sm:border-l')}>
            <p className='text-[12px] font-medium text-muted-foreground'>
              {s.label} <span className='font-normal'>· last 12 months</span>
            </p>
            {load === 'loading' ? (
              <div className='mt-2 h-8 w-40 animate-pulse rounded bg-[#ebe8e3]' />
            ) : (
              <p className={cn('mt-1 font-serif-display text-[30px] leading-tight tabular-nums', s.tone)}>{money(s.value)}</p>
            )}
            <p className='mt-0.5 text-[12px] text-muted-foreground'>
              {load === 'loading' ? ' ' : `${s.n} invoice${s.n === 1 ? '' : 's'} · ${summary.currency}`}
            </p>
          </div>
        ))}
      </section>
      {summary.otherCurrencyCount > 0 && load !== 'loading' && (
        <p className='mt-2 text-[12px] text-muted-foreground'>
          {summary.otherCurrencyCount} invoice{summary.otherCurrencyCount === 1 ? ' is' : 's are'} in other currencies and not
          included. Totals use {business.name || 'this business'}’s default currency, {summary.currency}.
        </p>
      )}

      {/* Filters */}
      <div className='mt-8 flex flex-col gap-3'>
        <div className='flex flex-wrap items-center gap-3'>
          <Segmented
            label='Document type'
            value={kind}
            onChange={(k) => {
              setKind(k);
              setStatus('all');
            }}
            options={[
              { value: 'invoice', label: 'Invoices' },
              { value: 'estimate', label: 'Estimates' }
            ]}
          />
          <div className='relative ml-auto w-full sm:w-64'>
            <Search className='pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground' aria-hidden />
            <input
              ref={searchRef}
              type='search'
              placeholder='Search number, client, item'
              aria-label={`Search ${kind}s`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  tableRef.current?.querySelector<HTMLElement>('tr[data-row]')?.focus();
                }
                if (e.key === 'Escape') {
                  setQuery('');
                  (e.target as HTMLInputElement).blur();
                }
              }}
              className='h-8 w-full rounded-[6px] border border-input bg-white pr-2.5 pl-8 text-[13px] outline-none focus-visible:border-[var(--ink)] focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--ink)_22%,transparent)]'
            />
          </div>
          <NativeSelect value={clientId} onChange={setClientId} aria-label='Filter by client' className='w-full sm:w-52'>
            <option value='all'>All clients</option>
            {usedClients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div role='radiogroup' aria-label='Filter by status' className='-mx-1 flex flex-wrap gap-1'>
          {(kind === 'invoice' ? INVOICE_FILTERS : ESTIMATE_FILTERS).map((s) => {
            const active = status === s;
            return (
              <button
                key={s}
                type='button'
                role='radio'
                aria-checked={active}
                onClick={() => setStatus(s)}
                className={cn(
                  'h-7 rounded-full px-2.5 text-[12.5px] font-medium transition-colors',
                  active ? 'bg-[#1d1c1a] text-white' : 'text-[#4a4741] hover:bg-[#ebe8e3]'
                )}
              >
                {s === 'all' ? 'All' : STATUS_LABELS[s]}
                <span
                  className={cn('ml-1.5 tabular-nums', active ? 'text-white/75' : 'text-muted-foreground', load === 'loading' && 'invisible')}
                  aria-hidden={load === 'loading' || undefined}
                >
                  {counts.get(s) ?? 0}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Table, or an empty state in its place (a centered message inside a
          sideways-scrolling table would sit off screen on phones). */}
      {load !== 'loading' && filtered.length === 0 ? (
        <div className='mt-4 rounded-[8px] bg-white px-5 py-14 text-center ring-1 ring-border'>
            {rows.length === 0 ? (
              <>
                <p className='font-serif-display text-[22px]'>No {kind}s yet</p>
                <p className='mt-1 text-[13px] text-muted-foreground'>
                  Start one here, or press{' '}
                  <kbd className='rounded-[3px] border border-input px-1 font-sans text-[12px]'>{kind === 'invoice' ? 'N' : 'E'}</kbd> anywhere.
                </p>
                <button
                  type='button'
                  onClick={startNew}
                  className='mt-4 h-8 rounded-[6px] bg-[var(--ink)] px-3 text-[13px] font-medium text-white hover:bg-[color-mix(in_srgb,var(--ink)_88%,black)]'
                >
                  New {kind}
                </button>
              </>
            ) : (
              <>
                <p className='font-serif-display text-[22px]'>Nothing matches</p>
                <p className='mt-1 text-[13px] text-muted-foreground'>
                  No {kind}s fit these filters.{' '}
                  {filtersActive && (
                    <button
                      type='button'
                      className='font-medium text-[var(--ink)] hover:underline'
                      onClick={() => {
                        setStatus('all');
                        setClientId('all');
                        setQuery('');
                      }}
                    >
                      Clear filters
                    </button>
                  )}
                </p>
              </>
            )}
        </div>
      ) : (
      // Phones get stacked rows (number and client, then status, due date,
      // and amount) instead of a table that scrolls sideways.
      <div className='relative mt-4 rounded-[8px] bg-white ring-1 ring-border sm:overflow-x-auto'>
        <table className='w-full border-collapse text-[13px] sm:min-w-[720px]'>
          <caption className='sr-only'>
            {kind === 'invoice' ? 'Invoices' : 'Estimates'}. Press Enter on a row to open it; use the arrow keys to move between rows.
          </caption>
          <thead className='max-sm:sr-only'>
            <tr className='border-b border-border text-left text-[11px] tracking-[0.06em] text-muted-foreground uppercase'>
              <th scope='col' className='w-[140px] py-2.5 pl-4 font-semibold'>
                Status
              </th>
              <th scope='col' className='py-2.5 font-semibold'>
                Number
              </th>
              <th scope='col' className='py-2.5 font-semibold'>
                Client
              </th>
              <th scope='col' className='py-2.5 font-semibold'>
                Issued
              </th>
              <th scope='col' className='py-2.5 font-semibold'>
                {kind === 'invoice' ? 'Due' : 'Valid until'}
              </th>
              <th scope='col' className='py-2.5 text-right font-semibold'>
                Amount
              </th>
              <th scope='col' className='py-2.5 pr-4 text-right font-semibold'>
                {kind === 'invoice' ? 'Balance' : ''}
              </th>
            </tr>
          </thead>
          <tbody ref={tableRef}>
            {load === 'loading' ? (
              Array.from({ length: 6 }, (_row, i) => (
                <tr key={i} aria-hidden className='border-b border-[var(--hairline)] last:border-0'>
                  {Array.from({ length: 7 }, (_cell, j) => (
                    <td key={j} className={cn('h-10', j === 0 && 'pl-4', j === 6 && 'pr-4')}>
                      <div className='h-3 w-3/4 animate-pulse rounded bg-[#efece7]' />
                    </td>
                  ))}
                </tr>
              ))
            ) : (
              filtered.map(({ doc, totals, status: st, clientName }) => {
                const locale = 'en-US';
                return (
                  <tr
                    key={doc.id}
                    data-row
                    tabIndex={0}
                    aria-label={`${doc.number}, ${clientName || 'no client'}, ${STATUS_LABELS[st]}`}
                    onClick={() => open(doc.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') open(doc.id);
                      if (e.key === 'ArrowDown' || e.key === 'j') {
                        e.preventDefault();
                        moveFocus(e.currentTarget, 1);
                      }
                      if (e.key === 'ArrowUp' || e.key === 'k') {
                        e.preventDefault();
                        moveFocus(e.currentTarget, -1);
                      }
                    }}
                    className='cursor-pointer border-b border-[var(--hairline)] outline-none last:border-0 hover:bg-[#faf9f6] focus-visible:bg-[color-mix(in_srgb,var(--ink)_6%,white)] focus-visible:shadow-[inset_2px_0_0_var(--ink)] max-sm:grid max-sm:grid-cols-[116px_minmax(0,1fr)_auto] max-sm:items-center max-sm:gap-x-3 max-sm:gap-y-1.5 max-sm:px-4 max-sm:py-3 sm:h-10'
                  >
                    <td className='sm:pl-4 max-sm:col-start-1 max-sm:row-start-2'>
                      <StatusBadge status={st} />
                    </td>
                    <td className='font-medium tabular-nums max-sm:col-start-1 max-sm:row-start-1'>{doc.number}</td>
                    <td className='truncate sm:max-w-[220px] max-sm:col-span-2 max-sm:col-start-2 max-sm:row-start-1'>
                      {clientName || <span className='text-muted-foreground'>No client</span>}
                    </td>
                    <td className='text-[#4a4741] tabular-nums max-sm:hidden'>{formatDate(doc.issueDate, 'en-US', 'medium')}</td>
                    <td
                      className={cn(
                        'tabular-nums max-sm:col-start-2 max-sm:row-start-2 max-sm:truncate max-sm:text-[12.5px]',
                        st === 'overdue' ? 'font-medium text-[#8d2621]' : 'text-[#4a4741]'
                      )}
                    >
                      <span className='sm:hidden'>{kind === 'invoice' ? 'Due ' : 'Valid until '}</span>
                      {formatDate(doc.dueDate, 'en-US', 'medium')}
                    </td>
                    <td className='text-right tabular-nums max-sm:col-start-3 max-sm:row-start-2'>{formatMoney(totals.total, doc.currency, locale)}</td>
                    <td className='pr-4 text-right text-[#4a4741] tabular-nums max-sm:hidden'>
                      {kind === 'invoice' && doc.status !== 'void' && doc.status !== 'draft'
                        ? totals.balance === 0
                          ? '—'
                          : formatMoney(totals.balance, doc.currency, locale)
                        : ''}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      )}
      {load !== 'loading' && filtered.length > 0 && (
        <p className='mt-3 text-[12px] text-muted-foreground'>
          {filtered.length} of {rows.length} {kind}s · amounts in each document’s currency
        </p>
      )}
    </div>
  );
}
