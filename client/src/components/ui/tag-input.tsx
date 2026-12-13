import { X } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import type { ControlProps } from './field';

/** A set of short texts. Enter or a comma adds one, Backspace removes the last. */
export function TagInput({
  values,
  onChange,
  placeholder,
  className,
  ...props
}: Partial<ControlProps> & {
  values: readonly string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  className?: string;
}) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const tag = draft.trim().slice(0, 40);
    if (tag && !values.includes(tag)) onChange([...values, tag]);
    setDraft('');
  };
  return (
    <div
      className={cn(
        'flex min-h-8 flex-wrap items-center gap-1 rounded-md border border-line-strong bg-surface px-1.5 py-1 focus-within:border-accent',
        className,
      )}
    >
      {values.map((tag) => (
        <span
          key={tag}
          className="inline-flex h-5.5 items-center gap-1 rounded-sm bg-sunken pr-1 pl-1.5 text-xs"
        >
          {tag}
          <button
            type="button"
            aria-label={`Remove ${tag}`}
            className="text-ink-3 hover:text-ink"
            onClick={() => onChange(values.filter((v) => v !== tag))}
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        {...props}
        value={draft}
        placeholder={values.length ? '' : placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={add}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' && !e.ctrlKey && !e.metaKey && draft.trim()) || e.key === ',') {
            e.preventDefault();
            add();
          } else if (e.key === 'Backspace' && !draft && values.length) onChange(values.slice(0, -1));
        }}
        className="h-5.5 min-w-24 flex-1 bg-transparent px-1 text-sm outline-none placeholder:text-ink-3"
      />
    </div>
  );
}
