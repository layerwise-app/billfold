import { Check, ChevronsUpDown, Plus } from 'lucide-react';
import { useRef, useState } from 'react';
import { config } from '~/billfold.config';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '~/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '~/components/ui/popover';
import type { Client, Logo } from '~/lib/types';
import { cn } from '~/lib/utils';
import { inputClass } from './fields';

export function ClientPicker({
  clients,
  value,
  onSelect,
  onCreate
}: {
  clients: Client[];
  value: string | null;
  onSelect: (id: string | null) => void;
  onCreate: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const current = clients.find((c) => c.id === value);
  const sorted = [...clients].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type='button'
          data-field='client'
          aria-haspopup='listbox'
          aria-label={`Client: ${current?.name || 'none chosen'}`}
          className={cn(inputClass, 'flex items-center justify-between gap-2 text-left')}
        >
          <span className={cn('truncate', !current && 'text-[#736e67]')}>{current?.name || 'Choose or add a client'}</span>
          <ChevronsUpDown className='size-3.5 shrink-0 text-muted-foreground' aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent className='w-[var(--radix-popover-trigger-width)] min-w-[260px] p-0' align='start'>
        <Command>
          <CommandInput placeholder='Search clients…' value={query} onValueChange={setQuery} />
          <CommandList>
            <CommandEmpty>No client by that name.</CommandEmpty>
            <CommandGroup>
              {sorted.map((c) => (
                <CommandItem
                  key={c.id}
                  value={`${c.name} ${c.contact} ${c.id}`}
                  onSelect={() => {
                    onSelect(c.id);
                    setOpen(false);
                  }}
                >
                  <Check className={cn('size-3.5', c.id === value ? 'opacity-100' : 'opacity-0')} aria-hidden />
                  <span className='truncate'>{c.name || 'Unnamed client'}</span>
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandGroup>
              <CommandItem
                value={`__new ${query}`}
                onSelect={() => {
                  onCreate(query.trim());
                  setQuery('');
                  setOpen(false);
                }}
              >
                <Plus className='size-3.5' aria-hidden />
                {query.trim() ? `Add “${query.trim()}” as a client` : 'Add a new client'}
              </CommandItem>
              {value && (
                <CommandItem
                  value='__none'
                  onSelect={() => {
                    onSelect(null);
                    setOpen(false);
                  }}
                >
                  <span className='pl-5 text-muted-foreground'>No client</span>
                </CommandItem>
              )}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Reads an image file into a logo, enforcing the size limit. */
export async function readLogo(file: File): Promise<Logo> {
  if (file.size > config.limits.logoBytes) {
    throw new Error(`That image is ${(file.size / 1_000_000).toFixed(1)} MB. Logos can be up to ${config.limits.logoBytes / 1_000_000} MB.`);
  }
  if (!/^image\/(png|jpeg|webp|svg\+xml|gif)$/.test(file.type)) {
    throw new Error('Use a PNG, JPEG, WebP, or SVG image.');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Couldn’t read that file.'));
    r.readAsDataURL(file);
  });
  const img = new Image();
  img.src = dataUrl;
  try {
    await img.decode();
  } catch {
    throw new Error('That image couldn’t be opened.');
  }
  return { dataUrl, width: img.naturalWidth || 240, height: img.naturalHeight || 240 };
}

export function LogoInput({ logo, onChange }: { logo: Logo | null; onChange: (logo: Logo | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  return (
    <div className='flex flex-col gap-1'>
      <span className='text-[12px] font-medium text-[#3d3a35]'>Logo</span>
      <div className='flex items-center gap-3'>
        <div className='flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-[6px] border border-input bg-white'>
          {logo ? (
            <img src={logo.dataUrl} alt='Current logo' className='max-h-12 max-w-12 object-contain' />
          ) : (
            <span className='text-[11px] text-muted-foreground'>None</span>
          )}
        </div>
        <div className='flex flex-wrap gap-1.5'>
          <button
            type='button'
            data-field='logo'
            onClick={() => input.current?.click()}
            className='h-8 rounded-[5px] border border-input bg-white px-2.5 text-[13px] font-medium hover:bg-muted'
          >
            {logo ? 'Replace' : 'Upload'}
          </button>
          {logo && (
            <button
              type='button'
              onClick={() => onChange(null)}
              className='h-8 rounded-[5px] px-2.5 text-[13px] text-muted-foreground hover:bg-muted hover:text-foreground'
            >
              Remove
            </button>
          )}
        </div>
        <input
          ref={input}
          type='file'
          accept='image/png,image/jpeg,image/webp,image/svg+xml'
          className='sr-only'
          tabIndex={-1}
          aria-hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            try {
              setError('');
              onChange(await readLogo(file));
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Couldn’t use that image.');
            }
          }}
        />
      </div>
      {error ? (
        <p className='text-[12px] text-destructive' role='alert'>
          {error}
        </p>
      ) : (
        <p className='text-[12px] text-muted-foreground'>PNG, JPEG, WebP, or SVG, up to 1 MB.</p>
      )}
    </div>
  );
}

/** WCAG contrast ratio of a color against white. */
export function contrastOnWhite(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return 1.05 / (L + 0.05);
}

export function AccentPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [error, setError] = useState('');
  const apply = (v: string) => {
    if (contrastOnWhite(v) < 4.5) {
      setError('That color is too light to read on white. Pick a deeper shade.');
      return;
    }
    setError('');
    onChange(v);
  };
  return (
    <div className='flex flex-col gap-1.5'>
      <span id='accent-label' className='text-[12px] font-medium text-[#3d3a35]'>
        Ink color
      </span>
      <div className='flex flex-wrap items-center gap-1.5' role='radiogroup' aria-labelledby='accent-label'>
        {config.colors.accents.map((a) => (
          <button
            key={a.value}
            type='button'
            role='radio'
            aria-checked={value.toLowerCase() === a.value}
            aria-label={a.name}
            title={a.name}
            onClick={() => apply(a.value)}
            className={cn(
              'size-7 rounded-full border-2 border-white ring-1 ring-[#d5d0c8] transition-shadow',
              value.toLowerCase() === a.value && 'ring-2 ring-[#1d1c1a]'
            )}
            style={{ background: a.value }}
          />
        ))}
        <label className='relative flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-input bg-white pr-2.5 pl-1 text-[12px] font-medium focus-within:ring-2 focus-within:ring-[var(--ink)]'>
          <span className='size-5 rounded-full border border-black/10' style={{ background: value }} aria-hidden />
          Custom
          <input
            type='color'
            value={value}
            onChange={(e) => apply(e.target.value)}
            className='absolute inset-0 cursor-pointer opacity-0'
            aria-label='Custom ink color'
          />
        </label>
      </div>
      {error && (
        <p className='text-[12px] text-destructive' role='alert'>
          {error}
        </p>
      )}
    </div>
  );
}
