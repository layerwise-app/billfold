import { forwardRef, useId, useLayoutEffect, useRef, useState } from 'react';
import type * as React from 'react';
import { minorToInput, toMinor } from '~/lib/money';
import { cn } from '~/lib/utils';

export const inputClass =
  'h-8 w-full min-w-0 rounded-[5px] border border-input bg-white px-2.5 text-[13px] text-foreground outline-none transition-colors placeholder:text-[#736e67] hover:border-[#bdb7ad] focus-visible:border-[var(--ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--ink)_22%,transparent)] disabled:opacity-60 aria-invalid:border-destructive';

export const selectClass = cn(inputClass, 'appearance-none bg-[length:12px] bg-[right_8px_center] bg-no-repeat pr-7');

/** Section heading inside the form panel. */
export function SectionTitle({ children, action, id }: { children: React.ReactNode; action?: React.ReactNode; id?: string }) {
  return (
    <div className='mb-3 flex min-h-6 items-center justify-between gap-2'>
      <h2 id={id} className='text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase'>
        {children}
      </h2>
      {action}
    </div>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  className,
  htmlFor
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  htmlFor?: string;
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      <label htmlFor={htmlFor} className='text-[12px] font-medium text-[#3d3a35]'>
        {label}
      </label>
      {children}
      {error ? (
        <p className='text-[12px] text-destructive' role='alert'>
          {error}
        </p>
      ) : hint ? (
        <p className='text-[12px] text-muted-foreground'>{hint}</p>
      ) : null}
    </div>
  );
}

type InputProps = React.InputHTMLAttributes<HTMLInputElement> & { field?: string };

export const TextInput = forwardRef<HTMLInputElement, InputProps>(function TextInput(
  { className, field, ...props },
  ref
) {
  return <input ref={ref} data-field={field} className={cn(inputClass, className)} {...props} />;
});

/** A field with its own label, for the common case. */
export function LabeledInput({
  label,
  value,
  onChange,
  field,
  hint,
  error,
  className,
  ...rest
}: Omit<InputProps, 'onChange' | 'value'> & {
  label: React.ReactNode;
  value: string;
  onChange: (v: string) => void;
  hint?: React.ReactNode;
  error?: React.ReactNode;
}) {
  const id = useId();
  return (
    <Field label={label} hint={hint} error={error} className={className} htmlFor={id}>
      <TextInput
        id={id}
        field={field}
        value={value}
        aria-invalid={error ? true : undefined}
        onChange={(e) => onChange(e.target.value)}
        {...rest}
      />
    </Field>
  );
}

/** Textarea that grows with its content. */
export const AutoTextarea = forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & { field?: string; minRows?: number }
>(function AutoTextarea({ className, field, minRows = 2, value, ...props }, outerRef) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  // Re-measure whenever the text changes.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
    // oxlint-disable-next-line react/exhaustive-effect-dependencies
  }, [value]);
  return (
    <textarea
      ref={(el) => {
        ref.current = el;
        if (typeof outerRef === 'function') outerRef(el);
        else if (outerRef) outerRef.current = el;
      }}
      data-field={field}
      rows={minRows}
      value={value}
      className={cn(inputClass, 'h-auto resize-none py-[6px] leading-[1.45]', className)}
      {...props}
    />
  );
});

export function LabeledTextarea({
  label,
  value,
  onChange,
  field,
  hint,
  minRows,
  placeholder,
  maxLength
}: {
  label: React.ReactNode;
  value: string;
  onChange: (v: string) => void;
  field?: string;
  hint?: React.ReactNode;
  minRows?: number;
  placeholder?: string;
  maxLength?: number;
}) {
  const id = useId();
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      <AutoTextarea
        id={id}
        field={field}
        value={value}
        minRows={minRows}
        placeholder={placeholder}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

/**
 * Money in minor units, typed in major units. Updates on every keystroke
 * that parses; tidies the formatting on blur.
 */
export const MoneyInput = forwardRef<
  HTMLInputElement,
  Omit<InputProps, 'value' | 'onChange'> & {
    value: number;
    decimals: number;
    onValueChange: (minor: number) => void;
  }
>(function MoneyInput({ value, decimals, onValueChange, className, onBlur, onFocus, ...props }, ref) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (value === 0 && props.placeholder ? '' : minorToInput(value, decimals));
  return (
    <TextInput
      ref={ref}
      inputMode='decimal'
      autoComplete='off'
      className={cn('text-right tabular-nums', className)}
      value={shown}
      onFocus={(e) => {
        setDraft(shown);
        onFocus?.(e);
      }}
      onChange={(e) => {
        const v = e.target.value;
        setDraft(v);
        if (v.trim() === '') onValueChange(0);
        else {
          const parsed = toMinor(v, decimals);
          if (parsed !== null) onValueChange(parsed);
        }
      }}
      onBlur={(e) => {
        setDraft(null);
        onBlur?.(e);
      }}
      {...props}
    />
  );
});

/** A compact segmented control (radio group). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  size = 'sm',
  className
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  size?: 'sm' | 'xs';
  className?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const idx = options.findIndex((o) => o.value === value);
  return (
    <div
      role='radiogroup'
      aria-label={label}
      className={cn('inline-flex items-center rounded-[6px] border border-input bg-white p-0.5', className)}
    >
      {options.map((o, i) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type='button'
            role='radio'
            aria-checked={active}
            tabIndex={active || (idx === -1 && i === 0) ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
              e.preventDefault();
              const n = (i + (e.key === 'ArrowRight' ? 1 : -1) + options.length) % options.length;
              onChange(options[n].value);
              refs.current[n]?.focus();
            }}
            className={cn(
              'rounded-[4px] font-medium whitespace-nowrap transition-colors',
              size === 'sm' ? 'h-7 px-2.5 text-[12.5px]' : 'h-6 px-2 text-[12px]',
              active ? 'bg-[var(--ink)] text-white' : 'text-[#4a4741] hover:bg-muted hover:text-foreground'
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export const chevronBg = {
  backgroundImage:
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M3 4.5 6 7.5 9 4.5' fill='none' stroke='%235f5b55' stroke-width='1.4' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")"
};

export function NativeSelect({
  value,
  onChange,
  children,
  className,
  field,
  ...rest
}: Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'onChange'> & {
  onChange: (v: string) => void;
  field?: string;
}) {
  return (
    <select
      data-field={field}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(selectClass, className)}
      style={chevronBg}
      {...rest}
    >
      {children}
    </select>
  );
}
