import type { CreateIssueInput } from '@worknest/shared';
import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { controlClass } from '@/components/ui/field';
import { useConfig } from '@/features/auth/session';
import { isDeferred } from '@/lib/query';
import { cn } from '@/lib/utils';
import { useCreateIssue } from './api';

/** Adds issues by title alone. Enter saves and keeps the field ready for the next one. */
export function QuickAdd({
  defaults,
  className,
}: {
  defaults: Omit<CreateIssueInput, 'title' | 'type'>;
  className?: string;
}) {
  const { enabledTypes } = useConfig();
  const create = useCreateIssue();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const type = enabledTypes.includes('TASK')
    ? 'TASK'
    : enabledTypes.find((t) => t !== 'EPIC' && t !== 'SUBTASK');
  if (!type) return null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() || create.isPending) return;
    create.mutate(
      { ...defaults, type, title },
      { onSuccess: () => setTitle(''), onError: (error) => isDeferred(error) && setTitle('') },
    );
  };
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'flex h-8 w-full items-center gap-1.5 rounded-md px-2 text-sm text-ink-3 hover:bg-line/50 hover:text-ink',
          className,
        )}
      >
        <Plus className="size-4" aria-hidden /> Add issue
      </button>
    );
  return (
    <form onSubmit={submit} className={className}>
      <input
        autoFocus
        aria-label="Title of the new issue"
        placeholder="What needs to be done?"
        maxLength={200}
        value={title}
        readOnly={create.isPending}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => !title.trim() && setOpen(false)}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
        className={cn(controlClass, create.isPending && 'text-ink-3')}
      />
    </form>
  );
}
