import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent
} from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Check, GripVertical, Plus, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type * as React from 'react';
import { config, currencyDecimals, languageLocale } from '~/billfold.config';
import { computeTotals } from '~/lib/calc';
import { blankItem } from '~/lib/docs';
import { formatMoney, toMinor } from '~/lib/money';
import { useStore } from '~/lib/store';
import type { Doc, LineItem, Service } from '~/lib/types';
import { cn } from '~/lib/utils';
import { AutoTextarea, MoneyInput, TextInput } from './fields';

type Update = (fn: (d: Doc) => Doc) => void;

interface Picker {
  itemId: string;
  /** Where the "/" sits in the description. */
  start: number;
  query: string;
  index: number;
}

export function LineItems({ doc, update }: { doc: Doc; update: Update }) {
  const services = useStore((s) => s.data.services);
  const focusId = useRef<string | null>(null);
  const setFocusId = (id: string) => {
    focusId.current = id;
  };
  const [picker, setPicker] = useState<Picker | null>(null);
  const [announce, setAnnounce] = useState('');
  const decimals = currencyDecimals(doc.currency);
  const totals = useMemo(() => computeTotals(doc), [doc]);
  const amounts = new Map(totals.lines.map((l) => [l.id, l.amount]));
  const locale = languageLocale(doc.language);

  // After each render, focus a line that was just added (or kept after a removal).
  useEffect(() => {
    if (!focusId.current) return;
    document.querySelector<HTMLElement>(`[data-field="item:${focusId.current}:description"]`)?.focus();
    focusId.current = null;
  });

  const setItem = (id: string, patch: Partial<LineItem>) =>
    update((d) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));

  const addAfter = (id: string | null) => {
    if (doc.items.length >= config.limits.lineItems) return;
    const item = blankItem(doc.taxes.map((t) => t.id));
    update((d) => {
      const at = id ? d.items.findIndex((i) => i.id === id) + 1 : d.items.length;
      const items = [...d.items];
      items.splice(at, 0, item);
      return { ...d, items };
    });
    setFocusId(item.id);
  };

  const remove = (id: string) => {
    const index = doc.items.findIndex((i) => i.id === id);
    update((d) => ({ ...d, items: d.items.filter((i) => i.id !== id) }));
    const next = doc.items[index + 1] ?? doc.items[index - 1];
    if (next) setFocusId(next.id);
    setAnnounce('Line removed');
  };

  const move = (id: string, delta: number) => {
    const from = doc.items.findIndex((i) => i.id === id);
    const to = from + delta;
    if (to < 0 || to >= doc.items.length) return;
    update((d) => ({ ...d, items: arrayMove(d.items, from, to) }));
    setAnnounce(`Moved to line ${to + 1} of ${doc.items.length}`);
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    update((d) => {
      const from = d.items.findIndex((i) => i.id === e.active.id);
      const to = d.items.findIndex((i) => i.id === e.over!.id);
      return { ...d, items: arrayMove(d.items, from, to) };
    });
  };

  const matches = useMemo(() => {
    if (!picker) return [];
    const q = picker.query.trim().toLowerCase();
    return services
      .filter((s) => !q || s.name.toLowerCase().includes(q) || s.unit.toLowerCase().includes(q))
      .slice(0, 8);
  }, [picker, services]);

  const choose = (item: LineItem, s: Service) => {
    if (!picker) return;
    const before = item.description.slice(0, picker.start).trimEnd();
    const after = item.description.slice(picker.start + 1 + picker.query.length);
    const description = `${before ? `${before} ` : ''}${s.name}${after}`;
    setItem(item.id, { description, unit: s.unit, rate: toMinor(s.rate, decimals) ?? 0 });
    setPicker(null);
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(`[data-field="item:${item.id}:quantity"]`)?.focus()
    );
  };

  return (
    <div>
      <DndContext
        id={`items-${doc.id}`}
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={onDragEnd}
        accessibility={{
          screenReaderInstructions: {
            draggable: 'To reorder, press space, use the arrow keys to move the line, then press space again. Alt with the up or down arrow also moves a line.'
          }
        }}
      >
        <SortableContext items={doc.items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
          <ol className='flex flex-col' aria-label='Line items'>
            {doc.items.map((item, index) => (
              <Row
                key={item.id}
                item={item}
                index={index}
                count={doc.items.length}
                doc={doc}
                decimals={decimals}
                amount={formatMoney(amounts.get(item.id) ?? 0, doc.currency, locale)}
                setItem={setItem}
                onEnter={() => addAfter(item.id)}
                onRemove={() => remove(item.id)}
                onMove={(d) => move(item.id, d)}
                picker={picker?.itemId === item.id ? picker : null}
                setPicker={setPicker}
                matches={picker?.itemId === item.id ? matches : []}
                onChoose={(s) => choose(item, s)}
                hasServices={services.length > 0}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      <div className='mt-2 flex items-center justify-between gap-3'>
        <button
          type='button'
          data-field='items.add'
          onClick={() => addAfter(null)}
          className='inline-flex h-8 items-center gap-1.5 rounded-[5px] px-2 text-[13px] font-medium text-[var(--ink)] hover:bg-muted'
        >
          <Plus className='size-3.5' aria-hidden />
          Add line
        </button>
        <p className='text-[12px] text-muted-foreground'>
          <kbd className='font-sans'>Enter</kbd> adds a line · type <kbd className='font-sans'>/</kbd> for services
        </p>
      </div>
      <p className='mt-1 text-[12px] text-muted-foreground'>
        Tab moves through each line’s fields. In a line, <kbd className='font-sans'>Alt ↑↓</kbd> moves it,{' '}
        <kbd className='font-sans'>Ctrl/⌘ Shift ⌫</kbd> removes it
        {doc.taxes.length > 0 && (
          <>
            , and <kbd className='font-sans'>{doc.taxes.length === 1 ? 'Alt 1' : `Alt 1–${doc.taxes.length}`}</kbd> turns{' '}
            {doc.taxes.length === 1 ? 'the tax' : 'a tax'} on or off
          </>
        )}
        .
      </p>
      <p className='sr-only' aria-live='polite'>
        {announce}
      </p>
    </div>
  );
}

function Row({
  item,
  index,
  count,
  doc,
  decimals,
  amount,
  setItem,
  onEnter,
  onRemove,
  onMove,
  picker,
  setPicker,
  matches,
  onChoose,
  hasServices
}: {
  item: LineItem;
  index: number;
  count: number;
  doc: Doc;
  decimals: number;
  amount: string;
  setItem: (id: string, patch: Partial<LineItem>) => void;
  onEnter: () => void;
  onRemove: () => void;
  onMove: (delta: number) => void;
  picker: Picker | null;
  setPicker: (p: Picker | null) => void;
  matches: Service[];
  onChoose: (s: Service) => void;
  hasServices: boolean;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id
  });
  const descRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [above, setAbove] = useState(false);
  const f = (k: string) => `item:${item.id}:${k}`;
  const listId = `svc-${item.id}`;
  const toggleTax = (taxId: string) =>
    setItem(item.id, { taxIds: item.taxIds.includes(taxId) ? item.taxIds.filter((x) => x !== taxId) : [...item.taxIds, taxId] });

  // Open the service list above the field when there's no room below it in
  // the form's scroll area (or the window, on phones); otherwise scroll it into view.
  const open = !!picker;
  useLayoutEffect(() => {
    const field = descRef.current;
    const list = listRef.current;
    if (!open || !field || !list) {
      setAbove(false);
      return;
    }
    const pane = field.closest<HTMLElement>('[data-scroll-pane]');
    const paneScrolls = !!pane && /(auto|scroll)/.test(getComputedStyle(pane).overflowY);
    const bounds = paneScrolls ? pane.getBoundingClientRect() : { top: 101, bottom: window.innerHeight };
    const r = field.getBoundingClientRect();
    const h = list.offsetHeight + 4;
    const below = bounds.bottom - r.bottom;
    const room = r.top - bounds.top;
    const flip = h > below && room > below;
    setAbove(flip);
    if (!flip && h > below) requestAnimationFrame(() => list.scrollIntoView({ block: 'nearest' }));
    // The list's height changes with the number of matches.
    // oxlint-disable-next-line react/exhaustive-effect-dependencies
  }, [open, matches.length]);

  // Shortcuts that stand in for the controls left out of the Tab order.
  const rowKeys = (e: React.KeyboardEvent) => {
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      onMove(e.key === 'ArrowUp' ? -1 : 1);
      requestAnimationFrame(() => (e.target as HTMLElement).focus());
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === 'Backspace') {
      e.preventDefault();
      if (count > 1 || item.description || item.rate) onRemove();
      return;
    }
    // e.code, since Alt with a digit types a symbol on a Mac.
    const digit = /^Digit([1-9])$/.exec(e.code);
    if (e.altKey && !e.metaKey && !e.ctrlKey && digit) {
      const tax = doc.taxes[Number(digit[1]) - 1];
      if (tax) {
        e.preventDefault();
        toggleTax(tax.id);
      }
    }
  };
  const enterAdds = (e: React.KeyboardEvent) => {
    rowKeys(e);
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      onEnter();
    }
  };

  const updatePicker = (value: string, caret: number) => {
    if (!hasServices) return;
    const upto = value.slice(0, caret);
    const m = /(^|\s)\/([^\n/]*)$/.exec(upto);
    if (m) setPicker({ itemId: item.id, start: upto.length - m[2].length - 1, query: m[2], index: 0 });
    else if (picker) setPicker(null);
  };

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'group relative -mx-2 grid grid-cols-[20px_1fr] gap-x-1 rounded-[6px] px-2 py-2.5',
        index > 0 && 'border-t border-[var(--hairline)]',
        isDragging && 'z-10 border-transparent bg-white shadow-[0_6px_20px_-8px_rgb(40_32_20/0.35)]'
      )}
    >
      {/* Out of the Tab order (Alt ↑↓ moves a line); still a pointer handle. */}
      <button
        ref={setActivatorNodeRef}
        type='button'
        className='mt-1 flex h-6 w-5 cursor-grab touch-none items-center justify-center rounded-[4px] text-[#8a857d] hover:bg-muted hover:text-foreground active:cursor-grabbing'
        aria-label={`Reorder line ${index + 1} of ${count}`}
        {...attributes}
        {...listeners}
        tabIndex={-1}
        aria-keyshortcuts='Alt+ArrowUp Alt+ArrowDown'
      >
        <GripVertical className='size-3.5' aria-hidden />
      </button>
      <div className='flex min-w-0 flex-col gap-1.5'>
        <div className='relative'>
          <AutoTextarea
            ref={descRef}
            field={f('description')}
            aria-label={`Line ${index + 1} description`}
            placeholder='Description, or / for a saved service'
            minRows={1}
            value={item.description}
            role={hasServices ? 'combobox' : undefined}
            aria-expanded={hasServices ? !!picker : undefined}
            aria-controls={picker ? listId : undefined}
            aria-autocomplete={hasServices ? 'list' : undefined}
            aria-activedescendant={picker && matches.length ? `${listId}-${picker.index}` : undefined}
            onChange={(e) => {
              setItem(item.id, { description: e.target.value });
              updatePicker(e.target.value, e.target.selectionStart ?? e.target.value.length);
            }}
            onBlur={() => setTimeout(() => setPicker(null), 120)}
            aria-keyshortcuts='Alt+ArrowUp Alt+ArrowDown Control+Shift+Backspace Meta+Shift+Backspace'
            onKeyDown={(e) => {
              if (picker) {
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  const n = matches.length || 1;
                  setPicker({ ...picker, index: (picker.index + (e.key === 'ArrowDown' ? 1 : -1) + n) % n });
                  return;
                }
                if ((e.key === 'Enter' || e.key === 'Tab') && matches[picker.index]) {
                  e.preventDefault();
                  onChoose(matches[picker.index]);
                  return;
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  setPicker(null);
                  return;
                }
              }
              enterAdds(e);
            }}
            className='font-medium'
          />
          {picker && (
            <div
              ref={listRef}
              id={listId}
              role='listbox'
              aria-label='Saved services'
              className={cn(
                'absolute right-0 left-0 z-30 overflow-hidden rounded-[6px] border border-input bg-white py-1 shadow-[0_10px_30px_-12px_rgb(40_32_20/0.35)]',
                above ? 'bottom-[calc(100%+4px)]' : 'top-[calc(100%+4px)]'
              )}
              data-placement={above ? 'above' : 'below'}
            >
              {matches.length ? (
                matches.map((s, i) => (
                  <div
                    key={s.id}
                    id={`${listId}-${i}`}
                    role='option'
                    tabIndex={-1}
                    aria-selected={i === picker.index}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onChoose(s);
                    }}
                    className={cn(
                      'flex cursor-pointer items-baseline justify-between gap-3 px-2.5 py-1.5 text-[13px]',
                      i === picker.index ? 'bg-[color-mix(in_srgb,var(--ink)_9%,white)]' : 'hover:bg-muted'
                    )}
                  >
                    <span className='truncate font-medium'>{s.name}</span>
                    <span className='shrink-0 text-[12px] text-muted-foreground tabular-nums'>
                      {formatMoney(toMinor(s.rate, decimals) ?? 0, doc.currency)}
                      {s.unit ? ` / ${s.unit}` : ''}
                    </span>
                  </div>
                ))
              ) : (
                <p className='px-2.5 py-1.5 text-[13px] text-muted-foreground'>No saved service matches “{picker.query}”.</p>
              )}
            </div>
          )}
        </div>
        <div className='grid grid-cols-[minmax(0,58px)_minmax(0,62px)_minmax(0,1fr)_auto_28px] items-center gap-1.5'>
          <TextInput
            field={f('quantity')}
            aria-label={`Line ${index + 1} quantity`}
            inputMode='decimal'
            autoComplete='off'
            className='text-right tabular-nums'
            value={item.quantity}
            onChange={(e) => setItem(item.id, { quantity: e.target.value })}
            onKeyDown={enterAdds}
            aria-keyshortcuts='Alt+ArrowUp Alt+ArrowDown Control+Shift+Backspace Meta+Shift+Backspace'
          />
          <TextInput
            field={f('unit')}
            aria-label={`Line ${index + 1} unit`}
            placeholder='unit'
            value={item.unit}
            onChange={(e) => setItem(item.id, { unit: e.target.value })}
            onKeyDown={enterAdds}
          />
          <MoneyInput
            field={f('rate')}
            aria-label={`Line ${index + 1} rate`}
            value={item.rate}
            decimals={decimals}
            onValueChange={(rate) => setItem(item.id, { rate })}
            onKeyDown={enterAdds}
          />
          <span className='min-w-[72px] text-right text-[13px] text-[#3d3a35] tabular-nums' aria-label='Line amount'>
            {amount}
          </span>
          <button
            type='button'
            tabIndex={-1}
            aria-keyshortcuts='Control+Shift+Backspace Meta+Shift+Backspace'
            onClick={onRemove}
            disabled={count <= 1 && !item.description && !item.rate}
            className='flex size-7 items-center justify-center rounded-[4px] text-[#8a857d] hover:bg-muted hover:text-destructive disabled:opacity-30'
            aria-label={`Remove line ${index + 1}`}
          >
            <X className='size-3.5' aria-hidden />
          </button>
        </div>
        {doc.taxes.length > 0 && (
          <div className='flex flex-wrap items-center gap-1.5' role='group' aria-label={`Taxes on line ${index + 1}`}>
            {doc.taxes.map((t) => {
              const on = item.taxIds.includes(t.id);
              return (
                <button
                  key={t.id}
                  type='button'
                  data-field={f('tax')}
                  aria-pressed={on}
                  tabIndex={-1}
                  aria-keyshortcuts={`Alt+${doc.taxes.indexOf(t) + 1}`}
                  onClick={() => toggleTax(t.id)}
                  className={cn(
                    'inline-flex h-6 items-center gap-1 rounded-full border px-2 text-[11.5px] font-medium transition-colors',
                    on
                      ? 'border-[color-mix(in_srgb,var(--ink)_40%,white)] bg-[color-mix(in_srgb,var(--ink)_8%,white)] text-[var(--ink)]'
                      : 'border-dashed border-[#c9c3b8] bg-transparent text-muted-foreground hover:text-foreground'
                  )}
                >
                  {on ? <Check className='size-3' aria-hidden /> : <Plus className='size-3' aria-hidden />}
                  {t.name || 'Tax'} {t.rate ? `${t.rate}%` : ''}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </li>
  );
}
