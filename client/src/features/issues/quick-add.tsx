import type { CreateIssueInput } from '@worknest/shared';
import { Plus } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { controlClass } from '@/components/ui/field';
import { useConfig } from '@/features/auth/session';
import { cn } from '@/lib/utils';
import { useCreateIssue } from './api';

interface Waiting {
  id: number;
  title: string;
  failed: boolean;
}

/** Adds issues by title alone. Enter saves in the background and keeps the field ready for the next one. */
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
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const count = useRef(0);
  const type = enabledTypes.includes('TASK')
    ? 'TASK'
    : enabledTypes.find((t) => t !== 'EPIC' && t !== 'SUBTASK');
  if (!type) return null;
  const drop = (id: number) => setWaiting((list) => list.filter((w) => w.id !== id));
  const save = (item: Waiting) => {
    setWaiting((list) => [...list.filter((w) => w.id !== item.id), { ...item, failed: false }]);
    create.mutateAsync({ ...defaults, type, title: item.title }).then(
      () => drop(item.id),
      () => setWaiting((list) => list.map((w) => (w.id === item.id ? { ...w, failed: true } : w))),
    );
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return;
    save({ id: ++count.current, title: title.trim(), failed: false });
    setTitle('');
  };
  return (
    <div className={cn(className, waiting.length > 0 && 'opacity-100')}>
      {waiting.length > 0 && (
        <ul className="flex flex-col gap-1.5 pb-1.5 text-sm">
          {waiting.map((item) => (
            <li key={item.id} className="rounded-md border border-line bg-raised px-2.5 py-1.5">
              <span className={cn('break-words', !item.failed && 'text-ink-3')}>{item.title}</span>
              {item.failed ? (
                <span className="mt-1 flex flex-wrap gap-x-3 text-xs">
                  <span className="text-danger">Not saved</span>
                  <button type="button" className="font-medium hover:underline" onClick={() => save(item)}>
                    Try again
                  </button>
                  <button
                    type="button"
                    className="text-ink-3 hover:text-ink hover:underline"
                    onClick={() => drop(item.id)}
                  >
                    Discard
                  </button>
                </span>
              ) : (
                <span className="mt-1 block text-xs text-ink-3">Saving…</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {open ? (
        <form onSubmit={submit}>
          <input
            autoFocus
            aria-label="Title of the new issue"
            placeholder="What needs to be done?"
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => !title.trim() && setOpen(false)}
            onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
            className={controlClass}
          />
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex h-8 w-full items-center gap-1.5 rounded-md px-2 text-sm text-ink-3 hover:bg-line/50 hover:text-ink"
        >
          <Plus className="size-4" aria-hidden /> Add issue
        </button>
      )}
    </div>
  );
}
