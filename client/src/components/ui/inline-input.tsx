import { useState } from 'react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

/** Text that looks plain until focused. Enter or leaving the field saves, Escape restores. */
export function InlineInput({
  value,
  onCommit,
  label,
  placeholder,
  disabled,
  className,
}: {
  value: string;
  /** Returns a message when the text cannot be used. */
  onCommit: (text: string) => string | void;
  label: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft.trim() !== value) {
      const problem = onCommit(draft.trim());
      if (problem) toast.error(problem);
    }
    setDraft(null);
  };
  return (
    <input
      aria-label={label}
      placeholder={placeholder}
      disabled={disabled}
      value={draft ?? value}
      onFocus={(e) => {
        setDraft(value);
        e.target.select();
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          e.stopPropagation();
          e.nativeEvent.stopImmediatePropagation();
          setDraft(null);
          // Wait for the restored value, so leaving the field has nothing to save.
          const field = e.currentTarget;
          requestAnimationFrame(() => field.blur());
        }
      }}
      className={cn(
        'h-7 w-full min-w-0 rounded-md border border-transparent bg-transparent px-1.5 text-sm placeholder:text-ink-3 hover:bg-sunken focus:border-accent focus:bg-surface focus:outline-none disabled:hover:bg-transparent',
        className,
      )}
    />
  );
}
