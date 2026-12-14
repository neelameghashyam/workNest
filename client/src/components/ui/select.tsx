import { Check, ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from './command';
import { controlClass } from './field';
import { Popover, PopoverContent, PopoverTrigger } from './menu';

export interface Option<T extends string = string> {
  value: T;
  label: string;
  icon?: ReactNode;
  hint?: string;
  disabled?: boolean;
}

interface BaseProps<T extends string> {
  options: readonly Option<T>[];
  placeholder?: string;
  searchable?: boolean;
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string | undefined;
  className?: string;
  /** `plain` shows only the value until hovered; used in property lists and tables. */
  variant?: 'field' | 'plain' | 'filter';
}

const triggers = {
  field: cn(controlClass, 'flex items-center justify-between gap-2 text-left'),
  plain:
    'flex min-h-7 w-full min-w-0 items-center gap-2 rounded-md px-1.5 text-left text-sm hover:bg-sunken disabled:pointer-events-none aria-expanded:bg-sunken',
  filter:
    'inline-flex h-7 max-w-64 items-center gap-1.5 rounded-md border border-dashed border-line-strong px-2.5 text-sm text-ink-2 hover:bg-sunken hover:text-ink data-[active=true]:border-solid data-[active=true]:border-accent data-[active=true]:bg-accent-soft data-[active=true]:text-accent-ink',
};

const worthSearching = (options: readonly unknown[], searchable?: boolean) =>
  searchable ?? options.length > 8;

function OptionList<T extends string>({
  options,
  searchable,
  selected,
  onPick,
  footer,
}: {
  options: readonly Option<T>[];
  searchable: boolean;
  selected: readonly T[];
  onPick: (value: T) => void;
  footer?: ReactNode;
}) {
  return (
    <Command defaultValue={selected[0] ?? ''}>
      {/* The input keeps arrow keys and typing working even when it is not worth showing. */}
      <CommandInput placeholder="Filter…" wrapperClassName={searchable ? '' : 'sr-only'} />
      <CommandList>
        <CommandEmpty>Nothing found</CommandEmpty>
        {options.map((option) => {
          const chosen = selected.includes(option.value);
          return (
            <CommandItem
              key={option.value}
              value={option.value}
              keywords={[option.label]}
              disabled={option.disabled ?? false}
              onSelect={() => onPick(option.value)}
              data-chosen={chosen}
            >
              {option.icon}
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              {option.hint && <span className="text-xs text-ink-3">{option.hint}</span>}
              <Check aria-hidden className={cn('size-4 text-accent-ink', !chosen && 'invisible')} />
              {chosen && <span className="sr-only">(selected)</span>}
            </CommandItem>
          );
        })}
      </CommandList>
      {footer}
    </Command>
  );
}

export function Select<T extends string>({
  value,
  onChange,
  options,
  placeholder = 'Select…',
  searchable,
  variant = 'field',
  className,
  prefix,
  ...props
}: BaseProps<T> & {
  value: T | null;
  onChange: (value: T) => void;
  /** Shown before the value, such as "Group by". */
  prefix?: string;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        role="combobox"
        aria-expanded={open}
        className={cn(triggers[variant], className)}
        {...props}
      >
        <span className="flex min-w-0 items-center gap-2">
          {prefix && <span>{prefix}</span>}
          {current?.icon}
          <span className={cn('truncate', !current && 'text-ink-3')}>{current?.label ?? placeholder}</span>
        </span>
        {variant !== 'plain' && <ChevronDown aria-hidden className="size-4 shrink-0 text-ink-3" />}
      </PopoverTrigger>
      <PopoverContent
        aria-label={props['aria-label'] ?? 'Options'}
        className="w-(--radix-popover-trigger-width) min-w-52 p-0"
      >
        <OptionList
          options={options}
          searchable={worthSearching(options, searchable)}
          selected={value === null ? [] : [value]}
          onPick={(next) => {
            setOpen(false);
            if (next !== value) onChange(next);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

export function MultiSelect<T extends string>({
  values,
  onChange,
  options,
  placeholder = 'Select…',
  label,
  searchable,
  variant = 'field',
  className,
  onCreate,
  summary: fixed,
  ...props
}: BaseProps<T> & {
  values: readonly T[];
  onChange: (values: T[]) => void;
  /** Shown before the values in the `filter` variant. */
  label?: string;
  onCreate?: (text: string) => void;
  /** Replaces the list of chosen values on the button. */
  summary?: string;
}) {
  const [draft, setDraft] = useState('');
  const chosen = options.filter((o) => values.includes(o.value));
  const summary =
    fixed ??
    (chosen.length === 0
      ? null
      : chosen.length <= 2
        ? chosen.map((o) => o.label).join(', ')
        : `${chosen.length} selected`);
  const create = () => {
    const text = draft.trim();
    if (text) onCreate?.(text);
    setDraft('');
  };
  return (
    <Popover>
      <PopoverTrigger
        type="button"
        role="combobox"
        data-active={variant === 'filter' && !fixed && chosen.length > 0}
        aria-label={label && (summary ? `${label}: ${summary}` : label)}
        className={cn(triggers[variant], className)}
        {...props}
      >
        <span className={cn('min-w-0 truncate', !summary && variant !== 'filter' && 'text-ink-3')}>
          {label ? (summary ? `${label}: ${summary}` : label) : (summary ?? placeholder)}
        </span>
        {variant !== 'plain' && <ChevronDown aria-hidden className="size-3.5 shrink-0 opacity-60" />}
      </PopoverTrigger>
      <PopoverContent aria-label={label ?? props['aria-label'] ?? 'Options'} className="w-60 p-0">
        <OptionList
          options={options}
          searchable={worthSearching(options, searchable)}
          selected={values}
          onPick={(v) => onChange(values.includes(v) ? values.filter((x) => x !== v) : [...values, v])}
          footer={
            onCreate ? (
              <div className="border-t border-line p-1.5">
                <input
                  aria-label="Add new"
                  value={draft}
                  maxLength={40}
                  placeholder="Type a new one and press Enter"
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    create();
                  }}
                  className={controlClass}
                />
              </div>
            ) : chosen.length > 0 && variant === 'filter' && !fixed ? (
              <button
                type="button"
                className="w-full border-t border-line px-3 py-1.5 text-left text-sm text-ink-2 hover:bg-sunken"
                onClick={() => onChange([])}
              >
                Clear
              </button>
            ) : null
          }
        />
      </PopoverContent>
    </Popover>
  );
}
