import { Link } from '@tanstack/react-router';
import { Plus, X } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import type * as React from 'react';
import { config, currencyDecimals, languageLocale } from '~/billfold.config';
import { computeTotals } from '~/lib/calc';
import { TERMS, dueDateFor, formatDate, isISODate } from '~/lib/dates';
import { applyClient, changeCurrency, newId } from '~/lib/docs';
import { freezeClient } from '~/lib/parties';
import { formatMoney } from '~/lib/money';
import { isDuplicateNumber } from '~/lib/numbering';
import { ESTIMATE_STATUSES, INVOICE_STATUSES, STATUS_LABELS } from '~/lib/status';
import {
  commitDocNumber,
  newClient,
  openDoc,
  recordPayment,
  refreshFrozen,
  removePayment,
  updateBusiness,
  updateDoc,
  upsertClient,
  useStore
} from '~/lib/store';
import type { Business, Client, Doc, FrozenBusiness, FrozenClient, TermsId } from '~/lib/types';
import { cn } from '~/lib/utils';
import {
  Field,
  LabeledInput,
  LabeledTextarea,
  MoneyInput,
  NativeSelect,
  SectionTitle,
  Segmented,
  TextInput
} from './fields';
import { LineItems } from './LineItems';
import { ClientPicker, LogoInput } from './pickers';

const currencyName = (code: string) => {
  try {
    return new Intl.DisplayNames(['en'], { type: 'currency' }).of(code) ?? code;
  } catch {
    return code;
  }
};

export function FormPanel({
  doc,
  business,
  client,
  onOpenSettings
}: {
  doc: Doc;
  business: Business;
  client: Client | null;
  onOpenSettings: (tab: 'business' | 'clients' | 'services' | 'data') => void;
}) {
  const update = (fn: (d: Doc) => Doc) => updateDoc(doc.id, fn);
  const set = (patch: Partial<Doc>) => update((d) => ({ ...d, ...patch }));
  const setBiz = (patch: Partial<Business>) => updateBusiness(business.id, patch);
  const docs = useStore((s) => s.data.docs);
  const clients = useStore((s) => s.data.clients);
  const decimals = currencyDecimals(doc.currency);
  const isInvoice = doc.kind === 'invoice';
  const kindLabel = isInvoice ? 'Invoice' : 'Estimate';
  const duplicate = isDuplicateNumber(doc.number, doc.id, docs, doc.businessId, doc.kind);
  const linked = docs.find((d) => d.id === (doc.sourceEstimateId ?? doc.convertedInvoiceId));
  // Past draft, a document keeps its own copy of the business and client.
  const frozen = doc.frozen;
  const from = frozen ? { ...business, ...frozen.business } : business;
  const setFrom = (patch: Partial<FrozenBusiness>) =>
    frozen
      ? update((d) => (d.frozen ? { ...d, frozen: { ...d.frozen, business: { ...d.frozen.business, ...patch } } } : d))
      : setBiz(patch);

  return (
    <form
      className='flex flex-col'
      aria-label={`${kindLabel} details`}
      onSubmit={(e) => e.preventDefault()}
      autoComplete='off'
    >
      {/* Document */}
      <Section labelledBy='sec-doc'>
        <SectionTitle id='sec-doc'>{kindLabel}</SectionTitle>
        <div className='grid grid-cols-2 gap-x-3 gap-y-3'>
          <LabeledInput
            label={`${kindLabel} number`}
            field='number'
            value={doc.number}
            onChange={(number) => set({ number })}
            onBlur={() => commitDocNumber(doc.id)}
            error={duplicate ? `Another ${kindLabel.toLowerCase()} already uses ${doc.number}.` : undefined}
            className='col-span-2 sm:col-span-1'
          />
          <Field label='Status' className='col-span-2 sm:col-span-1' htmlFor='doc-status'>
            <NativeSelect
              id='doc-status'
              field='status'
              value={doc.status}
              onChange={(v) => set({ status: v as Doc['status'] })}
            >
              {(isInvoice ? INVOICE_STATUSES : ESTIMATE_STATUSES).map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <DateField
            label='Issue date'
            field='issueDate'
            value={doc.issueDate}
            onChange={(issueDate) => set({ issueDate, dueDate: dueDateFor(issueDate, doc.terms, doc.dueDate) })}
          />
          <Field label={isInvoice ? 'Payment terms' : 'Valid for'} htmlFor='doc-terms'>
            <NativeSelect
              id='doc-terms'
              field='terms'
              value={doc.terms}
              onChange={(v) => {
                const terms = v as TermsId;
                set({ terms, dueDate: dueDateFor(doc.issueDate, terms, doc.dueDate) });
              }}
            >
              {TERMS.filter((t) => isInvoice || t.id !== 'receipt').map((t) => (
                <option key={t.id} value={t.id}>
                  {isInvoice ? t.label : t.id === 'date' ? 'Until a date' : `${t.days} days`}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <DateField
            label={isInvoice ? 'Due date' : 'Valid until'}
            field='dueDate'
            value={doc.dueDate}
            min={doc.issueDate}
            onChange={(dueDate) => set({ dueDate, terms: 'date' })}
          />
          <LabeledInput label='PO number' field='poNumber' value={doc.poNumber} onChange={(poNumber) => set({ poNumber })} placeholder='Optional' />
          <Field label='Currency' htmlFor='doc-currency'>
            <NativeSelect id='doc-currency' field='currency' value={doc.currency} onChange={(c) => update((d) => changeCurrency(d, c))}>
              {config.currencies.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} · {currencyName(c.code)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label='Document language' htmlFor='doc-lang'>
            <NativeSelect
              id='doc-lang'
              field='language'
              value={doc.language}
              onChange={(v) => set({ language: v as Doc['language'] })}
            >
              {config.languages.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        {linked && (
          <p className='mt-3 text-[12.5px] text-muted-foreground'>
            {isInvoice ? 'Made from estimate ' : 'Converted to invoice '}
            <button
              type='button'
              onClick={() => openDoc(linked.id)}
              className='font-medium text-[var(--ink)] underline decoration-[color-mix(in_srgb,var(--ink)_35%,transparent)] underline-offset-2 hover:decoration-[var(--ink)]'
            >
              {linked.number}
            </button>
          </p>
        )}
      </Section>

      {/* From */}
      <Section labelledBy='sec-from'>
        <SectionTitle
          id='sec-from'
          action={
            <button
              type='button'
              onClick={() => onOpenSettings('business')}
              className='text-[12px] font-medium text-[var(--ink)] hover:underline'
            >
              Business settings
            </button>
          }
        >
          From
        </SectionTitle>
        {frozen && <FrozenNote kindLabel={kindLabel} onRefresh={() => refreshFrozen(doc.id)} />}
        <div className='grid grid-cols-2 gap-x-3 gap-y-3'>
          <LabeledInput
            label='Business name'
            field='business.name'
            value={from.name}
            onChange={(name) => setFrom({ name })}
            className='col-span-2'
          />
          <div className='col-span-2'>
            <LabeledTextarea
              label='Address'
              field='business.address'
              value={from.address}
              onChange={(address) => setFrom({ address })}
              minRows={2}
            />
          </div>
          <LabeledInput label='Email' type='email' field='business.email' value={from.email} onChange={(email) => setFrom({ email })} />
          <LabeledInput label='Phone' field='business.phone' value={from.phone} onChange={(phone) => setFrom({ phone })} />
          <LabeledInput
            label='Website'
            field='business.website'
            value={from.website}
            onChange={(website) => setFrom({ website })}
            className='col-span-2'
          />
          <TaxIdInputs
            prefix='business'
            label={from.taxIdLabel}
            value={from.taxId}
            onChange={(patch) => setFrom(patch)}
          />
          {!frozen && (
            <div className='col-span-2'>
              <LogoInput logo={business.logo} onChange={(logo) => setBiz({ logo })} />
            </div>
          )}
        </div>
        {!frozen && (
          <p className='mt-3 text-[12px] text-muted-foreground'>
            Saved to your business profile and used on every draft from it.
          </p>
        )}
      </Section>

      {/* Bill to */}
      <Section labelledBy='sec-to'>
        <SectionTitle id='sec-to'>Bill to</SectionTitle>
        <ClientPicker
          clients={clients}
          value={doc.clientId}
          onSelect={(id) => update((d) => withClient(d, clients.find((c) => c.id === id) ?? null))}
          onCreate={(name) => {
            const c = { ...newClient(name), currency: doc.currency, language: doc.language };
            upsertClient(c);
            update((d) => withClient(d, c));
            requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-field="client.name"]')?.focus());
          }}
        />
        {frozen?.client ? (
          <FrozenClientFields doc={doc} update={update} />
        ) : (
          client && <ClientFields client={client} />
        )}
      </Section>

      {/* Items */}
      <Section labelledBy='sec-items'>
        <SectionTitle id='sec-items'>Items</SectionTitle>
        <LineItems doc={doc} update={update} />
      </Section>

      {/* Adjustments */}
      <Section labelledBy='sec-adj'>
        <SectionTitle id='sec-adj'>Discount, tax, and shipping</SectionTitle>
        <Adjustments doc={doc} update={update} decimals={decimals} />
      </Section>

      {isInvoice && (
        <Section labelledBy='sec-pay'>
          <SectionTitle id='sec-pay'>Payments</SectionTitle>
          <Payments doc={doc} decimals={decimals} />
        </Section>
      )}

      {/* Notes */}
      <Section labelledBy='sec-notes' last>
        <SectionTitle id='sec-notes'>Notes and terms</SectionTitle>
        <div className='flex flex-col gap-3'>
          {isInvoice && (
            <LabeledTextarea
              label='Payment instructions'
              field='business.paymentInstructions'
              value={from.paymentInstructions}
              onChange={(paymentInstructions) => setFrom({ paymentInstructions })}
              hint={frozen ? 'As sent with this invoice.' : 'From your business profile; printed on every invoice.'}
              maxLength={config.limits.longText}
            />
          )}
          <LabeledTextarea
            label='Notes'
            field='notes'
            value={doc.notes}
            onChange={(notes) => set({ notes })}
            placeholder='A thank-you, project reference, or anything else'
            maxLength={config.limits.longText}
          />
          <LabeledTextarea
            label='Terms'
            field='termsText'
            value={doc.termsText}
            onChange={(termsText) => set({ termsText })}
            placeholder='Late fees, usage rights, delivery schedule'
            maxLength={config.limits.longText}
          />
        </div>
      </Section>
      <p className='px-5 pb-8 text-[12px] text-muted-foreground sm:px-6'>
        Everything you type stays in this browser.{' '}
        <Link to='/invoices' className='font-medium text-[var(--ink)] hover:underline'>
          See all invoices
        </Link>
      </p>
    </form>
  );
}

function Section({ children, labelledBy, last }: { children: React.ReactNode; labelledBy: string; last?: boolean }) {
  return (
    <section aria-labelledby={labelledBy} className={cn('px-5 py-5 sm:px-6', !last && 'border-b border-border')}>
      {children}
    </section>
  );
}

function DateField({
  label,
  field,
  value,
  onChange,
  min
}: {
  label: string;
  field: string;
  value: string;
  onChange: (v: string) => void;
  min?: string;
}) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id}>
      <TextInput
        id={id}
        type='date'
        field={field}
        value={value}
        min={min}
        required
        onChange={(e) => {
          if (isISODate(e.target.value)) onChange(e.target.value);
        }}
        className='tabular-nums'
      />
    </Field>
  );
}

/** A sent document's client changes to the one picked, details and all. */
function withClient(d: Doc, c: Client | null): Doc {
  const next = applyClient(d, c);
  return next.frozen ? { ...next, frozen: { ...next.frozen, client: freezeClient(c) } } : next;
}

function FrozenNote({ kindLabel, onRefresh }: { kindLabel: string; onRefresh: () => void }) {
  return (
    <div className='mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[6px] bg-[#f3f1ec] px-3 py-2 text-[12.5px] text-[#3d3a35]'>
      <p className='min-w-0 flex-1'>
        This {kindLabel.toLowerCase()} has left draft, so it keeps the business and client details it was sent with. Edits here
        change only this {kindLabel.toLowerCase()}.
      </p>
      <button type='button' onClick={onRefresh} className='font-medium text-[var(--ink)] hover:underline'>
        Use current details
      </button>
    </div>
  );
}

/** A tax ID with its label, printed exactly as typed (EIN, VAT no., ABN…). */
function TaxIdInputs({
  prefix,
  label,
  value,
  onChange
}: {
  prefix: 'business' | 'client';
  label: string;
  value: string;
  onChange: (patch: { taxIdLabel?: string; taxId?: string }) => void;
}) {
  return (
    <div className='col-span-2 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3'>
      <LabeledInput
        label='Tax ID label'
        field={`${prefix}.taxIdLabel`}
        value={label}
        onChange={(taxIdLabel) => onChange({ taxIdLabel })}
        placeholder='EIN, VAT no., ABN'
        maxLength={24}
      />
      <LabeledInput label='Tax ID' field={`${prefix}.taxId`} value={value} onChange={(taxId) => onChange({ taxId })} />
    </div>
  );
}

function ClientFields({ client }: { client: Client }) {
  const set = (patch: Partial<Client>) => upsertClient({ ...client, ...patch });
  return (
    <div className='mt-3 grid grid-cols-2 gap-x-3 gap-y-3'>
      <ClientInputs value={client} set={set} />
      <p className='col-span-2 text-[12px] text-muted-foreground'>Changes here update this client on every draft.</p>
    </div>
  );
}

function FrozenClientFields({ doc, update }: { doc: Doc; update: (fn: (d: Doc) => Doc) => void }) {
  const value = doc.frozen!.client!;
  const set = (patch: Partial<FrozenClient>) =>
    update((d) => (d.frozen?.client ? { ...d, frozen: { ...d.frozen, client: { ...d.frozen.client, ...patch } } } : d));
  return (
    <div className='mt-3 grid grid-cols-2 gap-x-3 gap-y-3'>
      <ClientInputs value={value} set={set} />
      <p className='col-span-2 text-[12px] text-muted-foreground'>As sent; changes here apply to this document only.</p>
    </div>
  );
}

function ClientInputs({ value, set }: { value: FrozenClient; set: (patch: Partial<FrozenClient>) => void }) {
  return (
    <>
      <LabeledInput label='Client name' field='client.name' value={value.name} onChange={(name) => set({ name })} className='col-span-2' />
      <LabeledInput
        label='Attention'
        field='client.contact'
        value={value.contact}
        onChange={(contact) => set({ contact })}
        placeholder='Person or department'
        className='col-span-2'
      />
      <div className='col-span-2'>
        <LabeledTextarea label='Address' field='client.address' value={value.address} onChange={(address) => set({ address })} />
      </div>
      <LabeledInput label='Email' type='email' field='client.email' value={value.email} onChange={(email) => set({ email })} className='col-span-2' />
      <TaxIdInputs prefix='client' label={value.taxIdLabel} value={value.taxId} onChange={set} />
    </>
  );
}

function Adjustments({ doc, update, decimals }: { doc: Doc; update: (fn: (d: Doc) => Doc) => void; decimals: number }) {
  const set = (patch: Partial<Doc>) => update((d) => ({ ...d, ...patch }));
  const id = useId();
  return (
    <div className='flex flex-col gap-4'>
      <div className='flex flex-col gap-1.5'>
        <span className='text-[12px] font-medium text-[#3d3a35]' id={`${id}-d`}>
          Discount
        </span>
        <div className='flex items-center gap-2'>
          <Segmented
            label='Discount type'
            size='xs'
            value={doc.discount.kind}
            options={[
              { value: 'none', label: 'None' },
              { value: 'percent', label: 'Percent' },
              { value: 'amount', label: 'Amount' }
            ]}
            onChange={(kind) => set({ discount: { ...doc.discount, kind } })}
          />
          {doc.discount.kind === 'percent' && (
            <div className='relative w-28'>
              <TextInput
                field='discount'
                aria-labelledby={`${id}-d`}
                inputMode='decimal'
                className='pr-7 text-right tabular-nums'
                value={doc.discount.percent}
                onChange={(e) => set({ discount: { ...doc.discount, percent: e.target.value } })}
              />
              <span className='pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[13px] text-muted-foreground'>%</span>
            </div>
          )}
          {doc.discount.kind === 'amount' && (
            <MoneyInput
              field='discount'
              aria-labelledby={`${id}-d`}
              className='w-32'
              value={doc.discount.amount}
              decimals={decimals}
              onValueChange={(amount) => set({ discount: { ...doc.discount, amount } })}
            />
          )}
        </div>
      </div>

      <div className='flex flex-col gap-1.5'>
        <span className='text-[12px] font-medium text-[#3d3a35]'>Taxes</span>
        {doc.taxes.map((t, i) => (
          <div key={t.id} className='grid grid-cols-[minmax(0,1fr)_84px_auto_28px] items-center gap-1.5'>
            <TextInput
              field={`tax:${t.id}`}
              aria-label={`Tax ${i + 1} name`}
              placeholder='Name, e.g. VAT'
              value={t.name}
              onChange={(e) => set({ taxes: doc.taxes.map((x) => (x.id === t.id ? { ...x, name: e.target.value } : x)) })}
            />
            <div className='relative'>
              <TextInput
                aria-label={`Tax ${i + 1} rate`}
                inputMode='decimal'
                className='pr-6 text-right tabular-nums'
                value={t.rate}
                onChange={(e) => set({ taxes: doc.taxes.map((x) => (x.id === t.id ? { ...x, rate: e.target.value } : x)) })}
              />
              <span className='pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[13px] text-muted-foreground'>%</span>
            </div>
            <label className='flex h-8 items-center gap-1.5 rounded-[5px] px-1.5 text-[12.5px] whitespace-nowrap'>
              <input
                type='checkbox'
                checked={t.inclusive}
                onChange={(e) =>
                  set({ taxes: doc.taxes.map((x) => (x.id === t.id ? { ...x, inclusive: e.target.checked } : x)) })
                }
                className='size-3.5 accent-[var(--ink)]'
              />
              Included
            </label>
            <button
              type='button'
              aria-label={`Remove tax ${t.name || i + 1}`}
              onClick={() =>
                update((d) => ({
                  ...d,
                  taxes: d.taxes.filter((x) => x.id !== t.id),
                  items: d.items.map((it) => ({ ...it, taxIds: it.taxIds.filter((x) => x !== t.id) }))
                }))
              }
              className='flex size-7 items-center justify-center rounded-[4px] text-[#8a857d] hover:bg-muted hover:text-destructive'
            >
              <X className='size-3.5' aria-hidden />
            </button>
          </div>
        ))}
        {doc.taxes.length < config.limits.taxes ? (
          <button
            type='button'
            onClick={() => {
              const tax = { id: newId('tax'), name: '', rate: '', inclusive: false };
              update((d) => ({
                ...d,
                taxes: [...d.taxes, tax],
                items: d.items.map((it) => ({ ...it, taxIds: [...it.taxIds, tax.id] }))
              }));
              requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-field="tax:${tax.id}"]`)?.focus());
            }}
            className='inline-flex h-8 w-fit items-center gap-1.5 rounded-[5px] px-2 text-[13px] font-medium text-[var(--ink)] hover:bg-muted'
          >
            <Plus className='size-3.5' aria-hidden />
            Add a tax
          </button>
        ) : (
          <p className='text-[12px] text-muted-foreground'>Up to {config.limits.taxes} taxes per document.</p>
        )}
        {doc.taxes.length > 0 && (
          <p className='text-[12px] text-muted-foreground'>
            New taxes apply to every line; switch them off per line under Items. “Included” means prices already contain the tax.
          </p>
        )}
      </div>

      <Field label='Shipping' className='w-40' htmlFor={`${id}-ship`}>
        <MoneyInput id={`${id}-ship`} field='shipping' value={doc.shipping} decimals={decimals} onValueChange={(shipping) => set({ shipping })} />
      </Field>
      <TotalsSummary doc={doc} />
    </div>
  );
}

function TotalsSummary({ doc }: { doc: Doc }) {
  const t = useMemo(() => computeTotals(doc), [doc]);
  const locale = languageLocale(doc.language);
  const m = (v: number) => formatMoney(v, doc.currency, locale);
  const rows: [string, string][] = [['Subtotal', m(t.subtotal)]];
  if (t.discount) rows.push(['Discount', m(-t.discount)]);
  if (t.taxAdded) rows.push(['Tax', m(t.taxAdded)]);
  if (t.taxIncluded) rows.push(['Tax included', m(t.taxIncluded)]);
  if (t.shipping) rows.push(['Shipping', m(t.shipping)]);
  return (
    <dl className='grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-[6px] bg-white px-3 py-2.5 text-[13px] ring-1 ring-border tabular-nums'>
      {rows.map(([k, v]) => (
        <div key={k} className='contents text-muted-foreground'>
          <dt>{k}</dt>
          <dd className='text-right'>{v}</dd>
        </div>
      ))}
      <dt className='font-semibold'>Total</dt>
      <dd className='text-right font-semibold' aria-live='polite'>
        {m(t.total)}
      </dd>
    </dl>
  );
}

function Payments({ doc, decimals }: { doc: Doc; decimals: number }) {
  const t = computeTotals(doc);
  const locale = languageLocale(doc.language);
  const [date, setDate] = useState(() => useStore.getState().today);
  const [amount, setAmount] = useState<number | null>(null);
  const [method, setMethod] = useState('');
  const id = useId();
  const value = amount ?? t.balance;
  const excess = value - t.balance;
  return (
    <div className='flex flex-col gap-3'>
      {doc.payments.length > 0 && (
        <ul className='flex flex-col divide-y divide-[var(--hairline)] rounded-[6px] bg-white ring-1 ring-border'>
          {doc.payments.map((p) => (
            <li key={p.id} className='grid grid-cols-[auto_1fr_auto_28px] items-center gap-3 px-3 py-1.5 text-[13px]'>
              <span className='text-muted-foreground tabular-nums'>{formatDate(p.date, 'en-US', 'medium')}</span>
              <span className='truncate'>{p.method || 'Payment'}</span>
              <span className='tabular-nums'>{formatMoney(p.amount, doc.currency, locale)}</span>
              <button
                type='button'
                aria-label={`Remove payment of ${formatMoney(p.amount, doc.currency, locale)}`}
                onClick={() => removePayment(doc.id, p.id)}
                className='flex size-7 items-center justify-center rounded-[4px] text-[#8a857d] hover:bg-muted hover:text-destructive'
              >
                <X className='size-3.5' aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className='text-[13px] text-muted-foreground tabular-nums'>
        Paid {formatMoney(t.paid, doc.currency, locale)} of {formatMoney(t.total, doc.currency, locale)} ·{' '}
        {t.credit > 0 ? (
          <span className='text-foreground'>Credit {formatMoney(t.credit, doc.currency, locale)}</span>
        ) : (
          <span className={cn(t.balance > 0 ? 'text-foreground' : '')}>Balance {formatMoney(t.balance, doc.currency, locale)}</span>
        )}
      </p>
      {doc.status !== 'void' && (
        <fieldset className='grid grid-cols-2 gap-x-3 gap-y-2'>
          <legend className='sr-only'>Record a payment</legend>
          <Field label='Date' htmlFor={`${id}-date`}>
            <TextInput id={`${id}-date`} field='payments' type='date' value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label='Amount' htmlFor={`${id}-amt`}>
            <MoneyInput
              id={`${id}-amt`}
              value={value}
              decimals={decimals}
              onValueChange={setAmount}
              aria-describedby={excess > 0 ? `${id}-excess` : undefined}
            />
          </Field>
          {excess > 0 && (
            <p id={`${id}-excess`} role='status' className='col-span-2 text-[12.5px] text-[#8a5a00]'>
              That’s {formatMoney(excess, doc.currency, locale)} more than the balance
              {t.balance > 0 ? ` of ${formatMoney(t.balance, doc.currency, locale)}` : ''}. The extra will show on the invoice as a
              credit.{' '}
              {t.balance > 0 && (
                <button type='button' onClick={() => setAmount(t.balance)} className='font-medium text-[var(--ink)] hover:underline'>
                  Record {formatMoney(t.balance, doc.currency, locale)} instead
                </button>
              )}
            </p>
          )}
          <Field label='Method' className='col-span-2' htmlFor={`${id}-method`}>
            <TextInput
              id={`${id}-method`}
              list={`${id}-methods`}
              placeholder='Bank transfer, card, check…'
              value={method}
              onChange={(e) => setMethod(e.target.value)}
            />
            <datalist id={`${id}-methods`}>
              {['Bank transfer', 'ACH transfer', 'Card', 'Check', 'Cash', 'PayPal', 'Wire transfer'].map((m) => (
                <option key={m} value={m} label={m} />
              ))}
            </datalist>
          </Field>
          <button
            type='button'
            disabled={value <= 0 || !isISODate(date)}
            onClick={() => {
              recordPayment(doc.id, { date, amount: value, method: method.trim() });
              setAmount(null);
              setMethod('');
            }}
            className='col-span-2 mt-1 h-8 w-fit rounded-[5px] border border-input bg-white px-3 text-[13px] font-medium hover:bg-muted disabled:opacity-50'
          >
            Record payment
          </button>
        </fieldset>
      )}
    </div>
  );
}
